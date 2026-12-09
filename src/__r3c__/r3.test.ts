// REVIEWER ROUND-3 PROBES (untracked). Real mutation paths.
import { describe, expect, it } from 'vitest';
import { createEmptyDatabase } from '@/data/seed';
import { addItem, addList, applyRemoteOps, ackOutbox, deleteItem, restoreItem, setItemChecked, submitReceipt, applyOcrText, markDraftReady, confirmReceipt, setReceiptMeta, addBranch, updateReceiptLine, ensureProduct } from '@/data/mutations';
import { SupabaseSyncTransport } from '@/data/syncTransport';
import type { Database, SyncOp } from '@/domain/types';
const T = (n: number) => new Date(Date.UTC(2026, 11, 7, 1, 0, n)).toISOString();
const base = () => { let a = createEmptyDatabase({ now: T(0), locale: 'ja', deviceId: 'A' }); a = addList(a, 'L', T(1)); a = addItem(a, a.lists[0].id, '牛乳', T(2)); return a; };

describe('R3', () => {
  it('T1 idle re-pull returns ops forever (flush will commit every 2s)', async () => {
    const server: any[] = [];
    for (let i = 1; i <= 300; i++) server.push({ op_id: 'o' + i, seq: i, household_id: 'h', entity: 'item', entity_id: 'e' + i, kind: 'upsert', payload: {}, updated_at: T(i), device_id: 'A' });
    const f = async (input: string) => { const u = new URL(input); const j = (b: unknown) => new Response(JSON.stringify(b), { status: 200 }); if (u.pathname === '/auth/v1/signup') return j({ access_token: 't', user: { id: 'u' } }); const s = Number((u.searchParams.get('seq') ?? 'gt.0').slice(3)); return j(server.filter(r => r.seq > s)); };
    const t = new SupabaseSyncTransport('https://x.test', 'anon', f as never);
    const first = await t.pull(null, 'h');
    const idle = await t.pull(first.cursor, 'h');
    console.log('T1 idle pull ops:', idle.ops.length);
    expect(idle.ops.length).toBe(0); // CORRECT behaviour: nothing new -> nothing returned
  });
  it('T2 echo of an old delete does not re-delete an item restored later (undo) when restore op is not in the batch', () => {
    let a = base(); const id = a.items[0].id;
    a = deleteItem(a, id, T(10)); const del = a.outbox.filter(o => o.kind === 'delete');
    a = restoreItem(a, id, T(12));
    const out = applyRemoteOps(a, del, null);
    expect(out.items.find(i => i.id === id)?.deletedAt ?? null).toBeNull();
  });
  it('T3 applying the same batch twice is idempotent', () => {
    let a = base(); const id = a.items[0].id; let b: Database = JSON.parse(JSON.stringify(a)); b.outbox = [];
    a = setItemChecked(a, id, true, T(10)); a = deleteItem(a, id, T(11)); a = restoreItem(a, id, T(12));
    const ops = a.outbox; const once = applyRemoteOps(b, ops, '5'); const twice = applyRemoteOps(once, ops, '5');
    expect(twice.items).toEqual(once.items);
  });
  it('T4 two DIFFERENT products with the same name (different JAN) are not merged after sync', () => {
    let a = base();
    const mk = (d: Database, jan: string, id: string, t: number): Database => { const n: Database = JSON.parse(JSON.stringify(d)); n.productLines.push({ id, name: 'ポテトチップス', jan, categoryId: 'pantry', createdAt: T(t), updatedAt: T(t), deletedAt: null } as any); return n; };
    a = mk(a, '4901234567894', 'p1', 5); a = mk(a, '4909876543210', 'p2', 6);
    const out = applyRemoteOps(a, [], null);
    expect(out.productLines.filter(p => p.name === 'ポテトチップス' && !p.deletedAt)).toHaveLength(2);
  });
  it('T5 dedupe re-points items, aliases, observations, receipt lines', () => {
    let a = base();
    const mkp = (id: string, t: number) => ({ id, name: 'パン', jan: null, categoryId: 'bakery', createdAt: T(t), updatedAt: T(t), deletedAt: null } as any);
    a.productLines.push(mkp('pA', 5), mkp('pB', 6));
    a.items.push({ ...a.items[0], id: 'iB', name: 'パン', productLineId: 'pB' });
    a.aliases.push({ id: 'al', chainId: 'c', normalizedName: 'パン', productLineId: 'pB', confirmed: true, createdAt: T(1), updatedAt: T(1), deletedAt: null } as any);
    const out = applyRemoteOps(a, [], null);
    expect(out.items.find(i => i.id === 'iB')?.productLineId).toBe('pA');
    expect(out.aliases.find(i => i.id === 'al')?.productLineId).toBe('pA');
    // redelivery of loser create op must not resurrect it
    const op: SyncOp = { opId: 'x', householdId: a.settings.householdId, entity: 'productLine', entityId: 'pB', kind: 'upsert', payload: mkp('pB', 6) as any, updatedAt: T(6), deviceId: 'B' } as any;
    const again = applyRemoteOps(out, [op], null);
    expect(again.productLines.filter(p => p.name === 'パン' && !p.deletedAt)).toHaveLength(1);
    expect(again.items.find(i => i.id === 'iB')?.productLineId).toBe('pA');
  });
  it('T6 outbox size after 14 days of use with local transport', () => {
    let a = base(); const listId = a.lists[0].id;
    for (let d = 0; d < 14; d++) for (let k = 0; k < 15; k++) { const n = 'x' + d + '_' + k; a = addItem(a, listId, n, T(100 + d * 100 + k)); const id = a.items.find(i => i.name === n)!.id; a = setItemChecked(a, id, true, T(100 + d * 100 + k + 1)); a = setItemChecked(a, id, false, T(100 + d * 100 + k + 2)); }
    console.log('T6 ops', a.outbox.length, 'db bytes', JSON.stringify(a).length, 'outbox bytes', JSON.stringify(a.outbox).length);
    expect(a.outbox.length).toBeLessThan(200);
  });
});
