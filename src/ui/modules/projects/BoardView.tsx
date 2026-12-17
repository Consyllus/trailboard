import React from 'react';
import { ZONE_LABELS, ZONE_ORDER } from '../../../shared/projects.js';
import { Collapsible, Empty } from '../../core/components.js';
import { useDashboard } from '../../core/context.js';
import { useProjectModals } from './modals/ProjectModals.js';
import { ProjectCard } from './ProjectCard.js';

/** 首页看板：三个个人分区纵向排列 */
export const BoardView: React.FC = () => {
  const { snapshot } = useDashboard();
  const { open, element } = useProjectModals();
  const items = snapshot.projects.items;
  const trashCount = snapshot.projects.trash.length;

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

      {ZONE_ORDER.map((zone) => {
        const list = items.filter((p) => p.zone === zone);
        if (!list.length && zone !== 'active') return null;
        return (
          <Collapsible key={zone} title={ZONE_LABELS[zone]} count={list.length} defaultOpen={zone === 'active'}>
            {list.length ? (
              list.map((p) => <ProjectCard key={p.id} project={p} openModal={open} />)
            ) : (
              <div className="muted small">没有正在跟进的项目</div>
            )}
          </Collapsible>
        );
      })}
      {element}
    </div>
  );
};
