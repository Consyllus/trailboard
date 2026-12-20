import React from 'react';
import type { ProjectView, TrackedConversation } from '../../../shared/projects.js';
import { useDashboard } from '../../core/context.js';

const TrackRow: React.FC<{
  item: TrackedConversation;
  onUnbind: (conversationId: string) => void;
}> = ({ item, onUnbind }) => {
  const { openConversation } = useDashboard();
  const running = item.status === 'running';
  return (
    <div className={`conv-track-row status-${item.status}`}>
      <button
        className="conv-track-link"
        title={`${item.title}${running ? '（进行中）' : ''}\n点击跳转到左侧宿主对话`}
        onClick={() => void openConversation(item.id)}
      >
        {running ? <span className="pulse" /> : <span className="conv-dot idle" />}
        <span className="conv-track-title">{item.title}</span>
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
        <TrackRow key={item.id} item={item} onUnbind={onUnbind} />
      ))}
    </div>
  );
};
