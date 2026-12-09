import type { HouseholdInvite } from '@/data/mutations';

const PREFIX = 'gionho://join/';

/** `gionho://join/<token>?h=<householdId>&n=<household name>` — a link, not a data dump. */
export function encodeInvite(invite: HouseholdInvite): string {
  if (!invite.token) return '';
  const query = new URLSearchParams({ h: invite.householdId, n: invite.householdName });
  return `${PREFIX}${encodeURIComponent(invite.token)}?${query.toString()}`;
}

export function decodeInvite(text: string): HouseholdInvite | null {
  try {
    const trimmed = text.trim();
    if (!trimmed.startsWith(PREFIX)) return null;
    const rest = trimmed.slice(PREFIX.length);
    const [rawToken, rawQuery = ''] = rest.split('?');
    const token = decodeURIComponent(rawToken);
    const query = new URLSearchParams(rawQuery);
    if (!token) return null;
    return {
      version: 2,
      kind: 'gionho-invite',
      exportedAt: new Date().toISOString(),
      householdId: query.get('h') ?? '',
      householdName: query.get('n') ?? '',
      token,
    };
  } catch {
    return null;
  }
}
