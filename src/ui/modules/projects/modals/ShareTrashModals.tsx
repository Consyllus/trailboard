import React, { useEffect, useState } from 'react';
import { TRASH_RETENTION_DAYS, type ProjectView } from '../../../../shared/projects.js';
import { Empty, Modal } from '../../../core/components.js';
import { useDashboard } from '../../../core/context.js';
import { formatRelative } from '../../../core/format.js';
import { useProjectActions } from '../use-project-actions.js';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const ShareModal: React.FC<{ project: ProjectView; onClose: () => void }> = ({ project, onClose }) => {
  const actions = useProjectActions();
  const { toast, snapshot } = useDashboard();
  const [invite, setInvite] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const shared = Boolean(project.share && !project.share.revoked);
  const backendReady = Boolean(snapshot.settings.backend.url && snapshot.settings.backend.secret);

  useEffect(() => {
    if (!shared) return;
    void actions.share(project, 'share').then((res) => res?.invite && setInvite(res.invite));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, shared]);

  const act = async (action: 'share' | 'rotate' | 'unshare') => {
    setBusy(true);
    const res = await actions.share(project, action);
    setBusy(false);
    if (action === 'unshare' && res) onClose();
    else if (res?.invite) setInvite(res.invite);
  };

  return (
    <Modal title={`分享项目：${project.title}`} onClose={onClose}>
      <p className="muted small">朋友只能看到这个项目：文档、时间线。他们可以通过 Agent 更新文档和记录进展，但不能改标题、删除或转分享。</p>
      {!shared ? (
        backendReady ? (
          <button className="btn primary" disabled={busy} onClick={() => act('share')}>
            {busy ? '正在发布…' : '开始共享并生成邀请码'}
          </button>
        ) : (
          <div className="notice">请先在「设置 → 开发者选项 → 协作后端」中填写 Apps Script 地址和主密钥。</div>
        )
      ) : (
        <>
          <div className="invite-row">
            <input className="input mono" readOnly value={invite || '生成中…'} onFocus={(e) => e.currentTarget.select()} />
            <button
              className="btn primary"
              disabled={!invite}
              onClick={async () => toast((await copyText(invite)) ? '邀请码已复制' : '请手动选中复制')}
            >
              复制邀请码
            </button>
          </div>
          <div className="member-list">
            {(project.share?.members || []).map((m) => (
              <div key={m.name} className="member">
                <span>{m.name}</span>
                <span className="muted small"> · {m.role === 'owner' ? '所有者' : '协作者'}</span>
                {m.lastSeenAt && <span className="muted small member-seen">{formatRelative(m.lastSeenAt)}</span>}
              </div>
            ))}
          </div>
          <div className="row gap">
            <button className="link-btn danger" disabled={busy} onClick={() => act('rotate')}>
              重置邀请码
            </button>
            <button className="link-btn danger" disabled={busy} onClick={() => act('unshare')}>
              停止共享
            </button>
          </div>
        </>
      )}
    </Modal>
  );
};

export const TrashModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { snapshot } = useDashboard();
  const actions = useProjectActions();
  const trash = snapshot.projects.trash;
  return (
    <Modal title={`垃圾箱 · ${TRASH_RETENTION_DAYS} 天后自动清除`} onClose={onClose}>
      {trash.length === 0 ? (
        <Empty>垃圾箱是空的</Empty>
      ) : (
        <div className="trash-list">
          {trash.map((p) => (
            <div key={p.id} className="trash-row">
              <div className="trash-info">
                <span>{p.title}</span>
                <span className="muted small">{formatRelative(p.deletedAt)}删除</span>
              </div>
              <button className="btn" onClick={() => actions.restore(p)}>恢复</button>
              <button className="btn danger" onClick={() => actions.purge(p)}>彻底删除</button>
            </div>
          ))}
          <p className="muted small">彻底删除只移除看板记录，磁盘上的 md 文档不会被删除。</p>
        </div>
      )}
    </Modal>
  );
};
