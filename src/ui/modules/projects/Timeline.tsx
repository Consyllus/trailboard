import React, { useMemo, useState } from 'react';
import { TIMELINE_MAX_CHARS, type ProjectView, type TimelineEntry } from '../../../shared/projects.js';
import { useDashboard } from '../../core/context.js';
import { formatMonthDay, groupByDay, withinDays } from '../../core/format.js';

const COMPACT_COUNT = 3;
const EXPANDED_DAYS = 5;

const AuthorLabel: React.FC<{ author: string; manual?: boolean }> = ({ author, manual }) => {
  const sep = author.indexOf('·');
  const name = sep === -1 ? author : author.slice(0, sep);
  const host = sep === -1 ? '' : author.slice(sep + 1);
  return (
    <span className="tl-author" title={author}>
      <span className="tl-author-name">
        {name}
        {manual && <span title="手动记录"> ✎</span>}
      </span>
      {host && <span className="mono tl-author-host">{host}</span>}
    </span>
  );
};

const EntryLine: React.FC<{ entry: TimelineEntry; project: ProjectView; showDate?: boolean }> = ({
  entry,
  project,
  showDate,
}) => {
  const { openDoc } = useDashboard();
  return (
    <li className="tl-item">
      <span className="tl-dot" />
      {showDate && <span className="mono muted tl-date">{formatMonthDay(entry.at)}</span>}
      <div className="tl-body">
        <AuthorLabel author={entry.author} manual={entry.source === 'manual'} />
        <div className="tl-desc">
          <span className="tl-text" title={entry.text}>
            {entry.text}
            {entry.pending && <span className="muted small"> · 待同步</span>}
          </span>
          {entry.docs?.map((d) => {
            const doc = project.docs.find((x) => x.path === d);
            return (
              <button
                key={d}
                className="link-btn mono tl-doc"
                disabled={!doc}
                title={doc ? `打开 ${d}` : `${d}（文件不存在）`}
                onClick={() => doc && openDoc(doc.uri, doc.absPath)}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
    </li>
  );
};

const DayGroups: React.FC<{ entries: TimelineEntry[]; project: ProjectView }> = ({ entries, project }) => (
  <>
    {groupByDay(entries).map((g) => (
      <div key={g.label} className="tl-day">
        <div className="mono muted tl-day-label">{g.label}</div>
        <ul className="tl-list">
          {g.items.map((e) => (
            <EntryLine key={e.id} entry={e} project={project} />
          ))}
        </ul>
      </div>
    ))}
  </>
);

/** 开发者选项：手动追加一条 */
const ManualInput: React.FC<{ onAdd: (text: string) => Promise<unknown> }> = ({ onAdd }) => {
  const [text, setText] = useState('');
  return (
    <form
      className="tl-input"
      onSubmit={async (e) => {
        e.preventDefault();
        const t = text.trim();
        if (!t) return;
        setText('');
        await onAdd(t);
      }}
    >
      <span className="mono muted">&gt;</span>
      <input
        className="bare-input"
        maxLength={TIMELINE_MAX_CHARS}
        placeholder={`记录一条进展（最多 ${TIMELINE_MAX_CHARS} 字）…`}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    </form>
  );
};

/** 卡片内时间线：默认最近 3 条，展开后近 5 天、可滚动 */
export const CardTimeline: React.FC<{ project: ProjectView; onManualAdd?: (text: string) => Promise<unknown> }> = ({
  project,
  onManualAdd,
}) => {
  const [expanded, setExpanded] = useState(false);
  const recent = useMemo(() => withinDays(project.timeline, EXPANDED_DAYS), [project.timeline]);
  const entries = project.timeline;
  if (!entries.length && !onManualAdd) return <div className="muted small tl-empty">还没有时间线记录</div>;

  if (!expanded) {
    const canExpand = entries.length > COMPACT_COUNT || Boolean(onManualAdd);
    return (
      <div className="tl">
        <ul className="tl-list">
          {entries.slice(0, COMPACT_COUNT).map((e) => (
            <EntryLine key={e.id} entry={e} project={project} showDate />
          ))}
        </ul>
        {canExpand && (
          <button className="link-btn muted small" onClick={() => setExpanded(true)}>
            展开 · 近 {EXPANDED_DAYS} 天 ▾
          </button>
        )}
      </div>
    );
  }

  const shown = recent.length ? recent : entries.slice(0, 10);
  return (
    <div className="tl expanded">
      {onManualAdd && <ManualInput onAdd={onManualAdd} />}
      <div className="tl-scroll">
        {!recent.length && <div className="muted small">近 {EXPANDED_DAYS} 天没有记录，显示最近 10 条</div>}
        <DayGroups entries={shown} project={project} />
      </div>
      <button className="link-btn muted small tl-collapse" onClick={() => setExpanded(false)}>
        收起 ▴
      </button>
    </div>
  );
};

/** 详情页完整时间线 */
export const FullTimeline: React.FC<{ project: ProjectView; onManualAdd?: (text: string) => Promise<unknown> }> = ({
  project,
  onManualAdd,
}) => (
  <div className="tl full">
    {onManualAdd && <ManualInput onAdd={onManualAdd} />}
    <div className="tl-scroll tall">
      {project.timeline.length ? (
        <DayGroups entries={project.timeline} project={project} />
      ) : (
        <div className="muted small">还没有时间线记录。Agent 在项目里完成工作后会自动记录。</div>
      )}
    </div>
  </div>
);
