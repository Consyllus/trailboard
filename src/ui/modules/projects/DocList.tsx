import React from 'react';
import type { ProjectDoc, ProjectView } from '../../../shared/projects.js';
import { useDashboard } from '../../core/context.js';
import { formatRelative } from '../../core/format.js';

export const DocRow: React.FC<{ doc: ProjectDoc; showTime?: boolean; pinned?: boolean }> = ({ doc, showTime, pinned }) => {
  const { openDoc } = useDashboard();
  return (
    <button
      className={`doc-row ${pinned ? 'pinned' : ''} ${doc.conflict ? 'conflict' : ''}`}
      title={doc.title ? `${doc.title}\n${doc.absPath}` : doc.absPath}
      onClick={() => openDoc(doc.uri, doc.absPath)}
    >
      <span className="doc-icon">▤</span>
      <span className="mono doc-name">{doc.path}</span>
      {showTime && <span className="muted small doc-time">{formatRelative(doc.mtime)}</span>}
      <span className="muted doc-open">↗</span>
    </button>
  );
};

/** 卡片标题栏右侧的紧凑主文档入口 */
export const MainDocChip: React.FC<{ project: ProjectView }> = ({ project }) => {
  const { openDoc } = useDashboard();
  const doc = project.mainDocInfo;
  if (!doc) return null;
  return (
    <button
      className={`doc-chip ${doc.conflict ? 'conflict' : ''}`}
      title={doc.title ? `${doc.title}\n${doc.absPath}` : doc.absPath}
      onClick={() => openDoc(doc.uri, doc.absPath)}
    >
      <span className="doc-icon">▤</span>
      <span className="mono doc-chip-name">{doc.path}</span>
    </button>
  );
};

/** 卡片上的主文档行（保留兼容） */
export const MainDocRow: React.FC<{ project: ProjectView }> = ({ project }) => {
  if (project.mainDocInfo) return <DocRow doc={project.mainDocInfo} />;
  return <div className="doc-row missing muted small">{project.docsError || '还没有项目文档'}</div>;
};

/** 详情页的全部文档，主文档置顶，其余按分组 */
export const DocList: React.FC<{ project: ProjectView }> = ({ project }) => {
  const main = project.mainDocInfo;
  const rest = project.docs.filter((d) => d.path !== main?.path);
  const groups = new Map<string, ProjectDoc[]>();
  for (const d of rest) {
    const key = d.group || '';
    groups.set(key, [...(groups.get(key) || []), d]);
  }
  if (!project.docs.length) {
    return <div className="doc-list empty-box muted small">{project.docsError || '文档目录里还没有 md 文件'}</div>;
  }
  return (
    <div className="doc-list">
      {main && <DocRow doc={main} showTime pinned />}
      {Array.from(groups.entries()).map(([group, docs]) => (
        <React.Fragment key={group || '_root'}>
          {group && <div className="doc-group mono muted small">{group}</div>}
          {docs.map((d) => (
            <DocRow key={d.path} doc={d} showTime />
          ))}
        </React.Fragment>
      ))}
    </div>
  );
};
