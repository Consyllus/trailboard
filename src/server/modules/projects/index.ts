import type { ProjectItem } from '../../../shared/projects.js';
import type { ModuleContext, ServerModule, SnapshotRequest, SnapshotSlice } from '../../core/module.js';
import type { ServiceRegistry } from '../../core/services.js';
import { ProjectsService } from './service.js';
import { SharingService } from './sharing/sharing-service.js';
import { ProjectStore } from './store.js';
import { registerProjectTools } from './tools/project-tools.js';
import { registerSharingTools } from './tools/sharing-tools.js';
import { registerTimelineTools } from './tools/timeline-tools.js';
import { toView } from './views.js';

declare module '../../core/services.js' {
  interface ServiceMap {
    projects: ProjectsService;
  }
}

/**
 * 核心模块：项目、文档、时间线、按项目共享。
 * 依赖（可选）：conversations 服务 —— 用于显示运行状态和上报 presence，关闭时自动降级。
 */
export function createProjectsModule(): ServerModule {
  let service: ProjectsService;
  let sharing: SharingService;
  let services: ServiceRegistry;
  let lastPurge = 0;

  const runningIds = async (): Promise<Set<string>> => {
    const conv = services.get('conversations');
    return conv ? conv.runningIds().catch(() => new Set<string>()) : new Set<string>();
  };

  const viewOf = async (p: ProjectItem) => toView(p, await runningIds());

  return {
    id: 'projects',
    title: '项目看板',

    register(ctx: ModuleContext) {
      services = ctx.services;
      const store = new ProjectStore(ctx.dataDir, ctx.settings);
      service = new ProjectsService(store, ctx.settings, () => ctx.host.agentAuthor());
      sharing = new SharingService(service, ctx.settings, async () => {
        const running = await runningIds();
        return new Map(service.list().map((p) => [p.id, p.conversationIds.filter((id) => running.has(id)).length]));
      });
      service.setSyncHooks(sharing);
      ctx.services.provide('projects', 'projects', service);

      const deps = { tools: ctx.tools, service, sharing, settings: ctx.settings, view: viewOf };
      registerProjectTools(deps);
      registerTimelineTools(deps);
      registerSharingTools(deps);
    },

    async snapshot(req: SnapshotRequest): Promise<SnapshotSlice> {
      if (req.refreshRemote) await sharing.syncAll().catch(() => undefined);
      if (Date.now() - lastPurge > 3600000) {
        lastPurge = Date.now();
        await service.autoPurge();
      }
      const running = await runningIds();
      return {
        projects: {
          items: service.list().map((p) => toView(p, running)),
          trash: service.list({ trash: true }).map((p) => toView(p, running)),
        },
      };
    },

    summary(snap) {
      const items = snap.projects.items;
      const count = (z: string) => items.filter((p) => p.zone === z).length;
      const shared = items.filter((p) => p.share && !p.share.revoked).length;
      return `项目：正在跟进 ${count('active')} · 搁置中 ${count('parked')} · 归档区 ${count('archived')}（共享 ${shared} 个）`;
    },
  };
}
