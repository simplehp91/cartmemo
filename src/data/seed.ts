import { DEFAULT_HOUSEHOLD_NAME, DEFAULT_MEMBER_NAME, DEMO_NAMES, DEMO_SIZE_LABELS } from '@/data/localeData';
import { createId } from '@/domain/ids';
import { jstCalendarDate } from '@/domain/dates';
import { applyMatches } from '@/domain/match';
import { parseJapaneseReceipt } from '@/domain/receiptParse';
import { blankReceiptLine } from '@/domain/review';
import type {
  Alias,
  Branch,
  Chain,
  Database,
  ListItem,
  LocaleCode,
  PriceObservation,
  ProductLine,
  Receipt,
  ShoppingList,
} from '@/domain/types';
import { pilotConfig } from '@/pilot/config';

export function createEmptyDatabase(input: {
  now: string;
  locale: LocaleCode;
  deviceId?: string;
  pseudonymousId?: string;
  householdId?: string;
}): Database {
  const now = input.now;
  return {
    version: 1,
    settings: {
      householdId: input.householdId ?? createId(),
      householdName: DEFAULT_HOUSEHOLD_NAME[input.locale],
      memberName: DEFAULT_MEMBER_NAME[input.locale],
      deviceId: input.deviceId ?? createId(),
      pseudonymousId: input.pseudonymousId ?? createId(),
      locale: input.locale,
      currency: 'JPY',
      offline: false,
      adsRemoved: false,
      // Per household: the pilot window starts on the JST day this household was created (first launch).
      pilotStartJst: jstCalendarDate(now),
      createdAt: now,
      updatedAt: now,
    },
    chains: [],
    branches: [],
    productLines: [],
    aliases: [],
    lists: [],
    items: [],
    observations: [],
    receipts: [],
    events: [],
    outbox: [],
    syncCursor: null,
    lastSyncError: null,
  };
}

/** What a real household starts with: nothing invented. No sample prices, receipts, stores or lists. */
export function createPilotDatabase(input: {
  now: string;
  locale: LocaleCode;
  deviceId?: string;
  pseudonymousId?: string;
}): Database {
  return createEmptyDatabase(input);
}

/**
 * Demo household with sample stores, prices and receipts. For UI tests and screenshots only:
 * it is used when EXPO_PUBLIC_DEMO_SEED=1 and never mixed into a real household.
 */
