// REVIEWER PROBES — not for commit. Each test asserts the CORRECT behaviour; a failure = a real bug.
import { describe, expect, it } from 'vitest';
import { parseJapaneseReceipt } from '@/domain/receiptParse';
import { findShrinkflation } from '@/domain/shrinkflation';
import { lastObservationPerBranch } from '@/domain/prices';
import { applyOps } from '@/domain/syncMerge';
import { comparePacks } from '@/domain/compare';
import { parseMoney } from '@/domain/money';
import { createPilotDatabase, createDemoDatabase, createEmptyDatabase } from '@/data/seed';
import { SupabaseSyncTransport } from '@/data/syncTransport';
import { addItem, addList, applyInvite, applyRemoteOps, exportInvite, setItemChecked, renameItem, submitReceipt, confirmReceipt, applyOcrText, markDraftReady, setReceiptMeta } from '@/data/mutations';
import type { ListItem, PriceObservation, SyncOp } from '@/domain/types';

const NOW = '2026-12-07T01:00:00.000Z';

describe('receipt parser probes', () => {
  it('P1 comma thousands price on an item line', () => {
    const p = parseJapaneseReceipt('価格は税込\n和牛切落し 1,280\n合計 ¥1,280');
    expect(p.lines[0]?.pricePreDiscountMinor).toBe(1280);
  });
  it('P2 comma in tax-group amount', () => {
    const p = parseJapaneseReceipt('(8%対象 ¥1,234 内消費税 ¥91)');
    expect(p.taxGroups[0]?.taxableMinor).toBe(1234);
  });
  it('P3 spaced 合 計 (very common print) is the total, not an item', () => {
    const p = parseJapaneseReceipt('価格は税込\n牛乳 ¥248\n合　計 ¥248');
    expect(p.lines.map((l) => l.normalizedName)).toEqual(['牛乳']);
    expect(p.totalMinor).toBe(248);
  });
  it('P4 phone number line before the date is not parsed as a date', () => {
    const p = parseJapaneseReceipt('イオン渋谷店\nTEL 0120-12-3456\n2026年12月6日\n牛乳 ¥248');
    expect(p.purchaseDate).toBe('2026-12-06');
  });
  it('P5 half-width katakana discount ﾈﾋﾞｷ is a discount, not an item', () => {
    const p = parseJapaneseReceipt('価格は税込\nポテトチップス 85g ¥158\nﾈﾋﾞｷ -20');
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0].discountMinor).toBe(20);
  });
  it('P6 quantity line "2個 × 単248" is not a separate item', () => {
    const p = parseJapaneseReceipt('価格は税込\n牛乳 ¥496\n 2個 × 単248');
    expect(p.lines).toHaveLength(1);
  });
  it('P7 percentage discount line 割引 20% is not silently dropped/turned into an item', () => {
    const p = parseJapaneseReceipt('価格は税込\n刺身 ¥500\n割引 20%\n合計 ¥400');
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0].pricePostDiscountMinor).toBe(400);
  });
  it('P8 discount larger than price never yields a negative paid price', () => {
    const p = parseJapaneseReceipt('価格は税込\nパン ¥100\n値引 -150');
    expect(p.lines[0].pricePostDiscountMinor ?? 0).toBeGreaterThanOrEqual(0);
  });
  it('P9 JAN on its own line attaches to the following item', () => {
    const p = parseJapaneseReceipt('価格は税込\n4901234567894\n牛乳 1000ml ¥218');
    expect(p.lines[0]?.jan).toBe('4901234567894');
  });
  it('P10 invalid JAN check digit is rejected', () => {
    const p = parseJapaneseReceipt('価格は税込\n4901234567890 牛乳 ¥218');
    expect(p.lines[0]?.jan).toBeNull();
  });
  it('P11 "18%" is not read as 8%', () => {
    const p = parseJapaneseReceipt('価格は税込\nワイン 18% 750ml ¥980');
    expect(p.lines[0]?.taxRate).not.toBe(0.08);
  });
  it('P12 a tax group with no printed basis is not assumed tax-included', () => {
    const p = parseJapaneseReceipt('(8%対象 ¥500)');
    expect(p.taxGroups[0]?.basis).not.toBe('included');
  });
  it('P13 price followed by a tax mark letter (¥248軽 / 248外) is still read', () => {
    const p = parseJapaneseReceipt('価格は税込\n牛乳 ¥248軽');
    expect(p.lines[0]?.pricePreDiscountMinor).toBe(248);
  });
  it('P14 impossible date is rejected', () => {
    const p = parseJapaneseReceipt('2026/13/45\n価格は税込\n牛乳 ¥248');
    expect(p.purchaseDate).toBeNull();
  });
  it('P15 the shipped SAMPLE receipt is internally consistent (lines - coupon = total)', async () => {
    const { SAMPLE_RECEIPT_TEXT } = await import('@/ocr/engine');
    const p = parseJapaneseReceipt(SAMPLE_RECEIPT_TEXT);
    const sum = p.lines.reduce((s, l) => s + (l.pricePostDiscountMinor ?? 0), 0) - p.cartDiscountMinor;
    expect(sum).toBe(p.totalMinor);
  });
});

