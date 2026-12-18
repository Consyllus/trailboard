import React, { useState } from 'react';
import type { ProjectView } from '../../../../shared/projects.js';
import { Modal } from '../../../core/components.js';
import { useProjectActions } from '../use-project-actions.js';

export const NewProjectModal: React.FC<{ onClose: () => void; projectsRoot: string }> = ({ onClose, projectsRoot }) => {
  const actions = useProjectActions();
  const [title, setTitle] = useState('');
  const [intro, setIntro] = useState('');
  const [where, setWhere] = useState<'board' | 'repo'>('board');
  const [rootDir, setRootDir] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = title.trim() && (where === 'board' || rootDir.trim());

  return (
    <Modal
      title="新建项目"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>取消</button>
          <button
            className="btn primary"
            disabled={!valid || busy}
            onClick={async () => {
              setBusy(true);
              const res = await actions.create({
                title: title.trim(),
                intro: intro.trim() || undefined,
                repoUrl: repoUrl.trim() || undefined,
                ...(where === 'repo' ? { rootDir: rootDir.trim() } : {}),
              });
              setBusy(false);
              if (res) onClose();
            }}
          >
            创建
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">项目标题</span>
        <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：AI 记账助手" />
      </label>
      <label className="field">
        <span className="field-label">一句话产品理念（可选，写入 项目介绍.md）</span>
        <textarea className="input" rows={3} value={intro} onChange={(e) => setIntro(e.target.value)} />
      </label>
      <div className="field">
        <span className="field-label">文档放在哪</span>
        <label className="radio">
          <input type="radio" checked={where === 'board'} onChange={() => setWhere('board')} />
          <span>看板目录（新想法）<span className="mono muted small"> {projectsRoot}</span></span>
        </label>
        <label className="radio">
          <input type="radio" checked={where === 'repo'} onChange={() => setWhere('repo')} />
          <span>代码仓库（文档默认放在 仓库/docs）</span>
        </label>
        {where === 'repo' && (
          <input className="input mono" value={rootDir} onChange={(e) => setRootDir(e.target.value)} placeholder="C:\code\my-project" />
        )}
      </div>
      <label className="field">
        <span className="field-label">远程仓库链接（可选）</span>
        <input
          className="input mono"
          value={repoUrl}
          onChange={(e) => setRepoUrl(e.target.value)}
          placeholder="https://github.com/owner/repo"
        />
      </label>
    </Modal>
  );
};

export const JoinModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const actions = useProjectActions();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="加入共享项目"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>取消</button>
          <button
            className="btn primary"
            disabled={!code.trim() || busy}
            onClick={async () => {
              setBusy(true);
              const res = await actions.join(code.trim());
              setBusy(false);
              if (res) onClose();
            }}
          >
            {busy ? '加入中…' : '加入'}
          </button>
        </>
      }
    >
      <p className="muted small">粘贴朋友发来的邀请码（FQP1: 开头）。项目文档会下载到你的看板目录。</p>
      <textarea className="input mono" rows={4} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
    </Modal>
  );
};

export const RenameModal: React.FC<{ project: ProjectView; onClose: () => void }> = ({ project, onClose }) => {
  const actions = useProjectActions();
  const [title, setTitle] = useState(project.title);
  return (
    <Modal
      title="重命名项目"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>取消</button>
          <button
            className="btn primary"
            disabled={!title.trim() || title.trim() === project.title}
            onClick={async () => {
              if (await actions.rename(project, title.trim())) onClose();
            }}
          >
            保存
          </button>
        </>
      }
    >
      <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
    </Modal>
  );
};

export const RelocateModal: React.FC<{ project: ProjectView; onClose: () => void }> = ({ project, onClose }) => {
  const actions = useProjectActions();
  const [dir, setDir] = useState(project.docsDir);
  const [move, setMove] = useState(true);
  const [repoUrl, setRepoUrl] = useState(project.repoUrl || '');
  const dirChanged = Boolean(dir.trim()) && dir.trim() !== project.docsDir;
  const repoChanged = repoUrl.trim() !== (project.repoUrl || '');
  return (
    <Modal
      title="文档目录与远程仓库"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>取消</button>
          <button
            className="btn primary"
            disabled={!dir.trim() || (!dirChanged && !repoChanged)}
            onClick={async () => {
              if (
                await actions.relocate(project, {
                  ...(dirChanged ? { docsDir: dir.trim(), moveDocs: move } : {}),
                  ...(repoChanged ? { repoUrl: repoUrl.trim() } : {}),
                })
              ) {
                onClose();
              }
            }}
          >
            保存
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">文档目录（正式开工后可指向 仓库/docs）</span>
        <input className="input mono" value={dir} onChange={(e) => setDir(e.target.value)} />
      </label>
      {dirChanged && (
        <label className="radio">
          <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} />
          <span>把原目录里的 md 一起搬过去</span>
        </label>
      )}
      <label className="field">
        <span className="field-label">远程仓库链接（可选）</span>
        <input
          className="input mono"
          value={repoUrl}
          onChange={(e) => setRepoUrl(e.target.value)}
          placeholder="https://github.com/owner/repo"
        />
      </label>
    </Modal>
  );
};
