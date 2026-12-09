/** Household document. Local-first, synced as idempotent ops. */

export const CATEGORIES = [
  'produce',
  'dairy',
  'protein',
  'bakery',
  'pantry',
  'frozen',
  'drinks',
  'household',
  'other',
] as const;

export type CategoryId = (typeof CATEGORIES)[number];
export type LocaleCode = 'ja' | 'vi' | 'en';
export type CurrencyCode = 'JPY' | 'VND' | 'USD';
/** Comparable units. Kilograms and litres are converted before storage. */
export type UnitCode = 'g' | 'ml' | 'pc';
export type TaxBasis = 'included' | 'excluded' | 'unknown';
export type MatchQuality = 'jan' | 'alias' | 'fuzzy' | 'none';
export type LineConfirmation = 'unreviewed' | 'matched' | 'created' | 'skipped';
export type ReceiptStatus = 'processing' | 'draft_ready' | 'needs_retake' | 'confirmed' | 'discarded';
export type ReceiptSource = 'camera' | 'library' | 'sample';
export type DecisionAction = 'switch_pack' | 'switch_store' | 'skip';
export type EventTrigger = 'self' | 'notification';
export type SyncEntity =
  | 'list'
  | 'item'
  | 'branch'
  | 'chain'
  | 'productLine'
  | 'alias'
  | 'observation'
  | 'receipt'
  | 'event';
export type SyncKind = 'upsert' | 'delete' | 'restore';

export interface Versioned {
  id: string;
  updatedAt: string;
  deletedAt: string | null;
  /** Per-field last-write times so two devices editing different fields of one record both win. */
  fieldTimes?: Record<string, string>;
}

export interface HouseholdSettings {
  householdId: string;
  householdName: string;
  memberName: string;
  deviceId: string;
  /** Stable analytics id. Not a name, email, or photo. */
  pseudonymousId: string;
  locale: LocaleCode;
  currency: CurrencyCode;
  /** Device-local. Not synced. */
  offline: boolean;
  /** IAP stub. Ads stay off while the pilot flag is false. */
  adsRemoved: boolean;
  /** JST calendar date (YYYY-MM-DD) that is day 1 of the pilot scorecard. */
  pilotStartJst: string;
  createdAt: string;
  updatedAt: string;
}

export interface Chain extends Versioned {
  name: string;
}

export interface Branch extends Versioned {
  chainId: string;
  name: string;
}

export interface ProductLine extends Versioned {
  name: string;
  jan: string | null;
  categoryId: CategoryId;
}

/** Confirmed chain alias. Fuzzy matches are suggestions and are not stored here. */
export interface Alias extends Versioned {
  chainId: string;
  normalizedName: string;
  productLineId: string;
  confirmed: boolean;
}

export interface ShoppingList extends Versioned {
  name: string;
  createdAt: string;
}

export interface ListItem extends Versioned {
  listId: string;
  productLineId: string | null;
  name: string;
  /** Printed size text for the shelf. Never used as a verified size. */
  sizeLabel: string;
  categoryId: CategoryId;
  checked: boolean;
  checkedAt: string | null;
  createdAt: string;
}

export interface PriceObservation extends Versioned {
  productLineId: string;
  branchId: string;
  receiptId: string | null;
  receiptLineId: string | null;
  /** Purchase date, YYYY-MM-DD. */
  observedOn: string;
  recordedAt: string;
  currency: CurrencyCode;
  pricePreDiscountMinor: number | null;
  discountMinor: number | null;
  pricePostDiscountMinor: number | null;
  taxBasis: TaxBasis;
  taxRate: number | null;
  taxInclusiveMinor: number | null;
  taxEstimated: boolean;
  packCount: number;
  sizeAmount: number | null;
  sizeUnit: UnitCode | null;
  sizeVerified: boolean;
  isPromo: boolean;
  /** Eligible for unit compare. False when tax basis or size is unknown, or the line was uncertain. */
  comparable: boolean;
}

export interface TaxGroup {
  rate: number;
  basis: TaxBasis;
  taxableMinor: number | null;
  taxMinor: number | null;
}

export interface ReceiptLine {
  id: string;
  rawName: string;
  normalizedName: string;
  jan: string | null;
  productLineId: string | null;
  suggestionProductLineId: string | null;
  packCount: number;
  sizeAmount: number | null;
  sizeUnit: UnitCode | null;
  sizeVerified: boolean;
  pricePreDiscountMinor: number | null;
  discountMinor: number | null;
  pricePostDiscountMinor: number | null;
  taxBasis: TaxBasis;
  taxRate: number | null;
  taxInclusiveMinor: number | null;
  taxEstimated: boolean;
  comparable: boolean;
  isPromo: boolean;
  matchQuality: MatchQuality;
  confirmation: LineConfirmation;
  include: boolean;
  uncertain: boolean;
}

export interface Receipt extends Versioned {
  imageHash: string;
  imageUri: string | null;
  branchId: string | null;
  purchaseDate: string | null;
  totalMinor: number | null;
  currency: CurrencyCode;
  status: ReceiptStatus;
  source: ReceiptSource;
  rawText: string;
  cartDiscountMinor: number;
  taxGroups: TaxGroup[];
  warnings: string[];
  submittedAt: string;
  draftReadyAt: string | null;
  confirmedAt: string | null;
  processingMs: number | null;
  lines: ReceiptLine[];
}

export interface MetricEvent {
  eventId: string;
  name: string;
  householdId: string;
  pseudonymousId: string;
  timestamp: string;
  trigger: EventTrigger;
  props: Record<string, string | number | boolean | null>;
}

export interface SyncOp {
  opId: string;
  householdId: string;
  deviceId: string;
  entity: SyncEntity;
  entityId: string;
  updatedAt: string;
  kind: SyncKind;
  payload: Record<string, unknown>;
  /** For an upsert that only changed some fields: merge just these, not the whole record. */
  fields?: string[];
}

export interface Database {
  version: 1;
  settings: HouseholdSettings;
  chains: Chain[];
  branches: Branch[];
  productLines: ProductLine[];
  aliases: Alias[];
  lists: ShoppingList[];
  items: ListItem[];
  observations: PriceObservation[];
  receipts: Receipt[];
  events: MetricEvent[];
  outbox: SyncOp[];
  /** Server-assigned sequence number of the last pulled op (as a string), not a client timestamp. */
  syncCursor: string | null;
  lastSyncError: string | null;
  /** The household this device has fully uploaded to the server; when it differs, everything is re-enqueued. */
  remoteHouseholdId?: string | null;
  /** Local-only device: the outbox was compacted away; rebuild it from the database before the first upload. */
  outboxCompacted?: boolean;
}

export const METRIC = {
  receiptSubmitted: 'receipt_submitted',
  receiptDraftReady: 'receipt_draft_ready',
  receiptConfirmed: 'receipt_confirmed',
  receiptNeedsRetake: 'receipt_needs_retake',
  priceHistoryViewed: 'price_history_viewed',
  shelfCompareViewed: 'shelf_compare_viewed',
  purchaseDecisionReported: 'purchase_decision_reported',
} as const;

export type MetricName = (typeof METRIC)[keyof typeof METRIC];
