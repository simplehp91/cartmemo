// REVIEWER ROUND-2 PROBES (untracked). Real mutation paths, no hand-built ops.
import { describe, expect, it } from 'vitest';
import { parseJapaneseReceipt } from '@/domain/receiptParse';
import { findShrinkflation } from '@/domain/shrinkflation';
import { applyOps } from '@/domain/syncMerge';
import { createEmptyDatabase, createDemoDatabase } from '@/data/seed';
import { loadDatabase } from '@/data/load';
import {
  addItem, addList, applyInvite, applyRemoteOps, ackOutbox, deleteItem, exportInvite, markRemoteReady, renameItem,
  setItemChecked, restoreItem, submitReceipt, applyOcrText, markDraftReady, updateReceiptLine, confirmReceipt, setReceiptMeta, addBranch,
  resolveReceiptLine,
} from '@/data/mutations';
import type { Database, PriceObservation } from '@/domain/types';

const T = (n: number) => new Date(Date.UTC(2026, 11, 7, 1, 0, n)).toISOString();
function twoDevices() {
  let a = createEmptyDatabase({ now: T(0), locale: 'ja', deviceId: 'A' });
  a = addList(a, 'L', T(1));
  const listId = a.lists[0].id;
  a = addItem(a, listId, '牛乳', T(2));
  const b: Database = JSON.parse(JSON.stringify(a));
  b.settings.deviceId = 'B';
  // both already know the base state
  a.outbox = []; b.outbox = [];
  return { a, b, listId, itemId: a.items[0].id };
}
const exchange = (x: Database, y: Database): [Database, Database] => {
  const xo = x.outbox, yo = y.outbox;
  return [applyRemoteOps(ackOutbox(x, xo.map((o) => o.opId)), yo, null), applyRemoteOps(ackOutbox(y, yo.map((o) => o.opId)), xo, null)];
};

