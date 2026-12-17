import React, { useCallback, useState } from 'react';
import type { ProjectView } from '../../../../shared/projects.js';
import { useDashboard } from '../../../core/context.js';
import { JoinModal, NewProjectModal, RelocateModal, RenameModal } from './FormModals.js';
import { ShareModal, TrashModal } from './ShareTrashModals.js';

export type ProjectModalKind = 'new' | 'join' | 'trash' | 'rename' | 'relocate' | 'share';

/** 项目模块的弹窗管理：返回 open() 与需要渲染的元素 */
export function useProjectModals() {
  const { snapshot } = useDashboard();
  const [state, setState] = useState<{ kind: ProjectModalKind; projectId?: string } | null>(null);
  const open = useCallback((kind: ProjectModalKind, p?: ProjectView) => setState({ kind, projectId: p?.id }), []);
  const close = useCallback(() => setState(null), []);
  // 每次渲染从最新快照取项目，避免弹窗中数据过期
  const project = state?.projectId ? snapshot.projects.items.find((p) => p.id === state.projectId) : undefined;

  let element: React.ReactNode = null;
  if (state?.kind === 'new') element = <NewProjectModal onClose={close} projectsRoot={snapshot.settings.projectsRoot} />;
  if (state?.kind === 'join') element = <JoinModal onClose={close} />;
  if (state?.kind === 'trash') element = <TrashModal onClose={close} />;
  if (project && state?.kind === 'rename') element = <RenameModal project={project} onClose={close} />;
  if (project && state?.kind === 'relocate') element = <RelocateModal project={project} onClose={close} />;
  if (project && state?.kind === 'share') element = <ShareModal project={project} onClose={close} />;

  return { open, element };
}
