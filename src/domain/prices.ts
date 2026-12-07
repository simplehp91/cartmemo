import type { PriceObservation } from './types';

export function lastObservationPerBranch(
  observations: PriceObservation[],
  productLineId: string,
): PriceObservation[] {
  const latest = new Map<string, PriceObservation>();
  for (const obs of observations) {
    if (obs.deletedAt || obs.productLineId !== productLineId) continue;
    const prev = latest.get(obs.branchId);
    if (
      !prev ||
      obs.observedOn > prev.observedOn ||
      (obs.observedOn === prev.observedOn && obs.recordedAt > prev.recordedAt)
    ) {
      latest.set(obs.branchId, obs);
    }
  }
  return [...latest.values()].sort((a, b) => b.observedOn.localeCompare(a.observedOn));
}

export function priceBadgeKeys(obs: PriceObservation): Array<'purchased' | 'discount' | 'estimate' | 'not_compared' | 'promo'> {
  const badges: Array<'purchased' | 'discount' | 'estimate' | 'not_compared' | 'promo'> = ['purchased'];
  if ((obs.discountMinor ?? 0) > 0) badges.push('discount');
  if (obs.isPromo) badges.push('promo');
  if (obs.taxEstimated) badges.push('estimate');
  if (!obs.comparable) badges.push('not_compared');
  return badges;
}
