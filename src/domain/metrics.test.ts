import { describe, expect, it } from 'vitest';
import { jstWeekKey, pilotDayNumber } from './dates';
import { evaluatePilot, isCountedDecision, metricsByHouseholdWeek, metricsCsv } from './metrics';
import { METRIC, type MetricEvent } from './types';

function event(partial: Partial<MetricEvent> & Pick<MetricEvent, 'eventId' | 'name' | 'timestamp'>): MetricEvent {
  return {
    householdId: 'h1',
    pseudonymousId: 'psn_1',
    trigger: 'self',
    props: {},
    ...partial,
  };
}

describe('pilot metrics', () => {
  it('buckets timestamps by JST week and pilot day', () => {
    expect(jstWeekKey('2026-12-06T15:00:00.000Z')).toBe(jstWeekKey('2026-12-07T00:00:00+09:00'));
    expect(pilotDayNumber('2026-12-06T15:00:00.000Z', '2026-12-07')).toBe(1);
    expect(pilotDayNumber('2026-12-13T15:00:00.000Z', '2026-12-07')).toBe(8);
    expect(pilotDayNumber('2026-12-06T14:59:00.000Z', '2026-12-07')).toBeNull();
  });

  it('counts each household once and ignores notification opens and duplicate receipts', () => {
    const events: MetricEvent[] = [
      event({
        eventId: 's1',
        name: METRIC.receiptSubmitted,
        timestamp: '2026-12-07T01:00:00.000Z',
        props: { receiptId: 'r1' },
      }),
      event({
        eventId: 's1-dup',
        name: METRIC.receiptSubmitted,
        timestamp: '2026-12-07T02:00:00.000Z',
        props: { receiptId: 'r1', duplicate: true },
      }),
      event({
        eventId: 'open',
        name: METRIC.priceHistoryViewed,
        timestamp: '2026-12-14T01:00:00.000Z',
        trigger: 'notification',
        props: { itemId: 'milk' },
      }),
      event({
        eventId: 'view',
        name: METRIC.priceHistoryViewed,
        timestamp: '2026-12-14T02:00:00.000Z',
        props: { itemId: 'milk' },
      }),
      event({
        eventId: 'no',
        name: METRIC.purchaseDecisionReported,
        timestamp: '2026-12-08T00:00:00.000Z',
        props: { action: 'no', itemId: 'milk', priceMinor: 248 },
      }),
      event({
        eventId: 'yes',
        name: METRIC.purchaseDecisionReported,
        timestamp: '2026-12-08T00:00:00.000Z',
        props: { action: 'switch_store', itemId: 'milk', priceMinor: 248 },
      }),
    ];
    const score = evaluatePilot(events, { pilotStartJst: '2026-12-07', denominator: 20 });
    expect(score.week1ReceiptHouseholds).toBe(1);
    expect(score.week2ReturnHouseholds).toBe(1);
    expect(score.decisionHouseholds).toBe(1);
    expect(score.denominator).toBe(20);
    expect(isCountedDecision(events[4])).toBe(false);

    const rows = metricsByHouseholdWeek(events);
    expect(rows.reduce((sum, row) => sum + row.receiptSubmitted, 0)).toBe(1);
    expect(rows.reduce((sum, row) => sum + row.priceHistoryViewedSelf, 0)).toBe(1);
    expect(metricsCsv(rows, score)).toContain('week1_receipt,1,20,false');
  });

  it('requires a week-1 price flow before a week-2 return counts', () => {
    const lateOnly = [
      event({
        eventId: 'late',
        name: METRIC.priceHistoryViewed,
        timestamp: '2026-12-15T00:00:00.000Z',
        householdId: 'h2',
        props: { itemId: 'egg' },
      }),
    ];
    const score = evaluatePilot(lateOnly, { pilotStartJst: '2026-12-07', denominator: 20 });
    expect(score.week2ReturnHouseholds).toBe(0);
  });

  it('passes only when all three numerators clear the pilot bar', () => {
    const events: MetricEvent[] = [];
    for (let i = 0; i < 12; i += 1) {
      events.push(
        event({
          eventId: `sub-${i}`,
          name: METRIC.receiptSubmitted,
          timestamp: '2026-12-08T00:00:00.000Z',
          householdId: `h${i}`,
          props: { receiptId: `r${i}` },
        }),
      );
    }
    for (let i = 0; i < 8; i += 1) {
      events.push(
        event({
          eventId: `ret-${i}`,
          name: METRIC.receiptSubmitted,
          timestamp: '2026-12-16T00:00:00.000Z',
          householdId: `h${i}`,
          props: { receiptId: `r2-${i}` },
        }),
      );
    }
    for (let i = 0; i < 5; i += 1) {
      events.push(
        event({
          eventId: `dec-${i}`,
          name: METRIC.purchaseDecisionReported,
          timestamp: '2026-12-09T00:00:00.000Z',
          householdId: `h${i}`,
          props: { action: 'skip', itemId: 'milk', priceMinor: 200 },
        }),
      );
    }
    const score = evaluatePilot(events, { pilotStartJst: '2026-12-07', denominator: 20 });
    expect(score).toMatchObject({
      week1ReceiptHouseholds: 12,
      week2ReturnHouseholds: 8,
      decisionHouseholds: 5,
      expand: true,
    });
  });
});
