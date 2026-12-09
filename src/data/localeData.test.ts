import { describe, expect, it } from 'vitest';
import { createDemoDatabase, localeFromDevice } from './seed';
import { updateSettings } from './mutations';

const NOW = '2026-12-09T03:00:00.000Z';
const KANA_KANJI = /[\u3040-\u30ff\u4e00-\u9fff]/;

function names(db: ReturnType<typeof createDemoDatabase>): string[] {
  return [
    db.settings.householdName,
    db.settings.memberName,
    ...db.chains.map((c) => c.name),
    ...db.branches.map((b) => b.name),
    ...db.productLines.map((p) => p.name),
    ...db.lists.map((l) => l.name),
    ...db.items.map((i) => i.name),
    ...db.items.map((i) => i.sizeLabel),
  ];
}

describe('demo data follows the language', () => {
  it('en and vi demo households contain no Japanese text', () => {
    for (const locale of ['en', 'vi'] as const) {
      expect(names(createDemoDatabase({ now: NOW, locale })).filter((n) => KANA_KANJI.test(n))).toEqual([]);
    }
  });

  it('switching language re-translates untouched demo and default names, in both directions', () => {
    const ja = createDemoDatabase({ now: NOW, locale: 'ja' });
    const en = updateSettings(ja, { locale: 'en' }, NOW);
    expect(names(en)).toEqual(names(createDemoDatabase({ now: NOW, locale: 'en' })));
    const vi = updateSettings(en, { locale: 'vi' }, NOW);
    expect(names(vi)).toEqual(names(createDemoDatabase({ now: NOW, locale: 'vi' })));
    expect(names(updateSettings(vi, { locale: 'ja' }, NOW))).toEqual(names(ja));
  });

  it('never overwrites a name the user typed', () => {
    const ja = createDemoDatabase({ now: NOW, locale: 'ja' });
    ja.settings.householdName = 'Nhà Hiệp';
    ja.productLines[0]!.name = 'Sữa đậu nành';
    ja.items.push({ ...ja.items[0]!, id: 'x1', name: 'Banana' });
    const en = updateSettings(ja, { locale: 'en' }, NOW);
    expect(en.settings.householdName).toBe('Nhà Hiệp');
    expect(en.productLines[0]!.name).toBe('Sữa đậu nành');
    expect(en.items.find((i) => i.id === 'x1')!.name).toBe('Banana');
  });

  it('the default language is the device language, English when unsupported', () => {
    expect(localeFromDevice('ja')).toBe('ja');
    expect(localeFromDevice('vi')).toBe('vi');
    expect(localeFromDevice('fr')).toBe('en');
    expect(localeFromDevice(null)).toBe('en');
  });
});
