import { App, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import { APP_VERSION } from '../../shared/version.js';

/**
 * 宿主桥接：MCP Apps 连接、调用本插件工具、用宿主文档浏览器打开文件。
 * 与业务无关，所有模块共用。
 */

export type ToolCaller = <T = any>(name: string, args?: Record<string, unknown>) => Promise<T | null>;

export function applyTheme(theme?: string): void {
  if (!theme) return;
  applyDocumentTheme(theme as 'light' | 'dark');
  document.documentElement.setAttribute('data-theme', theme);
}

export function createHostApp(): App {
  return new App({ name: 'Trailboard', version: APP_VERSION }, {});
}

export function makeToolCaller(app: App | null): ToolCaller {
  return async (name, args = {}) => {
    if (!app) return null;
    const res = await app.callServerTool({ name, arguments: args });
    return (res?.structuredContent ?? null) as any;
  };
}

export function applyHostContext(ctx: { theme?: string; styles?: { variables?: Record<string, string | undefined> } } | undefined): void {
  if (ctx?.theme) applyTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables as any);
}

/**
 * 用 Antigravity 自己的文档浏览器在侧边窗格打开文件（Antigravity 扩展方法）。
 * 返回 false 表示宿主无法打开（非 Antigravity 宿主、非工作区文件或全局视图）。
 */
export async function openFileInHost(app: App | null, uri: string): Promise<boolean> {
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

/** 在系统浏览器中打开 http/https 外链 */
export async function openExternalLink(app: App | null, url: string): Promise<boolean> {
  if (!app || !/^https?:\/\//i.test(url)) return false;
  try {
    const res = await app.openLink({ url });
    return !res?.isError;
  } catch {
    return false;
  }
}
