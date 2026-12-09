import type { PriceObservation } from './types';
import { PILOT_CURRENCY } from './money';
import { totalBaseAmount } from './units';

/**
 * Card rule, all required:
 * same confirmed product line, same branch, both sizes verified,
 * the new pack is smaller, and the regular tax-inclusive price is not lower.
 * Promo prices and estimated tax conversions are not "regular".
 */
export interface ShrinkflationInput {
  sameProductLine: boolean;
  sameBranch: boolean;
  previousSizeVerified: boolean;
  nextSizeVerified: boolean;
  previousSizeAmount: number | null;
  nextSizeAmount: number | null;
  previousRegularTaxIncluded: number | null;
  nextRegularTaxIncluded: number | null;
  nextIsPromo: boolean;
}

export function shouldShowShrinkflationCard(input: ShrinkflationInput): boolean {
  if (!input.sameProductLine || !input.sameBranch) return false;
  if (!input.previousSizeVerified || !input.nextSizeVerified) return false;
  if (input.previousSizeAmount == null || input.nextSizeAmount == null) return false;
  if (!(input.nextSizeAmount < input.previousSizeAmount)) return false;
  if (input.nextIsPromo) return false;
  if (input.previousRegularTaxIncluded == null || input.nextRegularTaxIncluded == null) return false;
  if (input.nextRegularTaxIncluded < input.previousRegularTaxIncluded) return false;
  return true;
}

function regularTax(obs: PriceObservation): number | null {
  if (obs.deletedAt || obs.isPromo || obs.taxEstimated) return null;
  if (!obs.sizeVerified || obs.taxBasis !== 'included') return null;
  return obs.taxInclusiveMinor;
}

function totalSize(obs: PriceObservation): number | null {
  if (!obs.sizeVerified || obs.sizeAmount == null || obs.sizeUnit == null) return null;
  return totalBaseAmount(obs.sizeAmount, obs.packCount);
}

function sortNewest(a: PriceObservation, b: PriceObservation): number {
  if (a.observedOn !== b.observedOn) return b.observedOn.localeCompare(a.observedOn);
  return b.recordedAt.localeCompare(a.recordedAt);
}

export interface ShrinkflationHit {
  current: PriceObservation;
  previous: PriceObservation;
}

/** Latest regular purchase at one branch against the previous regular purchase of the same line. */
export function findShrinkflation(
  observations: PriceObservation[],
  productLineId: string,
  branchId: string,
): ShrinkflationHit | null {
  const history = observations
    .filter((obs) => obs.deletedAt == null && obs.currency === PILOT_CURRENCY && obs.productLineId === productLineId && obs.branchId === branchId)
    .sort(sortNewest);
  const current = history[0];
  if (!current) return null;
  const previous = history.slice(1).find((obs) => regularTax(obs) != null && totalSize(obs) != null);
  if (!previous) return null;
  // Only the same unit can shrink: 100 g -> 85 ml is a different product, not a smaller pack.
  if (previous.sizeUnit == null || previous.sizeUnit !== current.sizeUnit) return null;
  const show = shouldShowShrinkflationCard({
    sameProductLine: true,
    sameBranch: true,
    previousSizeVerified: previous.sizeVerified,
    nextSizeVerified: current.sizeVerified,
    previousSizeAmount: totalSize(previous),
    nextSizeAmount: totalSize(current),
    previousRegularTaxIncluded: regularTax(previous),
    nextRegularTaxIncluded: regularTax(current),
    nextIsPromo: current.isPromo,
  });
  return show ? { current, previous } : null;
}
