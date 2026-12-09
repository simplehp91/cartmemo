import { describe, expect, it } from 'vitest';
import { layoutFor, MAX_CONTENT_WIDTH } from './layoutMath';

describe('layoutFor', () => {
  it('iPhone SE (320) is compact with tight gutters', () => {
    const l = layoutFor(320, 1);
    expect(l.isCompact).toBe(true);
    expect(l.isTablet).toBe(false);
    expect(l.contentWidth).toBe(320);
    expect(l.gutter).toBe(14);
  });
  it('a 390 phone fills the width', () => {
    const l = layoutFor(390, 1);
    expect(l.contentWidth).toBe(390);
    expect(l.gutter).toBe(20);
  });
  it('tablets get a capped, centered column', () => {
    expect(layoutFor(820, 1).contentWidth).toBe(MAX_CONTENT_WIDTH);
    expect(layoutFor(1366, 1).contentWidth).toBe(MAX_CONTENT_WIDTH);
    expect(layoutFor(820, 1).isTablet).toBe(true);
  });
});
