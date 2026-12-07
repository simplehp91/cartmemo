import { taxInclusivePrice } from './tax';
import type { ReceiptLine } from './types';

export function isAutoComparable(line: Pick<
  ReceiptLine,
  'uncertain' | 'confirmation' | 'sizeVerified' | 'sizeAmount' | 'taxBasis' | 'taxInclusiveMinor'
>): boolean {
  if (line.uncertain || line.confirmation === 'skipped') return false;
  if (!line.sizeVerified || line.sizeAmount == null) return false;
  if (line.taxBasis === 'unknown' || line.taxInclusiveMinor == null) return false;
  return true;
}

export function recomputeLine<T extends ReceiptLine>(line: T): T {
  const paid = line.pricePostDiscountMinor ?? line.pricePreDiscountMinor;
  const tax = taxInclusivePrice({ priceMinor: paid, basis: line.taxBasis, rate: line.taxRate });
  const next = {
    ...line,
    pricePostDiscountMinor: paid,
    taxInclusiveMinor: tax.taxInclusiveMinor,
    taxEstimated: tax.taxEstimated,
  };
  return { ...next, comparable: isAutoComparable(next) };
}

export function priorityLines(lines: ReceiptLine[], limit: number): { shown: ReceiptLine[]; hiddenCount: number } {
  const rank = { jan: 0, alias: 1, fuzzy: 2, none: 3 } as const;
  const sorted = [...lines].sort((a, b) => {
    if (a.uncertain !== b.uncertain) return a.uncertain ? 1 : -1;
    return rank[a.matchQuality] - rank[b.matchQuality];
  });
  return { shown: sorted.slice(0, limit), hiddenCount: Math.max(0, sorted.length - limit) };
}

export function matchLine(line: ReceiptLine, productLineId: string): ReceiptLine {
  return recomputeLine({
    ...line,
    productLineId,
    uncertain: false,
    include: true,
    confirmation: 'matched',
    matchQuality: line.matchQuality === 'none' ? 'fuzzy' : line.matchQuality,
  });
}

export function createLineItem(line: ReceiptLine, productLineId: string): ReceiptLine {
  return recomputeLine({
    ...line,
    productLineId,
    suggestionProductLineId: null,
    uncertain: false,
    include: true,
    confirmation: 'created',
    matchQuality: 'none',
  });
}

export function skipLine(line: ReceiptLine): ReceiptLine {
  return recomputeLine({
    ...line,
    include: false,
    uncertain: true,
    confirmation: 'skipped',
    comparable: false,
  });
}

export function blankReceiptLine(id: string, partial: Partial<ReceiptLine> & Pick<ReceiptLine, 'rawName'>): ReceiptLine {
  return recomputeLine({
    id,
    rawName: partial.rawName,
    normalizedName: partial.normalizedName ?? '',
    jan: partial.jan ?? null,
    productLineId: partial.productLineId ?? null,
    suggestionProductLineId: partial.suggestionProductLineId ?? null,
    packCount: partial.packCount ?? 1,
    sizeAmount: partial.sizeAmount ?? null,
    sizeUnit: partial.sizeUnit ?? null,
    sizeVerified: partial.sizeVerified ?? false,
    pricePreDiscountMinor: partial.pricePreDiscountMinor ?? null,
    discountMinor: partial.discountMinor ?? null,
    pricePostDiscountMinor: partial.pricePostDiscountMinor ?? partial.pricePreDiscountMinor ?? null,
    taxBasis: partial.taxBasis ?? 'unknown',
    taxRate: partial.taxRate ?? null,
    taxInclusiveMinor: null,
    taxEstimated: false,
    comparable: false,
    isPromo: partial.isPromo ?? false,
    matchQuality: partial.matchQuality ?? 'none',
    confirmation: partial.confirmation ?? 'unreviewed',
    include: partial.include ?? false,
    uncertain: partial.uncertain ?? true,
  });
}
