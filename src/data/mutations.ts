import { householdDisplayName, relocalizeDefaults } from '@/data/localeData';
import { guessCategory } from '@/domain/category';
import { findActiveReceiptByHash } from '@/domain/capture';
import { hoursBetween, jstCalendarDate } from '@/domain/dates';
import { createId } from '@/domain/ids';
import { PILOT_CURRENCY } from '@/domain/money';
import { applyMatches } from '@/domain/match';
import { normalizeReceiptName } from '@/domain/normalize';
import { parseJapaneseReceipt } from '@/domain/receiptParse';
import { blankReceiptLine, createLineItem, isAutoComparable, matchLine, recomputeLine, skipLine } from '@/domain/review';
import { applyOps } from '@/domain/syncMerge';
import type {
  Branch,
  CurrencyCode,
  Database,
  DecisionAction,
  EventTrigger,
  ListItem,
  MetricEvent,
  PriceObservation,
  ProductLine,
  Receipt,
  ReceiptLine,
  ReceiptSource,
  SyncEntity,
  SyncKind,
  SyncOp,
  TaxBasis,
  UnitCode,
  Versioned,
} from '@/domain/types';
import { METRIC } from '@/domain/types';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Stamp the fields a local edit changed, so older remote edits of the same field do not win. */
function touch(row: Versioned, fields: string[], now: string): void {
  row.fieldTimes = { ...(row.fieldTimes ?? {}), ...Object.fromEntries(fields.map((field) => [field, now])) };
}

function nowIso(now?: string): string {
  return now ?? new Date().toISOString();
}

function pushOp(db: Database, entity: SyncEntity, entityId: string, kind: SyncKind, payload: object, now: string, fields?: string[]): void {
  db.outbox.push({
    ...(fields ? { fields } : {}),
    opId: createId(),
    householdId: db.settings.householdId,
    deviceId: db.settings.deviceId,
    entity,
    entityId,
    updatedAt: now,
    kind,
    payload: payload as Record<string, unknown>,
  });
  compactLocalOutbox(db);
}

/** Ops kept on a device that has never connected to a server. Rebuilt from the database on first connect. */
const LOCAL_OUTBOX_LIMIT = 100;

/**
 * On a device with no server (remoteHouseholdId unset) the outbox is never acknowledged, so it would grow without
 * bound and be rewritten to storage on every commit. Once it passes the limit, drop it and remember to rebuild it
 * from the current database (reenqueueAll) before the first upload. Devices that sync keep their outbox untouched.
 */
function compactLocalOutbox(db: Database): void {
  if (db.remoteHouseholdId) return;
  if (db.outbox.length <= LOCAL_OUTBOX_LIMIT) return;
  db.outbox = [];
  db.outboxCompacted = true;
}

/**
 * Op fields for a receipt-line edit: every line field whose value differs between `before` and `after`, encoded
 * as `line:<lineId>:<field>` so the merge only touches that line. The receipt's own fieldTimes are stamped too.
 */
function lineEditFields(receipt: { fieldTimes?: Record<string, string> }, lineId: string, before: object, after: object, now: string): string[] {
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]));
  const fields = keys.map((k) => `line:${lineId}:${k}`);
  receipt.fieldTimes = { ...(receipt.fieldTimes ?? {}) };
  for (const f of fields) receipt.fieldTimes[f] = now;
  return fields;
}

function pushEvent(
  db: Database,
  name: string,
  props: MetricEvent['props'],
  now: string,
  trigger: EventTrigger = 'self',
  eventId = createId(),
): void {
  const row: MetricEvent = {
    eventId,
    name,
    householdId: db.settings.householdId,
    pseudonymousId: db.settings.pseudonymousId,
    timestamp: now,
    trigger,
    props,
  };
  db.events.push(row);
  pushOp(db, 'event', row.eventId, 'upsert', row, now);
}

export function addList(db: Database, name: string, now = nowIso()): Database {
  const trimmed = name.trim();
  if (!trimmed) return db;
  const next = clone(db);
  const list = { id: createId(), name: trimmed, createdAt: now, updatedAt: now, deletedAt: null };
  next.lists.push(list);
  pushOp(next, 'list', list.id, 'upsert', list, now);
  return next;
}

