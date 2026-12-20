import React from 'react';
import type { ProjectView, TrackedConversation, TrackedConversationStatus } from '../../../shared/projects.js';
import { useDashboard } from '../../core/context.js';

const STATUS_LABEL: Partial<Record<TrackedConversationStatus, string>> = {
  running: '进行中',
  unread: '未读',
};

const TrackRow: React.FC<{
  item: TrackedConversation;
  projectId: string;
  onUnbind: (conversationId: string) => void;
}> = ({ item, projectId, onUnbind }) => {
  const { openConversation } = useDashboard();
  const statusLabel = STATUS_LABEL[item.status];
  return (
    <div className={`conv-track-row status-${item.status}`}>
      <button
        className="conv-track-link"
        title={`${item.title}\n点击跳转到左侧宿主对话`}
        onClick={() => void openConversation(item.id, projectId, item.updateTime)}
      >
        {item.status === 'running' ? (
          <span className="pulse" />
        ) : (
          <span className={`conv-dot ${item.status}`} />
        )}
        <span className="conv-track-title">{item.title}</span>
        {statusLabel && <span className={`conv-status ${item.status}`}>{statusLabel}</span>}
      </button>
      <button
        className="conv-track-unbind"
        title="解绑该对话"
        aria-label="解绑该对话"
        onClick={(e) => {
          e.stopPropagation();
          onUnbind(item.id);
        }}
      >
        ×
      </button>
    </div>
  );
};

/** 卡片时间线上方的对话跟踪区（仅在项目已绑定对话时渲染） */
export const ConversationTrack: React.FC<{
  project: ProjectView;
  onUnbind: (conversationId: string) => void;
}> = ({ project, onUnbind }) => {
  const items = project.trackedConversations || [];
  if (!items.length) return null;
  return (
    <div className="conv-track" aria-label="对话跟踪">
      {items.map((item) => (
        <TrackRow key={item.id} item={item} projectId={project.id} onUnbind={onUnbind} />
      ))}
    </div>
  );
};
