import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Response, SidecarApp } from 'sidecar_sdk';
import { APP_VERSION } from '../shared/version.js';
import { resolveDataDir } from './core/env.js';
import { resolveHostConversationInfo } from './core/ls-conversations.js';
import { ModuleHost } from './core/module-host.js';
import { SettingsStore } from './core/settings-store.js';
import { loadAppHtml } from './core/ui-resource.js';
import { createCalendarModule } from './modules/calendar/index.js';
import { createConversationsModule } from './modules/conversations/index.js';
import { createDashboardModule } from './modules/dashboard/index.js';
import { createProjectsModule } from './modules/projects/index.js';

const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

/**
 * Trailboard Sidecar 入口：复用同一套 ModuleHost 与数据目录，
 * 在 Antigravity 右侧边栏以原生 Sidecar 方式运行，获得左侧对话 ID 读取与原生跳转能力。
 */
function buildSidecarHtml(): string {
  const html = loadAppHtml();
  if (html.includes('/preload.js')) return html;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n  <script src="/preload.js"></script>`);
  }
  return `<script src="/preload.js"></script>\n${html}`;
}

function main() {
  const dataDir = resolveDataDir();
  const mcpServer = new McpServer(
    { name: 'trailboard-sidecar', version: APP_VERSION },
    { capabilities: { tools: { listChanged: false } } }
  );
  const settings = new SettingsStore(dataDir);
  const host = new ModuleHost(mcpServer, settings, dataDir);
  host.load([
    createDashboardModule(),
    createProjectsModule(),
    createConversationsModule(),
    createCalendarModule(),
  ]);

  const app = new SidecarApp();

  app.page(
    '/',
    () =>
      new Response(buildSidecarHtml(), {
        contentType: 'text/html; charset=utf-8',
        headers: NO_STORE,
      })
  );

  app.api(
    '/api/tool',
    async (data = {}) => {
      const name = String(data.name || '').trim();
      const args = data.args && typeof data.args === 'object' ? (data.args as Record<string, unknown>) : {};
      const res = await host.invokeTool(name, args);
      const text = Array.isArray(res.content)
        ? res.content.map((c: any) => (c?.type === 'text' ? String(c.text || '') : '')).join('\n')
        : '';
      return {
        isError: Boolean(res.isError),
        text,
        structuredContent: res.structuredContent ?? null,
      };
    },
    'POST'
  );

  app.api(
    '/api/host-conversation',
    async (data = {}) => {
      const cid = String(data.conversationId || data.hostConvId || '').trim();
      return resolveHostConversationInfo(cid || undefined);
    },
    'GET'
  );

  app.run();

  const shutdown = () => {
    void app.close().finally(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

main();
