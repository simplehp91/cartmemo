import type { SyncKind, SyncOp, Versioned } from './types';

/**
 * Last write wins until a delete. A later upsert from another device does not
 * resurrect a tombstone. Only an explicit restore (undo) newer than the delete does.
 * The same op id is applied once.
 */
export function applyOps<T extends Versioned>(records: T[], ops: SyncOp[], entity: SyncOp['entity']): T[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  const seen = new Set<string>();
  const relevant = ops.filter((op) => op.entity === entity && !seen.has(op.opId) && !!seen.add(op.opId));
  const groups = new Map<string, SyncOp[]>();
  for (const op of relevant) {
    const list = groups.get(op.entityId) ?? [];
    list.push(op);
    groups.set(op.entityId, list);
  }

  for (const [id, list] of groups) {
    list.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.opId.localeCompare(b.opId));
    let current = byId.get(id) ?? null;
    for (const op of list) current = applyOne(current, op);
    if (current) byId.set(id, current);
  }
  return [...byId.values()];
}

/** Merge only the fields this op changed, each against that field's own last-write time. */
function mergeFields<T extends Versioned>(current: T, payload: T, op: SyncOp): T {
  const next = { ...current } as Record<string, unknown> & Versioned;
  const times = { ...(current.fieldTimes ?? {}) };
  for (const field of op.fields ?? []) {
    if (field.startsWith('line:')) continue; // handled per receipt line below
    const last = times[field] ?? times['*'] ?? '';
    if (last > op.updatedAt) continue;
    next[field] = (payload as unknown as Record<string, unknown>)[field];
    times[field] = op.updatedAt;
  }
  next.fieldTimes = times;
  next.updatedAt = current.updatedAt > op.updatedAt ? current.updatedAt : op.updatedAt;
  next.deletedAt = null;
  return next as unknown as T;
}

/**
 * Receipt-line edits travel as `line:<lineId>:<field>` entries in op.fields, so two people editing different
 * lines (or different fields of one line) of the same draft do not overwrite each other. Line times live in
 * receipt.fieldTimes under the same key. A line the receiver does not have yet is appended from the payload.
 */
function mergeReceiptLines(current: ReceiptLike, payload: ReceiptLike, merged: ReceiptLike, op: SyncOp): ReceiptLike {
  const lineFields = (op.fields ?? []).filter((f) => f.startsWith('line:'));
  if (lineFields.length === 0) return merged;
  const times = { ...(merged.fieldTimes ?? {}) };
  const lines = (merged.lines ?? []).map((l) => ({ ...l }));
  for (const key of lineFields) {
    const [, lineId, field] = key.split(':');
    const source = (payload.lines ?? []).find((l) => l.id === lineId);
    if (!source) continue;
    let target = lines.find((l) => l.id === lineId);
    if (!target) {
      lines.push({ ...source });
      times[key] = op.updatedAt;
      continue;
    }
    const last = times[key] ?? times['*'] ?? '';
    if (last > op.updatedAt) continue;
    target[field] = source[field];
    times[key] = op.updatedAt;
  }
  return { ...merged, lines, fieldTimes: times };
}

interface ReceiptLike extends Versioned {
  lines?: (Record<string, unknown> & { id: string })[];
}

function applyOne<T extends Versioned>(current: T | null, op: SyncOp): T | null {
  const payload = op.payload as unknown as T;
  if (op.kind === 'delete') {
    // An old delete that is echoed again (overlap re-pull) must not undo a later restore/undo: if the record is
    // alive and was written after the delete, the delete is stale.
    // Only an explicit later restore protects the record; a later tick/rename from another device does not.
    const restoredAt = current?.fieldTimes?.['restored'];
    if (current && !current.deletedAt && restoredAt && restoredAt > op.updatedAt) return current;
    const base = current ?? payload;
    return {
      ...base,
      id: op.entityId,
      deletedAt: current?.deletedAt ?? op.updatedAt,
      updatedAt: current && current.updatedAt > op.updatedAt ? current.updatedAt : op.updatedAt,
    };
  }
  if (op.kind === 'restore' && current && !current.deletedAt) {
    // Re-delivered restore for a record that is already alive: nothing to change (keeps field times intact).
    return current;
  }
  if (current?.deletedAt) {
    if (op.kind === 'restore' && op.updatedAt > current.deletedAt) {
      const restored = { ...payload, id: op.entityId, deletedAt: null, updatedAt: op.updatedAt } as T;
      restored.fieldTimes = { ...(current.fieldTimes ?? {}), ...(payload.fieldTimes ?? {}), restored: op.updatedAt };
      return restored;
    }
    return current;
  }
  if (op.fields && op.fields.length > 0 && current) {
    const merged = mergeFields(current, payload, op);
    return op.entity === 'receipt' ? mergeReceiptLines(current as never, payload as never, merged as never, op) as unknown as T : merged;
  }
  if (current && current.updatedAt > op.updatedAt) return current;
  const times = op.fields ? Object.fromEntries(op.fields.map((field) => [field, op.updatedAt])) : { '*': op.updatedAt };
  return { ...payload, fieldTimes: times, id: op.entityId, deletedAt: null, updatedAt: op.updatedAt };
}

export function dedupeOps(ops: SyncOp[]): SyncOp[] {
  const seen = new Set<string>();
  return ops.filter((op) => {
    if (seen.has(op.opId)) return false;
    seen.add(op.opId);
    return true;
  });
}

export function opKindAfterDelete(kind: SyncKind): SyncKind {
  return kind;
}