export function createDemoDatabase(input: {
  now: string;
  locale: LocaleCode;
  deviceId?: string;
  pseudonymousId?: string;
}): Database {
  const now = input.now;
  const db = createEmptyDatabase(input);
  const n = (id: string) => DEMO_NAMES[id]![input.locale];

  const aeon: Chain = { id: 'chain_aeon', name: n('chain_aeon'), updatedAt: now, deletedAt: null };
  const seiyu: Chain = { id: 'chain_seiyu', name: n('chain_seiyu'), updatedAt: now, deletedAt: null };
  const aeonBranch: Branch = { id: 'branch_aeon', chainId: aeon.id, name: n('branch_aeon'), updatedAt: now, deletedAt: null };
  const seiyuBranch: Branch = { id: 'branch_seiyu', chainId: seiyu.id, name: n('branch_seiyu'), updatedAt: now, deletedAt: null };
  db.chains = [aeon, seiyu];
  db.branches = [aeonBranch, seiyuBranch];

  const milk: ProductLine = line('pl_milk', n('pl_milk'), '4901234567894', 'dairy', now);
  const eggs: ProductLine = line('pl_eggs', n('pl_eggs'), null, 'dairy', now);
  const chips: ProductLine = line('pl_chips', n('pl_chips'), null, 'pantry', now);
  const bread: ProductLine = line('pl_bread', n('pl_bread'), null, 'bakery', now);
  db.productLines = [milk, eggs, chips, bread];
  const alias: Alias = {
    id: 'alias_milk_aeon',
    chainId: aeon.id,
    normalizedName: '牛乳',
    productLineId: milk.id,
    confirmed: true,
    updatedAt: now,
    deletedAt: null,
  };
  db.aliases = [alias];

  const list: ShoppingList = {
    id: 'list_week',
    name: n('list_week'),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  db.lists = [list];
  db.items = [
    listItem('item_milk', list.id, milk, '1000ml', false, now),
    listItem('item_eggs', list.id, eggs, DEMO_SIZE_LABELS.item_eggs![input.locale], false, now),
    listItem('item_chips', list.id, chips, '85g', false, now),
    listItem('item_bread', list.id, bread, '', true, now),
  ];

  db.observations = [
    price('obs_milk_aeon', milk.id, aeonBranch.id, '2026-12-01', 248, 1000, 'ml', false),
    price('obs_milk_seiyu', milk.id, seiyuBranch.id, '2026-12-03', 218, 1000, 'ml', false),
    price('obs_eggs', eggs.id, aeonBranch.id, '2026-12-05', 298, 10, 'pc', false),
    price('obs_chips_old', chips.id, aeonBranch.id, '2026-11-02', 158, 100, 'g', false),
    price('obs_chips_new', chips.id, aeonBranch.id, '2026-12-02', 158, 85, 'g', false),
  ];

  db.receipts = [
    draftReceipt(db, aeonBranch.id, now),
    processingReceipt(now),
  ];
  return db;
}

function line(id: string, name: string, jan: string | null, categoryId: ProductLine['categoryId'], now: string): ProductLine {
  return { id, name, jan, categoryId, updatedAt: now, deletedAt: null };
}

function listItem(id: string, listId: string, product: ProductLine, sizeLabel: string, checked: boolean, now: string): ListItem {
  return {
    id,
    listId,
    productLineId: product.id,
    name: product.name,
    sizeLabel,
    categoryId: product.categoryId,
    checked,
    checkedAt: checked ? now : null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

function price(
  id: string,
  productLineId: string,
  branchId: string,
  observedOn: string,
  amount: number,
  sizeAmount: number,
  sizeUnit: PriceObservation['sizeUnit'],
  isPromo: boolean,
): PriceObservation {
  const recordedAt = `${observedOn}T03:00:00.000Z`;
  return {
    id,
    productLineId,
    branchId,
    receiptId: null,
    receiptLineId: null,
    observedOn,
    recordedAt,
    currency: 'JPY',
    pricePreDiscountMinor: amount,
    discountMinor: 0,
    pricePostDiscountMinor: amount,
    taxBasis: 'included',
    taxRate: sizeUnit === 'ml' || productLineId === 'pl_milk' ? 0.08 : 0.1,
    taxInclusiveMinor: amount,
    taxEstimated: false,
    packCount: 1,
    sizeAmount,
    sizeUnit,
    sizeVerified: true,
    isPromo,
    comparable: true,
    updatedAt: recordedAt,
    deletedAt: null,
  };
}

function draftReceipt(db: Database, branchId: string, now: string): Receipt {
  const parsed = parseJapaneseReceipt('価格は税込\n4901234567894 牛乳 1000ml ¥248\n新しいお菓子 90g ¥180');
  const chainId = db.branches.find((branch) => branch.id === branchId)?.chainId ?? null;
  const lines = applyMatches(
    parsed.lines.map((line, index) => blankReceiptLine(`draft_line_${index}`, line)),
    { chainId, aliases: db.aliases, productLines: db.productLines },
  );
  return {
    id: 'receipt_draft',
    imageHash: 'sample-draft',
    imageUri: null,
    branchId,
    purchaseDate: '2026-12-06',
    totalMinor: 428,
    currency: 'JPY',
    status: 'draft_ready',
    source: 'sample',
    rawText: '価格は税込\n4901234567894 牛乳 1000ml ¥248\n新しいお菓子 90g ¥180',
    cartDiscountMinor: 0,
    taxGroups: [],
    warnings: [],
    submittedAt: now,
    draftReadyAt: now,
    confirmedAt: null,
    processingMs: 0,
    lines,
    updatedAt: now,
    deletedAt: null,
  };
}

function processingReceipt(now: string): Receipt {
  return {
    id: 'receipt_processing',
    imageHash: 'sample-processing',
    imageUri: null,
    branchId: null,
    purchaseDate: null,
    totalMinor: null,
    currency: 'JPY',
    status: 'processing',
    source: 'camera',
    rawText: '',
    cartDiscountMinor: 0,
    taxGroups: [],
    warnings: ['blurry', 'missing_store', 'missing_date', 'missing_total'],
    submittedAt: new Date(new Date(now).getTime() - 40 * 60 * 1000).toISOString(),
    draftReadyAt: null,
    confirmedAt: null,
    processingMs: null,
    lines: [],
    updatedAt: now,
    deletedAt: null,
  };
}

export function localeFromDevice(languageCode: string | null | undefined): LocaleCode {
  if (languageCode === 'ja' || languageCode === 'vi' || languageCode === 'en') return languageCode;
  return 'en';
}
