import { describe, expect, it } from 'vitest';
import { METRIC } from '@/domain/types';
import { confirmReceipt, submitReceipt } from '@/data/mutations';
import { createDemoDatabase } from '@/data/seed';

const PHOTO = 'a'.repeat(64);

describe('receipt submission', () => {
  it('keeps a second copy of the same image from creating another receipt or event', () => {
    const db = createDemoDatabase({ now: '2026-12-07T01:00:00.000Z', locale: 'ja' });
    const input = {
      imageHash: PHOTO,
      imageUri: 'file://receipt.jpg',
      source: 'camera' as const,
      branchId: 'branch_aeon',
      purchaseDate: '2026-12-07',
      totalMinor: 684,
      warnings: [],
    };
    const created = submitReceipt(db, input);
    expect(created.result.kind).toBe('created');
    const again = submitReceipt(created.db, input);
    expect(again.result).toEqual({ kind: 'duplicate', receiptId: (created.result as { receiptId: string }).receiptId });
    expect(again.db.receipts.filter((receipt) => receipt.imageHash === PHOTO)).toHaveLength(1);
    expect(again.db.events.filter((event) => event.name === METRIC.receiptSubmitted)).toHaveLength(1);
  });

  it('saves a confident line and leaves an uncertain line out of comparison', () => {
    const db = createDemoDatabase({ now: '2026-12-07T01:00:00.000Z', locale: 'ja' });
    const result = confirmReceipt(db, 'receipt_draft', '2026-12-07T01:00:00.000Z', '2026-12-07T01:01:00.000Z');
    expect(result.error).toBeNull();
    expect(result.saved).toBe(1);
    const saved = result.db.observations.filter((row) => row.receiptId === 'receipt_draft');
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ productLineId: 'pl_milk', comparable: true, branchId: 'branch_aeon' });
    const draft = result.db.receipts.find((receipt) => receipt.id === 'receipt_draft');
    expect(draft?.lines.some((line) => line.uncertain && line.include === false)).toBe(true);
  });
});
