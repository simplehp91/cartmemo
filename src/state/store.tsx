import { getLocales } from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { decodeInvite, encodeInvite } from '@/data/inviteCodec';
import {
  ackOutbox,
  addBranch,
  addItem,
  addList,
  addManualObservation,
  applyInvite,
  markRemoteReady,
  applyOcrText,
  applyRemoteOps,
  confirmReceipt,
  deleteItem,
  deleteList,
  ensureProduct,
  exportInvite,
  logCompare,
  logDecision,
  logPriceView,
  markDraftReady,
  markNeedsRetake,
  renameItem,
  renameList,
  resolveReceiptLine,
  restoreItem,
  restoreList,
  setItemChecked,
  setReceiptMeta,
  setSyncError,
  submitReceipt,
  updateReceiptLine,
  updateSettings,
  type HouseholdInvite,
} from '@/data/mutations';
import { householdDisplayName } from '@/data/localeData';
import { createDemoDatabase, createPilotDatabase, localeFromDevice } from '@/data/seed';
import { readRaw, writeKey, writeRaw } from '@/data/storage';
import { backupKey, loadDatabase } from '@/data/load';
import { createSyncTransport } from '@/data/syncTransport';
import { translate, type MessageKey } from '@/i18n/messages';
import type { CurrencyCode, Database, DecisionAction, LocaleCode, ReceiptLine, ReceiptSource, TaxBasis, UnitCode } from '@/domain/types';

interface UndoState {
  text: string;
  run: () => void;
}

interface HouseholdApi {
  ready: boolean;
  db: Database | null;
  locale: LocaleCode;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  undo: UndoState | null;
  dismissUndo: () => void;
  addList: (name: string) => void;
  renameList: (id: string, name: string) => void;
  deleteList: (id: string) => void;
  addItem: (listId: string, name: string) => void;
  toggleItem: (id: string) => void;
  deleteItem: (id: string) => void;
  renameItem: (id: string, name: string) => void;
  addBranch: (chainName: string, branchName: string) => void;
  submitReceipt: (input: {
    imageHash: string;
    imageUri: string | null;
    source: ReceiptSource;
    branchId: string | null;
    purchaseDate: string | null;
    totalMinor: number | null;
    warnings: string[];
  }) => { kind: 'duplicate' | 'created'; receiptId: string } | { kind: 'unverified' };
  setReceiptMeta: (receiptId: string, patch: { branchId?: string | null; purchaseDate?: string | null; totalMinor?: number | null }) => void;
  updateLine: (receiptId: string, lineId: string, patch: Partial<Pick<ReceiptLine, 'pricePostDiscountMinor' | 'packCount' | 'sizeAmount' | 'sizeUnit' | 'taxBasis' | 'taxRate' | 'include'>>) => void;
  resolveLine: (receiptId: string, lineId: string, action: 'match' | 'create' | 'skip', productLineId?: string | null) => void;
  confirmReceipt: (receiptId: string, reviewStartedAt: string) => { saved: number; error: 'missing' | 'need_branch' | null };
  markDraftReady: (receiptId: string) => void;
  markNeedsRetake: (receiptId: string) => void;
  applyOcrText: (receiptId: string, rawText: string) => void;
  addManualPrice: (input: {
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
  }) => void;
  logPriceView: (productLineId: string) => void;
  logCompare: () => void;
  logDecision: (input: { action: DecisionAction; itemId: string; priceMinor: number; source: 'price' | 'compare' }) => void;
  ensureProduct: (name: string) => string | null;
  setLocale: (locale: LocaleCode) => void;
  setHouseholdName: (name: string) => void;
  setMemberName: (name: string) => void;
  setOffline: (offline: boolean) => void;
  setPilotStart: (pilotStartJst: string) => void;
  purchaseRemoveAds: () => void;
  /** Server-issued invite link, or null when no server is configured / the request failed. */
  inviteText: () => Promise<string | null>;
  joinInvite: (text: string) => Promise<boolean>;
  /** Set when stored data could not be read and was kept as a backup instead of being replaced. */
  loadNotice: 'unreadable' | 'newer_version' | null;
  flush: () => Promise<void>;
}

const HouseholdContext = createContext<HouseholdApi | null>(null);

