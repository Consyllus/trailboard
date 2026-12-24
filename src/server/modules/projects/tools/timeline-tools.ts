import { z } from 'zod';
import { TIMELINE_MAX_CHARS } from '../../../../shared/projects.js';
import { ok, UserError } from '../../../core/result.js';
import { formatEntry } from '../views.js';
import type { ProjectToolDeps } from './deps.js';

export function registerTimelineTools({ tools, service, settings, view }: ProjectToolDeps): void {
  tools.register({
    name: 'log_progress',
    title: '记录项目进展',
    description: `在项目时间线上追加一条进展（硬性上限 ${TIMELINE_MAX_CHARS} 字，建议 40 字以内一句话说清推进节点与停驻点，细节写入项目 .md 并用 docs 关联）。`,
    input: {
      projectId: z.string().optional().describe('项目 ID；不传时用 path 自动匹配'),
      path: z.string().optional().describe('当前工作区路径'),
      text: z.string().min(1).describe(`一句话进展（严格不超过 ${TIMELINE_MAX_CHARS} 字），例如「完成 Sidecar 对话跳转，待发 v1.2.0」`),
      docs: z.array(z.string()).optional().describe('关联文档（相对文档目录或绝对路径）'),
      conversationId: z.string().optional().describe('当前对话 ID'),
    },
    handler: async (args) => {
      const { project, entry } = await service.logProgress(args, {
        text: args.text,
        docs: args.docs,
        conversationId: args.conversationId,
        source: 'agent',
      });
      const fresh = service.require(project.id);
      const stillPending = fresh.timeline.find((e) => e.id === entry.id)?.pending;
      const note = stillPending ? `\n（协作后端暂不可用，已暂存，下次同步自动上传：${fresh.share?.syncError || ''}）` : '';
      return ok(`已记录到「${project.title}」：${formatEntry(entry)}${note}`, { ok: true, entry });
    },
  });

  tools.register({
    name: 'edit_timeline',
    title: '修改时间线条目',
    description: '修改或删除项目时间线中的某一条（用于纠正 Agent 记错的内容）。',
    input: {
      projectId: z.string().min(1),
      entryId: z.string().min(1),
      text: z.string().optional(),
      delete: z.boolean().optional(),
    },
    handler: async ({ projectId, entryId, text, delete: del }) => {
      const p = await service.editTimeline(projectId, entryId, { text, delete: del });
      return ok(`${del ? '已删除' : '已修改'}「${p.title}」的时间线条目 ${entryId}`, { ok: true });
    },
  });

  // 开发者选项：界面手动编辑时间线
  tools.register({
    name: 'app_add_timeline',
    title: '手动记录时间线',
    description: '界面内手动追加时间线（需开启开发者选项）',
    appOnly: true,
    input: { projectId: z.string().min(1), text: z.string().min(1) },
    handler: async ({ projectId, text }) => {
      if (!settings.get().developer.manualTimeline) throw new UserError('请先在设置 → 开发者选项中开启「手动编辑时间线」');
      const { project } = await service.logProgress({ projectId }, { text, source: 'manual' });
      return ok('ok', { ok: true, project: await view(service.require(project.id)) });
    },
  });
}
