import {
  DEFAULT_MAIN_DOC,
  ZONE_LABELS,
  type ConversationMeta,
  type ProjectItem,
  type ProjectView,
  type TimelineEntry,
  type TrackedConversation,
  type TrackedConversationStatus,
} from '../../../shared/projects.js';
import type { RawConversation } from '../../core/ls-conversations.js';
import { scanDocs } from './docs/scanner.js';

const UNREAD_EPSILON_MS = 1000;
const STATUS_RANK: Record<TrackedConversationStatus, number> = { running: 0, unread: 1, idle: 2 };

function toTracked(id: string, meta: ConversationMeta | undefined, live: RawConversation | undefined): TrackedConversation {
  const title = live?.title || meta?.title || `对话 ${id.slice(0, 8)}`;
  if (!live) {
    return { id, title, status: 'idle', live: false };
  }
  if (live.runState === 'RUN_STATE_RUNNING' || live.runState === 'RUN_STATE_CANCELLING') {
    return { id, title, status: 'running', updateTime: live.updateTime || undefined, live: true };
  }
  const baseline = meta?.lastReadAt || meta?.boundAt;
  const updMs = live.updateTime ? Date.parse(live.updateTime) : NaN;
  const baseMs = baseline ? Date.parse(baseline) : NaN;
  const unread = Number.isFinite(updMs) && Number.isFinite(baseMs) && updMs > baseMs + UNREAD_EPSILON_MS;
  return {
    id,
    title,
    status: unread ? 'unread' : 'idle',
    updateTime: live.updateTime || undefined,
    live: true,
  };
}

export function toView(p: ProjectItem, liveMap: Map<string, RawConversation>): ProjectView {
  const { docs, error } = scanDocs(p.docsDir);
  const main = p.mainDoc || DEFAULT_MAIN_DOC;
  const trackedConversations = p.conversationIds
    .map((id) => toTracked(id, p.conversationMeta?.[id], liveMap.get(id)))
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);
  return {
    ...p,
    timeline: p.timeline.slice().sort((a, b) => b.at.localeCompare(a.at)),
    docs,
    docsError: error,
    mainDocInfo: docs.find((d) => d.path === main) || docs.find((d) => !d.conflict),
    runningLocal: trackedConversations.filter((c) => c.status === 'running').length,
    trackedConversations,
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
