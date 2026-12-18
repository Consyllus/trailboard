import type { ProjectItem } from '../../../shared/projects.js';
import { fetchConversationsMap, type RawConversation } from '../../core/ls-conversations.js';
import type { ModuleContext, ServerModule, SnapshotRequest, SnapshotSlice } from '../../core/module.js';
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
 * 核心模块：项目、文档、时间线、按项目共享与绑定对话跟踪。
 */
export function createProjectsModule(): ServerModule {
  let service: ProjectsService;
  let sharing: SharingService;
  let lastPurge = 0;

  const liveMapFor = async (projects: ProjectItem[]): Promise<Map<string, RawConversation>> => {
    const ids = projects.flatMap((p) => p.conversationIds);
    return fetchConversationsMap(ids).catch(() => new Map<string, RawConversation>());
  };

  const viewOf = async (p: ProjectItem) => toView(p, await liveMapFor([p]));

  return {
    id: 'projects',
    title: '项目看板',

    register(ctx: ModuleContext) {
      const store = new ProjectStore(ctx.dataDir, ctx.settings);
      service = new ProjectsService(store, ctx.settings, () => ctx.host.agentAuthor());
      sharing = new SharingService(service, ctx.settings, async () => {
        const list = service.list();
        const live = await liveMapFor(list);
        return new Map(
          list.map((p) => [
            p.id,
            p.conversationIds.filter((id) => {
              const st = live.get(id)?.runState;
              return st === 'RUN_STATE_RUNNING' || st === 'RUN_STATE_CANCELLING';
            }).length,
          ])
        );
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
      const items = service.list();
      const trash = service.list({ trash: true });
      const live = await liveMapFor(items);
      return {
        projects: {
          items: items.map((p) => toView(p, live)),
          trash: trash.map((p) => toView(p, new Map())),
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