function obs(p: Partial<PriceObservation> & Pick<PriceObservation, 'id'>): PriceObservation {
  return {
    productLineId: 'chips', branchId: 'aeon', updatedAt: NOW, deletedAt: null, receiptId: null, receiptLineId: null,
    observedOn: '2026-11-01', recordedAt: NOW, currency: 'JPY', pricePreDiscountMinor: 158, discountMinor: 0,
    pricePostDiscountMinor: 158, taxBasis: 'included', taxRate: 0.1, taxInclusiveMinor: 158, taxEstimated: false,
    packCount: 1, sizeAmount: 100, sizeUnit: 'g', sizeVerified: true, isPromo: false, comparable: true, ...p,
  };
}

describe('shrinkflation spec cases (only case 1 alerts)', () => {
  const prev = obs({ id: 'prev' });
  it('S1 shrunk, same line, same branch, regular price not lower -> alert', () => {
    expect(findShrinkflation([prev, obs({ id: 'n', observedOn: '2026-12-01', sizeAmount: 85 })], 'chips', 'aeon')).not.toBeNull();
  });
  it('S2 different product line -> no alert', () => {
    expect(findShrinkflation([prev, obs({ id: 'n', productLineId: 'other', observedOn: '2026-12-01', sizeAmount: 85 })], 'chips', 'aeon')).toBeNull();
  });
  it('S3 promo price -> no alert', () => {
    expect(findShrinkflation([prev, obs({ id: 'n', observedOn: '2026-12-01', sizeAmount: 85, isPromo: true })], 'chips', 'aeon')).toBeNull();
  });
  it('S4 missing size -> no alert', () => {
    expect(findShrinkflation([prev, obs({ id: 'n', observedOn: '2026-12-01', sizeAmount: null, sizeUnit: null, sizeVerified: false })], 'chips', 'aeon')).toBeNull();
  });
  it('S5 unit family changed (100g -> 85ml) must not alert', () => {
    expect(findShrinkflation([prev, obs({ id: 'n', observedOn: '2026-12-01', sizeAmount: 85, sizeUnit: 'ml' })], 'chips', 'aeon')).toBeNull();
  });
  it('S6 different branch history must not alert', () => {
    expect(findShrinkflation([prev, obs({ id: 'n', branchId: 'seiyu', observedOn: '2026-12-01', sizeAmount: 85 })], 'chips', 'seiyu')).toBeNull();
  });
  it('S7 newest regular price is an estimate (税抜 converted) -> no alert', () => {
    expect(findShrinkflation([prev, obs({ id: 'n', observedOn: '2026-12-01', sizeAmount: 85, taxEstimated: true })], 'chips', 'aeon')).toBeNull();
  });
  it('S8 newest price lower -> no alert', () => {
    expect(findShrinkflation([prev, obs({ id: 'n', observedOn: '2026-12-01', sizeAmount: 85, taxInclusiveMinor: 140 })], 'chips', 'aeon')).toBeNull();
  });
});

