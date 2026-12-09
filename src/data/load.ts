import type { Database } from '@/domain/types';
import { PILOT_CURRENCY } from '@/domain/money';

export type LoadResult = { ok: true; db: Database } | { ok: false; reason: 'unreadable' | 'newer_version' };

/**
 * Read the stored document. Never silently replaces it: callers back up the raw text when this fails.
 * Add a `case` here when `version` is bumped so old data is migrated, not dropped.
 */
export function loadDatabase(raw: string): LoadResult {
  let parsed: Database;
  try {
    parsed = JSON.parse(raw) as Database;
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.settings?.householdId) return { ok: false, reason: 'unreadable' };
  if (typeof parsed.version === 'number' && parsed.version > 1) return { ok: false, reason: 'newer_version' };
  if (parsed.version !== 1) return { ok: false, reason: 'unreadable' };
  // Pilot rule: prices are always yen. Older documents may carry another currency setting.
  parsed.settings.currency = PILOT_CURRENCY;
  parsed.outbox = parsed.outbox ?? [];
  parsed.events = parsed.events ?? [];
  return { ok: true, db: parsed };
}

export function backupKey(now: number): string {
  return `gionho.household.backup.${now}`;
}
