import type { SyncOp } from '@/domain/types';

export interface SyncTransport {
  readonly id: 'local' | 'supabase';
  push(ops: SyncOp[]): Promise<void>;
  pull(cursor: string | null, householdId: string): Promise<{ ops: SyncOp[]; cursor: string | null }>;
}

/** One device. Push acknowledges the local outbox. Pull is empty until a real backend is configured. */
export class LocalSyncTransport implements SyncTransport {
  readonly id = 'local' as const;
  async push(): Promise<void> {}
  async pull(cursor: string | null): Promise<{ ops: SyncOp[]; cursor: string | null }> {
    return { ops: [], cursor };
  }
}

/**
 * PostgREST transport. Active only when both public env vars are set.
 * The anon key is not a household login. Turn on RLS before any shared build.
 */
export class SupabaseSyncTransport implements SyncTransport {
  readonly id = 'supabase' as const;
  constructor(
    private readonly url: string,
    private readonly anonKey: string,
  ) {}

  async push(ops: SyncOp[]): Promise<void> {
    if (ops.length === 0) return;
    const response = await fetch(`${this.url}/rest/v1/sync_ops`, {
      method: 'POST',
      headers: this.headers({ Prefer: 'resolution=ignore-duplicates' }),
      body: JSON.stringify(ops.map(toRow)),
    });
    if (!response.ok) throw new Error(await response.text());
  }

  async pull(cursor: string | null, householdId: string): Promise<{ ops: SyncOp[]; cursor: string | null }> {
    const since = cursor ?? '1970-01-01T00:00:00.000Z';
    const query = new URLSearchParams({
      select: '*',
      household_id: `eq.${householdId}`,
      updated_at: `gt.${since}`,
      order: 'updated_at.asc',
    });
    const response = await fetch(`${this.url}/rest/v1/sync_ops?${query.toString()}`, { headers: this.headers() });
    if (!response.ok) throw new Error(await response.text());
    const rows = (await response.json()) as Row[];
    const ops = rows.map(fromRow);
    const nextCursor = rows.length > 0 ? rows[rows.length - 1].updated_at : cursor;
    return { ops, cursor: nextCursor };
  }

  private headers(extra?: Record<string, string>): HeadersInit {
    return {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.anonKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }
}

export function createSyncTransport(): SyncTransport {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anonKey) return new SupabaseSyncTransport(url, anonKey);
  return new LocalSyncTransport();
}

interface Row {
  op_id: string;
  household_id: string;
  device_id: string;
  entity: SyncOp['entity'];
  entity_id: string;
  updated_at: string;
  kind: SyncOp['kind'];
  payload: Record<string, unknown>;
}

function toRow(op: SyncOp): Row {
  return {
    op_id: op.opId,
    household_id: op.householdId,
    device_id: op.deviceId,
    entity: op.entity,
    entity_id: op.entityId,
    updated_at: op.updatedAt,
    kind: op.kind,
    payload: op.payload,
  };
}

function fromRow(row: Row): SyncOp {
  return {
    opId: row.op_id,
    householdId: row.household_id,
    deviceId: row.device_id,
    entity: row.entity,
    entityId: row.entity_id,
    updatedAt: row.updated_at,
    kind: row.kind,
    payload: row.payload,
  };
}
