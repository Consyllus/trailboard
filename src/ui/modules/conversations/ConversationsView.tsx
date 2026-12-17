import React, { useMemo, useState } from 'react';
import type { LiveConversation } from '../../../shared/conversations.js';
import { Empty } from '../../core/components.js';
import { useDashboard } from '../../core/context.js';
import { formatRelative } from '../../core/format.js';

type Filter = 'all' | 'running' | 'bound' | 'unbound';

const RUN_LABEL: Record<string, string> = {
  RUN_STATE_RUNNING: '运行中',
  RUN_STATE_CANCELLING: '取消中',
  RUN_STATE_IDLE: '空闲',
  RUN_STATE_UNSPECIFIED: '未知',
};

const ConversationRow: React.FC<{ c: LiveConversation }> = ({ c }) => {
  const { snapshot, callTool, refresh } = useDashboard();
  const [picking, setPicking] = useState(false);
  const projects = snapshot.projects.items;

  const bind = async (projectId: string, action: 'bind' | 'unbind') => {
    await callTool('bind_conversation', { projectId, conversationId: c.id, action });
    setPicking(false);
    await refresh({ only: ['projects', 'conversations'] });
  };

  return (
    <div className="card conv-row">
      <div className="card-head">
        <span className={c.runState === 'RUN_STATE_RUNNING' ? 'pulse' : 'dot'} />
        <span className="conv-title">{c.title}</span>
        <span className="spacer" />
        <span className="muted small">{RUN_LABEL[c.runState]}</span>
      </div>
      <div className="conv-meta">
        {c.boundProjects.map((b) => (
          <span key={b.projectId} className="tag">
            {b.projectTitle}
            <button className="link-btn" title="解绑" onClick={() => bind(b.projectId, 'unbind')}>
              ×
            </button>
          </span>
        ))}
        {picking ? (
          <select className="input select-inline" defaultValue="" onChange={(e) => e.target.value && bind(e.target.value, 'bind')}>
            <option value="" disabled>
              选择项目…
            </option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        ) : (
          <button className="link-btn muted small" onClick={() => setPicking(true)}>
            + 绑定项目
          </button>
        )}
        <span className="spacer" />
        <span className="mono muted small">{formatRelative(c.updateTime)}</span>
      </div>
    </div>
  );
};

export const ConversationsView: React.FC = () => {
  const { snapshot, refresh } = useDashboard();
  const slice = snapshot.conversations;
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  const items = useMemo(() => {
    const query = q.trim().toLowerCase();
    return (slice?.items || []).filter((c) => {
      if (filter === 'running' && c.runState !== 'RUN_STATE_RUNNING') return false;
      if (filter === 'bound' && !c.boundProjects.length) return false;
      if (filter === 'unbound' && c.boundProjects.length) return false;
      return !query || c.title.toLowerCase().includes(query) || c.summary.toLowerCase().includes(query);
    });
  }, [slice, filter, q]);

  if (!slice) return null;
  return (
    <div className="stack">
      {!slice.connected && (
        <div className="notice">
          {slice.error || '未连接到本机 ConversationService'}
          <button className="link-btn" onClick={() => refresh({ only: ['conversations'] })}>重试</button>
        </div>
      )}
      <div className="pills">
        {(
          [
            ['all', `全部 ${slice.totalCount}`],
            ['running', `运行中 ${slice.runningCount}`],
            ['bound', '已绑定'],
            ['unbound', '未绑定'],
          ] as Array<[Filter, string]>
        ).map(([key, label]) => (
          <button key={key} className={`pill ${filter === key ? 'active' : ''}`} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>
      <input className="input" placeholder="搜索对话…" value={q} onChange={(e) => setQ(e.target.value)} />
      {items.length ? items.map((c) => <ConversationRow key={c.id} c={c} />) : <Empty>没有符合条件的对话</Empty>}
    </div>
  );
};
