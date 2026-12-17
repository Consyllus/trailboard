import React from 'react';
import type { ProjectView } from '../../../shared/projects.js';
import { DotsMenu } from '../../core/components.js';
import { useDashboard } from '../../core/context.js';
import { MainDocRow } from './DocList.js';
import type { ProjectModalKind } from './modals/ProjectModals.js';
import { buildProjectMenu, RunningBadge, ShareTag } from './ProjectMeta.js';
import { CardTimeline } from './Timeline.js';
import { useProjectActions } from './use-project-actions.js';

export const ProjectCard: React.FC<{
  project: ProjectView;
  openModal: (kind: ProjectModalKind, p: ProjectView) => void;
}> = ({ project, openModal }) => {
  const { navigate, snapshot } = useDashboard();
  const actions = useProjectActions();
  const manual = snapshot.settings.developer.manualTimeline;

  return (
    <article className={`card project-card zone-${project.zone}`}>
      <header className="card-head">
        <button className="card-title" onClick={() => navigate({ name: 'project', projectId: project.id })}>
          {project.title}
        </button>
        <ShareTag project={project} />
        <RunningBadge project={project} me={snapshot.settings.memberName} />
        <span className="spacer" />
        <DotsMenu items={buildProjectMenu(project, actions, openModal)} />
      </header>
      <MainDocRow project={project} />
      <CardTimeline project={project} onManualAdd={manual ? (t) => actions.addManual(project, t) : undefined} />
    </article>
  );
};
