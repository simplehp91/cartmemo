import { describe, expect, it } from 'vitest';
import { findShrinkflation, shouldShowShrinkflationCard, type ShrinkflationInput } from './shrinkflation';
import type { PriceObservation } from './types';

const shrunk: ShrinkflationInput = {
  sameProductLine: true,
  sameBranch: true,
  previousSizeVerified: true,
  nextSizeVerified: true,
  previousSizeAmount: 100,
  nextSizeAmount: 85,
  previousRegularTaxIncluded: 158,
  nextRegularTaxIncluded: 158,
  nextIsPromo: false,
};

describe('shrinkflation card', () => {
  it('shows when the same line shrunk at the same branch and the regular price did not fall', () => {
    expect(shouldShowShrinkflationCard(shrunk)).toBe(true);
    expect(shouldShowShrinkflationCard({ ...shrunk, sameBranch: false })).toBe(false);
    expect(shouldShowShrinkflationCard({ ...shrunk, nextRegularTaxIncluded: 140 })).toBe(false);
  });

  it('hides for a different product line', () => {
    expect(shouldShowShrinkflationCard({ ...shrunk, sameProductLine: false })).toBe(false);
  });

  it('hides when the new price is a promo', () => {
    expect(
      shouldShowShrinkflationCard({
        ...shrunk,
        nextIsPromo: true,
        nextRegularTaxIncluded: null,
      }),
    ).toBe(false);
  });

  it('hides when size is missing', () => {
    expect(
      shouldShowShrinkflationCard({
        ...shrunk,
        nextSizeVerified: false,
        nextSizeAmount: null,
      }),
    ).toBe(false);
    expect(
      shouldShowShrinkflationCard({
        ...shrunk,
        previousSizeVerified: false,
        previousSizeAmount: null,
      }),
    ).toBe(false);
  });
});

function obs(partial: Partial<PriceObservation> & Pick<PriceObservation, 'id' | 'productLineId' | 'branchId'>): PriceObservation {
  return {
    updatedAt: partial.observedOn ?? '2026-12-01',
    deletedAt: null,
    receiptId: null,
    receiptLineId: null,
    observedOn: '2026-12-01',
    recordedAt: '2026-12-01T00:00:00.000Z',
    currency: 'JPY',
    pricePreDiscountMinor: 158,
    discountMinor: 0,
    pricePostDiscountMinor: 158,
    taxBasis: 'included',
    taxRate: 0.1,
    taxInclusiveMinor: 158,
    taxEstimated: false,
    packCount: 1,
    sizeAmount: 100,
    sizeUnit: 'g',
    sizeVerified: true,
    isPromo: false,
    comparable: true,
    ...partial,
  };
}

describe('findShrinkflation', () => {
  it('flags only the confirmed line at that branch', () => {
    const history = [
      obs({ id: 'old', productLineId: 'chips', branchId: 'aeon', observedOn: '2026-11-01', sizeAmount: 100, recordedAt: '2026-11-01T00:00:00.000Z' }),
      obs({ id: 'next', productLineId: 'chips', branchId: 'aeon', observedOn: '2026-12-01', sizeAmount: 85, recordedAt: '2026-12-01T00:00:00.000Z' }),
      obs({ id: 'other', productLineId: 'milk', branchId: 'aeon', observedOn: '2026-12-02', sizeAmount: 900, sizeUnit: 'ml' }),
    ];
    expect(findShrinkflation(history, 'chips', 'aeon')?.current.id).toBe('next');
    expect(findShrinkflation(history, 'milk', 'aeon')).toBeNull();
    expect(findShrinkflation(history, 'chips', 'seiyu')).toBeNull();
  });

  it('ignores a promo repurchase and a missing size', () => {
    const promo = [
      obs({ id: 'old', productLineId: 'chips', branchId: 'aeon', observedOn: '2026-11-01', sizeAmount: 100 }),
      obs({ id: 'sale', productLineId: 'chips', branchId: 'aeon', observedOn: '2026-12-01', sizeAmount: 85, isPromo: true, pricePostDiscountMinor: 150, taxInclusiveMinor: 150 }),
    ];
    expect(findShrinkflation(promo, 'chips', 'aeon')).toBeNull();

    const missing = [
      obs({ id: 'old', productLineId: 'chips', branchId: 'aeon', observedOn: '2026-11-01', sizeAmount: 100 }),
      obs({ id: 'bare', productLineId: 'chips', branchId: 'aeon', observedOn: '2026-12-01', sizeAmount: null, sizeVerified: false, sizeUnit: null }),
    ];
    expect(findShrinkflation(missing, 'chips', 'aeon')).toBeNull();
  });
});
