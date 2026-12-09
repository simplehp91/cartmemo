import { describe, expect, it } from 'vitest';
import { isInvalidNumberText, parseDecimal } from './numbers';

describe('parseDecimal', () => {
  it('reads plain, decimal-comma and full-width numbers', () => {
    expect(parseDecimal('100')).toBe(100);
    expect(parseDecimal('1,5')).toBe(1.5);
    expect(parseDecimal('0.5')).toBe(0.5);
    expect(parseDecimal('１００')).toBe(100);
    expect(parseDecimal('１，５')).toBe(1.5);
    expect(parseDecimal(' 1 000 ')).toBe(1000);
  });
  it('reads thousands separators', () => {
    expect(parseDecimal('1,234')).toBe(1234);
    expect(parseDecimal('1,234.5')).toBe(1234.5);
    expect(parseDecimal('1.234,5')).toBe(1234.5);
    expect(parseDecimal('1,234,567')).toBe(1234567);
  });
  it('rejects text and negatives', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('-3')).toBeNull();
  });
  it('keeps half-typed input usable', () => {
    expect(parseDecimal('1.')).toBe(1);
    expect(parseDecimal('1,')).toBe(1);
  });
  it('flags non-numeric text as invalid, empty as not invalid', () => {
    expect(isInvalidNumberText('')).toBe(false);
    expect(isInvalidNumberText('x1')).toBe(true);
    expect(isInvalidNumberText('1,5')).toBe(false);
  });
});