describe('price book probes', () => {
  it('B1 two branches keep their own last price', () => {
    const rows = lastObservationPerBranch([obs({ id: 'a', branchId: 'aeon', pricePostDiscountMinor: 248 }), obs({ id: 's', branchId: 'seiyu', pricePostDiscountMinor: 218 })], 'chips');
    expect(rows.map((r) => r.id).sort()).toEqual(['a', 's']);
  });
  it('B2 a malformed observedOn (free-text date from review screen) does not become "latest"', () => {
    const rows = lastObservationPerBranch([obs({ id: 'good', observedOn: '2026-12-06' }), obs({ id: 'junk', observedOn: '12/1' })], 'chips');
    expect(rows[0].id).toBe('good');
  });
  it('B3 mixed currencies are not mixed into one per-branch price', () => {
    const rows = lastObservationPerBranch([obs({ id: 'jpy', observedOn: '2026-12-01' }), obs({ id: 'usd', observedOn: '2026-12-02', currency: 'USD', pricePostDiscountMinor: 158 })], 'chips');
    expect(rows[0].currency).toBe('JPY');
  });
});

describe('shelf compare / money probes', () => {
  it('C1 JPY "12.5" is not read as ¥125', () => {
    expect(parseMoney('12.5', 'JPY')).not.toBe(125);
  });
  it('C2 fractional pack count is refused', () => {
    const r = comparePacks({ priceMinor: 100, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1.5 }, { priceMinor: 100, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 });
    expect(r.ok).toBe(false);
  });
  it('C3 mismatched units refused; unknown tax refused', () => {
    expect(comparePacks({ priceMinor: 100, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 }, { priceMinor: 100, basis: 'included', rate: null, sizeAmount: 100, unit: 'ml', packCount: 1 })).toMatchObject({ ok: false, reason: 'mismatched_unit' });
    expect(comparePacks({ priceMinor: 100, basis: 'unknown', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 }, { priceMinor: 100, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 })).toMatchObject({ ok: false, reason: 'unconverted_tax' });
  });
});

function itemOp(id: string, updatedAt: string, payload: Partial<ListItem>, kind: SyncOp['kind'] = 'upsert', opId = `${id}:${updatedAt}`): SyncOp {
  return { opId, householdId: 'h', deviceId: 'd', entity: 'item', entityId: id, updatedAt, kind, payload: { id, updatedAt, deletedAt: null, ...payload } as Record<string, unknown> };
}

