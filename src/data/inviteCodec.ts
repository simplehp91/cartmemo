import type { HouseholdInvite } from '@/data/mutations';

export function encodeInvite(invite: HouseholdInvite): string {
  const bytes = new TextEncoder().encode(JSON.stringify(invite));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `gionho-invite:${btoa(binary)}`;
}

export function decodeInvite(text: string): HouseholdInvite | null {
  try {
    const trimmed = text.trim();
    const json = trimmed.startsWith('gionho-invite:') ? decodeBase64(trimmed.slice('gionho-invite:'.length)) : trimmed;
    const parsed = JSON.parse(json) as HouseholdInvite;
    if (parsed.kind !== 'gionho-invite' || parsed.version !== 1 || !parsed.householdId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function decodeBase64(payload: string): string {
  const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
