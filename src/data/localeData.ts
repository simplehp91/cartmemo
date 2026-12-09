import type { Database, LocaleCode } from '@/domain/types';

type ByLocale = Record<LocaleCode, string>;

/** Names a household gets before anyone types anything. They follow the active language until edited. */
export const DEFAULT_HOUSEHOLD_NAME: ByLocale = { ja: 'うち', en: 'Our home', vi: 'Nhà mình' };
export const DEFAULT_MEMBER_NAME: ByLocale = { ja: '自分', en: 'Me', vi: 'Mình' };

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
 * Re-translate default and sample names after a language switch. A name is only replaced when it still equals
 * the previous language's default, so anything the user typed (or renamed) is never touched.
 */
export function relocalizeDefaults(db: Database, from: LocaleCode, to: LocaleCode): void {
  if (from === to) return;
  const s = db.settings;
  if (s.householdName === DEFAULT_HOUSEHOLD_NAME[from]) s.householdName = DEFAULT_HOUSEHOLD_NAME[to];
  if (s.memberName === DEFAULT_MEMBER_NAME[from]) s.memberName = DEFAULT_MEMBER_NAME[to];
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