describe('sync probes', () => {
  it('Y1 concurrent tick (A) and rename (B) on the same item: neither edit is lost', () => {
    const base = { id: 'i', listId: 'l', productLineId: null, name: '牛乳', sizeLabel: '', categoryId: 'dairy', checked: false, checkedAt: null, createdAt: NOW } as ListItem;
    const merged = applyOps([{ ...base, updatedAt: NOW, deletedAt: null }], [
      { ...itemOp('i', '2026-12-07T01:00:01.000Z', { ...base, checked: true }), fields: ['checked'] },
      { ...itemOp('i', '2026-12-07T01:00:02.000Z', { ...base, name: '低脂肪乳' }), fields: ['name'] },
    ], 'item');
    expect(merged[0]).toMatchObject({ checked: true, name: '低脂肪乳' });
  });
  it('Y2 delete is not resurrected by a later upsert from another device', () => {
    const merged = applyOps<ListItem>([], [
      itemOp('i', '2026-12-07T01:00:01.000Z', { name: 'x' }, 'delete'),
      itemOp('i', '2026-12-07T01:00:05.000Z', { name: 'x' }),
    ], 'item');
    expect(merged[0].deletedAt).not.toBeNull();
  });
  it('Y3 offline device ops with OLDER timestamps are still pulled by a peer (server-assigned seq cursor)', async () => {
    // A fake PostgREST: sync_ops with a server `seq`, filtered by household_id and `seq=gt.N`.
    const server: Array<Record<string, unknown>> = [];
    const fakeFetch = async (input: string, init?: RequestInit): Promise<Response> => {
      const url = new URL(input);
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      if (url.pathname === '/auth/v1/signup') return json({ access_token: 't', user: { id: 'u' } });
      if (url.pathname === '/rest/v1/sync_ops' && init?.method === 'POST') {
        for (const row of JSON.parse(String(init.body)) as Array<Record<string, unknown>>) {
          if (!server.some((r) => r.op_id === row.op_id)) server.push({ ...row, seq: server.length + 1 });
        }
        return json([], 201);
      }
      if (url.pathname === '/rest/v1/sync_ops') {
        const since = Number((url.searchParams.get('seq') ?? 'gt.0').slice(3));
        const rows = server.filter((r) => Number(r.seq) > since).sort((x, y) => Number(x.seq) - Number(y.seq));
        return json(rows);
      }
      return json({}, 404);
    };
    const transport = () => new SupabaseSyncTransport('https://x.test', 'anon', fakeFetch as never);
    const a = transport();
    const b = transport();
    // Device B is online, makes an edit at 10:20 and pulls.
    await b.push([itemOp('b1', '2026-12-07T10:20:00.000Z', { name: 'B item' })]);
    let cursorB = (await b.pull(null, 'h')).cursor;
    // Device A was offline since 10:00, added an item at 10:00, reconnects at 10:30 and pushes.
    await a.push([itemOp('a1', '2026-12-07T10:00:00.000Z', { name: 'A offline item' })]);
    const got = await b.pull(cursorB, 'h');
    cursorB = got.cursor;
    // (overlap window, see below) b1 may be repeated here; a1 must be delivered.
    expect(got.ops.map((o) => o.entityId)).toContain('a1');
    // Round-2 N-1: pulls now re-read an overlap window (last 200 seqs) so a late-committing lower seq is not missed.
    // A re-pull therefore repeats recent ops; they are deduped by opId when applied. Only ops that are NOT new may repeat.
    const again = (await b.pull(cursorB, 'h')).ops.map((o) => o.entityId);
    expect(again.every((id) => id === 'a1' || id === 'b1')).toBe(true);
    expect((await b.pull(cursorB, 'h')).cursor).toBe(cursorB);
  });
  it('Y4 remote timestamps in Postgres format (+00:00, trimmed ms) order correctly against local Z timestamps', () => {
    const local = { id: 'i', updatedAt: '2026-12-07T01:00:00.120Z', deletedAt: null, name: 'local-older' } as unknown as ListItem;
    const merged = applyOps([local], [itemOp('i', '2026-12-07T01:00:00.12+00:00', { name: 'remote-same-instant' })], 'item');
    // same instant; but a strictly newer remote must win:
    const merged2 = applyOps([local], [itemOp('i', '2026-12-07T01:00:00.5+00:00', { name: 'remote-newer' })], 'item');
    expect((merged2[0] as unknown as { name: string }).name).toBe('remote-newer');
    void merged;
  });
});

