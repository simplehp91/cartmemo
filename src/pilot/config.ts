/** Japan pilot. Change adsEnabled only after the pilot, and only for the summary banner. */
export const pilotConfig = {
  market: 'jp' as const,
  defaultCurrency: 'JPY' as const,
  adsEnabled: false,
  denominator: 20,
  pilotStartJst: '2026-12-07',
  maxReviewLines: 10,
  processorSlaHours: 4,
  supportedLocales: ['ja', 'vi', 'en'] as const,
  /** Google test ids. Unused while adsEnabled is false. No interstitial id on purpose. */
  admobTestIds: {
    banner: {
      ios: 'ca-app-pub-3940256099942544/2934735716',
      android: 'ca-app-pub-3940256099942544/6300978111',
    },
    rewarded: {
      ios: 'ca-app-pub-3940256099942544/1712485313',
      android: 'ca-app-pub-3940256099942544/5224354917',
    },
  },
  removeAdsProductId: 'gionho.remove_ads',
};
