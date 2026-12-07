import { jstWeekKey, pilotDayNumber } from './dates';
import { METRIC, type DecisionAction, type MetricEvent } from './types';

export interface WeekRow {
  householdId: string;
  jstWeek: string;
  receiptSubmitted: number;
  receiptDraftReady: number;
  receiptConfirmed: number;
  receiptNeedsRetake: number;
  priceHistoryViewedSelf: number;
  purchaseDecisionReported: number;
}

export interface PilotScorecard {
  denominator: number;
  week1ReceiptHouseholds: number;
  week2ReturnHouseholds: number;
  decisionHouseholds: number;
  week1Pass: boolean;
  week2Pass: boolean;
  decisionPass: boolean;
  expand: boolean;
}

const DECISIONS = new Set<DecisionAction>(['switch_pack', 'switch_store', 'skip']);

export function dedupeEvents(events: MetricEvent[]): MetricEvent[] {
  const seen = new Set<string>();
  const result: MetricEvent[] = [];
  for (const event of events) {
    if (seen.has(event.eventId)) continue;
    seen.add(event.eventId);
    result.push(event);
  }
  return result;
}

function isRealReceiptSubmit(event: MetricEvent): boolean {
  if (event.name !== METRIC.receiptSubmitted) return false;
  if (event.props.duplicate === true) return false;
  return typeof event.props.receiptId === 'string' && event.props.receiptId.length > 0;
}

function isSelfPriceView(event: MetricEvent): boolean {
  return event.name === METRIC.priceHistoryViewed && event.trigger === 'self';
}

export function isCountedDecision(event: MetricEvent): boolean {
  if (event.name !== METRIC.purchaseDecisionReported || event.trigger !== 'self') return false;
  const action = event.props.action;
  if (typeof action !== 'string' || !DECISIONS.has(action as DecisionAction)) return false;
  if (typeof event.props.itemId !== 'string' || event.props.itemId.length === 0) return false;
  return typeof event.props.priceMinor === 'number';
}

export function metricsByHouseholdWeek(events: MetricEvent[]): WeekRow[] {
  const rows = new Map<string, WeekRow>();
  const receiptIds = new Set<string>();
  for (const event of dedupeEvents(events)) {
    const key = `${event.householdId}|${jstWeekKey(event.timestamp)}`;
    const row = rows.get(key) ?? {
      householdId: event.householdId,
      jstWeek: jstWeekKey(event.timestamp),
      receiptSubmitted: 0,
      receiptDraftReady: 0,
      receiptConfirmed: 0,
      receiptNeedsRetake: 0,
      priceHistoryViewedSelf: 0,
      purchaseDecisionReported: 0,
    };
    if (isRealReceiptSubmit(event)) {
      const receiptKey = `${event.householdId}|${event.props.receiptId}`;
      if (!receiptIds.has(receiptKey)) {
        receiptIds.add(receiptKey);
        row.receiptSubmitted += 1;
      }
    } else if (event.name === METRIC.receiptDraftReady) row.receiptDraftReady += 1;
    else if (event.name === METRIC.receiptConfirmed) row.receiptConfirmed += 1;
    else if (event.name === METRIC.receiptNeedsRetake) row.receiptNeedsRetake += 1;
    else if (isSelfPriceView(event)) row.priceHistoryViewedSelf += 1;
    else if (isCountedDecision(event)) row.purchaseDecisionReported += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.jstWeek.localeCompare(b.jstWeek) || a.householdId.localeCompare(b.householdId));
}

function inDays(event: MetricEvent, pilotStartJst: string, from: number, to: number): boolean {
  const day = pilotDayNumber(event.timestamp, pilotStartJst);
  return day != null && day >= from && day <= to;
}

/**
 * Each household counts at most once per metric. Denominator stays fixed
 * (20 for the Japan pilot) even when fewer households are in the export.
 * Notification-opened screens are ignored. App opens are not events.
 */
export function evaluatePilot(
  events: MetricEvent[],
  options: { pilotStartJst: string; denominator: number },
): PilotScorecard {
  const unique = dedupeEvents(events);
  const week1Receipt = new Set<string>();
  const week1PriceFlow = new Set<string>();
  const week2Signal = new Set<string>();
  const decisions = new Set<string>();
  const submitted = new Set<string>();

  for (const event of unique) {
    if (isRealReceiptSubmit(event)) {
      const receiptKey = `${event.householdId}|${event.props.receiptId}`;
      if (submitted.has(receiptKey)) continue;
      submitted.add(receiptKey);
      if (inDays(event, options.pilotStartJst, 1, 7)) {
        week1Receipt.add(event.householdId);
        week1PriceFlow.add(event.householdId);
      }
      if (inDays(event, options.pilotStartJst, 8, 14)) week2Signal.add(event.householdId);
    }
    if (isSelfPriceView(event) && inDays(event, options.pilotStartJst, 1, 7)) {
      week1PriceFlow.add(event.householdId);
    }
    if (isSelfPriceView(event) && inDays(event, options.pilotStartJst, 8, 14)) {
      week2Signal.add(event.householdId);
    }
    if (isCountedDecision(event)) {
      const day = pilotDayNumber(event.timestamp, options.pilotStartJst);
      if (day != null && day >= 1 && day <= 14) decisions.add(event.householdId);
    }
  }

  let week2 = 0;
  for (const householdId of week2Signal) {
    if (week1PriceFlow.has(householdId)) week2 += 1;
  }

  const week1ReceiptHouseholds = week1Receipt.size;
  const week2ReturnHouseholds = week2;
  const decisionHouseholds = decisions.size;
  const week1Pass = week1ReceiptHouseholds >= 12 && options.denominator === 20 ? week1ReceiptHouseholds >= 12 : week1ReceiptHouseholds >= 12;
  const week2Pass = week2ReturnHouseholds >= 8;
  const decisionPass = decisionHouseholds >= 5;
  return {
    denominator: options.denominator,
    week1ReceiptHouseholds,
    week2ReturnHouseholds,
    decisionHouseholds,
    week1Pass: week1ReceiptHouseholds >= 12,
    week2Pass,
    decisionPass,
    expand: week1Pass && week2Pass && decisionPass,
  };
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function metricsCsv(rows: WeekRow[], scorecard: PilotScorecard): string {
  const header = [
    'household_id',
    'jst_week',
    'receipt_submitted',
    'receipt_draft_ready',
    'receipt_confirmed',
    'receipt_needs_retake',
    'price_history_viewed_self',
    'purchase_decision_reported',
  ];
  const body = rows.map((row) =>
    [
      row.householdId,
      row.jstWeek,
      row.receiptSubmitted,
      row.receiptDraftReady,
      row.receiptConfirmed,
      row.receiptNeedsRetake,
      row.priceHistoryViewedSelf,
      row.purchaseDecisionReported,
    ]
      .map(csvCell)
      .join(','),
  );
  const score = [
    '',
    'metric,numerator,denominator,pass',
    ['week1_receipt', scorecard.week1ReceiptHouseholds, scorecard.denominator, scorecard.week1Pass].join(','),
    ['week2_return', scorecard.week2ReturnHouseholds, scorecard.denominator, scorecard.week2Pass].join(','),
    ['decision_14d', scorecard.decisionHouseholds, scorecard.denominator, scorecard.decisionPass].join(','),
  ];
  return [header.join(','), ...body, ...score].join('\n');
}
