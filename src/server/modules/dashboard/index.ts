import { z } from 'zod';
import type { DashboardView, GuideDocId } from '../../../shared/snapshot.js';
import type { DeepPartial, HubSettings } from '../../../shared/settings.js';
import type { ModuleContext, ServerModule } from '../../core/module.js';
import { ok } from '../../core/result.js';
import { PANE_META } from '../../core/ui-resource.js';
import { listGuides, readGuideContent } from './guides.js';
import { applyUpdate, checkForUpdate, getUpdateSnapshot } from './updater.js';

const viewEnum = z.enum(['board', 'project', 'conversations', 'calendar', 'settings']);

/**
 * 核心模块：看板入口、快照与设置。只依赖 core 的 HostApi，不感知具体业务模块。
 */
export function createDashboardModule(): ServerModule {
  return {
    id: 'dashboard',
    title: '看板外壳',

    register({ tools, host, settings }: ModuleContext) {
      tools.register({
        name: 'open_dashboard',
        title: 'Trailboard',
        description: '在侧边栏打开 Trailboard 项目协作看板（正在跟进 / 搁置中 / 归档区，项目文档与时间线）。',
        input: {
          view: viewEnum.optional().describe('打开的视图，默认 board'),
          projectId: z.string().optional().describe('view=project 时打开的项目'),
        },
        meta: PANE_META,
        handler: async (args) => {
          const view = (args.view || (args.projectId ? 'project' : 'board')) as DashboardView;
          const snap = await host.buildSnapshot({ view, focusProjectId: args.projectId, refreshRemote: true });
          return ok(host.summarize(snap), snap);
        },
      });

      tools.register({
        name: 'app_get_snapshot',
        title: '刷新看板数据',
        description: '界面拉取快照',
        appOnly: true,
        input: {
          rangeStart: z.string().optional(),
          rangeEnd: z.string().optional(),
          refreshRemote: z.boolean().optional(),
          only: z.array(z.string()).optional(),
        },
        handler: async (args) => ok('ok', await host.buildSnapshot(args)),
      });

      tools.register({
        name: 'app_save_settings',
        title: '保存设置',
        description: '界面保存设置（成员、看板目录、模块开关、协作后端、开发者选项等）',
        appOnly: true,
        input: { patch: z.record(z.any()) },
        handler: async ({ patch }) => {
          const saved = settings.save(patch as DeepPartial<HubSettings>);
          return ok('ok', { ok: true, settings: saved });
        },
      });

      tools.register({
        name: 'app_read_guide',
        title: '读取插件教程或脚本',
        description: '界面复制内置脚本或查看教程文档',
        appOnly: true,
        input: { id: z.enum(['deploy', 'script', 'readme', 'skill']) },
        handler: async ({ id }) => ok('ok', { ok: true, content: readGuideContent(id as GuideDocId) }),
      });

      tools.register({
        name: 'app_check_update',
        title: '检查插件更新',
        description: '查询 GitHub Releases 最新版本与更新日志',
        appOnly: true,
        input: { force: z.boolean().optional() },
        handler: async ({ force }) => ok('ok', { ok: true, update: await checkForUpdate(Boolean(force)) }),
      });

      tools.register({
        name: 'app_apply_update',
        title: '一键更新插件',
        description: '下载最新 GitHub Release 插件包并校验 SHA-256 后覆盖本地安装目录',
        appOnly: true,
        input: {},
        handler: async () => ok('ok', await applyUpdate()),
      });
    },

    async snapshot() {
      return { guides: listGuides(), update: getUpdateSnapshot() };
    },
  };
}
