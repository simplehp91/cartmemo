import { describe, expect, it } from 'vitest';
import { resolveBanner } from './placement';

describe('ads placement', () => {
  it('stays off during the pilot and never leaves the summary screen', () => {
    expect(resolveBanner({ adsEnabled: false, adsRemoved: false, placement: 'summary' }).show).toBe(false);
    expect(resolveBanner({ adsEnabled: true, adsRemoved: false, placement: 'list' }).show).toBe(false);
    expect(resolveBanner({ adsEnabled: true, adsRemoved: false, placement: 'compare' }).show).toBe(false);
    expect(resolveBanner({ adsEnabled: true, adsRemoved: false, placement: 'receipt' }).show).toBe(false);
    expect(resolveBanner({ adsEnabled: true, adsRemoved: false, placement: 'summary' }).show).toBe(true);
    expect(resolveBanner({ adsEnabled: true, adsRemoved: true, placement: 'summary' }).show).toBe(false);
  });
});
