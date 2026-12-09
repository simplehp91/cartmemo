import { describe, expect, it } from 'vitest';
import { aggregatePilotExports, buildPilotExport, parsePilotExport } from './pilotExport';
import { evaluatePilot } from './metrics';
import type { MetricEvent } from './types';

const ev = (id: string, householdId: string, name: string, timestamp: string, props: MetricEvent['props'] = {}): MetricEvent => ({
  eventId: id, name, householdId, pseudonymousId: 'p', timestamp, trigger: 'self', props,
});

describe('pilot export', () => {
  it('round-trips and rejects other files', () => {
    const file = buildPilotExport({ householdId: 'h1', deviceId: 'd1', pilotStartJst: '2026-12-07', events: [], exportedAt: 'x' });
    expect(parsePilotExport(JSON.stringify(file))).toEqual(file);
    expect(parsePilotExport('{"a":1}')).toBeNull();
    expect(parsePilotExport('nope')).toBeNull();
  });

  it('evaluates each household against its own start and merges devices of one household', () => {
    // h1 starts 2026-12-07 and submits a receipt on day 1; h2 starts 2026-12-21 and submits on its own day 1.
    const a = buildPilotExport({ householdId: 'h1', deviceId: 'd1', pilotStartJst: '2026-12-07', events: [ev('e1', 'h1', 'receipt_submitted', '2026-12-07T03:00:00.000Z', { receiptId: 'r1' })] });
    const b = buildPilotExport({ householdId: 'h2', deviceId: 'd2', pilotStartJst: '2026-12-21', events: [ev('e2', 'h2', 'receipt_submitted', '2026-12-21T03:00:00.000Z', { receiptId: 'r2' })] });
    const b2 = buildPilotExport({ householdId: 'h2', deviceId: 'd3', pilotStartJst: '2026-12-22', events: [] });
    const result = aggregatePilotExports([a, b, b2], evaluatePilot, 20);
    expect(result.households).toHaveLength(2);
    expect(result.week1ReceiptHouseholds).toBe(2);
    expect(result.households.find((h) => h.householdId === 'h2')?.devices).toEqual(['d2', 'd3']);
    expect(result.households.find((h) => h.householdId === 'h2')?.pilotStartJst).toBe('2026-12-21');
    expect(result.expand).toBe(false);
  });
});
