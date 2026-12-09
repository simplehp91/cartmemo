import { taxInclusivePrice } from './tax';
import type { TaxBasis, UnitCode } from './types';
import { compareBasis, unitFamily, unitPrice, type CompareBasis } from './units';

export interface PackDraft {
  priceMinor: number | null;
  basis: TaxBasis;
  rate: number | null;
  sizeAmount: number | null;
  unit: UnitCode | null;
  packCount: number;
}

export type CompareResult =
  | {
      ok: true;
      basisLabel: CompareBasis;
      left: number;
      right: number;
      cheaper: 'left' | 'right' | 'tie';
      leftEstimated: boolean;
      rightEstimated: boolean;
    }
  | {
      ok: false;
      reason: 'invalid' | 'missing_size' | 'mismatched_unit' | 'unconverted_tax';
    };

/**
 * Shelf compare. Offline. Refuses different unit families and any price whose
 * tax basis was not printed or could not be converted with a printed rate.
 */
export function comparePacks(left: PackDraft, right: PackDraft): CompareResult {
  const leftTax = taxInclusivePrice({ priceMinor: left.priceMinor, basis: left.basis, rate: left.rate });
  const rightTax = taxInclusivePrice({ priceMinor: right.priceMinor, basis: right.basis, rate: right.rate });
  if (left.priceMinor == null || right.priceMinor == null) return { ok: false, reason: 'invalid' };
  if (![left.packCount, right.packCount].every((n) => Number.isInteger(n) && n >= 1)) return { ok: false, reason: 'invalid' };
  if (!leftTax.basisResolved || !rightTax.basisResolved || leftTax.taxInclusiveMinor == null || rightTax.taxInclusiveMinor == null) {
    return { ok: false, reason: 'unconverted_tax' };
  }
  if (left.sizeAmount == null || right.sizeAmount == null || left.unit == null || right.unit == null) {
    return { ok: false, reason: 'missing_size' };
  }
  if (!(left.sizeAmount > 0) || !(right.sizeAmount > 0)) return { ok: false, reason: 'missing_size' };
  if (unitFamily(left.unit) !== unitFamily(right.unit)) return { ok: false, reason: 'mismatched_unit' };

  const leftUnit = unitPrice(leftTax.taxInclusiveMinor, left.sizeAmount, left.packCount, left.unit);
  const rightUnit = unitPrice(rightTax.taxInclusiveMinor, right.sizeAmount, right.packCount, right.unit);
  if (leftUnit == null || rightUnit == null) return { ok: false, reason: 'invalid' };

  let cheaper: 'left' | 'right' | 'tie' = 'tie';
  if (Math.abs(leftUnit - rightUnit) >= 0.005) cheaper = leftUnit < rightUnit ? 'left' : 'right';
  return {
    ok: true,
    basisLabel: compareBasis(left.unit),
    left: leftUnit,
    right: rightUnit,
    cheaper,
    leftEstimated: leftTax.taxEstimated,
    rightEstimated: rightTax.taxEstimated,
  };
}
