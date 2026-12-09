import type { SyncOp } from '@/domain/types';

export interface SyncTransport {
  readonly id: 'local' | 'supabase';
  push(ops: SyncOp[]): Promise<void>;
  /** `cursor` is the server-assigned sequence number of the last op already pulled. */
  pull(cursor: string | null, householdId: string): Promise<{ ops: SyncOp[]; cursor: string | null }>;
  /** Make the household exist on the server with this device as a member. Idempotent. */
  ensureHousehold(householdId: string, name: string): Promise<void>;
  /** Server-issued, expiring, single-use invite token for a household this device belongs to. */
  createInvite(householdId: string): Promise<string>;
  /** Redeem an invite token; resolves to the household id the server added this device to. */
  joinHousehold(token: string): Promise<string>;
}

/** One device, no server. Nothing to push or pull; invites need a server. */
export class LocalSyncTransport implements SyncTransport {
  readonly id = 'local' as const;
  async push(): Promise<void> {}
  async pull(cursor: string | null): Promise<{ ops: SyncOp[]; cursor: string | null }> {
    return { ops: [], cursor };
  }
  async ensureHousehold(): Promise<void> {}
  async createInvite(): Promise<string> {
    throw new Error('no_server');
  }
  async joinHousehold(): Promise<string> {
    throw new Error('no_server');
  }
}

interface Session {
  accessToken: string;
  userId: string;
}

export interface SessionStore {
  read(): Session | null;
  write(session: Session | null): void;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const PAGE = 500;
const OVERLAP_SEQS = 200n;

function rewind(seq: string): string {
  try {
    const n = BigInt(seq) - OVERLAP_SEQS;
    return n > 0n ? n.toString() : '0';
  } catch {
    return '0';
  }
}

/**
 * Supabase REST transport. Each device signs in anonymously (a real auth.uid()), so row-level
 * security can restrict sync_ops to households the device is a member of (docs/supabase.sql).
 * The pull cursor is the server's `seq`, never a client clock, so ops written offline with old
 * timestamps are still delivered to peers that already pulled past them.
 */
export class SupabaseSyncTransport implements SyncTransport {
  readonly id = 'supabase' as const;
  private session: Session | null;
  private delivered = new Set<string>();

  constructor(
    private readonly url: string,
    private readonly anonKey: string,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
    private readonly sessions: SessionStore = memorySessionStore(),
  ) {
    this.session = sessions.read();
  }

  async push(ops: SyncOp[]): Promise<void> {
    if (ops.length === 0) return;
    await this.rest('/rest/v1/sync_ops', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(ops.map(toRow)),
    });
  }

  async pull(cursor: string | null, householdId: string): Promise<{ ops: SyncOp[]; cursor: string | null }> {
    // Overlap window: `seq` is an identity value handed out at INSERT, so a row with a lower seq can commit
    // after a reader already passed it (two devices pushing at the same moment). Re-reading the last
    // OVERLAP_SEQS seqs catches those; applying an op twice is harmless (ops are deduped by opId).
    const high = cursor ?? '0';
    let last = rewind(high);
    const ops: SyncOp[] = [];
    for (;;) {
      const query = new URLSearchParams({
        select: '*',
        household_id: `eq.${householdId}`,
        seq: `gt.${last}`,
        order: 'seq.asc',
        limit: String(PAGE),
      });
      const rows = (await (await this.rest(`/rest/v1/sync_ops?${query.toString()}`, { method: 'GET' })).json()) as Row[];
      for (const row of rows) ops.push(fromRow(row));
      if (rows.length > 0) last = String(rows[rows.length - 1].seq);
      if (rows.length < PAGE) break;
    }
    // Only hand back ops this transport has not delivered before. Without this an idle poll re-returns the whole
    // overlap window every time, and the app would rewrite its database every 2 s. A late-committing lower seq has a
    // new opId, so it is still delivered. After a restart the set is empty and the window is delivered once more,
    // which is harmless because applying an op twice does not change the result.
    const fresh = ops.filter((op) => !this.delivered.has(op.opId));
    for (const op of ops) this.delivered.add(op.opId);
    if (this.delivered.size > 5000) this.delivered = new Set([...this.delivered].slice(-2500));
    const advanced = ops.length > 0 && BigInt(last) > BigInt(high);
    return { ops: fresh, cursor: advanced ? last : cursor };
  }

