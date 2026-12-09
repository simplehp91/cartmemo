import type { MetricEvent } from './types';

/** One file per household, produced by the Summary screen and merged by scripts/aggregate-pilot.ts. */
export interface PilotExportFile {
  format: 'gionho-pilot-export';
  version: 1;
  exportedAt: string;
  householdId: string;
  /** Anonymous per-device id (settings.pseudonymousId). */
  deviceId: string;
  /** JST date the household's pilot window starts (first launch or join). */
  pilotStartJst: string;
  events: MetricEvent[];
}

export function buildPilotExport(input: {
  householdId: string;
  deviceId: string;
  pilotStartJst: string;
  events: MetricEvent[];
  exportedAt?: string;
}): PilotExportFile {
  return {
    format: 'gionho-pilot-export',
    version: 1,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    householdId: input.householdId,
    deviceId: input.deviceId,
    pilotStartJst: input.pilotStartJst,
    events: input.events,
  };
}

export function parsePilotExport(text: string): PilotExportFile | null {
  try {
    const value = JSON.parse(text) as Partial<PilotExportFile>;
    if (value.format !== 'gionho-pilot-export' || typeof value.householdId !== 'string' || !Array.isArray(value.events)) return null;
    return {
      format: 'gionho-pilot-export',
      version: 1,
      exportedAt: value.exportedAt ?? '',
      householdId: value.householdId,
      deviceId: value.deviceId ?? '',
      pilotStartJst: value.pilotStartJst ?? '',
      events: value.events,
    };
  } catch {
    return null;
  }
}

export interface HouseholdResult {
  householdId: string;
  pilotStartJst: string;
  devices: string[];
  week1Receipt: boolean;
  week2Return: boolean;
  decision: boolean;
}

export interface AggregateResult {
  denominator: number;
  households: HouseholdResult[];
  week1ReceiptHouseholds: number;
  week2ReturnHouseholds: number;
  decisionHouseholds: number;
  week1Pass: boolean;
  week2Pass: boolean;
  decisionPass: boolean;
  expand: boolean;
}

/**
 * Merge per-household exports. Events are evaluated against EACH household's own pilot start, so households that
 * joined on different days are compared on their own day 1-7 / 8-14 windows.
 * Thresholds (20 households): >=12 with a receipt in week 1, >=8 returning in week 2 (week-2 activity and a week-1
 * price-flow signal), >=5 reporting a purchase decision within 14 days.
 */
export function aggregatePilotExports(
  files: PilotExportFile[],
  evaluate: (events: MetricEvent[], options: { pilotStartJst: string; denominator: number }) => {
    week1ReceiptHouseholds: number;
    week2ReturnHouseholds: number;
    decisionHouseholds: number;
  },
  denominator = 20,
): AggregateResult {
  const byHousehold = new Map<string, { start: string; devices: Set<string>; events: Map<string, MetricEvent> }>();
  for (const file of files) {
    const entry = byHousehold.get(file.householdId) ?? { start: file.pilotStartJst, devices: new Set<string>(), events: new Map<string, MetricEvent>() };
    // several devices of one household: use the earliest start
    if (file.pilotStartJst && (!entry.start || file.pilotStartJst < entry.start)) entry.start = file.pilotStartJst;
    if (file.deviceId) entry.devices.add(file.deviceId);
    for (const event of file.events) entry.events.set(event.eventId, event);
    byHousehold.set(file.householdId, entry);
  }
  const households: HouseholdResult[] = [];
  for (const [householdId, entry] of byHousehold) {
    const score = evaluate([...entry.events.values()], { pilotStartJst: entry.start, denominator });
    households.push({
      householdId,
      pilotStartJst: entry.start,
      devices: [...entry.devices].sort(),
      week1Receipt: score.week1ReceiptHouseholds > 0,
      week2Return: score.week2ReturnHouseholds > 0,
      decision: score.decisionHouseholds > 0,
    });
  }
  households.sort((a, b) => a.householdId.localeCompare(b.householdId));
  const week1 = households.filter((h) => h.week1Receipt).length;
  const week2 = households.filter((h) => h.week2Return).length;
  const decision = households.filter((h) => h.decision).length;
  return {
    denominator,
    households,
    week1ReceiptHouseholds: week1,
    week2ReturnHouseholds: week2,
    decisionHouseholds: decision,
    week1Pass: week1 >= 12,
    week2Pass: week2 >= 8,
    decisionPass: decision >= 5,
    expand: week1 >= 12 && week2 >= 8 && decision >= 5,
  };
}
