import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DashboardSnapshot } from '../../shared/snapshot.js';
import { resolveAgentAuthor } from './env.js';
import type { HostApi, ServerModule, SnapshotRequest } from './module.js';
import { ServiceRegistry } from './services.js';
import type { SettingsStore } from './settings-store.js';
import { ToolRegistry } from './tool-registry.js';

/**
 * 模块宿主：加载模块、按设置启停、聚合快照。
 */
export class ModuleHost implements HostApi {
  private readonly modules: ServerModule[] = [];
  private readonly tools: ToolRegistry;
  readonly services: ServiceRegistry;

  constructor(
    private readonly server: McpServer,
    private readonly settings: SettingsStore,
    private readonly dataDir: string
  ) {
    this.tools = new ToolRegistry(server);
    this.services = new ServiceRegistry((id) => this.isEnabled(id));
    settings.onChange((next, prev) => {
      if (JSON.stringify(next.modules) !== JSON.stringify(prev.modules)) this.applyModuleToggles();
    });
  }

  load(modules: ServerModule[]): void {
    for (const mod of modules) {
      this.modules.push(mod);
      mod.register({
        dataDir: this.dataDir,
        settings: this.settings,
        tools: this.tools.forModule(mod.id),
        services: this.services,
        host: this,
      });
    }
    this.applyModuleToggles(false);
  }

  isEnabled(moduleId: string): boolean {
    const mod = this.modules.find((m) => m.id === moduleId);
    if (!mod) return false;
    if (!mod.optional) return true;
    return Boolean(this.settings.get().modules[mod.optional]);
  }

  agentAuthor(): string {
    const clientName = this.server.server.getClientVersion()?.name;
    return resolveAgentAuthor(this.settings.get().memberName, clientName);
  }

  applyModuleToggles(notify = true): void {
    for (const mod of this.modules) {
      this.tools.setModuleEnabled(mod.id, this.isEnabled(mod.id));
    }
    if (notify) {
      try {
        this.server.sendToolListChanged();
      } catch {
        // 尚未连接时忽略
      }
    }
  }

  async invokeTool(name: string, args: Record<string, unknown> = {}) {
    return this.tools.invoke(name, args);
  }

  async buildSnapshot(req: SnapshotRequest): Promise<DashboardSnapshot> {
    const enabled = this.modules.filter((m) => m.snapshot && this.isEnabled(m.id));
    const targets = req.only ? enabled.filter((m) => req.only!.includes(m.id)) : enabled;
    const slices = await Promise.all(
      targets.map(async (m) => {
        try {
          return await m.snapshot!(req);
        } catch (err) {
          console.error(`[module ${m.id}] snapshot failed`, err);
          return {};
        }
      })
    );
    const snap: DashboardSnapshot = {
      view: req.view,
      focusProjectId: req.focusProjectId,
      generatedAt: new Date().toISOString(),
      settings: this.settings.get(),
      projects: { items: [], trash: [] },
    };
    for (const slice of slices) Object.assign(snap, slice);
    return snap;
  }

  summarize(snap: DashboardSnapshot): string {
    const lines = ['已打开「Trailboard」：'];
    for (const mod of this.modules) {
      if (!mod.summary || !this.isEnabled(mod.id)) continue;
      const line = mod.summary(snap);
      if (line) lines.push(`- ${line}`);
    }
    return lines.join('\n');
  }
}