  async ensureHousehold(householdId: string, name: string): Promise<void> {
    await this.rpc('create_household', { p_id: householdId, p_name: name });
  }

  async createInvite(householdId: string): Promise<string> {
    const token = await (await this.rpc('create_invite', { p_household: householdId })).json();
    if (typeof token !== 'string' || !token) throw new Error('invite_failed');
    return token;
  }

  async joinHousehold(token: string): Promise<string> {
    const id = await (await this.rpc('join_household', { p_token: token })).json();
    if (typeof id !== 'string' || !id) throw new Error('invite_invalid');
    return id;
  }

  private rpc(name: string, args: Record<string, unknown>): Promise<Response> {
    return this.rest(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });
  }

  private async signIn(): Promise<Session> {
    const response = await this.fetchImpl(`${this.url}/auth/v1/signup`, {
      method: 'POST',
      headers: { apikey: this.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!response.ok) throw new Error(`auth: ${await response.text()}`);
    const body = (await response.json()) as { access_token: string; user: { id: string } };
    const session = { accessToken: body.access_token, userId: body.user.id };
    this.session = session;
    this.sessions.write(session);
    return session;
  }

  private async rest(path: string, init: RequestInit & { headers?: Record<string, string> }): Promise<Response> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const session = this.session ?? (await this.signIn());
      const response = await this.fetchImpl(`${this.url}${path}`, {
        ...init,
        headers: {
          apikey: this.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
          ...init.headers,
        },
      });
      if (response.status === 401 && attempt === 0) {
        this.session = null;
        this.sessions.write(null);
        continue;
      }
      if (!response.ok) throw new Error(await response.text());
      return response;
    }
    throw new Error('auth');
  }
}

export function memorySessionStore(): SessionStore {
  let held: Session | null = null;
  return {
    read: () => held,
    write: (session) => {
      held = session;
    },
  };
}

let shared: SyncTransport | null = null;

export function createSyncTransport(): SyncTransport {
  if (shared) return shared;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anonKey) {
    shared = new SupabaseSyncTransport(url, anonKey, undefined, persistentSessionStore());
  } else {
    shared = new LocalSyncTransport();
  }
  return shared;
}

function persistentSessionStore(): SessionStore {
  const KEY = 'gionho.session.v1';
  return {
    read: () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const raw = (require('./storage') as typeof import('./storage')).readKey(KEY);
        return raw ? (JSON.parse(raw) as Session) : null;
      } catch {
        return null;
      }
    },
    write: (session) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        (require('./storage') as typeof import('./storage')).writeKey(KEY, session ? JSON.stringify(session) : '');
      } catch {
        /* a lost session only means signing in again */
      }
    },
  };
}

interface Row {
  seq: number | string;
  op_id: string;
  household_id: string;
  device_id: string;
  entity: SyncOp['entity'];
  entity_id: string;
  updated_at: string;
  kind: SyncOp['kind'];
  payload: Record<string, unknown>;
  fields?: string[] | null;
}

function toRow(op: SyncOp): Omit<Row, 'seq'> {
  return {
    op_id: op.opId,
    household_id: op.householdId,
    device_id: op.deviceId,
    entity: op.entity,
    entity_id: op.entityId,
    updated_at: op.updatedAt,
    kind: op.kind,
    payload: op.payload,
    fields: op.fields ?? null,
  };
}

function fromRow(row: Row): SyncOp {
  return {
    opId: row.op_id,
    householdId: row.household_id,
    deviceId: row.device_id,
    entity: row.entity,
    entityId: row.entity_id,
    // Postgres returns +00:00 and trimmed milliseconds; normalise so string order matches time order.
    updatedAt: new Date(row.updated_at).toISOString(),
    kind: row.kind,
    payload: row.payload,
    ...(row.fields ? { fields: row.fields } : {}),
  };
}
