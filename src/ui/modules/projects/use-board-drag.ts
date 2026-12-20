import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ZONE_ORDER, type ProjectView, type ProjectZone } from '../../../shared/projects.js';

const LONG_PRESS_MS = 220;
const MOVE_CANCEL_PX = 6;
const BASE_INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, [role="button"], .menu, .menu-pop, .tl-doc, .tl-scroll';
const TEXT_SELECT_SELECTOR = `${BASE_INTERACTIVE_SELECTOR}, .tl-text`;

export interface ActiveBoardDrag {
  project: ProjectView;
  originZone: ProjectZone;
  originIndex: number;
  left: number;
  width: number;
  height: number;
  top: number;
  targetZone: ProjectZone;
  targetIndex: number;
  overHeaderZone: ProjectZone | null;
}

interface DropTarget {
  targetZone: ProjectZone;
  targetIndex: number;
  overHeaderZone: ProjectZone | null;
}

interface UseBoardDragOptions {
  boardRef: React.RefObject<HTMLDivElement | null>;
  allowTextAreaDrag?: boolean;
  onDrop: (project: ProjectView, targetZone: ProjectZone, targetIndex: number, originZone: ProjectZone, originIndex: number) => void;
}

function isBlankCardArea(target: EventTarget | null, allowTextAreaDrag: boolean): boolean {
  if (!(target instanceof Element)) return false;
  return !target.closest(allowTextAreaDrag ? BASE_INTERACTIVE_SELECTOR : TEXT_SELECT_SELECTOR);
}

function computeDropTarget(boardEl: HTMLElement, clientY: number, draggedId: string): DropTarget {
  const headMap = new Map<ProjectZone, DOMRect>();
  for (const zone of ZONE_ORDER) {
    const el = boardEl.querySelector<HTMLElement>(`[data-zone-head="${zone}"]`);
    if (el) headMap.set(zone, el.getBoundingClientRect());
  }

  // 1. 优先判定是否正悬停在某个分区标题栏上（支持直接拖到底边吸附的「搁置中 / 归档区」或已折叠分区）
  for (let i = ZONE_ORDER.length - 1; i >= 0; i--) {
    const zone = ZONE_ORDER[i];
    const rect = headMap.get(zone);
    if (rect && clientY >= rect.top && clientY <= rect.bottom) {
      return { targetZone: zone, targetIndex: 0, overHeaderZone: zone };
    }
  }

  // 2. 判定指针落在哪个分区的纵向区域内
  let targetZone: ProjectZone = 'active';
  for (const zone of ZONE_ORDER) {
    const rect = headMap.get(zone);
    if (rect && clientY >= rect.top) {
      targetZone = zone;
    }
  }

  // 3. 在目标分区内的其他卡片中按纵向中点定位插入序号
  const cards = Array.from(boardEl.querySelectorAll<HTMLElement>(`[data-card-zone="${targetZone}"][data-card-id]`))
    .filter((el) => el.dataset.cardId !== draggedId);

  for (let i = 0; i < cards.length; i++) {
    const rect = cards[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      return { targetZone, targetIndex: i, overHeaderZone: null };
    }
  }
  return { targetZone, targetIndex: cards.length, overHeaderZone: null };
}

/**
 * 卡片左键长按空白区域拖拽（严格锁定纵轴 X 不偏移），支持同区排序与跨区移入（含底边吸附分区）。
 */
