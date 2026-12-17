import React, { useState } from 'react';
import type { UpdateInfo } from '../../shared/snapshot.js';
import { Modal } from './components.js';
import { useDashboard } from './context.js';

export const UpdateModal: React.FC<{ info: UpdateInfo; onClose: () => void }> = ({ info, onClose }) => {
  const { callTool, refresh, toast, openExternal } = useDashboard();
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const runUpdate = async () => {
    setBusy(true);
    setErrMsg(null);
    const res = await callTool<{ ok?: boolean; message?: string; error?: string }>('app_apply_update');
    setBusy(false);
    if (!res?.ok) {
      setErrMsg(res?.error || '更新失败');
      return;
    }
    setDoneMsg(res.message || '更新完成，请重载插件生效');
    toast('Trailboard 更新完成');
    await refresh();
  };

  return (
    <Modal
      title={`发现新版本 v${info.latestVersion}`}
      onClose={onClose}
      footer={
        <>
          {info.releaseUrl && (
            <button
              className="link-btn muted small modal-foot-link"
              title={info.releaseUrl}
              onClick={() => void openExternal(info.releaseUrl!)}
            >
              GitHub Release ↗
            </button>
          )}
          <button className="btn" onClick={onClose}>
            {doneMsg ? '关闭' : '稍后'}
          </button>
          {!doneMsg && (
            <button className="btn primary" disabled={busy} onClick={runUpdate}>
              {busy ? '下载并更新中…' : '一键更新'}
            </button>
          )}
        </>
      }
    >
      <div className="mono muted small">
        v{info.currentVersion} → v{info.latestVersion}
      </div>
      {info.notes && <div className="release-notes">{info.notes}</div>}
      {doneMsg && <div className="notice ok">{doneMsg}</div>}
      {errMsg && <div className="notice">{errMsg}</div>}
      {!doneMsg && (
        <p className="muted small">将从 GitHub Releases 下载纯净插件包并校验 SHA-256 后更新本地目录，个人数据不受影响。</p>
      )}
    </Modal>
  );
};
