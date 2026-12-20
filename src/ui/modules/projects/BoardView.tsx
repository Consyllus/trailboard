import React, { useRef, useState } from 'react';
import { ZONE_LABELS, ZONE_ORDER, type ProjectZone } from '../../../shared/projects.js';
import { Empty } from '../../core/components.js';
import { useDashboard } from '../../core/context.js';
import { useProjectModals } from './modals/ProjectModals.js';
import { ProjectCard } from './ProjectCard.js';

const ZONE_HEAD_HEIGHT = 32;

/** 首页看板：三个个人分区默认展开，分区标题支持上下双向粘性吸附（始终保留在视口内） */
export const BoardView: React.FC = () => {
  const { snapshot } = useDashboard();
  const { open, element } = useProjectModals();
  const items = snapshot.projects.items;
  const trashCount = snapshot.projects.trash.length;

  const [openZones, setOpenZones] = useState<Record<ProjectZone, boolean>>({
    active: true,
    parked: true,
    archived: true,
  });
  const anchorRefs = useRef<Partial<Record<ProjectZone, HTMLDivElement | null>>>({});

  const toggleZone = (zone: ProjectZone, idx: number, hasCards: boolean) => {
    const isOpen = openZones[zone];
    const anchor = anchorRefs.current[zone];
    const scroller = anchor?.closest('.main') as HTMLElement | null;

    // 已展开且当前吸附在底边栏（卡片仍在视口下方）时，点击优先平滑滚动到该分区
    if (isOpen && hasCards && anchor && scroller) {
      const sRect = scroller.getBoundingClientRect();
      const aRect = anchor.getBoundingClientRect();
      if (aRect.top > sRect.bottom - ZONE_HEAD_HEIGHT - 8) {
        const targetTop = scroller.scrollTop + (aRect.top - sRect.top) - (idx + 1) * ZONE_HEAD_HEIGHT;
        scroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        return;
      }
    }

    setOpenZones((prev) => ({ ...prev, [zone]: !prev[zone] }));
  };

  return (
    <div className="board">
      <div className="board-actions">
        <button className="btn" onClick={() => open('new')}>+ 新建</button>
        <button className="btn" onClick={() => open('join')}>加入</button>
        <button className="btn" onClick={() => open('trash')}>垃圾箱{trashCount ? ` (${trashCount})` : ''}</button>
      </div>

      {items.length === 0 && (
        <Empty>
          还没有项目。点「+ 新建」记下一个想法，或在对话里让 Agent 用 register_project 登记当前项目。
        </Empty>
      )}

      {ZONE_ORDER.map((zone, idx) => {
        const list = items.filter((p) => p.zone === zone);
        const isOpen = openZones[zone];
        const stickyStyle = {
          '--zone-top': `${idx * ZONE_HEAD_HEIGHT}px`,
          '--zone-bottom': `${(ZONE_ORDER.length - 1 - idx) * ZONE_HEAD_HEIGHT}px`,
        } as React.CSSProperties;

        return (
          <React.Fragment key={zone}>
            <button
              className={`zone-head zone-sticky ${idx > 0 ? 'has-sep' : ''}`}
              style={stickyStyle}
              onClick={() => toggleZone(zone, idx, list.length > 0)}
            >
              <span className="caret">{isOpen ? '▾' : '▸'}</span>
              <span>{ZONE_LABELS[zone]}</span>
              <span className="muted">({list.length})</span>
            </button>
            <div
              className="zone-anchor"
              ref={(node) => {
                anchorRefs.current[zone] = node;
              }}
            />
            {isOpen && (list.length > 0 || (zone === 'active' && items.length > 0)) && (
              <div className="zone-body">
                {list.length ? (
                  list.map((p) => <ProjectCard key={p.id} project={p} openModal={open} />)
                ) : (
                  <div className="muted small">没有正在跟进的项目</div>
                )}
              </div>
            )}
          </React.Fragment>
        );
      })}
      {element}
    </div>
  );
};
