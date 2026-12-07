import type { TaxBasis, TaxGroup } from './types';

export interface TaxComputation {
  taxInclusiveMinor: number | null;
  taxEstimated: boolean;
  /** Printed tax-included price, or a pre-tax price converted with a rate printed on the receipt. */
  basisResolved: boolean;
}

/**
 * Japanese receipts print 税込/内税 (included) or 税抜/外税 (excluded).
 * The rate comes only from a mark or tax group on that receipt.
 * Unknown basis stays unresolved so the line is kept but not compared.
 */
export function taxInclusivePrice(input: {
  priceMinor: number | null;
  basis: TaxBasis;
  rate: number | null;
}): TaxComputation {
  if (input.priceMinor == null) {
    return { taxInclusiveMinor: null, taxEstimated: false, basisResolved: false };
  }
  if (input.basis === 'included') {
    return { taxInclusiveMinor: input.priceMinor, taxEstimated: false, basisResolved: true };
  }
  if (input.basis === 'excluded' && input.rate != null && input.rate >= 0) {
    return {
      taxInclusiveMinor: Math.round(input.priceMinor * (1 + input.rate)),
      taxEstimated: true,
      basisResolved: true,
    };
  }
  return { taxInclusiveMinor: null, taxEstimated: false, basisResolved: false };
}

export interface TaxReconciliation {
  rate: number;
  lineSumMinor: number;
  groupTaxableMinor: number | null;
  /** Difference between summed lines and the printed group total. Not allocated back onto lines. */
  deltaMinor: number | null;
}

/** Compare line sums with printed tax-group totals. Per-line rounding is reported, not rewritten. */
export function reconcileTaxGroups(
  lines: { taxRate: number | null; pricePostDiscountMinor: number | null }[],
  groups: TaxGroup[],
): TaxReconciliation[] {
  return groups.map((group) => {
    const lineSumMinor = lines.reduce((sum, line) => {
      if (line.taxRate !== group.rate || line.pricePostDiscountMinor == null) return sum;
      return sum + line.pricePostDiscountMinor;
    }, 0);
    const deltaMinor = group.taxableMinor == null ? null : lineSumMinor - group.taxableMinor;
    return {
      rate: group.rate,
      lineSumMinor,
      groupTaxableMinor: group.taxableMinor,
      deltaMinor,
    };
  });
}
