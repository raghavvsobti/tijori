import { describe, expect, it } from 'vitest';
import { toBase64Url, utf8 } from './bytes';
import { checkProject, cleanConfig, cleanKey, cleanUrl, isSecretKey, makePhoneCode, readCallback, readPhoneCode } from './auth';

const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${toBase64Url(utf8(JSON.stringify({ role, iss: 'supabase' })))}.c2lnbmF0dXJl`;
const PUB = 'sb_publishable_JlpfxdnUA_sudeXrLt0123456789';

describe('project address', () => {
  it('takes the address however it was pasted', () => {
    for (const raw of [
      'https://kgsonjanlnxeznuxgldv.supabase.co',
      'https://kgsonjanlnxeznuxgldv.supabase.co/',
      ' https://kgsonjanlnxeznuxgldv.supabase.co \n',
      'https://kgsonjanlnxeznuxgldv.supabase.co/auth/v1/callback',
      'https://kgsonjanlnxeznuxgldv.supabase.co/rest/v1/',
      'kgsonjanlnxeznuxgldv.supabase.co',
      'HTTPS://KGSONJANLNXEZNUXGLDV.supabase.co',
      'https://kgsonjanlnxeznuxgldv. supabase.co',
    ])
      expect(cleanUrl(raw), raw).toBe('https://kgsonjanlnxeznuxgldv.supabase.co');
    expect(cleanUrl('https://localhost.test:54321/x')).toBe('https://localhost.test:54321');
  });
  it('refuses what is no https address', () => {
    for (const raw of ['', 'http://abc.supabase.co', 'abc', 'ftp://abc.supabase.co', 'https://', PUB]) expect(cleanUrl(raw), raw).toBeNull();
  });
});

describe('project key', () => {
  it('takes the new publishable key and the old anon key, dropping pasted spaces and line breaks', () => {
    expect(cleanKey(` ${PUB.slice(0, 20)}\n${PUB.slice(20)} `)).toBe(PUB);
    expect(cleanConfig('abcd.supabase.co', PUB)).toEqual({ url: 'https://abcd.supabase.co', anonKey: PUB });
    expect(cleanConfig('https://abcd.supabase.co', jwt('anon'))?.anonKey).toBe(jwt('anon'));
  });
  it('refuses a short key and any secret key', () => {
    expect(cleanKey('sb_publishable_')).toBeNull();
    expect(isSecretKey('sb_secret_abcdefghijklmnopqrstuvwxyz')).toBe(true);
    expect(isSecretKey(jwt('service_role'))).toBe(true);
    expect(isSecretKey(jwt('anon'))).toBe(false);
    expect(isSecretKey(PUB)).toBe(false);
    expect(isSecretKey('eyJ.not-json.x')).toBe(false);
    expect(cleanConfig('https://abcd.supabase.co', jwt('service_role'))).toBeNull();
    expect(cleanConfig('https://abcd.supabase.co', 'sb_secret_abcdefghijklmnopqrstuvwxyz')).toBeNull();
  });
});

describe('phone code and app link', () => {
  it('carries the project and an invite, and survives line breaks from a chat app', () => {
    const config = { url: 'https://abcd.supabase.co', anonKey: PUB };
    const code = makePhoneCode(config, 'inv-1');
    expect(readPhoneCode(`${code.slice(0, 30)}\n ${code.slice(30)}`)).toEqual({ config, invite: 'inv-1' });
    expect(readPhoneCode(makePhoneCode(config))).toEqual({ config });
    expect(readPhoneCode('TJ1.broken')).toBeNull();
    expect(readPhoneCode('hello')).toBeNull();
  });
  it('reads what Google sends back', () => {
    expect(readCallback({ code: 'abc' })).toEqual({ code: 'abc' });
    expect(readCallback({ error: 'access_denied', error_description: 'User+said+no' })).toEqual({ error: 'User said no' });
    expect(readCallback({})).toBeNull();
  });
});

describe('checking a project before sign-in', () => {
  const config = { url: 'https://abcd.supabase.co', anonKey: 'sb_publishable_0123456789abcdef' };
  const reply = (status: number, json: unknown) => async () => ({ ok: status < 300, status, json: async () => json, text: async () => JSON.stringify(json) });
  it('passes when the key fits and Google is on', async () => {
    expect(await checkProject(config, reply(200, { external: { google: true } }))).toBeNull();
  });
  it('names what is wrong', async () => {
    expect(await checkProject(config, reply(401, { message: 'Invalid API key' }))).toMatch(/does not belong to this project/);
    expect(await checkProject(config, reply(404, {}))).toMatch(/No Supabase project/);
    expect(await checkProject(config, reply(200, { external: { google: false } }))).toMatch(/Google sign-in is off/);
    expect(await checkProject(config, reply(500, {}))).toMatch(/HTTP 500/);
    expect(
      await checkProject(config, async () => {
        throw new Error('offline');
      }),
    ).toMatch(/Could not reach/);
  });
});
