import { describe, expect, it } from 'vitest';
import { SupabaseSyncTransport } from './syncTransport';

describe('seq overlap window (round-2 N-1)', () => {
  it('a lower seq that becomes visible only later is still delivered on the next pull', async () => {
    // Server rows in commit order: seq 5 was assigned before seq 6 but commits later.
    const server: Array<Record<string, unknown>> = [{ op_id: 'x6', seq: 6, household_id: 'h', entity: 'item', entity_id: 'x6', kind: 'upsert', payload: {}, updated_at: '2026-12-07T01:00:00.000Z', device_id: 'A' }];
    const fakeFetch = async (input: string): Promise<Response> => {
      const url = new URL(input);
      const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (url.pathname === '/auth/v1/signup') return json({ access_token: 't', user: { id: 'u' } });
      const since = Number((url.searchParams.get('seq') ?? 'gt.0').slice(3));
      return json(server.filter((r) => Number(r.seq) > since).sort((a, b) => Number(a.seq) - Number(b.seq)));
    };
    const t = new SupabaseSyncTransport('https://x.test', 'anon', fakeFetch as never);
    const first = await t.pull(null, 'h');
    expect(first.cursor).toBe('6');
    server.push({ op_id: 'x5', seq: 5, household_id: 'h', entity: 'item', entity_id: 'x5', kind: 'upsert', payload: {}, updated_at: '2026-12-07T01:00:00.000Z', device_id: 'B' });
    const second = await t.pull(first.cursor, 'h');
    expect(second.ops.map((o) => o.entityId)).toContain('x5');
    expect(second.cursor).toBe('6');
  });
});
