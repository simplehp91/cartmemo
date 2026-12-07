import { describe, expect, it } from 'vitest';
import { comparePacks } from './compare';
import { parseMoney, formatMoney } from './money';
import { unitPrice } from './units';

describe('money', () => {
  it('parses and formats JPY, VND, and USD', () => {
    expect(parseMoney('¥248', 'JPY')).toBe(248);
    expect(parseMoney('1,248円', 'JPY')).toBe(1248);
    expect(parseMoney('32.500₫', 'VND')).toBe(32500);
    expect(parseMoney('32,500', 'VND')).toBe(32500);
    expect(parseMoney('$4.29', 'USD')).toBe(429);
    expect(parseMoney('1,234.56', 'USD')).toBe(123456);
    expect(formatMoney(248, 'JPY')).toBe('¥248');
    expect(formatMoney(32500, 'VND')).toBe('32.500₫');
    expect(formatMoney(429, 'USD')).toBe('$4.29');
  });
});

describe('shelf compare', () => {
  it('marks the cheaper pack per 100ml, 100g, or piece', () => {
    const milk = comparePacks(
      { priceMinor: 248, basis: 'included', rate: null, sizeAmount: 1000, unit: 'ml', packCount: 1 },
      { priceMinor: 158, basis: 'included', rate: null, sizeAmount: 500, unit: 'ml', packCount: 1 },
    );
    expect(milk.ok).toBe(true);
    if (milk.ok) {
      expect(milk.basisLabel).toBe('100ml');
      expect(milk.cheaper).toBe('left');
      expect(milk.left).toBeCloseTo(24.8, 5);
      expect(milk.right).toBeCloseTo(31.6, 5);
    }

    const eggs = comparePacks(
      { priceMinor: 298, basis: 'included', rate: null, sizeAmount: 10, unit: 'pc', packCount: 1 },
      { priceMinor: 198, basis: 'included', rate: null, sizeAmount: 6, unit: 'pc', packCount: 1 },
    );
    expect(eggs.ok && eggs.basisLabel).toBe('pc');
    expect(unitPrice(1980, 500, 2, 'g')).toBeCloseTo(198, 5);
  });

  it('refuses mismatched units and unconverted tax', () => {
    expect(
      comparePacks(
        { priceMinor: 200, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 },
        { priceMinor: 200, basis: 'included', rate: null, sizeAmount: 100, unit: 'ml', packCount: 1 },
      ),
    ).toEqual({ ok: false, reason: 'mismatched_unit' });

    expect(
      comparePacks(
        { priceMinor: 200, basis: 'unknown', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 },
        { priceMinor: 180, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 },
      ),
    ).toEqual({ ok: false, reason: 'unconverted_tax' });

    expect(
      comparePacks(
        { priceMinor: 200, basis: 'excluded', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 },
        { priceMinor: 180, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 },
      ),
    ).toEqual({ ok: false, reason: 'unconverted_tax' });

    const converted = comparePacks(
      { priceMinor: 200, basis: 'excluded', rate: 0.08, sizeAmount: 100, unit: 'g', packCount: 1 },
      { priceMinor: 216, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 },
    );
    expect(converted.ok).toBe(true);
    if (converted.ok) expect(converted.cheaper).toBe('tie');
  });

  it('refuses a missing size', () => {
    expect(
      comparePacks(
        { priceMinor: 200, basis: 'included', rate: null, sizeAmount: null, unit: null, packCount: 1 },
        { priceMinor: 180, basis: 'included', rate: null, sizeAmount: 100, unit: 'g', packCount: 1 },
      ),
    ).toEqual({ ok: false, reason: 'missing_size' });
  });
});
