import { z } from 'zod';
import type { ModuleContext, ServerModule, SnapshotSlice } from '../../core/module.js';
import { ok } from '../../core/result.js';
import { updateAnnotations } from './ls-client.js';
import { ConversationsService } from './service.js';

declare module '../../core/services.js' {
  interface ServiceMap {
    conversations: ConversationsService;
  }
}

/** 可选模块：本机 Antigravity 对话运行状态 */
export function createConversationsModule(): ServerModule {
  let service: ConversationsService;

  return {
    id: 'conversations',
    title: '对话监控',
    optional: 'conversations',

    register(ctx: ModuleContext) {
      service = new ConversationsService(ctx.services);
      ctx.services.provide('conversations', 'conversations', service);

      ctx.tools.register({
        name: 'list_conversations',
        title: '查询对话运行状态',
        description: '实时拉取本机 Antigravity 对话的运行状态（运行中 / 空闲 / 取消中）以及绑定的项目。',
        input: { includeArchived: z.boolean().optional() },
        handler: async (args) => {
          const res = await service.list(Boolean(args.includeArchived));
          if (!res.connected) return ok(`读取本机对话失败：${res.error}`, res);
          const lines = res.items.slice(0, 15).map((c) => {
            const bound = c.boundProjects.length ? `，项目：${c.boundProjects.map((b) => b.projectTitle).join('/')}` : '';
            return `- [${c.runState}] ${c.title}（id=${c.id.slice(0, 8)}${bound}）`;
          });
          return ok(`本机共 ${res.totalCount} 条对话，运行中 ${res.runningCount} 条：\n${lines.join('\n')}`, res);
        },
      });

      ctx.tools.register({
        name: 'app_update_conversation_meta',
        title: '更新对话标注',
        description: '界面内置顶、星标、重命名或归档对话',
        appOnly: true,
        input: {
          conversationId: z.string().min(1),
          title: z.string().optional(),
          pinned: z.boolean().optional(),
          starred: z.boolean().optional(),
          archived: z.boolean().optional(),
        },
        handler: async ({ conversationId, ...annotations }) => {
          await updateAnnotations(conversationId, annotations);
          service.invalidate();
          return ok('ok', { ok: true });
        },
      });
    },

    async snapshot(): Promise<SnapshotSlice> {
      return { conversations: await service.list(false) };
    },

    summary(snap) {
      const c = snap.conversations;
      if (!c) return undefined;
      return c.connected ? `本机对话：共 ${c.totalCount} 条，运行中 ${c.runningCount} 条` : `本机对话：未连接（${c.error}）`;
    },
  };
}
