import React from 'react';
import { ZONE_LABELS } from '../../../shared/projects.js';
import { DotsMenu, Empty } from '../../core/components.js';
import { useDashboard } from '../../core/context.js';
import { formatRelative } from '../../core/format.js';
import { DocList } from './DocList.js';
import { useProjectModals } from './modals/ProjectModals.js';
import { buildProjectMenu, RunningBadge, ShareTag } from './ProjectMeta.js';
import { FullTimeline } from './Timeline.js';
import { useProjectActions } from './use-project-actions.js';

/** 项目详情页：全部 md 文档 + 完整时间线 */
export const ProjectDetail: React.FC<{ projectId: string }> = ({ projectId }) => {
  const { snapshot, navigate, openExternal } = useDashboard();
  const actions = useProjectActions();
  const { open, element } = useProjectModals();
  const project = snapshot.projects.items.find((p) => p.id === projectId);

  if (!project) {
    return (
      <div className="detail">
        <button className="link-btn" onClick={() => navigate({ name: 'board' })}>‹ 看板</button>
        <Empty>项目不存在或已移到垃圾箱。</Empty>
      </div>
    );
  }

  const share = project.share;
  const conversations = snapshot.conversations;
  const bound = conversations?.items.filter((c) => project.conversationIds.includes(c.id)) || [];
  const manual = snapshot.settings.developer.manualTimeline;

  return (
    <div className="detail">
      <div className="detail-top">
        <button className="link-btn" onClick={() => navigate({ name: 'board' })}>‹ 看板</button>
        <span className="spacer" />
        <DotsMenu items={buildProjectMenu(project, actions, open)} />
      </div>

      <div className="detail-title">
        <h1>{project.title}</h1>
        <span className="tag">{ZONE_LABELS[project.zone]}</span>
        <ShareTag project={project} />
        <RunningBadge project={project} me={snapshot.settings.memberName} />
      </div>
      <div className="mono muted small path-line" title={project.docsDir}>
        {project.docsDir} · {project.docs.length} 个文档
      </div>
      {project.repoUrl && (
        <button
          className="link-btn mono muted small path-line repo-link"
          title={project.repoUrl}
          onClick={() => void openExternal(project.repoUrl!)}
        >
          {project.repoUrl.replace(/^https?:\/\//i, '')} ↗
        </button>
      )}

      {share?.syncError && <div className="notice">同步异常：{share.syncError}</div>}
      {share?.revoked && <div className="notice">所有者已停止共享该项目，本地副本仍可查看。</div>}

      <section className="section">
        <div className="section-head">文档</div>
        <DocList project={project} />
      </section>

      <section className="section">
        <div className="section-head">
          <span>时间线</span>
          <span className="muted small">{manual ? '开发者模式：可手动记录' : '由 Agent 维护'}</span>
        </div>
        <FullTimeline project={project} onManualAdd={manual ? (t) => actions.addManual(project, t) : undefined} />
      </section>

      {share && !share.revoked && (
        <section className="section">
          <div className="section-head">
            <span>成员</span>
            <span className="muted small">{share.lastSyncAt ? `同步于 ${formatRelative(share.lastSyncAt)}` : ''}</span>
          </div>
          <div className="member-list">
            {(share.members || []).map((m) => (
              <div key={m.name} className="member">
                <span>{m.name}</span>
                <span className="muted small"> · {m.role === 'owner' ? '所有者' : '协作者'}</span>
                {(m.running || 0) > 0 && <span className="small running-text"> · Agent 运行中</span>}
                {m.lastSeenAt && <span className="muted small member-seen">{formatRelative(m.lastSeenAt)}</span>}
              </div>
            ))}
          </div>
        </section>
      )}

      {conversations && (
        <section className="section">
          <div className="section-head">
            <span>绑定的对话</span>
            <span className="muted small">{bound.length}</span>
          </div>
          {bound.length ? (
            <div className="conv-mini-list">
              {bound.map((c) => (
                <div key={c.id} className="conv-mini">
                  <span className={c.runState === 'RUN_STATE_RUNNING' ? 'pulse' : 'dot'} />
                  <span className="conv-mini-title">{c.title}</span>
                  <span className="muted small">{formatRelative(c.updateTime)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="muted small">在「对话」页或让 Agent 调用 bind_conversation 绑定。</div>
          )}
        </section>
      )}
      {element}
    </div>
  );
};