describe('invite / persistence probes', () => {
  it('I1 joiner cursor is reset for the new household (else earlier ops are never pulled)', () => {
    const a = createEmptyDatabase({ now: NOW, locale: 'ja' });
    const b = { ...createEmptyDatabase({ now: NOW, locale: 'ja' }), syncCursor: '2026-12-08T00:00:00.000Z' };
    const joined = applyInvite(b, exportInvite(a));
    expect(joined.settings.householdId).toBe(a.settings.householdId);
    expect(joined.syncCursor).toBeNull();
  });
  it('I2 joiner pre-join outbox is not left with the old household id', () => {
    const a = createEmptyDatabase({ now: NOW, locale: 'ja' });
    let b = createEmptyDatabase({ now: NOW, locale: 'ja' });
    b = addList(b, 'B list');
    const joined = applyInvite(b, exportInvite(a));
    expect(joined.outbox.every((op) => op.householdId === a.settings.householdId)).toBe(true);
  });
  it('I3 invite payload does not carry receipts raw text / metric events of the inviter', () => {
    const a = createDemoDatabase({ now: NOW, locale: 'ja' });
    const inv = exportInvite(a, NOW, 'tok');
    expect(Object.keys(inv).sort()).toEqual(['exportedAt', 'householdId', 'householdName', 'kind', 'token', 'version']);
    expect(JSON.stringify(inv)).not.toContain('rawText');
  });
  it('I4 fresh install does not inject sample price history/receipts into the real household', () => {
    const db = createPilotDatabase({ now: NOW, locale: 'ja' });
    expect(db.observations.length + db.receipts.length).toBe(0);
  });
  it('R1 same receipt image confirmed on two devices does not double the price history', () => {
    const db = createDemoDatabase({ now: NOW, locale: 'ja' });
    const r1 = confirmReceipt(db, 'receipt_draft', NOW, '2026-12-07T01:01:00.000Z');
    const r2 = confirmReceipt(db, 'receipt_draft', NOW, '2026-12-07T01:02:00.000Z'); // device 2, same synced draft
    const merged = applyRemoteOps(r1.db, r2.db.outbox, null);
    expect(merged.observations.filter((o) => o.receiptId === 'receipt_draft')).toHaveLength(1);
  });
  it('R2 renaming one list item does not rename the shared product line used by other items/history', () => {
    let db = createEmptyDatabase({ now: NOW, locale: 'ja' });
    db = addList(db, 'L');
    const listId = db.lists[0].id;
    db = addItem(db, listId, '牛乳');
    db = addItem(db, listId, '牛乳');
    const [i1] = db.items;
    db = renameItem(db, i1.id, '豆乳');
    const pl = db.productLines.find((p) => p.id === i1.productLineId)!;
    expect(pl.name).toBe('牛乳');
  });
  it('R3 a path-based hash fallback never creates a receipt (the same photo would not dedupe)', () => {
    const db = createDemoDatabase({ now: NOW, locale: 'ja' });
    const base = { imageUri: null, source: 'library' as const, branchId: null, purchaseDate: null, totalMinor: null, warnings: [] };
    const a = submitReceipt(db, { ...base, imageHash: 'uri:file:///cache/ImagePicker/AAA.jpg' });
    expect(a.result.kind).toBe('unverified');
    expect(a.db.receipts).toHaveLength(db.receipts.length);
    const real = submitReceipt(db, { ...base, imageHash: 'b'.repeat(64) });
    expect(real.result.kind).toBe('created');
    expect(submitReceipt(real.db, { ...base, imageHash: 'b'.repeat(64) }).result.kind).toBe('duplicate');
  });
  it('R4 changing branch on a CONFIRMED receipt is rejected (observations would keep the old branch)', () => {
    const db = createDemoDatabase({ now: NOW, locale: 'ja' });
    const c = confirmReceipt(db, 'receipt_draft', NOW, '2026-12-07T01:01:00.000Z').db;
    const other = c.branches.find((b) => b.id !== 'branch_aeon')!.id;
    const moved = setReceiptMeta(c, 'receipt_draft', { branchId: other });
    expect(moved.receipts.find((r) => r.id === 'receipt_draft')!.branchId).toBe('branch_aeon');
  });
  void setItemChecked; void applyOcrText; void markDraftReady;
});
