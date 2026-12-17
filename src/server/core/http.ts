import { execFileSync } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';

export interface HttpResponse {
  status: number;
  text: string;
}

/** 展开 Node fetch / undici 错误的底层 cause，避免只看到笼统的 "fetch failed" */
export function describeNetworkError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const parts: string[] = [err.message];
  let cur: any = (err as any).cause;
  let depth = 0;
  while (cur && depth < 3) {
    const piece = [cur.code, cur.message].filter(Boolean).join(': ');
    if (piece && !parts.includes(piece)) parts.push(piece);
    cur = cur.cause;
    depth++;
  }
  return parts.join(' → ');
}

let winProxyCache: { at: number; url: string | null } | undefined;

function readWindowsProxy(): string | null {
  if (process.platform !== 'win32') return null;
  if (winProxyCache && Date.now() - winProxyCache.at < 15000) return winProxyCache.url;
  let url: string | null = null;
  try {
    const out = execFileSync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyEnable'],
      { encoding: 'utf8', timeout: 1500, windowsHide: true }
    );
    if (/0x1\b/i.test(out)) {
      const srv = execFileSync(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyServer'],
        { encoding: 'utf8', timeout: 1500, windowsHide: true }
      );
      const m = srv.match(/ProxyServer\s+REG_\w+\s+(.+)/i);
      if (m) {
        let raw = m[1].trim();
        if (raw.includes('=')) {
          const httpsPart = raw.split(';').find((s) => s.toLowerCase().startsWith('https='));
          const httpPart = raw.split(';').find((s) => s.toLowerCase().startsWith('http='));
          raw = (httpsPart || httpPart || '').split('=')[1] || '';
        }
        if (raw) url = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
      }
    }
  } catch {
    // 忽略注册表读取失败
  }
  winProxyCache = { at: Date.now(), url };
  return url;
}

function resolveProxyUrl(): string | null {
  const env = (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '').trim();
  if (env) return /^https?:\/\//i.test(env) ? env : `http://${env}`;
  return readWindowsProxy();
}

/** 通过 HTTP CONNECT 隧道发单次 HTTPS 请求 */
function requestViaProxy(
  targetUrl: string,
  proxyUrl: string,
  method: 'POST' | 'GET',
  body: string | undefined,
  extraHeaders: Record<string, string>,
  timeoutMs: number
): Promise<{ status: number; location?: string; body: Buffer }> {
  const target = new URL(targetUrl);
  const proxy = new URL(proxyUrl);
  const targetPort = Number(target.port) || 443;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`请求超时 (${timeoutMs}ms)`)), timeoutMs);
    const done = (fn: () => void) => {
      clearTimeout(timer);
      fn();
    };

    const connectReq = http.request({
      host: proxy.hostname,
      port: Number(proxy.port) || 80,
      method: 'CONNECT',
      path: `${target.hostname}:${targetPort}`,
      headers: { Host: `${target.hostname}:${targetPort}` },
    });

    connectReq.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        done(() => reject(new Error(`代理 CONNECT 失败 (HTTP ${res.statusCode})`)));
        return;
      }
      const tlsSocket = tls.connect({ socket, servername: target.hostname });
      const headers: Record<string, string | number> = { Host: target.host, ...extraHeaders };
      if (method === 'POST' && body !== undefined) {
        headers['Content-Type'] = 'text/plain;charset=utf-8';
        headers['Content-Length'] = Buffer.byteLength(body, 'utf8');
      }
      const req = https.request(
        {
          host: target.hostname,
          port: targetPort,
          path: target.pathname + target.search,
          method,
          headers,
          createConnection: () => tlsSocket,
        },
        (resp) => {
          const chunks: Buffer[] = [];
          resp.on('data', (c) => chunks.push(c));
          resp.on('end', () => {
            const loc = Array.isArray(resp.headers.location) ? resp.headers.location[0] : resp.headers.location;
            done(() => resolve({ status: resp.statusCode || 0, location: loc, body: Buffer.concat(chunks) }));
          });
          resp.on('error', (e) => done(() => reject(e)));
        }
      );
      req.on('error', (e) => done(() => reject(e)));
      if (method === 'POST' && body !== undefined) req.write(body);
      req.end();
    });

    connectReq.on('error', (e) => done(() => reject(e)));
    connectReq.end();
  });
}

async function sendWithRedirects(
  url: string,
  method: 'POST' | 'GET',
  body: string | undefined,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<{ status: number; body: Buffer }> {
  const proxy = resolveProxyUrl();
  if (!proxy) {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      headers: method === 'POST' ? { 'Content-Type': 'text/plain;charset=utf-8', ...headers } : headers,
      ...(method === 'POST' && body !== undefined ? { body } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
  }

  let currentUrl = url;
  let currentMethod = method;
  let currentBody = body;
  for (let i = 0; i < 8; i++) {
    const res = await requestViaProxy(currentUrl, proxy, currentMethod, currentBody, headers, timeoutMs);
    if (res.status >= 300 && res.status < 400 && res.location) {
      currentUrl = new URL(res.location, currentUrl).href;
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      continue;
    }
    return { status: res.status, body: res.body };
  }
  throw new Error('重定向次数过多');
}

/** 发送 POST JSON，自动跟随 Google Apps Script 的 302 重定向，并兼容环境变量 / Windows 系统代理 */
export async function postJson(url: string, payload: unknown, timeoutMs = 30000): Promise<HttpResponse> {
  const res = await sendWithRedirects(url, 'POST', JSON.stringify(payload), {}, timeoutMs);
  return { status: res.status, text: res.body.toString('utf8') };
}

/** 发送 GET 请求获取二进制或文本，兼容代理与 302 跳转（用于 GitHub API / Release ZIP 下载） */
export async function getBuffer(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 30000
): Promise<{ status: number; body: Buffer }> {
  return sendWithRedirects(url, 'GET', undefined, headers, timeoutMs);
}
