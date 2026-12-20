import { z } from 'zod';
import { ZONE_LABELS, type ProjectZone } from '../../../../shared/projects.js';
import { getConversationById } from '../../../core/ls-conversations.js';
import { ok } from '../../../core/result.js';
import { formatProjectContext, formatProjectLine } from '../views.js';
import type { ProjectToolDeps } from './deps.js';

const zoneEnum = z.enum(['active', 'parked', 'archived']);
const refShape = {
  projectId: z.string().optional().describe('项目 ID（或完整标题）'),
  path: z.string().optional().describe('当前工作区 / 文件路径，用于自动匹配项目'),
};

export function registerProjectTools({ tools, service, view }: ProjectToolDeps): void {
  tools.register({
    name: 'list_projects',
    title: '列出项目',
    description: '列出看板上的项目（标题、分区、共享状态、文档数、最近一条时间线）。',
    input: {
      zone: zoneEnum.optional().describe('只看某个分区：active=正在跟进，parked=搁置中，archived=归档区'),
      includeTrash: z.boolean().optional().describe('是否包含垃圾箱'),
    },
    handler: async (args) => {
      const items = service.list().filter((p) => !args.zone || p.zone === args.zone);
      const views = await Promise.all(items.map(view));
      const lines = views.map(formatProjectLine);
      if (args.includeTrash) {
        const trash = service.list({ trash: true });
        if (trash.length) lines.push('', '垃圾箱：', ...trash.map((p) => `- ${p.title}（id=${p.id}）`));
      }
      return ok(lines.length ? lines.join('\n') : '看板上还没有项目。', { ok: true, projects: views });
    },
  });

  tools.register({
    name: 'find_project',
    title: '按路径查找项目',
    description: '根据当前工作区或文件路径找到对应的看板项目（匹配代码目录或文档目录）。在项目里开始工作前先调用。',
    input: { path: z.string().min(1).describe('工作区根目录或任意文件的绝对路径') },
    handler: async ({ path }) => {
      const p = service.find({ path });
      if (!p) return ok(`没有项目匹配 ${path}。如需跟踪，可调用 register_project 登记。`, { ok: true, project: null });
      return ok(`匹配到项目「${p.title}」（id=${p.id}，${ZONE_LABELS[p.zone]}）`, { ok: true, project: await view(p) });
    },
  });

  tools.register({
    name: 'get_project_context',
    title: '获取项目上下文',
    description:
      '一次拿到项目的文档清单和最近时间线，用于在新对话里快速接上进度。之后可直接读取文档目录中的 md 文件了解细节。',
    input: {
      ...refShape,
      timelineDays: z.number().int().min(1).max(90).optional().describe('时间线回看天数，默认 14'),
    },
    handler: async (args) => {
      const p = service.resolve(args);
      const v = await view(p);
      return ok(formatProjectContext(v, { timelineDays: args.timelineDays || 14 }), { ok: true, project: v });
    },
  });

  tools.register({
    name: 'register_project',
    title: '登记项目',
    description:
      '在看板上登记一个项目。新想法不传目录，会放在看板目录下；已开工的项目传 rootDir（代码仓库），文档目录默认 <rootDir>/docs。主文档不存在时会创建 项目介绍.md（可用 intro 写入产品理念）。',
    input: {
      title: z.string().min(1).describe('项目标题'),
      rootDir: z.string().optional().describe('代码仓库根目录（绝对路径）'),
      docsDir: z.string().optional().describe('文档目录（绝对路径），覆盖默认值'),
      repoUrl: z.string().optional().describe('远程仓库链接（如 https://github.com/owner/repo）'),
      mainDoc: z.string().optional().describe('主文档相对路径，默认 项目介绍.md'),
      intro: z.string().optional().describe('新建主文档时写入的产品理念'),
      zone: zoneEnum.optional(),
    },
    handler: async (args) => {
      const p = service.register(args);
      return ok(`已登记项目「${p.title}」（id=${p.id}），文档目录：${p.docsDir}`, { ok: true, project: await view(p) });
    },
  });

  tools.register({
    name: 'update_project',
    title: '修改项目',
    description:
      '修改项目标题、个人分区（正在跟进 / 搁置中 / 归档区）、文档目录、代码目录或主文档。共享项目只有所有者能改标题；分区只影响自己的看板。',
    input: {
      projectId: z.string().min(1),
      title: z.string().optional(),
      zone: zoneEnum.optional(),
      docsDir: z.string().optional().describe('新的文档目录（例如项目正式开工后指向代码仓库的 docs）'),
      moveDocs: z.boolean().optional().describe('改文档目录时，是否把原目录中的 md 一起搬过去'),
      rootDir: z.string().optional(),
      repoUrl: z.string().optional().describe('远程仓库链接，传空字符串清除'),
      mainDoc: z.string().optional(),
    },
    handler: async ({ projectId, moveDocs, ...patch }) => {
      const p = await service.update(projectId, patch as { zone?: ProjectZone }, { moveDocs });
      return ok(`已更新项目「${p.title}」（${ZONE_LABELS[p.zone]}）`, { ok: true, project: await view(p) });
    },
  });

  tools.register({
    name: 'app_reorder_project',
    title: '拖拽排序与跨区移动项目',
    description: '界面长按拖拽调整项目在个人看板中的顺序或分区',
    appOnly: true,
    input: {
      projectId: z.string().min(1),
      zone: zoneEnum,
      index: z.number().int().min(0),
    },
    handler: async ({ projectId, zone, index }) => {
      const p = service.reorder(projectId, zone as ProjectZone, index);
      return ok('ok', { ok: true, project: await view(p) });
    },
  });

  tools.register({
    name: 'delete_project',
    title: '删除项目',
    description: `把项目移到垃圾箱（30 天后自动清除，可恢复）。permanent=true 时立即彻底删除看板记录；磁盘上的 md 文档不会被删除。共享项目的协作者删除等同于退出项目。`,
    input: { projectId: z.string().min(1), permanent: z.boolean().optional() },
    handler: async ({ projectId, permanent }) => {
      const p = service.require(projectId);
      if (permanent) {
        await service.purge(projectId);
        return ok(`已彻底删除「${p.title}」（文档保留在 ${p.docsDir}）`, { ok: true });
      }
      service.trash(projectId);
      return ok(`已把「${p.title}」移到垃圾箱`, { ok: true });
    },
  });

  tools.register({
    name: 'restore_project',
    title: '从垃圾箱恢复项目',
    description: '把垃圾箱里的项目恢复到看板。',
    input: { projectId: z.string().min(1) },
    handler: async ({ projectId }) => {
      const p = service.restore(projectId);
      return ok(`已恢复「${p.title}」`, { ok: true, project: await view(p) });
    },
  });

  tools.register({
    name: 'bind_conversation',
    title: '绑定对话到项目',
    description: '把 Antigravity 对话绑定到项目（或解绑），看板会展示对话跟踪区（进行中 / 未读 / 无状态）并支持一键跳转。',
    input: {
      projectId: z.string().min(1),
      conversationId: z.string().min(1),
      action: z.enum(['bind', 'unbind']).optional(),
      title: z.string().optional().describe('可选对话标题（未提供时自动向本机 ConversationService 查询）'),
    },
    handler: async ({ projectId, conversationId, action, title }) => {
      const act = action || 'bind';
      let meta: { title?: string; lastReadAt?: string } | undefined;
      if (act === 'bind') {
        const live = await getConversationById(conversationId);
        meta = {
          title: title?.trim() || live?.title,
          lastReadAt: live?.updateTime || new Date().toISOString(),
        };
      }
      const p = service.bindConversation(projectId, conversationId, act, meta);
      return ok(`${act === 'unbind' ? '已解绑' : '已绑定'}对话 ${conversationId} ↔ 「${p.title}」`, {
        ok: true,
        project: await view(p),
      });
    },
  });

  tools.register({
    name: 'app_mark_conversation_read',
    title: '标记对话已读',
    description: '界面点击绑定对话时清除未读状态',
    appOnly: true,
    input: {
      projectId: z.string().min(1),
      conversationId: z.string().min(1),
      readAt: z.string().optional(),
    },
    handler: async ({ projectId, conversationId, readAt }) => {
      const live = await getConversationById(conversationId);
      const ts = [readAt, live?.updateTime, new Date().toISOString()]
        .filter((v): v is string => Boolean(v && Number.isFinite(Date.parse(v))))
        .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
      service.markConversationRead(projectId, conversationId, ts);
      return ok('ok', { ok: true });
    },
  });
}
