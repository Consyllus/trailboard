import React, { useRef, useState } from 'react';
import { ZONE_LABELS, ZONE_ORDER, type ProjectZone } from '../../../shared/projects.js';
import { Empty } from '../../core/components.js';
import { useDashboard } from '../../core/context.js';
import { useProjectModals } from './modals/ProjectModals.js';
import { ProjectCard } from './ProjectCard.js';
import { useBoardDrag } from './use-board-drag.js';
import { useProjectActions } from './use-project-actions.js';

const ZONE_HEAD_HEIGHT = 32;

/** 首页看板：三个个人分区默认展开、上下双向粘性吸附，支持长按卡片空白区纵轴拖拽排序与跨区移动 */
export const BoardView: React.FC = () => {
  const { snapshot, hostConversationId, resolveHostConversation, sendHostMessage, toast } = useDashboard();
  const actions = useProjectActions();
  const { open, element } = useProjectModals();
  const items = snapshot.projects.items;
  const trashCount = snapshot.projects.trash.length;
  const [summarizing, setSummarizing] = useState(false);

  const [openZones, setOpenZones] = useState<Record<ProjectZone, boolean>>({
    active: true,
    parked: true,
    archived: true,
  });
  const boardRef = useRef<HTMLDivElement | null>(null);
  const anchorRefs = useRef<Partial<Record<ProjectZone, HTMLDivElement | null>>>({});

  const { drag, handleCardPointerDown } = useBoardDrag({
    boardRef,
    onDrop: (project, targetZone, targetIndex, originZone) => {
      if (targetZone !== originZone) {
        setOpenZones((prev) => ({ ...prev, [targetZone]: true }));
        toast(`已移到「${ZONE_LABELS[targetZone]}」`);
      }
      void actions.reorder(project, targetZone, targetIndex);
    },
  });

  const boundProject = hostConversationId
    ? items.find((p) => p.conversationIds.includes(hostConversationId))
    : undefined;

  const summarizeProgress = async () => {
    if (summarizing) return;
    setSummarizing(true);
    try {
      let target = boundProject;
      if (!target) {
        const info = await resolveHostConversation();
        if (info.ok && info.conversationId) {
          target = items.find((p) => p.conversationIds.includes(info.conversationId));
        }
      }
      const prompt = target
        ? `/trailboard 请总结当前对话这一阶段的推进进展（只记大跨度阶段成果与当前停驻点/下一步，不记琐碎改动），如有需要同步相关 .md 文档，然后调用 log_progress 记录到项目「${target.title}」（id=${target.id}）。`
        : `/trailboard 请总结当前对话这一阶段的推进进展（只记大跨度阶段成果与当前停驻点/下一步，不记琐碎改动），先用 find_project 按当前工作区匹配对应项目（未匹配则列出项目确认），按需同步相关 .md 文档后调用 log_progress 记入时间线。`;
      await sendHostMessage(
        prompt,
        target ? `已发给左侧对话，总结并记入「${target.title}」` : '已发给左侧对话，正在总结当前进展'
      );
    } finally {
      setSummarizing(false);
    }
  };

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
    <div className="board" ref={boardRef}>
      <div className="board-actions">
        <button className="btn" onClick={() => open('new')}>+ 新建</button>
        <button className="btn" onClick={() => open('join')}>加入</button>
        <button className="btn" onClick={() => open('trash')}>垃圾箱{trashCount ? ` (${trashCount})` : ''}</button>
        <button
          className="btn board-summary-btn"
          disabled={summarizing}
          title={
            boundProject
              ? `发送给左侧当前对话，总结阶段推进并记入「${boundProject.title}」`
              : '发送给左侧当前对话，总结本阶段推进并记入对应项目时间线'
          }
          onClick={() => void summarizeProgress()}
        >
          {summarizing ? '发送中…' : '总结进展'}
        </button>
      </div>

      {items.length === 0 && (
        <Empty>
          还没有项目。点「+ 新建」记下一个想法，或在对话里让 Agent 用 register_project 登记当前项目。
        </Empty>
      )}

      {ZONE_ORDER.map((zone, idx) => {
        const fullList = items.filter((p) => p.zone === zone);
        const visibleList = drag ? fullList.filter((p) => p.id !== drag.project.id) : fullList;
        const isOpen = openZones[zone];
        const isTargetZone = drag?.targetZone === zone;
        const isHeaderDrop = drag?.overHeaderZone === zone;
        const showPlaceholderInBody = Boolean(drag && isTargetZone && isOpen && !isHeaderDrop);
        const showBody = (isOpen && (visibleList.length > 0 || (zone === 'active' && items.length > 0))) || showPlaceholderInBody;

        const stickyStyle = {
          '--zone-top': `${idx * ZONE_HEAD_HEIGHT}px`,
          '--zone-bottom': `${(ZONE_ORDER.length - 1 - idx) * ZONE_HEAD_HEIGHT}px`,
        } as React.CSSProperties;

        const nodes: React.ReactNode[] = [];
        const insertAt = showPlaceholderInBody ? Math.max(0, Math.min(drag!.targetIndex, visibleList.length)) : -1;
        visibleList.forEach((p, i) => {
          if (i === insertAt) {
            nodes.push(
              <div key="__drop_placeholder__" className="card-placeholder" style={{ height: drag!.height }} />
            );
          }
          const origIdx = fullList.findIndex((x) => x.id === p.id);
          nodes.push(
            <ProjectCard
              key={p.id}
              project={p}
              openModal={open}
              onPointerDown={(ev) => handleCardPointerDown(ev, p, origIdx)}
            />
          );
        });
        if (insertAt === visibleList.length) {
          nodes.push(
            <div key="__drop_placeholder__" className="card-placeholder" style={{ height: drag!.height }} />
          );
        }

        return (
          <React.Fragment key={zone}>
            <button
              className={`zone-head zone-sticky ${idx > 0 ? 'has-sep' : ''}${isHeaderDrop || (isTargetZone && !isOpen) ? ' zone-drop-target' : ''}`}
              data-zone-head={zone}
              style={stickyStyle}
              onClick={() => toggleZone(zone, idx, fullList.length > 0)}
            >
              <span className="caret">{isOpen ? '▾' : '▸'}</span>
              <span>{ZONE_LABELS[zone]}</span>
              <span className="muted">({fullList.length})</span>
              {(isHeaderDrop || (isTargetZone && !isOpen)) && <span className="zone-drop-hint">松开移入</span>}
            </button>
            <div
              className="zone-anchor"
              ref={(node) => {
                anchorRefs.current[zone] = node;
              }}
            />
            {showBody && (
              <div className="zone-body" data-zone-body={zone}>
                {nodes.length ? nodes : <div className="muted small">没有正在跟进的项目</div>}
              </div>
            )}
          </React.Fragment>
        );
      })}

      {drag && (
        <div
          className="card-drag-overlay"
          style={{
            left: drag.left,
            top: drag.top,
            width: drag.width,
          }}
        >
          <ProjectCard project={drag.project} openModal={open} isOverlay />
        </div>
      )}
      {element}
    </div>
  );
};
