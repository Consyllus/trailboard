import { App, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import { APP_VERSION } from '../../shared/version.js';

/**
 * 宿主桥接：双模支持 Antigravity Sidecar（window.sidecar）与标准 MCP Apps。
 * 在 Sidecar 模式下可读取左侧当前对话 ID 并原生跳转对话、打开宿主文档浏览器。
 */

export type ToolCaller = <T = any>(name: string, args?: Record<string, unknown>) => Promise<T | null>;

interface SidecarBridge {
  conversationId?: string;
  fetch?: typeof fetch;
  ui?: {
    toggleConversation?: (conversationId: string) => Promise<unknown> | void;
    toggleAuxPane?: (opts: { tabType: 'fileView' | 'browserView'; uri: string }) => Promise<unknown> | void;
  };
}

function getSidecar(): SidecarBridge | null {
  try {
    const sc = (window as any).sidecar as SidecarBridge | undefined;
    return sc && typeof sc === 'object' ? sc : null;
  } catch {
    return null;
  }
}

export function isSidecarMode(): boolean {
  return Boolean(getSidecar());
}

function sidecarFetch(input: string, init?: RequestInit): Promise<Response> {
  const sc = getSidecar();
  const fn = sc?.fetch ? sc.fetch.bind(sc) : fetch;
  return fn(input, init);
}

export function applyTheme(theme?: string): void {
  if (!theme) return;
  applyDocumentTheme(theme as 'light' | 'dark');
  document.documentElement.setAttribute('data-theme', theme);
}

/** Sidecar 模式下根据宿主注入的 CSS 变量或系统偏好同步明暗属性 */
export function syncSidecarTheme(): void {
  try {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
    const m = bg.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) {
      const hex = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      applyTheme(lum < 0.5 ? 'dark' : 'light');
      return;
    }
    const rgb = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgb) {
      const lum = (0.299 * Number(rgb[1]) + 0.587 * Number(rgb[2]) + 0.114 * Number(rgb[3])) / 255;
      applyTheme(lum < 0.5 ? 'dark' : 'light');
      return;
    }
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      applyTheme('dark');
    } else {
      applyTheme('light');
    }
  } catch {
    // ignore
  }
}

export function createHostApp(): App {
  return new App({ name: 'Trailboard', version: APP_VERSION }, {});
}

export function makeToolCaller(app: App | null): ToolCaller {
  return async (name, args = {}) => {
    if (isSidecarMode()) {
      const res = await sidecarFetch('/api/tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, args }),
      });
      if (!res.ok) throw new Error(`请求失败（HTTP ${res.status}）`);
      const data = (await res.json()) as { structuredContent?: unknown; isError?: boolean; text?: string };
      if (data.structuredContent !== null && data.structuredContent !== undefined) {
        return data.structuredContent as any;
      }
      return (data.isError ? { ok: false, error: data.text || '操作失败' } : null) as any;
    }
    if (!app) return null;
    const res = await app.callServerTool({ name, arguments: args });
    return (res?.structuredContent ?? null) as any;
  };
}

export function applyHostContext(ctx: { theme?: string; styles?: { variables?: Record<string, string | undefined> } } | undefined): void {
  if (ctx?.theme) applyTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables as any);
}

/** 读取当前左侧宿主对话 ID（Sidecar 注入或 URL 参数） */
export function getHostConversationId(): string {
  try {
    const fromSidecar = String(getSidecar()?.conversationId || '').trim();
    if (fromSidecar) return fromSidecar;
    const params = new URLSearchParams(window.location.search);
    return String(params.get('conversationId') || '').trim();
  } catch {
    return '';
  }
}

/** 向 Sidecar 后端解析当前左侧宿主对话 ID 与标题（冷启动无参数时自动兜底最近对话） */
export async function resolveHostConversation(): Promise<{ ok: boolean; conversationId: string; title: string }> {
  const localId = getHostConversationId();
  if (!isSidecarMode()) {
    return { ok: Boolean(localId), conversationId: localId, title: '' };
  }
  try {
    const qs = localId ? `?conversationId=${encodeURIComponent(localId)}` : '';
    const res = await sidecarFetch(`/api/host-conversation${qs}`, { method: 'GET' });
    if (!res.ok) return { ok: Boolean(localId), conversationId: localId, title: '' };
    const data = (await res.json()) as { ok?: boolean; conversationId?: string; title?: string };
    const cid = String(data.conversationId || localId || '').trim();
    return { ok: Boolean(cid), conversationId: cid, title: String(data.title || '').trim() };
  } catch {
    return { ok: Boolean(localId), conversationId: localId, title: '' };
  }
}

/**
 * 用 Antigravity 自己的文档浏览器在侧边窗格打开文件。
 */
export async function openFileInHost(app: App | null, uri: string): Promise<boolean> {
  const sc = getSidecar();
  if (sc?.ui?.toggleAuxPane) {
    try {
      await Promise.resolve(sc.ui.toggleAuxPane({ tabType: 'fileView', uri }));
      return true;
    } catch {
      return false;
    }
  }
  if (!app) return false;
  try {
    const res = await (app as any).request(
      { method: 'com.google.antigravity/toggle-aux-pane', params: { tabType: 'fileView', uri } },
      z.object({ isError: z.boolean().optional() }).passthrough()
    );
    return !res?.isError;
  } catch {
    return false;
  }
}

/** 在左侧 Antigravity 宿主切换到指定对话（参考 md-notes 的 toggleConversation） */
export async function openConversationInHost(conversationId: string): Promise<boolean> {
  const cid = conversationId.trim();
  if (!cid) return false;
  const sc = getSidecar();
  if (sc?.ui?.toggleConversation) {
    try {
      await Promise.resolve(sc.ui.toggleConversation(cid));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/** 在系统浏览器中打开 http/https 外链 */
export async function openExternalLink(app: App | null, url: string): Promise<boolean> {
  if (!/^https?:\/\//i.test(url)) return false;
  if (isSidecarMode()) {
    try {
      window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    } catch {
      return false;
    }
  }
  if (!app) return false;
  try {
    const res = await app.openLink({ url });
    return !res?.isError;
  } catch {
    return false;
  }
}
