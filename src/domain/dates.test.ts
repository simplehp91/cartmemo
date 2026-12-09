import { describe, expect, it } from 'vitest';

import { formatDate as fmt, jstWeekRange, parseDateInput } from './dates';

describe('date input and display', () => {
  it('accepts the common ways people write a date', () => {
    for (const text of ['2026-12-07', '2026/12/7', '2026.12.07', '2026年12月7日', '２０２６／１２／７', '2026-12-7']) {
      expect(parseDateInput(text, 'ja'), text).toBe('2026-12-07');
    }
    expect(parseDateInput('7/12/2026', 'vi')).toBe('2026-12-07');
    expect(parseDateInput('12/7/2026', 'en')).toBe('2026-12-07');
    expect(parseDateInput('25/12/2026', 'en')).toBe('2026-12-25');
    expect(parseDateInput('Dec 7, 2026', 'en')).toBe('2026-12-07');
  });
  it('rejects nonsense and impossible dates', () => {
    expect(parseDateInput('2026-02-30', 'ja')).toBeNull();
    expect(parseDateInput('hello', 'en')).toBeNull();
    expect(parseDateInput('', 'en')).toBeNull();
    expect(parseDateInput('13/13/2026', 'vi')).toBeNull();
  });
  it('formats per language', () => {
    expect(fmt('2026-12-07', 'ja')).toBe('2026/12/7');
    expect(fmt('2026-12-07', 'vi')).toBe('7/12/2026');
    expect(fmt('2026-12-07', 'en')).toBe('Dec 7, 2026');
    expect(parseDateInput(fmt('2026-12-07', 'en'), 'en')).toBe('2026-12-07');
    expect(parseDateInput(fmt('2026-12-07', 'vi'), 'vi')).toBe('2026-12-07');
  });
  it('week range is Monday to Sunday', () => {
    expect(jstWeekRange('2026-12-09T03:00:00Z')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
  });
});
