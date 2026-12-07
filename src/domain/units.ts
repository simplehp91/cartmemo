import type { UnitCode } from './types';

export type CompareBasis = '100g' | '100ml' | 'pc';

export function unitFamily(unit: UnitCode): 'mass' | 'volume' | 'count' {
  if (unit === 'g') return 'mass';
  if (unit === 'ml') return 'volume';
  return 'count';
}

export function compareBasis(unit: UnitCode): CompareBasis {
  if (unit === 'g') return '100g';
  if (unit === 'ml') return '100ml';
  return 'pc';
}

export function totalBaseAmount(sizeAmount: number, packCount: number): number {
  return sizeAmount * (packCount > 0 ? packCount : 1);
}

/**
 * Price per 100g, per 100ml, or per piece.
 * `priceMinor` is tax-inclusive minor units. Size is already in g, ml, or pieces.
 */
export function unitPrice(
  priceMinor: number,
  sizeAmount: number,
  packCount: number,
  unit: UnitCode,
): number | null {
  const total = totalBaseAmount(sizeAmount, packCount);
  if (!(total > 0) || !(priceMinor >= 0)) return null;
  if (unit === 'pc') return priceMinor / total;
  return (priceMinor / total) * 100;
}

export function formatPackSize(
  sizeAmount: number | null,
  unit: UnitCode | null,
  packCount: number,
  pieceWord: string,
): string | null {
  if (sizeAmount == null || unit == null) return null;
  const amount = Number.isInteger(sizeAmount) ? String(sizeAmount) : String(Math.round(sizeAmount * 1000) / 1000);
  const unitLabel = unit === 'pc' ? pieceWord : unit;
  const base = `${amount}${unitLabel}`;
  return packCount > 1 ? `${base}×${packCount}` : base;
}
