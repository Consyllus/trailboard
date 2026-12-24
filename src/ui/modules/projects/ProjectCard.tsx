import React from 'react';
import type { ProjectView } from '../../../shared/projects.js';
import { DotsMenu } from '../../core/components.js';
import { useDashboard } from '../../core/context.js';
import { ConversationTrack } from './ConversationTrack.js';
import { MainDocChip } from './DocList.js';
import type { ProjectModalKind } from './modals/ProjectModals.js';
import { buildProjectMenu, RunningBadge, ShareTag } from './ProjectMeta.js';
import { CardTimeline } from './Timeline.js';
import { useProjectActions } from './use-project-actions.js';

export const ProjectCard: React.FC<{
  project: ProjectView;
  openModal: (kind: ProjectModalKind, p: ProjectView) => void;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
  isOverlay?: boolean;
}> = ({ project, openModal, onPointerDown, isOverlay }) => {
  const { navigate, snapshot, hostConversationId } = useDashboard();
  const actions = useProjectActions();
  const manual = snapshot.settings.developer.manualTimeline;
  const collapsed = Boolean(project.collapsed);

  return (
    <article
      className={`card project-card zone-${project.zone}${collapsed ? ' is-collapsed' : ''}${isOverlay ? ' is-dragging' : ''}`}
      data-card-id={isOverlay ? undefined : project.id}
      data-card-zone={isOverlay ? undefined : project.zone}
      onPointerDown={isOverlay ? undefined : onPointerDown}
    >
      <header className="card-head project-card-head">
        <div className="card-head-main">
          <button className="card-title" onClick={() => navigate({ name: 'project', projectId: project.id })}>
            {project.title}
          </button>
          <ShareTag project={project} />
          <RunningBadge
            project={project}
            me={snapshot.settings.memberName}
            remoteOnly={project.trackedConversations.length > 0 && !collapsed}
          />
        </div>
        <MainDocChip project={project} />
        <DotsMenu items={buildProjectMenu(project, actions, openModal, hostConversationId, { showCollapse: true })} />
      </header>
      {!collapsed && (
        <>
          <ConversationTrack
            project={project}
            onUnbind={(cid) => void actions.unbindConversation(project, cid)}
          />
          <CardTimeline project={project} onManualAdd={manual ? (t) => actions.addManual(project, t) : undefined} />
        </>
      )}
    </article>
  );
};