export function useBoardDrag({ boardRef, allowTextAreaDrag = false, onDrop }: UseBoardDragOptions) {
  const [drag, setDrag] = useState<ActiveBoardDrag | null>(null);
  const dragRef = useRef<ActiveBoardDrag | null>(null);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  const allowTextRef = useRef(allowTextAreaDrag);
  allowTextRef.current = allowTextAreaDrag;

  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      document.body.classList.remove('board-dragging');
    };
  }, []);

  const handleCardPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, project: ProjectView, originIndex: number) => {
      if (e.button !== 0) return;
      if (!isBlankCardArea(e.target, allowTextRef.current)) return;
      const cardEl = e.currentTarget;
      const boardEl = boardRef.current;
      if (!boardEl) return;

      cleanupRef.current?.();

      const startX = e.clientX;
      const startY = e.clientY;
      let latestY = startY;
      let offsetY = 0;
      let started = false;
      let rafId = 0;

      const scroller = boardEl.closest('.main') as HTMLElement | null;

      const updatePosition = (clientY: number) => {
        const cur = dragRef.current;
        if (!cur) return;
        const scrollerRect = scroller?.getBoundingClientRect();
        const rawTop = clientY - offsetY;
        const clampedTop = scrollerRect
          ? Math.max(scrollerRect.top - 4, Math.min(rawTop, scrollerRect.bottom - Math.min(cur.height, 48)))
          : rawTop;
        const target = computeDropTarget(boardEl, clientY, cur.project.id);
        const next: ActiveBoardDrag = {
          ...cur,
          top: clampedTop,
          targetZone: target.targetZone,
          targetIndex: target.targetIndex,
          overHeaderZone: target.overHeaderZone,
        };
        dragRef.current = next;
        setDrag(next);
      };

      const stepAutoScroll = () => {
        if (!dragRef.current || !scroller) return;
        const rect = scroller.getBoundingClientRect();
        const edge = 46;
        let delta = 0;
        if (latestY < rect.top + edge) {
          delta = -Math.ceil(((rect.top + edge - latestY) / edge) * 9);
        } else if (latestY > rect.bottom - edge - 28 && latestY < rect.bottom - 18) {
          delta = Math.ceil(((latestY - (rect.bottom - edge - 28)) / edge) * 9);
        }
        if (delta !== 0) {
          const prev = scroller.scrollTop;
          scroller.scrollTop += delta;
          if (scroller.scrollTop !== prev) updatePosition(latestY);
        }
        rafId = window.requestAnimationFrame(stepAutoScroll);
      };

      const finish = (commit: boolean) => {
        window.clearTimeout(timer);
        if (rafId) window.cancelAnimationFrame(rafId);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKeyDown);
        cleanupRef.current = null;
        document.body.classList.remove('board-dragging');

        const cur = dragRef.current;
        dragRef.current = null;
        setDrag(null);

        if (started) {
          // 阻止松手后紧随的误触点击打开详情页
          const swallowClick = (ev: MouseEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
          };
          window.addEventListener('click', swallowClick, true);
          window.setTimeout(() => window.removeEventListener('click', swallowClick, true), 120);
        }

        if (commit && cur && (cur.targetZone !== cur.originZone || cur.targetIndex !== cur.originIndex)) {
          onDropRef.current(cur.project, cur.targetZone, cur.targetIndex, cur.originZone, cur.originIndex);
        }
      };

      const onMove = (ev: PointerEvent) => {
        latestY = ev.clientY;
        if (!started) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > MOVE_CANCEL_PX) {
            finish(false);
          }
          return;
        }
        ev.preventDefault();
        updatePosition(ev.clientY);
      };

      const onUp = () => finish(started);
      const onCancel = () => finish(false);
      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') finish(false);
      };

      const timer = window.setTimeout(() => {
        started = true;
        const rect = cardEl.getBoundingClientRect();
        offsetY = startY - rect.top;
        window.getSelection()?.removeAllRanges();
        document.body.classList.add('board-dragging');
        const initial: ActiveBoardDrag = {
          project,
          originZone: project.zone,
          originIndex,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          top: rect.top,
          targetZone: project.zone,
          targetIndex: originIndex,
          overHeaderZone: null,
        };
        dragRef.current = initial;
        setDrag(initial);
        rafId = window.requestAnimationFrame(stepAutoScroll);
      }, LONG_PRESS_MS);

      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKeyDown);
      cleanupRef.current = () => finish(false);
    },
    [boardRef]
  );

  return { drag, handleCardPointerDown };
}
