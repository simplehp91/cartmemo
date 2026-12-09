import { describe, expect, it } from 'vitest';
import { createDemoDatabase, localeFromDevice } from './seed';
import { updateSettings } from './mutations';
import { loadDatabase } from './load';
import { householdDisplayName, memberDisplayName } from './localeData';

const NOW = '2026-12-09T03:00:00.000Z';
const KANA_KANJI = /[\u3040-\u30ff\u4e00-\u9fff]/;

function names(db: ReturnType<typeof createDemoDatabase>): string[] {
  return [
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
    ja.productLines[0]!.name = 'Sữa đậu nành';
    ja.items.push({ ...ja.items[0]!, id: 'x1', name: 'Banana' });
    const en = updateSettings(ja, { locale: 'en' }, NOW);
    expect(en.productLines[0]!.name).toBe('Sữa đậu nành');
    expect(en.items.find((i) => i.id === 'x1')!.name).toBe('Banana');
  });

  it('default household/member names are stored empty and shown in the current language', () => {
    const ja = createDemoDatabase({ now: NOW, locale: 'ja' });
    expect(ja.settings.householdName).toBe('');
    expect(householdDisplayName(ja.settings)).toBe('うち');
    expect(memberDisplayName(updateSettings(ja, { locale: 'en' }, NOW).settings)).toBe('Me');
    expect(householdDisplayName(updateSettings(ja, { locale: 'vi' }, NOW).settings)).toBe('Nhà mình');
  });

  it('migrates older stored default names to empty, and keeps typed names', () => {
    const old = createDemoDatabase({ now: NOW, locale: 'en' });
    old.settings.householdName = 'Our home';
    old.settings.memberName = '自分';
    const migrated = loadDatabase(JSON.stringify(old));
    expect(migrated.ok && migrated.db.settings.householdName).toBe('');
    expect(migrated.ok && migrated.db.settings.memberName).toBe('');
    old.settings.householdName = 'Nhà Hiệp';
    const kept = loadDatabase(JSON.stringify(old));
    expect(kept.ok && kept.db.settings.householdName).toBe('Nhà Hiệp');
  });

  it('the default language is the device language, English when unsupported', () => {
    expect(localeFromDevice('ja')).toBe('ja');
    expect(localeFromDevice('vi')).toBe('vi');
    expect(localeFromDevice('fr')).toBe('en');
    expect(localeFromDevice(null)).toBe('en');
  });
});