describe('R2 sync with REAL mutations', () => {
  it('Q1 tick on A vs rename on B converge to tick+rename on both', () => {
    let { a, b, itemId } = twoDevices();
    a = setItemChecked(a, itemId, true, T(10));
    b = renameItem(b, itemId, '低脂肪乳', T(11));
    [a, b] = exchange(a, b);
    for (const d of [a, b]) expect(d.items.find((i) => i.id === itemId)).toMatchObject({ checked: true, name: '低脂肪乳' });
  });
  it('Q1b same but rename EARLIER than tick', () => {
    let { a, b, itemId } = twoDevices();
    b = renameItem(b, itemId, '低脂肪乳', T(10));
    a = setItemChecked(a, itemId, true, T(11));
    [a, b] = exchange(a, b);
    for (const d of [a, b]) expect(d.items.find((i) => i.id === itemId)).toMatchObject({ checked: true, name: '低脂肪乳' });
  });
  it('Q2 offline: each device adds a different item -> both have both, exactly once', () => {
    let { a, b, listId } = twoDevices();
    a = addItem(a, listId, 'パン', T(10));
    b = addItem(b, listId, '卵', T(11));
    [a, b] = exchange(a, b);
    for (const d of [a, b]) expect(d.items.filter((i) => !i.deletedAt).map((i) => i.name).sort()).toEqual(['パン', '卵', '牛乳'].sort());
    // echo: pull again own+peer ops (server returns everything) -> still no dupes
    const echo = applyRemoteOps(a, [...b.outbox, ...a.outbox], null);
    expect(echo.items.length).toBe(a.items.length);
  });
  it('Q2b offline: both devices add the SAME name -> no duplicated product line', () => {
    let { a, b, listId } = twoDevices();
    a = addItem(a, listId, 'パン', T(10));
    b = addItem(b, listId, 'パン', T(11));
    const aOut = a.outbox, bOut = b.outbox;
    a = applyRemoteOps(a, bOut, null); b = applyRemoteOps(b, aOut, null);
    // Adapted: the duplicate is kept as a tombstone (deletedAt) so a re-delivered create op cannot resurrect it.
    expect(a.productLines.filter((p) => p.name === 'パン' && p.deletedAt == null)).toHaveLength(1);
  });
  it('Q3 delete on A, later tick/rename on B -> stays deleted; undo (restore) later revives with latest fields', () => {
    let { a, b, itemId } = twoDevices();
    a = deleteItem(a, itemId, T(10));
    b = setItemChecked(b, itemId, true, T(12));
    [a, b] = exchange(a, b);
    for (const d of [a, b]) expect(d.items.find((i) => i.id === itemId)!.deletedAt).not.toBeNull();
    a = restoreItem(a, itemId, T(20));
    [a, b] = exchange(a, b);
    for (const d of [a, b]) expect(d.items.find((i) => i.id === itemId)!.deletedAt).toBeNull();
  });
  it('Q3b local undo-after-delete on B whose clock is behind A\'s delete', () => {
    let { a, b, itemId } = twoDevices();
    a = deleteItem(a, itemId, T(30));        // A clock fast
    b = restoreItem(deleteItem(b, itemId, T(10)), itemId, T(11)); // B (slow clock) deletes+undoes
    [a, b] = exchange(a, b);
    // a user who undid a delete on one device after another device deleted: either outcome ok, but devices must agree
    expect(a.items[0].deletedAt === null).toBe(b.items[0].deletedAt === null);
  });
  it('Q4 convergence: result independent of op arrival order', () => {
    let { a, b, itemId } = twoDevices();
    a = setItemChecked(a, itemId, true, T(10));
    a = renameItem(a, itemId, 'X', T(12));
    b = setItemChecked(b, itemId, false, T(11));
    b = renameItem(b, itemId, 'Y', T(13));
    const ops = [...a.outbox, ...b.outbox];
    const base = twoDevices().a;
    const f = applyRemoteOps(base, ops, null).items[0];
    const r = applyRemoteOps(base, [...ops].reverse(), null).items[0];
    expect({ n: f.name, c: f.checked }).toEqual({ n: r.name, c: r.checked });
  });
  it('Q5 receipt: two people edit DIFFERENT lines of one draft -> both edits survive (claimed OPEN)', () => {
    const demo = createDemoDatabase({ now: T(0), locale: 'ja' });
    const rid = demo.receipts.find((r) => r.status === 'draft_ready')!.id;
    const lines = demo.receipts.find((r) => r.id === rid)!.lines;
    let a: Database = JSON.parse(JSON.stringify(demo)), b: Database = JSON.parse(JSON.stringify(demo));
    a.outbox = []; b.outbox = [];
    a = updateReceiptLine(a, rid, lines[0].id, { pricePostDiscountMinor: 111 }, T(10));
    b = updateReceiptLine(b, rid, lines[1].id, { pricePostDiscountMinor: 222 }, T(11));
    [a, b] = exchange(a, b);
    const ra = a.receipts.find((r) => r.id === rid)!;
    expect([ra.lines[0].pricePostDiscountMinor, ra.lines[1].pricePostDiscountMinor]).toEqual([111, 222]);
  });
  it('Q6 join: joiner own data re-addressed, cursor reset, events handled', () => {
    const host = createEmptyDatabase({ now: T(0), locale: 'ja' });
    let me = createEmptyDatabase({ now: T(0), locale: 'ja' });
    me = addList(me, 'mine', T(5));
    me.syncCursor = '99';
    me.events = [{ eventId: 'e1', name: 'receipt_submitted', householdId: me.settings.householdId, pseudonymousId: 'p', timestamp: T(6), trigger: 'self', props: {} }];
    const joined = applyInvite(me, exportInvite(host, T(7), 'tok') as never, T(8));
    expect(joined.settings.householdId).toBe(host.settings.householdId);
    expect(joined.syncCursor).toBeNull();
    expect(joined.outbox.every((o) => o.householdId === host.settings.householdId)).toBe(true);
    expect(joined.lists.some((l) => l.name === 'mine')).toBe(true);
    // metric events: are they kept (pilot data) or discarded?
    expect(joined.events.length).toBe(1);
  });
  it('Q7 markRemoteReady re-uploads and a repeat is idempotent (same opIds)', () => {
    let { a } = twoDevices();
    const r1 = markRemoteReady(a).outbox.map((o) => o.opId);
    const r2 = markRemoteReady(a).outbox.map((o) => o.opId);
    expect(r1).toEqual(r2);
  });
  it('Q8 loadDatabase: newer version / junk / missing arrays do not crash', () => {
    expect(loadDatabase('{"version":2,"settings":{"householdId":"x"}}')).toEqual({ ok: false, reason: 'newer_version' });
    expect(loadDatabase('nope').ok).toBe(false);
    const r = loadDatabase(JSON.stringify({ version: 1, settings: { householdId: 'h', currency: 'USD' } }));
    expect(r.ok && r.db.settings.currency).toBe('JPY');
    // a v1 doc missing arrays (older build) must not crash later code
    expect(r.ok && Array.isArray((r.db as Database).lists)).toBe(true);
  });
});

