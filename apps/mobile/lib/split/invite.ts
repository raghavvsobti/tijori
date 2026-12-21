import { cleanConfig, isSecretKey, type CloudConfig } from '../cloud/auth';
import { fromBase64, fromHex, toBase64Url, toHex } from '../cloud/bytes';

/**
 * Join links for SplitMoney groups.
 *
 *   tijori://split/join?g=<group id>&u=<project url>&a=<public key>[&m=<member id>]#t=<invite>&k=<group key>&n=<group name>
 *
 * The part after # never goes to any server: browsers and apps keep it on the phone. It holds the invite, the group's
 * data key and the group name. The part before # only says where the group lives. The same link also works as
 * https://<web app>/split/join?...#..., which opens the web app or, with app links, the phone app.
 */

export const APP_JOIN = 'tijori://split/join';
/** The web app. Android opens these links in the Tijori app when it is installed (see public/.well-known/assetlinks.json). */
export const WEB_HOST = 'tijori-zeta.vercel.app';
export const WEB_JOIN = `https://${WEB_HOST}/split/join`;

export interface SplitInvite {
  groupId: string;
  groupName: string;
  /** One-time-per-person token the server checks. */
  token: string;
  /** The group's data key, hex. */
  keyHex: string;
  /** Where the group lives. */
  config: CloudConfig;
  /** For a friend added by name: the member they are, so the app can pick it for them. */
  memberId?: string;
}

const enc = (o: Record<string, string | undefined>): string =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v!)}`)
    .join('&');

function dec(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of s.split('&')) {
    if (!part) continue;
    const at = part.indexOf('=');
    const k = at < 0 ? part : part.slice(0, at);
    const v = at < 0 ? '' : part.slice(at + 1);
    try {
      out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    } catch {
      /* a broken piece is skipped */
    }
  }
  return out;
}

/** The app link and the web link for an invite. Put `app` in a QR code; share `web` in chats, since chat apps only make https links tappable. */
export function buildInviteLink(inv: SplitInvite, web = WEB_JOIN): { app: string; web: string } {
  const query = enc({ g: inv.groupId, u: inv.config.url, a: inv.config.anonKey, m: inv.memberId });
  const hash = enc({ t: inv.token, k: toBase64Url(fromHex(inv.keyHex)), n: inv.groupName });
  return { app: `${APP_JOIN}?${query}#${hash}`, web: `${web}?${query}#${hash}` };
}

/** Finds and reads a join link anywhere in pasted text or a scanned code. Null when it is not a good link. */
export function parseInviteLink(text: string): SplitInvite | null {
  const m = /(?:tijori(?:-test)?:\/\/|https?:\/\/[^\s/?#]+\/)split\/join\S*/i.exec(text.trim());
  if (!m) return null;
  const url = m[0];
  const hashAt = url.indexOf('#');
  const queryAt = url.indexOf('?');
  const query = queryAt >= 0 ? url.slice(queryAt + 1, hashAt >= 0 && hashAt > queryAt ? hashAt : undefined) : '';
  const hash = hashAt >= 0 ? url.slice(hashAt + 1) : '';
  // Some apps move the # part into the query. Read both.
  const p = { ...dec(query), ...dec(hash) };
  if (!p.g || !p.t || !p.k || !p.u || !p.a) return null;
  if (isSecretKey(p.a)) return null;
  const config = cleanConfig(p.u, p.a);
  if (!config) return null;
  let keyHex: string;
  try {
    const key = fromBase64(p.k);
    if (key.length !== 32) return null;
    keyHex = toHex(key);
  } catch {
    return null;
  }
  return { groupId: p.g, groupName: (p.n ?? '').slice(0, 80) || 'Group', token: p.t, keyHex, config, ...(p.m ? { memberId: p.m } : {}) };
}

/** The message to send with a link, in plain words. */
export function inviteMessage(groupName: string, link: string, forName?: string): string {
  const hi = forName ? `Hi ${forName}! ` : '';
  return `${hi}Join "${groupName}" on Tijori to split bills with me.\n\n1. Get the app: https://${WEB_HOST}/download\n2. Then tap this link: ${link}`;
}
