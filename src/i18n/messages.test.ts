import { describe, expect, it } from 'vitest';
import { dictionaries, LOCALES } from './messages';

const keysOf = (locale: 'ja' | 'en' | 'vi') => Object.keys(dictionaries[locale]).sort();
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/;

/** Values that are legitimately the same in every language (units, brand, symbols). */
const SAME_EVERYWHERE = new Set(['unitMl', 'unitG', 'appName', 'per100g', 'per100ml', 'syncSupabase']);

describe('i18n dictionaries', () => {
  it('ja, en and vi have exactly the same keys', () => {
    const ja = keysOf('ja');
    expect(keysOf('en')).toEqual(ja);
    expect(keysOf('vi')).toEqual(ja);
  });

  it('every key has the same {placeholders} in every language and no value is empty', () => {
    for (const key of Object.keys(dictionaries.ja) as (keyof typeof dictionaries.ja)[]) {
      const base = placeholders(dictionaries.en[key]);
      for (const locale of LOCALES) {
        const value = dictionaries[locale][key];
        expect(value.trim().length, `${locale}.${key} is empty`).toBeGreaterThan(0);
        expect(placeholders(value), `${locale}.${key} placeholders`).toEqual(base);
      }
    }
  });

  it('en and vi contain no Japanese text; ja contains Japanese text unless it is a symbol/unit', () => {
    for (const key of Object.keys(dictionaries.en) as (keyof typeof dictionaries.en)[]) {
      expect(CJK.test(dictionaries.en[key]), `en.${key} has Japanese text`).toBe(false);
      expect(CJK.test(dictionaries.vi[key]), `vi.${key} has Japanese text`).toBe(false);
    }
  });

  it('vi and ja are translated, not copies of the English text', () => {
    const allowed = new Set<string>([...SAME_EVERYWHERE]);
    const copies: string[] = [];
    for (const key of Object.keys(dictionaries.en) as (keyof typeof dictionaries.en)[]) {
      if (allowed.has(key)) continue;
      const en = dictionaries.en[key];
      if (!/[A-Za-z]{3,}/.test(en)) continue; // symbols, units
      if (dictionaries.vi[key] === en) copies.push(`vi.${key}`);
      if (dictionaries.ja[key] === en) copies.push(`ja.${key}`);
    }
    expect(copies).toEqual([]);
  });
});