export function renameList(db: Database, id: string, name: string, now = nowIso()): Database {
  const trimmed = name.trim();
  if (!trimmed) return db;
  const next = clone(db);
  const list = next.lists.find((row) => row.id === id && row.deletedAt == null);
  if (!list) return db;
  list.name = trimmed;
  list.updatedAt = now;
  touch(list, ['name'], now);
  pushOp(next, 'list', list.id, 'upsert', list, now, ['name']);
  return next;
}

export function deleteList(db: Database, id: string, now = nowIso()): Database {
  return tombstone(db, 'lists', 'list', id, now);
}

export function restoreList(db: Database, id: string, now = nowIso()): Database {
  return restore(db, 'lists', 'list', id, now);
}

export function addItem(db: Database, listId: string, name: string, now = nowIso()): Database {
  const trimmed = name.trim();
  if (!trimmed) return db;
  const next = clone(db);
  if (!next.lists.some((list) => list.id === listId && list.deletedAt == null)) return db;
  const folded = normalizeReceiptName(trimmed);
  let product = next.productLines.find((row) => row.deletedAt == null && normalizeReceiptName(row.name) === folded);
  if (!product) {
    product = {
      id: createId(),
      name: trimmed,
      jan: null,
      categoryId: guessCategory(trimmed),
      updatedAt: now,
      deletedAt: null,
    };
    next.productLines.push(product);
    pushOp(next, 'productLine', product.id, 'upsert', product, now);
  }
  const item: ListItem = {
    id: createId(),
    listId,
    productLineId: product.id,
    name: trimmed,
    sizeLabel: '',
    categoryId: product.categoryId,
    checked: false,
    checkedAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  next.items.push(item);
  pushOp(next, 'item', item.id, 'upsert', item, now);
  return next;
}

export function setItemChecked(db: Database, id: string, checked: boolean, now = nowIso()): Database {
  const next = clone(db);
  const item = next.items.find((row) => row.id === id && row.deletedAt == null);
  if (!item || item.checked === checked) return db;
  item.checked = checked;
  item.checkedAt = checked ? now : null;
  item.updatedAt = now;
  touch(item, ['checked', 'checkedAt'], now);
  pushOp(next, 'item', item.id, 'upsert', item, now, ['checked', 'checkedAt']);
  return next;
}

export function renameItem(db: Database, id: string, name: string, now = nowIso()): Database {
  const trimmed = name.trim();
  if (!trimmed) return db;
  const next = clone(db);
  const item = next.items.find((row) => row.id === id && row.deletedAt == null);
  if (!item) return db;
  // Renaming one list item must not rename the shared product line (and with it other items and price history).
  // The item is relinked to the product line that matches the new name, creating one when none exists.
  const folded = normalizeReceiptName(trimmed);
  let product = next.productLines.find((row) => row.deletedAt == null && normalizeReceiptName(row.name) === folded);
  if (!product) {
    product = {
      id: createId(),
      name: trimmed,
      jan: null,
      categoryId: guessCategory(trimmed),
      updatedAt: now,
      deletedAt: null,
    };
    next.productLines.push(product);
    pushOp(next, 'productLine', product.id, 'upsert', product, now);
  }
  item.name = trimmed;
  item.productLineId = product.id;
  item.categoryId = product.categoryId;
  item.updatedAt = now;
  touch(item, ['name', 'productLineId', 'categoryId'], now);
  pushOp(next, 'item', item.id, 'upsert', item, now, ['name', 'productLineId', 'categoryId']);
  return next;
}

export function deleteItem(db: Database, id: string, now = nowIso()): Database {
  return tombstone(db, 'items', 'item', id, now);
}

export function restoreItem(db: Database, id: string, now = nowIso()): Database {
  return restore(db, 'items', 'item', id, now);
}

export function addBranch(db: Database, chainName: string, branchName: string, now = nowIso()): { db: Database; branchId: string | null } {
  const chainLabel = chainName.trim();
  const branchLabel = branchName.trim();
  if (!chainLabel || !branchLabel) return { db, branchId: null };
  const next = clone(db);
  let chain = next.chains.find((row) => row.deletedAt == null && row.name === chainLabel);
  if (!chain) {
    chain = { id: createId(), name: chainLabel, updatedAt: now, deletedAt: null };
    next.chains.push(chain);
    pushOp(next, 'chain', chain.id, 'upsert', chain, now);
  }
  const branch: Branch = { id: createId(), chainId: chain.id, name: branchLabel, updatedAt: now, deletedAt: null };
  next.branches.push(branch);
  pushOp(next, 'branch', branch.id, 'upsert', branch, now);
  return { db: next, branchId: branch.id };
}

export function submitReceipt(
  db: Database,
  input: {
    imageHash: string;
    imageUri: string | null;
    source: ReceiptSource;
    branchId: string | null;
    purchaseDate: string | null;
    totalMinor: number | null;
    warnings: string[];
    now?: string;
  },
): { db: Database; result: { kind: 'duplicate'; receiptId: string } | { kind: 'created'; receiptId: string } | { kind: 'unverified' } } {
  // A path-based key cannot recognise the same photo picked twice (the picker copies it to a new cache file each time).
  if (!/^[0-9a-f]{64}$/.test(input.imageHash)) return { db, result: { kind: 'unverified' } };
  const existing = findActiveReceiptByHash(db.receipts, input.imageHash);
  if (existing) return { db, result: { kind: 'duplicate', receiptId: existing.id } };
  const now = nowIso(input.now);
  const next = clone(db);
  const receipt: Receipt = {
    id: createId(),
    imageHash: input.imageHash,
    imageUri: input.imageUri,
    branchId: input.branchId,
    purchaseDate: input.purchaseDate,
    totalMinor: input.totalMinor,
    currency: next.settings.currency,
    status: 'processing',
    source: input.source,
    rawText: '',
    cartDiscountMinor: 0,
    taxGroups: [],
    warnings: input.warnings,
    submittedAt: now,
    draftReadyAt: null,
    confirmedAt: null,
    processingMs: null,
    lines: [],
    updatedAt: now,
    deletedAt: null,
  };
  next.receipts.push(receipt);
  pushOp(next, 'receipt', receipt.id, 'upsert', receipt, now);
  pushEvent(next, METRIC.receiptSubmitted, { receiptId: receipt.id, duplicate: false }, now, 'self', `receipt_submitted:${receipt.id}`);
  return { db: next, result: { kind: 'created', receiptId: receipt.id } };
}

export function applyOcrText(db: Database, receiptId: string, rawText: string, now = nowIso()): Database {
  const next = clone(db);
  const receipt = activeReceipt(next, receiptId);
  if (!receipt || (receipt.status !== 'processing' && receipt.status !== 'draft_ready')) return db;
  const parsed = parseJapaneseReceipt(rawText);
  const chainId = next.branches.find((branch) => branch.id === receipt.branchId)?.chainId ?? null;
  const lines = applyMatches(
    parsed.lines.map((line) => blankReceiptLine(createId(), line)),
    { chainId, aliases: next.aliases, productLines: next.productLines },
  );
  receipt.rawText = rawText;
  receipt.lines = lines;
  receipt.cartDiscountMinor = parsed.cartDiscountMinor;
  receipt.taxGroups = parsed.taxGroups;
  if (!receipt.purchaseDate && parsed.purchaseDate) receipt.purchaseDate = parsed.purchaseDate;
  if (receipt.totalMinor == null && parsed.totalMinor != null) receipt.totalMinor = parsed.totalMinor;
  receipt.warnings = parsed.warnings;
  receipt.updatedAt = now;
  pushOp(next, 'receipt', receipt.id, 'upsert', receipt, now);
  return next;
}

export function setReceiptMeta(
  db: Database,
  receiptId: string,
  patch: { branchId?: string | null; purchaseDate?: string | null; totalMinor?: number | null },
  now = nowIso(),
): Database {
  const next = clone(db);
  const receipt = activeReceipt(next, receiptId);
  if (!receipt) return db;
  // After saving, the store and date are part of the price book; changing them here would make the two disagree.
  if (receipt.status === 'confirmed') return db;
  if (patch.branchId !== undefined) receipt.branchId = patch.branchId;
  if (patch.purchaseDate !== undefined) receipt.purchaseDate = patch.purchaseDate;
  if (patch.totalMinor !== undefined) receipt.totalMinor = patch.totalMinor;
  if (patch.branchId) {
    const chainId = next.branches.find((branch) => branch.id === patch.branchId)?.chainId ?? null;
    const rematched = applyMatches(receipt.lines, { chainId, aliases: next.aliases, productLines: next.productLines });
    receipt.lines = receipt.lines.map((line, index) => (line.confirmation === 'unreviewed' ? rematched[index] : line));
  }
  receipt.updatedAt = now;
  pushOp(next, 'receipt', receipt.id, 'upsert', receipt, now);
  return next;
}

export function updateReceiptLine(
  db: Database,
  receiptId: string,
  lineId: string,
  patch: Partial<Pick<ReceiptLine, 'pricePostDiscountMinor' | 'packCount' | 'sizeAmount' | 'sizeUnit' | 'taxBasis' | 'taxRate' | 'include'>>,
  now = nowIso(),
): Database {
  const next = clone(db);
  const receipt = activeReceipt(next, receiptId);
  const line = receipt?.lines.find((row) => row.id === lineId);
  if (!receipt || !line) return db;
  const before = { ...line };
  if (patch.pricePostDiscountMinor !== undefined) {
    line.pricePostDiscountMinor = patch.pricePostDiscountMinor;
    if (line.pricePreDiscountMinor == null) line.pricePreDiscountMinor = patch.pricePostDiscountMinor;
  }
  if (patch.packCount !== undefined) line.packCount = patch.packCount;
  if (patch.sizeAmount !== undefined) line.sizeAmount = patch.sizeAmount;
  if (patch.sizeUnit !== undefined) line.sizeUnit = patch.sizeUnit;
  if (patch.taxBasis !== undefined) line.taxBasis = patch.taxBasis;
  if (patch.taxRate !== undefined) line.taxRate = patch.taxRate;
  if (patch.include !== undefined && !line.uncertain) line.include = patch.include;
  line.sizeVerified = line.sizeAmount != null && line.sizeAmount > 0 && line.sizeUnit != null;
  Object.assign(line, recomputeLine(line));
  receipt.updatedAt = now;
  pushOp(next, 'receipt', receipt.id, 'upsert', receipt, now, lineEditFields(receipt, lineId, before, line, now));
  return next;
}

export function resolveReceiptLine(
  db: Database,
  receiptId: string,
  lineId: string,
  action: 'match' | 'create' | 'skip',
  productLineId: string | null,
  now = nowIso(),
): Database {
  const next = clone(db);
  const receipt = activeReceipt(next, receiptId);
  const index = receipt?.lines.findIndex((row) => row.id === lineId) ?? -1;
  if (!receipt || index < 0) return db;
  const line = receipt.lines[index];
  if (action === 'skip') {
    receipt.lines[index] = skipLine(line);
  } else if (action === 'match' && productLineId) {
    receipt.lines[index] = matchLine(line, productLineId);
    rememberAlias(next, receipt, line.normalizedName, productLineId, now);
  } else if (action === 'create') {
    const created: ProductLine = {
      id: createId(),
      name: line.normalizedName || line.rawName,
      jan: line.jan,
      categoryId: guessCategory(line.normalizedName || line.rawName),
      updatedAt: now,
      deletedAt: null,
    };
    next.productLines.push(created);
    pushOp(next, 'productLine', created.id, 'upsert', created, now);
    rememberAlias(next, receipt, line.normalizedName, created.id, now);
    receipt.lines[index] = createLineItem(line, created.id);
  } else {
    return db;
  }
  receipt.updatedAt = now;
  pushOp(next, 'receipt', receipt.id, 'upsert', receipt, now, lineEditFields(receipt, lineId, line, receipt.lines[index], now));
  return next;
}

export function markDraftReady(db: Database, receiptId: string, now = nowIso()): Database {
  const next = clone(db);
  const receipt = activeReceipt(next, receiptId);
  if (!receipt || receipt.status !== 'processing') return db;
  receipt.status = 'draft_ready';
  receipt.draftReadyAt = now;
  receipt.processingMs = Math.max(0, new Date(now).getTime() - new Date(receipt.submittedAt).getTime());
  receipt.updatedAt = now;
  pushOp(next, 'receipt', receipt.id, 'upsert', receipt, now);
  pushEvent(
    next,
    METRIC.receiptDraftReady,
    { receiptId: receipt.id, waitMs: receipt.processingMs },
    now,
    'self',
    `receipt_draft_ready:${receipt.id}`,
  );
  return next;
}

export function markNeedsRetake(db: Database, receiptId: string, now = nowIso()): Database {
  const next = clone(db);
  const receipt = activeReceipt(next, receiptId);
  if (!receipt || (receipt.status !== 'processing' && receipt.status !== 'draft_ready')) return db;
  receipt.status = 'needs_retake';
  receipt.updatedAt = now;
  pushOp(next, 'receipt', receipt.id, 'upsert', receipt, now);
  pushEvent(
    next,
    METRIC.receiptNeedsRetake,
    { receiptId: receipt.id, waitMs: Math.round(hoursBetween(receipt.submittedAt, now) * 3600000) },
    now,
    'self',
    `receipt_needs_retake:${receipt.id}`,
  );
  return next;
}

export function confirmReceipt(
  db: Database,
  receiptId: string,
  reviewStartedAt: string,
  now = nowIso(),
): { db: Database; saved: number; error: 'missing' | 'need_branch' | null } {
  const current = db.receipts.find((row) => row.id === receiptId && row.deletedAt == null);
  if (!current || current.status !== 'draft_ready') return { db, saved: 0, error: 'missing' };
  if (!current.branchId) return { db, saved: 0, error: 'need_branch' };
  const next = clone(db);
  const receipt = activeReceipt(next, receiptId);
  if (!receipt || !receipt.branchId) return { db, saved: 0, error: 'need_branch' };
  let saved = 0;
  for (const line of receipt.lines) {
    const observation = observationFromLine(next, receipt, line, now);
    if (!observation) continue;
    next.observations.push(observation);
    pushOp(next, 'observation', observation.id, 'upsert', observation, now);
    saved += 1;
  }
  receipt.status = 'confirmed';
  receipt.confirmedAt = now;
  receipt.updatedAt = now;
  pushOp(next, 'receipt', receipt.id, 'upsert', receipt, now);
  const waitMs = receipt.draftReadyAt ? new Date(now).getTime() - new Date(receipt.draftReadyAt).getTime() : null;
  const reviewMs = Math.max(0, new Date(now).getTime() - new Date(reviewStartedAt).getTime());
  pushEvent(
    next,
    METRIC.receiptConfirmed,
    { receiptId: receipt.id, savedLines: saved, waitMs, reviewMs },
    now,
    'self',
    `receipt_confirmed:${receipt.id}`,
  );
  return { db: next, saved, error: null };
}

export function addManualObservation(
  db: Database,
  input: {
    productLineId: string | null;
    name: string;
    branchId: string;
    priceMinor: number;
    basis: TaxBasis;
    rate: number | null;
    sizeAmount: number | null;
    sizeUnit: UnitCode | null;
    observedOn: string;
    receiptId?: string | null;
    now?: string;
  },
): Database {
  const now = nowIso(input.now);
  const next = clone(db);
  let productId = input.productLineId;
  if (!productId) {
    const trimmed = input.name.trim();
    if (!trimmed) return db;
    const product: ProductLine = {
      id: createId(),
      name: trimmed,
      jan: null,
      categoryId: guessCategory(trimmed),
      updatedAt: now,
      deletedAt: null,
    };
    next.productLines.push(product);
    pushOp(next, 'productLine', product.id, 'upsert', product, now);
    productId = product.id;
  }
  const sizeVerified = input.sizeAmount != null && input.sizeAmount > 0 && input.sizeUnit != null;
  const draft = blankReceiptLine(createId(), {
    rawName: input.name,
    normalizedName: normalizeReceiptName(input.name),
    productLineId: productId,
    pricePreDiscountMinor: input.priceMinor,
    pricePostDiscountMinor: input.priceMinor,
    taxBasis: input.basis,
    taxRate: input.rate,
    sizeAmount: input.sizeAmount,
    sizeUnit: input.sizeUnit,
    sizeVerified,
    uncertain: false,
    include: true,
    confirmation: 'created',
    packCount: 1,
  });
  const observation: PriceObservation = {
    id: createId(),
    productLineId: productId,
    branchId: input.branchId,
    receiptId: input.receiptId ?? null,
    receiptLineId: null,
    observedOn: input.observedOn,
    recordedAt: now,
    currency: next.settings.currency,
    pricePreDiscountMinor: input.priceMinor,
    discountMinor: 0,
    pricePostDiscountMinor: input.priceMinor,
    taxBasis: draft.taxBasis,
    taxRate: draft.taxRate,
    taxInclusiveMinor: draft.taxInclusiveMinor,
    taxEstimated: draft.taxEstimated,
    packCount: 1,
    sizeAmount: input.sizeAmount,
    sizeUnit: input.sizeUnit,
    sizeVerified,
    isPromo: false,
    comparable: isAutoComparable(draft),
    updatedAt: now,
    deletedAt: null,
  };
  next.observations.push(observation);
  pushOp(next, 'observation', observation.id, 'upsert', observation, now);
  return next;
}

export function logPriceView(db: Database, productLineId: string, now = nowIso()): Database {
  const next = clone(db);
  pushEvent(next, METRIC.priceHistoryViewed, { itemId: productLineId }, now, 'self');
  return next;
}

export function logCompare(db: Database, now = nowIso()): Database {
  const next = clone(db);
  pushEvent(next, METRIC.shelfCompareViewed, {}, now, 'self');
  return next;
}

export function logDecision(
  db: Database,
  input: { action: DecisionAction; itemId: string; priceMinor: number; source: 'price' | 'compare' },
  now = nowIso(),
): Database {
  const next = clone(db);
  pushEvent(
    next,
    METRIC.purchaseDecisionReported,
    { action: input.action, itemId: input.itemId, priceMinor: input.priceMinor, source: input.source },
    now,
    'self',
  );
  return next;
}

export function updateSettings(
  db: Database,
  patch: Partial<Pick<Database['settings'], 'locale' | 'currency' | 'householdName' | 'memberName' | 'offline' | 'pilotStartJst' | 'adsRemoved'>>,
  now = nowIso(),
): Database {
  const next = clone(db);
  const { currency: _ignored, ...allowed } = patch; // the pilot prices everything in yen
  void _ignored;
  const previousLocale = next.settings.locale;
  next.settings = { ...next.settings, ...allowed, currency: PILOT_CURRENCY, updatedAt: now };
  // Default and sample names follow the language; names the user typed stay as they are.
  if (patch.locale && patch.locale !== previousLocale) relocalizeDefaults(next, previousLocale, patch.locale);
  return next;
}

/**
 * Two devices that add the same item name while offline each create their own product line. After a merge,
 * collapse product lines with the same normalized name into the oldest one (tie: smallest id, so both devices
 * pick the same survivor) and re-point items, aliases, observations and receipt lines at it.
 */
function dedupeProductLines(db: Database): void {
  const groups = new Map<string, ProductLine[]>();
  for (const p of db.productLines) {
    if (p.deletedAt != null) continue;
    const key = normalizeReceiptName(p.name);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const remap = new Map<string, string>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((x, y) => x.updatedAt.localeCompare(y.updatedAt) || x.id.localeCompare(y.id));
    // Two products that share a name but carry different JANs are different products: never collapse those.
    const survivors: ProductLine[] = [];
    for (const candidate of sorted) {
      const target = survivors.find((sv) => !(sv.jan && candidate.jan && sv.jan !== candidate.jan));
      if (!target) {
        survivors.push(candidate);
        continue;
      }
      remap.set(candidate.id, target.id);
      candidate.deletedAt = candidate.updatedAt;
    }
  }
  if (remap.size === 0) return;
  const fix = <T extends { productLineId: string | null }>(row: T): T =>
    row.productLineId != null && remap.has(row.productLineId) ? { ...row, productLineId: remap.get(row.productLineId)! } : row;
  db.items = db.items.map(fix);
  db.aliases = db.aliases.map(fix);
  db.observations = db.observations.map(fix);
  db.receipts = db.receipts.map((r) => ({ ...r, lines: r.lines.map(fix) }));
}

export function applyRemoteOps(db: Database, ops: SyncOp[], cursor: string | null): Database {
  const next = clone(db);
  next.lists = applyOps(next.lists, ops, 'list');
  next.items = applyOps(next.items, ops, 'item');
  next.branches = applyOps(next.branches, ops, 'branch');
  next.chains = applyOps(next.chains, ops, 'chain');
  next.productLines = applyOps(next.productLines, ops, 'productLine');
  next.aliases = applyOps(next.aliases, ops, 'alias');
  next.observations = applyOps(next.observations, ops, 'observation');
  next.receipts = applyOps(next.receipts, ops, 'receipt');
  const known = new Set(next.events.map((event) => event.eventId));
  for (const op of ops) {
    if (op.entity !== 'event' || op.kind === 'delete') continue;
    const event = op.payload as unknown as MetricEvent;
    if (!event?.eventId || known.has(event.eventId)) continue;
    next.events.push(event);
    known.add(event.eventId);
  }
  const incomingIds = new Set(ops.map((op) => op.opId));
  next.outbox = next.outbox.filter((op) => !incomingIds.has(op.opId));
  dedupeProductLines(next);
  next.syncCursor = cursor ?? next.syncCursor;
  next.lastSyncError = null;
  return next;
}

export function ackOutbox(db: Database, opIds: string[]): Database {
  const drop = new Set(opIds);
  const next = clone(db);
  next.outbox = next.outbox.filter((op) => !drop.has(op.opId));
  next.lastSyncError = null;
  return next;
}

export function setSyncError(db: Database, message: string): Database {
  const next = clone(db);
  next.lastSyncError = message;
  return next;
}

/**
 * An invite carries no household data: only which household to join and a server-issued token.
 * Everything else arrives through the household's own sync log once the server has added the device.
 */
export interface HouseholdInvite {
  version: 2;
  kind: 'gionho-invite';
  exportedAt: string;
  householdId: string;
  householdName: string;
  token: string | null;
}

export function exportInvite(db: Database, now = nowIso(), token: string | null = null): HouseholdInvite {
  return {
    version: 2,
    kind: 'gionho-invite',
    exportedAt: now,
    householdId: db.settings.householdId,
    householdName: householdDisplayName(db.settings),
    token,
  };
}

const ENTITY_KEYS: Array<[keyof Pick<Database, 'chains' | 'branches' | 'productLines' | 'aliases' | 'lists' | 'items' | 'observations' | 'receipts'>, SyncEntity]> = [
  ['chains', 'chain'],
  ['branches', 'branch'],
  ['productLines', 'productLine'],
  ['aliases', 'alias'],
  ['lists', 'list'],
  ['items', 'item'],
  ['observations', 'observation'],
  ['receipts', 'receipt'],
];

/**
 * Every local row as an op for the current household. Op ids are deterministic so uploading twice is harmless.
 * Used on first connection to a server and when joining a household, so local history is not lost.
 */
export function reenqueueAll(db: Database, includeEvents: boolean): SyncOp[] {
  const householdId = db.settings.householdId;
  const ops: SyncOp[] = [];
  for (const [key, entity] of ENTITY_KEYS) {
    for (const row of db[key] as Versioned[]) {
      ops.push({
        opId: `sync:${householdId}:${entity}:${row.id}:${row.updatedAt}:${row.deletedAt ?? 'live'}`,
        householdId,
        deviceId: db.settings.deviceId,
        entity,
        entityId: row.id,
        updatedAt: row.updatedAt,
        kind: row.deletedAt ? 'delete' : 'upsert',
        payload: row as unknown as Record<string, unknown>,
      });
    }
  }
  if (includeEvents) {
    for (const event of db.events) {
      ops.push({
        opId: `sync:${householdId}:event:${event.eventId}`,
        householdId,
        deviceId: db.settings.deviceId,
        entity: 'event',
        entityId: event.eventId,
        updatedAt: event.timestamp,
        kind: 'upsert',
        payload: event as unknown as Record<string, unknown>,
      });
    }
  }
  return ops;
}

/** The server now knows this household: upload everything once. */
export function markRemoteReady(db: Database): Database {
  const next = clone(db);
  next.remoteHouseholdId = next.settings.householdId;
  next.outbox = reenqueueAll(next, true);
  next.outboxCompacted = false;
  return next;
}

/**
 * Join another household. The cursor is reset (it belonged to the old household's log), the old outbox is
 * discarded, and this device's own rows are re-addressed to the new household so none are lost or mis-routed.
 */
export function applyInvite(db: Database, invite: HouseholdInvite, now = nowIso()): Database {
  const next = clone(db);
  next.settings = { ...next.settings, householdId: invite.householdId, householdName: invite.householdName, updatedAt: now };
  // The joiner's pilot window starts on the JST day it joined.
  next.settings.pilotStartJst = jstCalendarDate(now);
  next.syncCursor = null;
  next.lastSyncError = null;
  next.remoteHouseholdId = invite.householdId; // the server added us when the token was redeemed
  // Keep the joiner's own pilot metric events, re-addressed to the household it joined.
  next.events = next.events.map((event) => ({ ...event, householdId: invite.householdId }));
  next.outbox = reenqueueAll(next, false);
  return next;
}

function observationFromLine(db: Database, receipt: Receipt, line: ReceiptLine, now: string): PriceObservation | null {
  if (!line.include || line.uncertain || line.confirmation === 'skipped' || !line.productLineId) return null;
  const paid = line.pricePostDiscountMinor ?? line.pricePreDiscountMinor;
  if (paid == null || !receipt.branchId) return null;
  return {
    // Deterministic: the same synced draft confirmed on two devices collapses into one observation on merge.
    id: `obs:${receipt.id}:${line.id}`,
    productLineId: line.productLineId,
    branchId: receipt.branchId,
    receiptId: receipt.id,
    receiptLineId: line.id,
    observedOn: receipt.purchaseDate ?? now.slice(0, 10),
    recordedAt: now,
    currency: db.settings.currency,
    pricePreDiscountMinor: line.pricePreDiscountMinor,
    discountMinor: line.discountMinor,
    pricePostDiscountMinor: paid,
    taxBasis: line.taxBasis,
    taxRate: line.taxRate,
    taxInclusiveMinor: line.taxInclusiveMinor,
    taxEstimated: line.taxEstimated,
    packCount: line.packCount,
    sizeAmount: line.sizeAmount,
    sizeUnit: line.sizeUnit,
    sizeVerified: line.sizeVerified,
    isPromo: line.isPromo,
    comparable: isAutoComparable(line),
    updatedAt: now,
    deletedAt: null,
  };
}

function rememberAlias(db: Database, receipt: Receipt, normalizedName: string, productLineId: string, now: string): void {
  const chainId = db.branches.find((branch) => branch.id === receipt.branchId)?.chainId;
  if (!chainId || !normalizedName) return;
  const existing = db.aliases.find(
    (alias) => alias.deletedAt == null && alias.chainId === chainId && alias.normalizedName === normalizedName,
  );
  if (existing) {
    existing.confirmed = true;
    existing.productLineId = productLineId;
    existing.updatedAt = now;
    pushOp(db, 'alias', existing.id, 'upsert', existing, now);
    return;
  }
  const alias = {
    id: createId(),
    chainId,
    normalizedName,
    productLineId,
    confirmed: true,
    updatedAt: now,
    deletedAt: null,
  };
  db.aliases.push(alias);
  pushOp(db, 'alias', alias.id, 'upsert', alias, now);
}

function activeReceipt(db: Database, id: string): Receipt | undefined {
  return db.receipts.find((row) => row.id === id && row.deletedAt == null);
}

function tombstone<K extends 'lists' | 'items'>(db: Database, key: K, entity: SyncEntity, id: string, now: string): Database {
  const next = clone(db);
  const row = (next[key] as Versioned[]).find((item) => item.id === id && item.deletedAt == null);
  if (!row) return db;
  row.deletedAt = now;
  row.updatedAt = now;
  pushOp(next, entity, id, 'delete', row, now);
  return next;
}

function restore<K extends 'lists' | 'items'>(db: Database, key: K, entity: SyncEntity, id: string, now: string): Database {
  const next = clone(db);
  const row = (next[key] as Versioned[]).find((item) => item.id === id);
  if (!row) return db;
  row.deletedAt = null;
  row.updatedAt = now;
  row.fieldTimes = { ...(row.fieldTimes ?? {}), restored: now };
  pushOp(next, entity, id, 'restore', row, now);
  return next;
}

export function ensureProduct(db: Database, name: string, now = nowIso()): { db: Database; productLineId: string | null } {
  const trimmed = name.trim();
  if (!trimmed) return { db, productLineId: null };
  const folded = normalizeReceiptName(trimmed);
  const existing = db.productLines.find((row) => row.deletedAt == null && normalizeReceiptName(row.name) === folded);
  if (existing) return { db, productLineId: existing.id };
  const next = clone(db);
  const product: ProductLine = {
    id: createId(),
    name: trimmed,
    jan: null,
    categoryId: guessCategory(trimmed),
    updatedAt: now,
    deletedAt: null,
  };
  next.productLines.push(product);
  pushOp(next, 'productLine', product.id, 'upsert', product, now);
  return { db: next, productLineId: product.id };
}

export function currencyOf(db: Database): CurrencyCode {
  return db.settings.currency;
}
