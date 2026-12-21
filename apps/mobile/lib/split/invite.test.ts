import { describe, expect, it } from 'vitest';
import { APP_JOIN, WEB_JOIN, buildInviteLink, inviteMessage, parseInviteLink, type SplitInvite } from './invite';

const inv: SplitInvite = {
  groupId: 'grp_1',
  groupName: 'Flat 4B & friends',
  token: 'abc123token',
  keyHex: 'ab'.repeat(32),
  config: { url: 'https://abc.supabase.co', anonKey: 'sb_publishable_abcdefghijklmnopqrstu' },
  memberId: 'mem_7',
};

describe('join links', () => {
  it('round trip through the app link and the web link', () => {
    const { app, web } = buildInviteLink(inv);
    expect(app.startsWith(`${APP_JOIN}?`)).toBe(true);
    expect(web.startsWith(`${WEB_JOIN}?`)).toBe(true);
    expect(parseInviteLink(app)).toEqual(inv);
    expect(parseInviteLink(web)).toEqual(inv);
    const { memberId: _m, ...noMember } = inv;
    expect(parseInviteLink(buildInviteLink(noMember).app)).toEqual(noMember);
  });

  it('keeps the invite, key and name after the #, never in the part a server sees', () => {
    const { web } = buildInviteLink(inv);
    const [before, after] = web.split('#');
    expect(before).not.toContain('abc123token');
    expect(before).not.toContain('Flat');
    expect(after).toContain('t=abc123token');
    expect(after).toContain('k=');
    expect(after).not.toContain('ab'.repeat(32));
  });

  it('finds the link inside a chat message and reads it when the # part moved into the query', () => {
    const { web } = buildInviteLink(inv);
    expect(parseInviteLink(inviteMessage('Flat', web, 'Ali'))).toEqual(inv);
    expect(parseInviteLink(web.replace('#', '&'))).toEqual(inv);
    expect(parseInviteLink(buildInviteLink(inv).app.replace('tijori://', 'tijori-test://'))).toEqual(inv);
  });

  it('refuses broken or unsafe links', () => {
    const { app } = buildInviteLink(inv);
    expect(parseInviteLink('hello')).toBeNull();
    expect(parseInviteLink(app.replace(/t=[^&]+&?/, ''))).toBeNull();
    expect(parseInviteLink(app.replace(/k=[^&]+/, 'k=AAAA'))).toBeNull();
    expect(parseInviteLink(app.replace(/k=[^&]+/, 'k=%%%'))).toBeNull();
    expect(parseInviteLink(app.replace(/k=[^&]+/, 'k=!!'))).toBeNull();
    expect(parseInviteLink(app.replace(/u=[^&]+/, 'u=ftp%3A%2F%2Fnope'))).toBeNull();
    // a secret key in a link is never taken
    const secret = buildInviteLink({ ...inv, config: { ...inv.config, anonKey: 'sb_secret_abcdefghijklmnopqrstuvwxyz' } }).app;
    expect(parseInviteLink(secret)).toBeNull();
  });

  it('a plain message for the share sheet', () => {
    expect(inviteMessage('Goa trip', 'https://x')).toBe('Join "Goa trip" on Tijori to split bills with me.\n\n1. Get the app: https://tijori-zeta.vercel.app/download\n2. Then tap this link: https://x');
    expect(inviteMessage('Goa trip', 'https://x', 'Ali')).toMatch(/^Hi Ali! Join "Goa trip" .*tap this link: https:\/\/x$/s);
  });
});
