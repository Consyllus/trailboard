import {
  DEFAULT_MAIN_DOC,
  ZONE_LABELS,
  type ProjectItem,
  type ProjectView,
  type TimelineEntry,
} from '../../../shared/projects.js';
import { scanDocs } from './docs/scanner.js';

export function toView(p: ProjectItem, runningIds: Set<string>): ProjectView {
  const { docs, error } = scanDocs(p.docsDir);
  const main = p.mainDoc || DEFAULT_MAIN_DOC;
  return {
    ...p,
    timeline: p.timeline.slice().sort((a, b) => b.at.localeCompare(a.at)),
    docs,
    docsError: error,
    mainDocInfo: docs.find((d) => d.path === main) || docs.find((d) => !d.conflict),
    runningLocal: p.conversationIds.filter((id) => runningIds.has(id)).length,
  };
}

function day(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatEntry(e: TimelineEntry): string {
  const docs = e.docs?.length ? ` → ${e.docs.join(', ')}` : '';
  const mark = e.source === 'manual' ? ' ✎' : '';
  const pending = e.pending ? '（待同步）' : '';
  return `${day(e.at)} ${e.author}${mark}：${e.text}${docs}${pending}`;
}

function shareLabel(p: ProjectItem): string {
  if (!p.share) return '本地';
  if (p.share.revoked) return '共享已失效';
  return p.share.role === 'owner' ? '已共享（所有者）' : `共享自 ${p.share.ownerName || '他人'}`;
}

/** list_projects 的一行摘要 */
export function formatProjectLine(v: ProjectView): string {
  const last = v.timeline[0];
  return `- [${ZONE_LABELS[v.zone]}] ${v.title}（id=${v.id}，${shareLabel(v)}，${v.docs.length} 个文档）${last ? `\n    最近：${formatEntry(last)}` : ''}`;
}

/** get_project_context：给新对话快速接上进度 */
export function formatProjectContext(v: ProjectView, opts: { timelineDays: number }): string {
  const cutoff = Date.now() - opts.timelineDays * 86400000;
  const recent = v.timeline.filter((e) => new Date(e.at).getTime() >= cutoff);
  const timeline = recent.length ? recent : v.timeline.slice(0, 5);
  const lines = [
    `# ${v.title}`,
    `- 项目 ID：${v.id}`,
    `- 分区：${ZONE_LABELS[v.zone]}`,
    `- 共享：${shareLabel(v)}${v.share?.members?.length ? `；成员：${v.share.members.map((m) => m.name).join('、')}` : ''}`,
    `- 文档目录：${v.docsDir}`,
    ...(v.rootDir ? [`- 代码目录：${v.rootDir}`] : []),
    ...(v.repoUrl ? [`- 远程仓库：${v.repoUrl}`] : []),
    `- 主文档：${v.mainDocInfo?.path || '（无）'}`,
    ...(v.share?.syncError ? [`- 同步异常：${v.share.syncError}`] : []),
    '',
    `## 文档（${v.docs.length}）`,
    ...(v.docs.length
      ? v.docs.map((d) => `- ${d.path}${d.title ? ` — ${d.title}` : ''}（更新于 ${d.mtime.slice(0, 10)}）${d.conflict ? ' ⚠ 冲突副本，请合并后删除' : ''}`)
      : [v.docsError ? `- ${v.docsError}` : '- （暂无）']),
    '',
    `## 时间线（${recent.length ? `近 ${opts.timelineDays} 天` : '最近 5 条'}，新→旧）`,
    ...(timeline.length ? timeline.map((e) => `- ${formatEntry(e)}`) : ['- （暂无记录）']),
  ];
  return lines.join('\n');
}
