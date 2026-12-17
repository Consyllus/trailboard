import { INVITE_PREFIX } from '../../../../shared/projects.js';

export interface InvitePayload {
  url: string;
  remoteId: string;
  token: string;
  title: string;
}

export function encodeInvite(p: InvitePayload): string {
  const json = JSON.stringify({ v: 1, u: p.url, i: p.remoteId, t: p.token, n: p.title });
  return INVITE_PREFIX + Buffer.from(json, 'utf8').toString('base64url');
}

export function decodeInvite(code: string): InvitePayload | null {
  try {
    const raw = code.trim();
    const b64 = raw.startsWith(INVITE_PREFIX) ? raw.slice(INVITE_PREFIX.length) : raw;
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (typeof parsed?.u === 'string' && typeof parsed?.i === 'string' && typeof parsed?.t === 'string') {
      return { url: parsed.u, remoteId: parsed.i, token: parsed.t, title: String(parsed.n || '共享项目') };
    }
    return null;
  } catch {
    return null;
  }
}
