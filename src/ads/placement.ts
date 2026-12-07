export type BannerPlacement = 'summary' | 'list' | 'compare' | 'receipt' | 'settings' | 'admin';

/**
 * Pilot: ads are off. After the pilot, at most one labeled banner,
 * and only on the summary screen. There is no interstitial placement.
 */
export function resolveBanner(input: {
  adsEnabled: boolean;
  adsRemoved: boolean;
  placement: BannerPlacement;
}): { show: boolean } {
  if (!input.adsEnabled || input.adsRemoved) return { show: false };
  return { show: input.placement === 'summary' };
}
