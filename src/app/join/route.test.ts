import { describe, expect, it } from 'vitest';
import { decodeInvite } from '@/data/inviteCodec';

describe('join deep link', () => {
  it('a link built the way the join/[token] route rebuilds it decodes to the same token and household', () => {
    const token = 'abc123';
    const query = new URLSearchParams({ h: 'hh-1', n: 'Tanaka' }).toString();
    const link = `gionho://join/${encodeURIComponent(token)}?${query}`;
    expect(decodeInvite(link)).toMatchObject({ token: 'abc123', householdId: 'hh-1', householdName: 'Tanaka' });
  });
});
