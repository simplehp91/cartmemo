import { translate } from '@/i18n/messages';
import type { Database, LocaleCode } from '@/domain/types';

type ByLocale = Record<LocaleCode, string>;

/**
 * A household/member name that nobody typed is stored as '' and shown as the default of the CURRENT language,
 * so it follows a language switch. Older data stored the default text itself; `normalizeStoredNames` turns that
 * back into '' when a document is loaded.
 */
export function householdDisplayName(settings: { householdName: string; locale: LocaleCode }): string {
  return settings.householdName.trim() || translate(settings.locale, 'defaultHouseholdName');
}

export function memberDisplayName(settings: { memberName: string; locale: LocaleCode }): string {
  return settings.memberName.trim() || translate(settings.locale, 'defaultMemberName');
}

const isDefault = (value: string, key: 'defaultHouseholdName' | 'defaultMemberName') =>
  (['ja', 'en', 'vi'] as const).some((locale) => value === translate(locale, key));

/** Migration: names equal to a built-in default (written by older builds) become '' (= "follow the language"). */
export function normalizeStoredNames(db: Database): void {
  if (isDefault(db.settings.householdName, 'defaultHouseholdName')) db.settings.householdName = '';
  if (isDefault(db.settings.memberName, 'defaultMemberName')) db.settings.memberName = '';
}

/**
 * Sample (demo) rows. Each has a stable id and a name per language so that the demo household reads
 * in one language, and so a language switch can re-translate rows the user has not renamed.
 */
export const DEMO_NAMES: Record<string, ByLocale> = {
  chain_aeon: { ja: 'イオン', en: 'AEON', vi: 'AEON' },
  chain_seiyu: { ja: '西友', en: 'Seiyu', vi: 'Seiyu' },
  branch_aeon: { ja: 'イオン渋谷店', en: 'AEON Shibuya', vi: 'AEON Shibuya' },
  branch_seiyu: { ja: '西友三軒茶屋店', en: 'Seiyu Sangenjaya', vi: 'Seiyu Sangenjaya' },
  pl_milk: { ja: '牛乳', en: 'Milk', vi: 'Sữa tươi' },
  pl_eggs: { ja: '卵', en: 'Eggs', vi: 'Trứng' },
  pl_chips: { ja: 'ポテトチップス', en: 'Potato chips', vi: 'Khoai tây chiên' },
  pl_bread: { ja: '食パン', en: 'Sliced bread', vi: 'Bánh mì lát' },
  list_week: { ja: '今週の買い物', en: "This week's shopping", vi: 'Mua sắm tuần này' },
};

/** Size labels of the sample items that contain a word, not just a number and a unit. */
export const DEMO_SIZE_LABELS: Record<string, ByLocale> = {
  item_eggs: { ja: '10個', en: '10 pcs', vi: '10 cái' },
};

const ITEM_PRODUCT: Record<string, string> = {
  item_milk: 'pl_milk',
  item_eggs: 'pl_eggs',
  item_chips: 'pl_chips',
  item_bread: 'pl_bread',
};

function swap(current: string, id: string, table: Record<string, ByLocale>, from: LocaleCode, to: LocaleCode): string {
  const names = table[id];
  return names && current === names[from] ? names[to] : current;
}

/**
 * Re-translate the sample (demo) names after a language switch. A name is only replaced when it still equals
 * the previous language's default, so anything the user typed (or renamed) is never touched.
 */
export function relocalizeDefaults(db: Database, from: LocaleCode, to: LocaleCode): void {
  if (from === to) return;
  for (const chain of db.chains) chain.name = swap(chain.name, chain.id, DEMO_NAMES, from, to);
  for (const branch of db.branches) branch.name = swap(branch.name, branch.id, DEMO_NAMES, from, to);
  for (const product of db.productLines) product.name = swap(product.name, product.id, DEMO_NAMES, from, to);
  for (const list of db.lists) list.name = swap(list.name, list.id, DEMO_NAMES, from, to);
  for (const item of db.items) {
    const productId = ITEM_PRODUCT[item.id];
    if (productId) item.name = swap(item.name, productId, DEMO_NAMES, from, to);
    item.sizeLabel = swap(item.sizeLabel, item.id, DEMO_SIZE_LABELS, from, to);
  }
}
