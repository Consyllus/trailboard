import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { APP_VERSION } from '../shared/version.js';
import { resolveDataDir } from './core/env.js';
import { ModuleHost } from './core/module-host.js';
import { SettingsStore } from './core/settings-store.js';
import { registerUiResource } from './core/ui-resource.js';
import { createCalendarModule } from './modules/calendar/index.js';
import { createConversationsModule } from './modules/conversations/index.js';
import { createDashboardModule } from './modules/dashboard/index.js';
import { createProjectsModule } from './modules/projects/index.js';

/**
 * 启动入口：组装核心框架并加载模块。
 * 新增模块只需在下方列表中加入（见 ARCHITECTURE.md）。
 */
async function main() {
  const dataDir = resolveDataDir();
  const server = new McpServer(
    { name: 'trailboard', version: APP_VERSION },
    { capabilities: { tools: { listChanged: true } } }
  );
  const settings = new SettingsStore(dataDir);
  const host = new ModuleHost(server, settings, dataDir);

  registerUiResource(server);
  host.load([
    createDashboardModule(),
    createProjectsModule(),
    createConversationsModule(),
    createCalendarModule(),
  ]);

  await server.connect(new StdioServerTransport());
}

main().catch((err) => {
  console.error('[project-board] Fatal startup error:', err);
  process.exit(1);
});
