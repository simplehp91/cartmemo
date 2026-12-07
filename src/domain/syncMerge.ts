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

function applyOne<T extends Versioned>(current: T | null, op: SyncOp): T | null {
  const payload = op.payload as unknown as T;
  if (op.kind === 'delete') {
    const base = current ?? payload;
    return {
      ...base,
      id: op.entityId,
      deletedAt: current?.deletedAt ?? op.updatedAt,
      updatedAt: current && current.updatedAt > op.updatedAt ? current.updatedAt : op.updatedAt,
    };
  }
  if (current?.deletedAt) {
    if (op.kind === 'restore' && op.updatedAt > current.deletedAt) {
      return { ...payload, id: op.entityId, deletedAt: null, updatedAt: op.updatedAt };
    }
    return current;
  }
  if (current && current.updatedAt > op.updatedAt) return current;
  return { ...payload, id: op.entityId, deletedAt: null, updatedAt: op.updatedAt };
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
