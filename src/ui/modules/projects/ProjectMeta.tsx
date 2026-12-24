import React from 'react';
import { ZONE_LABELS, ZONE_ORDER, type ProjectView } from '../../../shared/projects.js';
import type { MenuItem } from '../../core/components.js';
import type { ProjectModalKind } from './modals/ProjectModals.js';
import type { useProjectActions } from './use-project-actions.js';

export const ShareTag: React.FC<{ project: ProjectView }> = ({ project }) => {
  const s = project.share;
  if (!s) return null;
  if (s.revoked) return <span className="tag warn">共享已失效</span>;
  if (s.syncError) return <span className="tag warn" title={s.syncError}>同步异常</span>;
  return <span className="tag">{s.role === 'owner' ? '已共享' : `来自 ${s.ownerName || '朋友'}`}</span>;
};

/** 本机绑定对话 + 共享成员的 Agent 运行状态 */
export const RunningBadge: React.FC<{ project: ProjectView; me: string; remoteOnly?: boolean }> = ({
  project,
  me,
  remoteOnly,
}) => {
  const others = (project.share?.members || []).filter((m) => m.name !== me && (m.running || 0) > 0);
  const names = [...(!remoteOnly && project.runningLocal > 0 ? ['我'] : []), ...others.map((m) => m.name)];
  if (!names.length) return null;
  return (
    <span className="running" title={`${names.join('、')} 的 Agent 正在运行`}>
      <span className="pulse" />
      <span className="small muted">{names.length === 1 ? names[0] : `${names.length}人`}</span>
    </span>
  );
};

export function buildProjectMenu(
  p: ProjectView,
  actions: ReturnType<typeof useProjectActions>,
  openModal: (kind: ProjectModalKind, p: ProjectView) => void,
  hostConversationId = '',
  opts: { showCollapse?: boolean } = {}
): MenuItem[] {
  const isCollaborator = p.share?.role === 'collaborator';
  const currentBound = Boolean(hostConversationId && p.conversationIds.includes(hostConversationId));
  const items: MenuItem[] = [];
  if (opts.showCollapse) {
    items.push({
      label: p.collapsed ? '展开卡片' : '收起卡片',
      onClick: () => void actions.toggleCollapsed(p),
    });
  }
  items.push(
    {
      label: currentBound ? '解绑当前对话' : '绑定当前对话',
      onClick: () => void actions.toggleCurrentConversation(p),
    },
    ...ZONE_ORDER.filter((z) => z !== p.zone).map((z) => ({
      label: `移到「${ZONE_LABELS[z]}」`,
      onClick: () => void actions.move(p, z),
    }))
  );
  items.push({ label: '重命名', onClick: () => openModal('rename', p), disabled: isCollaborator });
  items.push({ label: '目录与仓库…', onClick: () => openModal('relocate', p) });
  if (!isCollaborator) items.push({ label: p.share ? '分享 / 邀请码' : '分享给朋友', onClick: () => openModal('share', p) });
  items.push({
    label: isCollaborator ? '退出并移到垃圾箱' : '删除（移到垃圾箱）',
    danger: true,
    onClick: () => void actions.trash(p),
  });
  return items;
}
