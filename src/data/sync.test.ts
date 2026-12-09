import { describe, expect, it } from 'vitest';
import { decodeInvite, encodeInvite } from '@/data/inviteCodec';
import { loadDatabase } from '@/data/load';
import {
  addItem,
  addList,
  applyInvite,
  applyRemoteOps,
  ackOutbox,
  exportInvite,
  markRemoteReady,
  renameItem,
  setItemChecked,
  updateSettings,
} from '@/data/mutations';
import { createDemoDatabase, createEmptyDatabase } from '@/data/seed';
import { SupabaseSyncTransport } from '@/data/syncTransport';
import type { Database } from '@/domain/types';

const T0 = '2026-12-07T01:00:00.000Z';

function fakeServer() {
  const rows: Array<Record<string, unknown>> = [];
  const fetchImpl = async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.pathname === '/auth/v1/signup') return json({ access_token: 't', user: { id: 'u' } });
    if (url.pathname === '/rest/v1/sync_ops' && init?.method === 'POST') {
      for (const row of JSON.parse(String(init.body)) as Array<Record<string, unknown>>) {
        if (!rows.some((r) => r.op_id === row.op_id)) rows.push({ ...row, seq: rows.length + 1 });
      }
      return json([], 201);
    }
    if (url.pathname === '/rest/v1/sync_ops') {
      const since = Number((url.searchParams.get('seq') ?? 'gt.0').slice(3));
      const household = (url.searchParams.get('household_id') ?? '').slice(3);
      return json(rows.filter((r) => Number(r.seq) > since && r.household_id === household));
    }
    return json({}, 404);
  };
  return { rows, transport: () => new SupabaseSyncTransport('https://x.test', 'anon', fetchImpl as never) };
}

async function sync(db: Database, transport: SupabaseSyncTransport): Promise<Database> {
  const pushed = db.outbox.map((op) => op.opId);
  await transport.push(db.outbox);
  const pulled = await transport.pull(db.syncCursor, db.settings.householdId);
  return applyRemoteOps(ackOutbox(db, pushed), pulled.ops, pulled.cursor);
}

describe('two devices converge through the server log', () => {
  it('offline adds on both devices, then reconnect: nothing lost, no duplicates', async () => {
    const server = fakeServer();
    const a0 = createEmptyDatabase({ now: T0, locale: 'ja' });
    let a = addList(a0, '今週', T0);
    const listId = a.lists[0].id;
    a = markRemoteReady(a);
    const ta = server.transport();
    const tb = server.transport();
    a = await sync(a, ta);
    // B joins A's household.
    let b = applyInvite(createEmptyDatabase({ now: T0, locale: 'ja' }), exportInvite(a, T0, 'tok'), T0);
    b = await sync(b, tb);
    expect(b.lists).toHaveLength(1);
    // Both go offline with edits whose clocks are older than what the other already pulled.
    a = addItem(a, listId, 'A-item', '2026-12-07T05:00:00.000Z');
    b = addItem(b, listId, 'B-item', '2026-12-07T04:00:00.000Z');
    b = await sync(b, tb);
    a = await sync(a, ta);
    b = await sync(b, tb);
    const names = (db: Database) => db.items.map((i) => i.name).sort();
    expect(names(a)).toEqual(['A-item', 'B-item']);
    expect(names(b)).toEqual(['A-item', 'B-item']);
  });

  it('a tick on one device and a rename on another both survive', async () => {
    const server = fakeServer();
    let a = createEmptyDatabase({ now: T0, locale: 'ja' });
    a = addList(a, 'L', T0);
    a = addItem(a, a.lists[0].id, '牛乳', T0);
    a = markRemoteReady(a);
    const ta = server.transport();
    const tb = server.transport();
    a = await sync(a, ta);
    let b = applyInvite(createEmptyDatabase({ now: T0, locale: 'ja' }), exportInvite(a, T0, 'tok'), T0);
    b = await sync(b, tb);
    const itemId = a.items[0].id;
    a = setItemChecked(a, itemId, true, '2026-12-07T02:00:00.000Z');
    b = renameItem(b, itemId, '低脂肪乳', '2026-12-07T02:00:05.000Z');
    a = await sync(a, ta);
    b = await sync(b, tb);
    a = await sync(a, ta);
    for (const db of [a, b]) {
      const item = db.items.find((i) => i.id === itemId)!;
      expect(item.checked).toBe(true);
      expect(item.name).toBe('低脂肪乳');
    }
  });
});

describe('invite', () => {
  it('is a link carrying a token, not household data', () => {
    const db = createDemoDatabase({ now: T0, locale: 'ja' });
    const link = encodeInvite(exportInvite(db, T0, 'abc-DEF_1'));
    expect(link.startsWith('gionho://join/abc-DEF_1?')).toBe(true);
    expect(link).not.toContain('牛乳');
    expect(decodeInvite(link)).toMatchObject({ token: 'abc-DEF_1', householdId: db.settings.householdId });
    expect(decodeInvite('gionho-invite:eyJ9')).toBeNull();
    expect(encodeInvite(exportInvite(db, T0, null))).toBe('');
  });
  it('joining keeps local rows and re-addresses them to the new household', () => {
    let b = createEmptyDatabase({ now: T0, locale: 'ja' });
    b = addList(b, 'mine', T0);
    const a = createEmptyDatabase({ now: T0, locale: 'ja' });
    const joined = applyInvite(b, exportInvite(a, T0, 't'), T0);
    expect(joined.lists).toHaveLength(1);
    expect(joined.outbox.length).toBeGreaterThan(0);
    expect(joined.outbox.every((op) => op.householdId === a.settings.householdId)).toBe(true);
  });
});

describe('loading stored data', () => {
  it('reads a valid v1 document and forces yen', () => {
    const db = createDemoDatabase({ now: T0, locale: 'ja' });
    db.settings.currency = 'USD';
    const loaded = loadDatabase(JSON.stringify(db));
    expect(loaded.ok && loaded.db.settings.currency).toBe('JPY');
  });
  it('refuses corrupt or newer documents instead of inventing data', () => {
    expect(loadDatabase('{nope')).toEqual({ ok: false, reason: 'unreadable' });
    expect(loadDatabase(JSON.stringify({ version: 2, settings: { householdId: 'x' } }))).toEqual({ ok: false, reason: 'newer_version' });
  });
  it('the settings patch cannot switch the currency during the pilot', () => {
    const db = createEmptyDatabase({ now: T0, locale: 'ja' });
    expect(updateSettings(db, { currency: 'USD' }).settings.currency).toBe('JPY');
  });
});
