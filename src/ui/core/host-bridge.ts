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
  agent?: {
    sendMessage?: (text: string) => Promise<unknown> | void;
  };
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

function parseCssRgb(raw: string): [number, number, number] | null {
  const s = raw.trim();
  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const hex = hexMatch[1].length === 3 ? hexMatch[1].split('').map((c) => c + c).join('') : hexMatch[1];
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  const rgbMatch = s.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)/i);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  return null;
}

function luminance([r, g, b]: [number, number, number]): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Sidecar 模式下基于实际渲染后的 body 背景色判定明暗主题（兼容 oklch/hsl/hex/rgb），
 * 卡片背景直接复用宿主注入的 --card / --popover / --input 变量，不做人工提亮。
 */
export function syncSidecarTheme(): void {
  try {
    const rootStyle = getComputedStyle(document.documentElement);
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const rgb = parseCssRgb(bodyBg) || parseCssRgb(rootStyle.getPropertyValue('--background'));
    const dark = rgb ? luminance(rgb) < 0.5 : Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    applyTheme(dark ? 'dark' : 'light');
  } catch {
    // ignore
  }
}

/** 监听宿主主题变化（Sidecar 动态更新 style/class 或系统配色切换） */
export function observeSidecarTheme(onChange: () => void): () => void {
  const mo = new MutationObserver(() => onChange());
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  const onMq = () => onChange();
  mq?.addEventListener?.('change', onMq);
  const t1 = window.setTimeout(onChange, 80);
  const t2 = window.setTimeout(onChange, 400);
  return () => {
    mo.disconnect();
    mq?.removeEventListener?.('change', onMq);
    window.clearTimeout(t1);
    window.clearTimeout(t2);
  };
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

/** 向当前左侧宿主对话发送一条消息（Sidecar agent.sendMessage 或 MCP Apps sendMessage） */
export async function sendMessageToHost(app: App | null, text: string): Promise<boolean> {
  const prompt = text.trim();
  if (!prompt) return false;
  const sc = getSidecar();
  if (typeof sc?.agent?.sendMessage === 'function') {
    try {
      await Promise.resolve(sc.agent.sendMessage(prompt));
      return true;
    } catch {
      return false;
    }
  }
  if (!app) return false;
  try {
    const caps = (app as any).getHostCapabilities?.();
    if (caps && !caps.message) return false;
    const res = await (app as any).sendMessage({
      role: 'user',
      content: [{ type: 'text', text: prompt }],
    });
    return !res?.isError;
  } catch {
    return false;
  }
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