describe('R2 receipt flow end-to-end (parse -> review -> confirm -> shrinkflation)', () => {
  it('Q9 two receipts 100g then 85g same price at same branch -> shrinkflation via real confirm path', () => {
    let db = createEmptyDatabase({ now: T(0), locale: 'ja' });
    db = addBranch(db, 'イオン', '渋谷店', T(1)).db;
    const branchId = db.branches[0].id;
    const run = (d: Database, hash: string, text: string, date: string, at: number) => {
      const s = submitReceipt(d, { imageHash: hash.padEnd(64, '0'), imageUri: null, source: 'camera', branchId, purchaseDate: date, totalMinor: null, warnings: [], now: T(at) });
      const rid = (s.result as { receiptId: string }).receiptId;
      let x = applyOcrText(s.db, rid, text, T(at + 1));
      x = markDraftReady(x, rid, T(at + 2));
      // user resolves every uncertain line by "create"
      for (const l of x.receipts.find((r) => r.id === rid)!.lines) if (l.uncertain) x = resolveReceiptLine(x, rid, l.id, 'create', null, T(at + 3));
      return confirmReceipt(x, rid, T(at), T(at + 4)).db;
    };
    db = run(db, 'a', '価格は税込\nポテトチップス 100g ¥158\n合計 ¥158', '2026-11-01', 10);
    db = run(db, 'b', '価格は税込\nポテトチップス 85g ¥158\n合計 ¥158', '2026-12-01', 30);
    const pl = db.observations[0].productLineId;
    expect(db.observations.every((o) => o.productLineId === pl)).toBe(true); // alias must link the 2nd receipt to the same product
    expect(findShrinkflation(db.observations, pl, branchId)).not.toBeNull();
  });
  it('Q10 confirming twice (double tap) does not double save', () => {
    const db = createDemoDatabase({ now: T(0), locale: 'ja' });
    const once = confirmReceipt(db, 'receipt_draft', T(1), T(2));
    const twice = confirmReceipt(once.db, 'receipt_draft', T(1), T(3));
    expect(twice.db.observations.length).toBe(once.db.observations.length);
  });
});

describe('R2 extra parser probes', () => {
  const p = (s: string) => parseJapaneseReceipt('価格は税込\n' + s);
  it('X1 ▲ marked discount is a discount', () => {
    const r = p('刺身 ¥500\n値引 ▲50');
    expect(r.lines).toHaveLength(1); expect(r.lines[0].discountMinor).toBe(50);
  });
  it('X2 trailing-minus 値引 50-', () => {
    const r = p('刺身 ¥500\n値引 50-');
    expect(r.lines).toHaveLength(1); expect(r.lines[0].discountMinor).toBe(50);
  });
  it('X3 円 suffix and comma ¥10,800円', () => {
    expect(p('米 5kg 10,800円').lines[0].pricePreDiscountMinor).toBe(10800);
  });
  it('X4 8-digit JAN with JAN label', () => {
    expect(p('JAN 49123456 ガム ¥100').lines[0]?.jan).toBe('49123456');
  });
  it('X5 gaito-zei receipt end to end: 外税 8% line becomes labelled estimate', () => {
    const r = parseJapaneseReceipt('スーパー\n2026/12/06\nパン 300 外税 8%\n合計 324');
    expect(r.lines[0]).toMatchObject({ taxBasis: 'excluded', taxRate: 0.08, taxEstimated: true, taxInclusiveMinor: 324 });
  });
  it('X5b 300外 / 300 外8% mark forms', () => {
    const r = parseJapaneseReceipt('スーパー\n2026/12/06\nパン 300外 8%\n合計 324');
    expect(r.lines[0]).toMatchObject({ taxBasis: 'excluded', taxRate: 0.08 });
  });
  it('X6 item name starting with 小計/合計 words is not eaten (e.g. 合計ポイント noise) - sanity', () => {
    expect(p('合計ポイント 5\n牛乳 ¥200').lines.map((l) => l.normalizedName)).toEqual(['牛乳']);
  });
  it('X7 percent discount on discounted item stacking stays >=0 and consistent', () => {
    const r = p('刺身 ¥500\n割引 20%\n値引 -50');
    expect(r.lines[0].pricePostDiscountMinor).toBe(350);
  });
  it('X8 quantity line where multiplied price differs (2個×単248, line price 400) leaves price alone and no item', () => {
    const r = p('牛乳 ¥400\n2個 × 単248');
    expect(r.lines).toHaveLength(1);
  });
  it('X9 date with time and 年月日 and year-2-digit 26/12/06', () => {
    expect(parseJapaneseReceipt('2026年12月6日(日) 10:23\n牛乳 ¥200').purchaseDate).toBe('2026-12-06');
    expect(parseJapaneseReceipt('26/12/06 10:23\n牛乳 ¥200').purchaseDate).toBe('2026-12-06');
  });
  it('X10 comma stripping does not corrupt non-price digit groups (JAN adjacent, 1,000ml)', () => {
    const r = p('4901234567894 牛乳 1,000ml ¥218');
    expect(r.lines[0]).toMatchObject({ jan: '4901234567894', sizeAmount: 1000, pricePreDiscountMinor: 218 });
  });
  it('X11 JPY parseMoney accepts "1,280" and full-width "１２８０"', async () => {
    const { parseMoney } = await import('@/domain/money');
    expect(parseMoney('1,280', 'JPY')).toBe(1280); expect(parseMoney('１２８０', 'JPY')).toBe(1280);
  });
});
void applyOps; void setReceiptMeta; void ({} as PriceObservation);