function deviceLocale(): LocaleCode {
  try {
    return localeFromDevice(getLocales()[0]?.languageCode);
  } catch {
    return 'en';
  }
}

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const fallbackLocale = useState(deviceLocale)[0];
  const [db, setDb] = useState<Database | null>(null);
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [loadNotice, setLoadNotice] = useState<'unreadable' | 'newer_version' | null>(null);
  const dbRef = useRef<Database | null>(null);
  const revision = useRef(0);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commit = useCallback((next: Database) => {
    revision.current += 1;
    dbRef.current = next;
    setDb(next);
    writeRaw(JSON.stringify(next));
  }, []);

  const showUndo = useCallback((text: string, run: () => void) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo({ text, run });
    undoTimer.current = setTimeout(() => setUndo(null), Number(process.env.EXPO_PUBLIC_UNDO_MS) || 5000);
  }, []);

  const flush = useCallback(async () => {
    const snapshot = dbRef.current;
    if (!snapshot || snapshot.settings.offline) return;
    const pushedIds = snapshot.outbox.map((op) => op.opId);
    try {
      const transport = createSyncTransport();
      if (transport.id === 'local') return; // one device: nothing to push, nothing to pull; keep the outbox for a later server
      let working = snapshot;
      if (working.remoteHouseholdId !== working.settings.householdId) {
        await transport.ensureHousehold(working.settings.householdId, householdDisplayName(working.settings));
        working = markRemoteReady(dbRef.current ?? working);
        commit(working);
      }
      const outbox = working.outbox;
      pushedIds.splice(0, pushedIds.length, ...outbox.map((op) => op.opId));
      if (outbox.length > 0) await transport.push(outbox);
      const pulled = await transport.pull(working.syncCursor, working.settings.householdId);
      if (pushedIds.length === 0 && pulled.ops.length === 0) return;
      const latest = dbRef.current;
      if (!latest) return;
      const stillThere = pushedIds.filter((id) => latest.outbox.some((op) => op.opId === id));
      const acked = ackOutbox(latest, stillThere);
      const merged = applyRemoteOps(acked, pulled.ops, pulled.cursor ?? acked.syncCursor);
      commit(merged);
    } catch (error) {
      const latest = dbRef.current;
      const message = error instanceof Error ? error.message : 'sync';
      if (!latest || latest.lastSyncError === message) return;
      commit(setSyncError(latest, message));
    }
  }, [commit]);

  useEffect(() => {
    const raw = readRaw();
    if (raw) {
      const loaded = loadDatabase(raw);
      if (loaded.ok) {
        dbRef.current = loaded.db;
        setDb(loaded.db);
        return;
      }
      // Never overwrite data we could not read: keep it under a backup key first and tell the user.
      writeKey(backupKey(Date.now()), raw);
      setLoadNotice(loaded.reason);
    }
    const now = new Date().toISOString();
    commit(
      process.env.EXPO_PUBLIC_DEMO_SEED === '1'
        ? createDemoDatabase({ now, locale: fallbackLocale })
        : createPilotDatabase({ now, locale: fallbackLocale }),
    );
  }, [commit, fallbackLocale]);

  useEffect(() => {
    const timer = setInterval(() => {
      void flush();
    }, 2000);
    return () => clearInterval(timer);
  }, [flush]);

  const locale = db?.settings.locale ?? fallbackLocale;
  const t = useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);

  const api = useMemo<HouseholdApi>(() => {
    const withDb = (update: (current: Database) => Database) => {
      const current = dbRef.current;
      if (!current) return;
      commit(update(current));
    };
    return {
      ready: db != null,
      db,
      locale,
      t,
      undo,
      dismissUndo: () => setUndo(null),
      addList: (name) => withDb((current) => addList(current, name)),
      renameList: (id, name) => withDb((current) => renameList(current, id, name)),
      deleteList: (id) => {
        const current = dbRef.current;
        if (!current) return;
        commit(deleteList(current, id));
        showUndo(t('deletedList'), () => {
          const latest = dbRef.current;
          if (latest) commit(restoreList(latest, id));
        });
      },
      addItem: (listId, name) => withDb((current) => addItem(current, listId, name)),
      toggleItem: (id) => {
        const current = dbRef.current;
        const item = current?.items.find((row) => row.id === id && row.deletedAt == null);
        if (!current || !item) return;
        const previous = item.checked;
        commit(setItemChecked(current, id, !previous));
        showUndo(t('undoCheck'), () => {
          const latest = dbRef.current;
          if (latest) commit(setItemChecked(latest, id, previous));
        });
      },
      deleteItem: (id) => {
        const current = dbRef.current;
        if (!current) return;
        commit(deleteItem(current, id));
        showUndo(t('deletedItem'), () => {
          const latest = dbRef.current;
          if (latest) commit(restoreItem(latest, id));
        });
      },
      renameItem: (id, name) => withDb((current) => renameItem(current, id, name)),
      addBranch: (chainName, branchName) => {
        const current = dbRef.current;
        if (!current) return;
        commit(addBranch(current, chainName, branchName).db);
      },
      submitReceipt: (input) => {
        const current = dbRef.current;
        if (!current) return { kind: 'unverified' as const };
        const result = submitReceipt(current, input);
        if (result.result.kind === 'created') commit(result.db);
        return result.result;
      },
      setReceiptMeta: (receiptId, patch) => withDb((current) => setReceiptMeta(current, receiptId, patch)),
      updateLine: (receiptId, lineId, patch) => withDb((current) => updateReceiptLine(current, receiptId, lineId, patch)),
      resolveLine: (receiptId, lineId, action, productLineId) =>
        withDb((current) => resolveReceiptLine(current, receiptId, lineId, action, productLineId ?? null)),
      confirmReceipt: (receiptId, reviewStartedAt) => {
        const current = dbRef.current;
        if (!current) return { saved: 0, error: 'missing' as const };
        const result = confirmReceipt(current, receiptId, reviewStartedAt);
        if (!result.error) commit(result.db);
        return { saved: result.saved, error: result.error };
      },
      markDraftReady: (receiptId) => withDb((current) => markDraftReady(current, receiptId)),
      markNeedsRetake: (receiptId) => withDb((current) => markNeedsRetake(current, receiptId)),
      applyOcrText: (receiptId, rawText) => withDb((current) => applyOcrText(current, receiptId, rawText)),
      addManualPrice: (input) => withDb((current) => addManualObservation(current, input)),
      logPriceView: (productLineId) => withDb((current) => logPriceView(current, productLineId)),
      logCompare: () => withDb((current) => logCompare(current)),
      logDecision: (input) => withDb((current) => logDecision(current, input)),
      ensureProduct: (name) => {
        const current = dbRef.current;
        if (!current) return null;
        const result = ensureProduct(current, name);
        if (result.db !== current) commit(result.db);
        return result.productLineId;
      },
      setLocale: (next) => withDb((current) => updateSettings(current, { locale: next })),
      setHouseholdName: (householdName) => withDb((current) => updateSettings(current, { householdName })),
      setMemberName: (memberName) => withDb((current) => updateSettings(current, { memberName })),
      setOffline: (offline) => withDb((current) => updateSettings(current, { offline })),
      setPilotStart: (pilotStartJst) => withDb((current) => updateSettings(current, { pilotStartJst })),
      purchaseRemoveAds: () => withDb((current) => updateSettings(current, { adsRemoved: true })),
      inviteText: async () => {
        const current = dbRef.current;
        const transport = createSyncTransport();
        if (!current || transport.id === 'local') return null;
        try {
          if (current.remoteHouseholdId !== current.settings.householdId) {
            await transport.ensureHousehold(current.settings.householdId, householdDisplayName(current.settings));
            commit(markRemoteReady(dbRef.current ?? current));
          }
          const token = await transport.createInvite(current.settings.householdId);
          return encodeInvite(exportInvite(dbRef.current ?? current, undefined, token));
        } catch {
          return null;
        }
      },
      joinInvite: async (text) => {
        const current = dbRef.current;
        const invite: HouseholdInvite | null = decodeInvite(text);
        const transport = createSyncTransport();
        if (!current || !invite?.token || transport.id === 'local') return false;
        try {
          const householdId = await transport.joinHousehold(invite.token);
          commit(applyInvite(dbRef.current ?? current, { ...invite, householdId }));
          return true;
        } catch {
          return false;
        }
      },
      loadNotice,
      flush,
    };
  }, [commit, db, flush, loadNotice, locale, showUndo, t, undo]);

  return <HouseholdContext.Provider value={api}>{children}</HouseholdContext.Provider>;
}

export function useHousehold(): HouseholdApi {
  const value = useContext(HouseholdContext);
  if (!value) throw new Error('useHousehold must be used inside HouseholdProvider');
  return value;
}
