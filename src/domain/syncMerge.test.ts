import { describe, expect, it } from 'vitest';
import { findActiveReceiptByHash } from './capture';
import { lastObservationPerBranch } from './prices';
import { applyOps } from './syncMerge';
import type { ListItem, PriceObservation, SyncOp } from './types';

function item(partial: Partial<ListItem> & Pick<ListItem, 'id' | 'name' | 'updatedAt'>): ListItem {
  return {
    listId: 'list',
    productLineId: null,
    sizeLabel: '',
    categoryId: 'other',
    checked: false,
    checkedAt: null,
    createdAt: partial.updatedAt,
    deletedAt: null,
    ...partial,
  };
}

function op(partial: Partial<SyncOp> & Pick<SyncOp, 'opId' | 'entityId' | 'updatedAt' | 'kind'>): SyncOp {
  return {
    householdId: 'house',
    deviceId: partial.deviceId ?? 'device',
    entity: 'item',
    payload: {},
    ...partial,
  };
}

describe('sync merge', () => {
  it('keeps both offline adds and applies the same op once', () => {
    const milk = item({ id: 'milk', name: '牛乳', updatedAt: '2026-12-07T01:00:00.000Z' });
    const eggs = item({ id: 'eggs', name: '卵', updatedAt: '2026-12-07T01:05:00.000Z' });
    const ops = [
      op({ opId: 'a', entityId: 'milk', updatedAt: milk.updatedAt, kind: 'upsert', deviceId: 'phone', payload: milk as unknown as Record<string, unknown> }),
      op({ opId: 'a', entityId: 'milk', updatedAt: milk.updatedAt, kind: 'upsert', deviceId: 'phone', payload: milk as unknown as Record<string, unknown> }),
      op({ opId: 'b', entityId: 'eggs', updatedAt: eggs.updatedAt, kind: 'upsert', deviceId: 'tablet', payload: eggs as unknown as Record<string, unknown> }),
    ];
    const merged = applyOps<ListItem>([], ops, 'item');
    expect(merged.map((row) => row.name).sort()).toEqual(['卵', '牛乳']);
  });

  it('does not resurrect a deleted item', () => {
    const existing = item({ id: 'milk', name: '牛乳', updatedAt: '2026-12-07T02:00:00.000Z', deletedAt: '2026-12-07T02:00:00.000Z' });
    const staleEdit = item({ id: 'milk', name: '牛乳 1L', updatedAt: '2026-12-07T03:00:00.000Z' });
    const merged = applyOps(
      [existing],
      [op({ opId: 'edit', entityId: 'milk', updatedAt: staleEdit.updatedAt, kind: 'upsert', payload: staleEdit as unknown as Record<string, unknown> })],
      'item',
    );
    expect(merged[0].deletedAt).toBe('2026-12-07T02:00:00.000Z');
    expect(merged[0].name).toBe('牛乳');

    const restored = applyOps(merged, [
      op({
        opId: 'undo',
        entityId: 'milk',
        updatedAt: '2026-12-07T04:00:00.000Z',
        kind: 'restore',
        payload: item({ id: 'milk', name: '牛乳', updatedAt: '2026-12-07T04:00:00.000Z' }) as unknown as Record<string, unknown>,
      }),
    ], 'item');
    expect(restored[0].deletedAt).toBeNull();
  });
});

describe('price memory per branch', () => {
  it('keeps the latest price at each branch', () => {
    const rows = [
      { id: '1', productLineId: 'milk', branchId: 'aeon', currency: 'JPY', observedOn: '2026-12-01', recordedAt: '2026-12-01T00:00:00.000Z', pricePostDiscountMinor: 248, deletedAt: null },
      { id: '2', productLineId: 'milk', branchId: 'aeon', currency: 'JPY', observedOn: '2026-12-06', recordedAt: '2026-12-06T00:00:00.000Z', pricePostDiscountMinor: 258, deletedAt: null },
      { id: '3', productLineId: 'milk', branchId: 'seiyu', currency: 'JPY', observedOn: '2026-12-03', recordedAt: '2026-12-03T00:00:00.000Z', pricePostDiscountMinor: 218, deletedAt: null },
    ] as PriceObservation[];
    const latest = lastObservationPerBranch(rows, 'milk');
    expect(latest.map((row) => [row.branchId, row.pricePostDiscountMinor])).toEqual([
      ['aeon', 258],
      ['seiyu', 218],
    ]);
  });

  it('treats the same image hash as one receipt', () => {
    const receipts = [{ id: 'r1', imageHash: 'abc', deletedAt: null }];
    expect(findActiveReceiptByHash(receipts, 'abc')?.id).toBe('r1');
    expect(findActiveReceiptByHash(receipts, 'other')).toBeNull();
  });
});
