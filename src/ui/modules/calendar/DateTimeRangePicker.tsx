import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDurationMinutesText,
  minutesToTimeStr,
  parseLocalDate,
  toLocalDateInput,
} from './calendar-utils.js';

export interface DateTimeRangePickerProps {
  mode: 'single' | 'range';
  startDate: string;
  endDate?: string;
  onChangeDate: (startDate: string, endDate?: string) => void;
  showTimeSlider: boolean;
  startMinutes: number;
  endMinutes: number;
  onChangeTimeRange: (startMinutes: number, endMinutes: number) => void;
  bookedDates?: Set<string>;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const STEP = 15;
const MIN_M = 0;
const MAX_M = 1440;
const DEFAULT_VIEW_START = 8 * 60; // 08:00
const DEFAULT_VIEW_SPAN = 12 * 60; // 12h -> 08:00..20:00
const EDGE_PAN_PX = 20;

function computeViewportForRange(
  start: number,
  end: number,
  preferredStart = DEFAULT_VIEW_START
): { viewStart: number; viewSpan: number } {
  const selSpan = Math.max(STEP, end - start);
  if (selSpan >= DEFAULT_VIEW_SPAN) {
    const viewSpan = Math.min(MAX_M, selSpan);
    const viewStart = Math.max(MIN_M, Math.min(start, MAX_M - viewSpan));
    return { viewStart, viewSpan };
  }
  const viewSpan = DEFAULT_VIEW_SPAN;
  let viewStart = Math.max(MIN_M, Math.min(preferredStart, MAX_M - viewSpan));
  if (start < viewStart) viewStart = Math.max(MIN_M, start);
  if (end > viewStart + viewSpan) viewStart = Math.min(MAX_M - viewSpan, end - viewSpan);
  return { viewStart, viewSpan };
}

type DragKind = 'start' | 'end' | 'window';

export const DateTimeRangePicker: React.FC<DateTimeRangePickerProps> = ({
  mode,
  startDate,
  endDate,
  onChangeDate,
  showTimeSlider,
  startMinutes,
  endMinutes,
  onChangeTimeRange,
  bookedDates,
}) => {
  const initialDate = parseLocalDate(startDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [pickingRangeEnd, setPickingRangeEnd] = useState(false);

  const [viewport, setViewport] = useState(() =>
    computeViewportForRange(startMinutes, endMinutes, DEFAULT_VIEW_START)
  );
  const [activeDrag, setActiveDrag] = useState<DragKind | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    startMinutes,
    endMinutes,
    viewStart: viewport.viewStart,
    viewSpan: viewport.viewSpan,
  });
  stateRef.current = {
    startMinutes,
    endMinutes,
    viewStart: viewport.viewStart,
    viewSpan: viewport.viewSpan,
  };

  const dragRef = useRef<{
    kind: DragKind;
    pointerId: number;
    originX: number;
    latestX: number;
    originStart: number;
    span: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  // 当外部切换日期所在月份时同步日历面板月份
  useEffect(() => {
    const d = parseLocalDate(startDate);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setPickingRangeEnd(false);
  }, [startDate, mode]);

  // 当非拖拽态下起止时间变化（如点快捷按钮或打开编辑弹窗）时，自动调整视口确保两端都在窗口内
  useEffect(() => {
    if (activeDrag) return;
    setViewport((prev) => {
      const prevEnd = prev.viewStart + prev.viewSpan;
      const selSpan = Math.max(STEP, endMinutes - startMinutes);
      if (
        startMinutes >= prev.viewStart &&
        endMinutes <= prevEnd &&
        (selSpan <= DEFAULT_VIEW_SPAN ? prev.viewSpan === DEFAULT_VIEW_SPAN : prev.viewSpan === selSpan)
      ) {
        return prev;
      }
      return computeViewportForRange(startMinutes, endMinutes, prev.viewStart);
    });
  }, [startMinutes, endMinutes, activeDrag]);

  // 拖拽靠近或超出轨道左右边缘时，平滑自动平移时间窗口
  useEffect(() => {
    if (!activeDrag) return;
    const timer = window.setInterval(() => {
      const drag = dragRef.current;
      const track = trackRef.current;
      if (!drag || !track) return;

      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;

      const relX = drag.latestX - rect.left;
      const nearLeft = relX <= EDGE_PAN_PX;
      const nearRight = relX >= rect.width - EDGE_PAN_PX;
      if (!nearLeft && !nearRight) return;

      const stepSize =
        relX < -24 || relX > rect.width + 24 ? STEP * 2 : STEP;

      const cur = stateRef.current;
      const viewEnd = cur.viewStart + cur.viewSpan;

      if (drag.kind === 'start') {
        if (nearLeft && cur.viewStart > MIN_M) {
          const shift = Math.min(stepSize, cur.viewStart - MIN_M);
          const nextViewStart = cur.viewStart - shift;
          const nextStart = Math.max(MIN_M, Math.min(cur.endMinutes - STEP, nextViewStart));
          const neededSpan = cur.endMinutes - nextStart;
          const nextSpan = Math.min(MAX_M - nextViewStart, Math.max(cur.viewSpan, neededSpan));
          setViewport({ viewStart: nextViewStart, viewSpan: nextSpan });
          if (nextStart !== cur.startMinutes) {
            onChangeTimeRange(nextStart, cur.endMinutes);
          }
        } else if (nearRight && viewEnd < MAX_M && cur.startMinutes < cur.endMinutes - STEP) {
          const shift = Math.min(stepSize, MAX_M - viewEnd);
          const nextViewStart = cur.viewStart + shift;
          const nextStart = Math.min(cur.endMinutes - STEP, cur.startMinutes + shift);
          setViewport({ viewStart: nextViewStart, viewSpan: cur.viewSpan });
          if (nextStart !== cur.startMinutes) {
            onChangeTimeRange(nextStart, cur.endMinutes);
          }
        }
      } else if (drag.kind === 'end') {
        if (nearRight && viewEnd < MAX_M) {
          const shift = Math.min(stepSize, MAX_M - viewEnd);
          const nextEnd = Math.min(MAX_M, cur.endMinutes + shift);
          const neededSpan = nextEnd - cur.startMinutes;
          if (neededSpan > cur.viewSpan) {
            const nextSpan = Math.min(MAX_M - cur.viewStart, neededSpan);
            setViewport({ viewStart: cur.viewStart, viewSpan: nextSpan });
          } else {
            const nextViewStart = Math.min(cur.startMinutes, Math.min(MAX_M - cur.viewSpan, cur.viewStart + shift));
            const nextSpan = Math.max(cur.viewSpan, nextEnd - nextViewStart);
            setViewport({ viewStart: nextViewStart, viewSpan: Math.min(MAX_M - nextViewStart, nextSpan) });
          }
          if (nextEnd !== cur.endMinutes) {
            onChangeTimeRange(cur.startMinutes, nextEnd);
          }
        } else if (nearLeft && cur.viewStart > MIN_M && cur.endMinutes > cur.startMinutes + STEP) {
          const shift = Math.min(stepSize, cur.viewStart - MIN_M);
          const nextViewStart = cur.viewStart - shift;
          const nextEnd = Math.max(cur.startMinutes + STEP, cur.endMinutes - shift);
          setViewport({ viewStart: nextViewStart, viewSpan: cur.viewSpan });
          if (nextEnd !== cur.endMinutes) {
            onChangeTimeRange(cur.startMinutes, nextEnd);
          }
        }
      } else if (drag.kind === 'window') {
        if (nearLeft && cur.viewStart > MIN_M) {
          const shift = Math.min(stepSize, cur.viewStart - MIN_M, cur.startMinutes - MIN_M);
          if (shift > 0) {
            const nextViewStart = cur.viewStart - shift;
            const nextStart = cur.startMinutes - shift;
            setViewport({ viewStart: nextViewStart, viewSpan: cur.viewSpan });
            onChangeTimeRange(nextStart, nextStart + drag.span);
            drag.originX = drag.latestX;
            drag.originStart = nextStart;
          }
        } else if (nearRight && viewEnd < MAX_M) {
          const shift = Math.min(stepSize, MAX_M - viewEnd, MAX_M - cur.endMinutes);
          if (shift > 0) {
            const nextViewStart = cur.viewStart + shift;
            const nextStart = cur.startMinutes + shift;
            setViewport({ viewStart: nextViewStart, viewSpan: cur.viewSpan });
            onChangeTimeRange(nextStart, nextStart + drag.span);
            drag.originX = drag.latestX;
            drag.originStart = nextStart;
          }
        }
      }
    }, 65);
    return () => window.clearInterval(timer);
  }, [activeDrag, onChangeTimeRange]);

  const todayKey = useMemo(() => toLocalDateInput(new Date()), []);

  const calendarCells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const leadingBlanks = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ key: string; day: number } | null> = [];
    for (let i = 0; i < leadingBlanks; i += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = toLocalDateInput(new Date(viewYear, viewMonth, day));
      cells.push({ key, day });
    }
    return cells;
  }, [viewYear, viewMonth]);

  function shiftMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  function jumpCurrentMonth() {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  }

  function handleDayClick(dayKey: string) {
    if (mode === 'single') {
      onChangeDate(dayKey);
      return;
    }
    if (!pickingRangeEnd) {
      onChangeDate(dayKey, dayKey);
      setPickingRangeEnd(true);
    } else {
      if (dayKey < startDate) {
        onChangeDate(dayKey, startDate);
      } else {
        onChangeDate(startDate, dayKey);
      }
      setPickingRangeEnd(false);
    }
  }

  const effectiveEnd =
    mode === 'range' ? (endDate && endDate >= startDate ? endDate : startDate) : startDate;

  const viewStart = viewport.viewStart;
  const viewSpan = viewport.viewSpan;
  const viewEnd = viewStart + viewSpan;

  function clientXToMinutes(clientX: number): number {
    const track = trackRef.current;
    if (!track) return viewStart;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return viewStart;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = stateRef.current.viewStart + ratio * stateRef.current.viewSpan;
    return Math.max(MIN_M, Math.min(MAX_M, Math.round(raw / STEP) * STEP));
  }

  function handleTrackClick(e: React.MouseEvent<HTMLDivElement>) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const targetMins = clientXToMinutes(e.clientX);
    const distStart = Math.abs(targetMins - startMinutes);
    const distEnd = Math.abs(targetMins - endMinutes);
    if (distStart <= distEnd) {
      onChangeTimeRange(Math.min(targetMins, endMinutes - STEP), endMinutes);
    } else {
      onChangeTimeRange(startMinutes, Math.max(targetMins, startMinutes + STEP));
    }
  }

  function beginDrag(kind: DragKind, e: React.PointerEvent<HTMLElement>) {
    if (e.button !== 0 || !trackRef.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind,
      pointerId: e.pointerId,
      originX: e.clientX,
      latestX: e.clientX,
      originStart: startMinutes,
      span: Math.max(STEP, endMinutes - startMinutes),
    };
    setActiveDrag(kind);
  }

  function moveDrag(e: React.PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !track) return;
    drag.latestX = e.clientX;
    const cur = stateRef.current;

    if (drag.kind === 'start') {
      const raw = clientXToMinutes(e.clientX);
      const nextStart = Math.max(MIN_M, Math.min(raw, cur.endMinutes - STEP));
      if (nextStart !== cur.startMinutes) {
        onChangeTimeRange(nextStart, cur.endMinutes);
      }
    } else if (drag.kind === 'end') {
      const raw = clientXToMinutes(e.clientX);
      const nextEnd = Math.min(MAX_M, Math.max(raw, cur.startMinutes + STEP));
      if (nextEnd !== cur.endMinutes) {
        onChangeTimeRange(cur.startMinutes, nextEnd);
      }
    } else {
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const deltaPx = e.clientX - drag.originX;
      const deltaMins = Math.round(((deltaPx / rect.width) * cur.viewSpan) / STEP) * STEP;
      const nextStart = Math.max(MIN_M, Math.min(MAX_M - drag.span, drag.originStart + deltaMins));
      const nextEnd = nextStart + drag.span;
      if (nextStart !== cur.startMinutes) {
        if (nextStart < cur.viewStart) {
          setViewport({ viewStart: nextStart, viewSpan: cur.viewSpan });
        } else if (nextEnd > cur.viewStart + cur.viewSpan) {
          setViewport({ viewStart: Math.max(MIN_M, nextEnd - cur.viewSpan), viewSpan: cur.viewSpan });
        }
        onChangeTimeRange(nextStart, nextEnd);
      }
    }
  }

  function endDrag(e: React.PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setActiveDrag(null);
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  }

  function handleThumbKeyDown(which: 'start' | 'end', e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') {
      return;
    }
    e.preventDefault();
    const delta = (e.shiftKey ? 60 : STEP) * (e.key === 'ArrowRight' ? 1 : -1);
    if (which === 'start') {
      const next =
        e.key === 'Home'
          ? MIN_M
          : e.key === 'End'
            ? endMinutes - STEP
            : Math.max(MIN_M, Math.min(endMinutes - STEP, startMinutes + delta));
      onChangeTimeRange(next, endMinutes);
    } else {
      const next =
        e.key === 'Home'
          ? startMinutes + STEP
          : e.key === 'End'
            ? MAX_M
            : Math.min(MAX_M, Math.max(startMinutes + STEP, endMinutes + delta));
      onChangeTimeRange(startMinutes, next);
    }
  }

  function applyDurationFromStart(durationMins: number) {
    let nextStart = startMinutes;
    let nextEnd = nextStart + durationMins;
    if (nextEnd > MAX_M) {
      nextEnd = MAX_M;
      nextStart = Math.max(MIN_M, MAX_M - durationMins);
    }
    onChangeTimeRange(nextStart, nextEnd);
  }

  const startPct = Math.max(0, Math.min(100, ((startMinutes - viewStart) / viewSpan) * 100));
  const endPct = Math.max(0, Math.min(100, ((endMinutes - viewStart) / viewSpan) * 100));

  const ticks = useMemo(() => {
    return [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const mins = Math.round((viewStart + ratio * viewSpan) / STEP) * STEP;
      return { ratio, label: minutesToTimeStr(mins) };
    });
  }, [viewStart, viewSpan]);

  return (
    <div className="pt-datepicker">
      {/* 月份头部 */}
      <div className="pt-dp-header">
        <button
          type="button"
          className="pt-dp-nav"
          onClick={() => shiftMonth(-1)}
          aria-label="上个月"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>

        <button
          type="button"
          className="pt-dp-month-btn"
          onClick={jumpCurrentMonth}
          title="回到本月"
        >
          {viewYear}年 {viewMonth + 1}月
        </button>

        <button
          type="button"
          className="pt-dp-nav"
          onClick={() => shiftMonth(1)}
          aria-label="下个月"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>

      {/* 星期标题 */}
      <div className="pt-dp-weekdays" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w} className="pt-dp-weekday">
            {w}
          </span>
        ))}
      </div>

      {/* 日期网格 */}
      <div className="pt-dp-grid" role="grid" aria-label="选择日期">
        {calendarCells.map((cell, idx) => {
          if (!cell) {
            return <span key={`blank-${idx}`} className="pt-dp-blank" aria-hidden="true" />;
          }
          const isStart = cell.key === startDate;
          const isEnd = mode === 'range' && cell.key === effectiveEnd;
          const isSelected = isStart || isEnd;
          const isInRange =
            mode === 'range' && cell.key > startDate && cell.key < effectiveEnd;
          const isToday = cell.key === todayKey;
          const hasBooking = Boolean(bookedDates?.has(cell.key));

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => handleDayClick(cell.key)}
              aria-label={cell.key}
              aria-pressed={isSelected}
              className={[
                'pt-dp-day',
                isSelected ? 'is-selected' : '',
                isInRange ? 'is-in-range' : '',
                isToday && !isSelected ? 'is-today' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span>{cell.day}</span>
              {hasBooking ? <span className="pt-dp-booked-dot" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>

      {/* 跨天模式提示行 */}
      {mode === 'range' && (
        <div className="pt-dp-range-summary">
          <span className="muted small">
            {pickingRangeEnd ? '请点击结束日期' : '已选日期范围'}
          </span>
          <span className="mono small pt-dp-range-val">
            {startDate === effectiveEnd ? startDate : `${startDate} → ${effectiveEnd}`}
          </span>
        </div>
      )}

      {/* 底部放大版动态窗口双向时间滑块（默认 08:00–20:00 占满 100%，边缘自动平移） */}
      {showTimeSlider && (
        <div className="pt-time-slider-box">
          <div className="pt-time-slider-head">
            <span className="pt-time-slider-label">
              {mode === 'single' ? '当日时段' : '起止时刻'}
            </span>
            <div className="pt-time-slider-readout">
              <span className="pt-time-badge mono">
                {minutesToTimeStr(startMinutes)} – {minutesToTimeStr(endMinutes)}
              </span>
              <span className="pt-time-dur">
                {formatDurationMinutesText(endMinutes - startMinutes)}
              </span>
              {endMinutes === MAX_M && (
                <span
                  className="pt-time-compat"
                  title="后台与 Google 日历会自动按当日 23:59 保存，防止跨到次日 00:00"
                >
                  存为 23:59
                </span>
              )}
            </div>
          </div>

          <div
            ref={trackRef}
            className="pt-dual-slider"
            onClick={handleTrackClick}
          >
            <div className="pt-dual-rail" aria-hidden="true" />
            <div
              className={`pt-dual-fill ${activeDrag === 'window' ? 'is-dragging' : ''}`}
              style={{
                left: `${startPct}%`,
                width: `${Math.max(0, endPct - startPct)}%`,
              }}
              title="按住拖动可整体平移时段，拖至边缘自动滚动窗口"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => beginDrag('window', e)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            />

            <button
              type="button"
              role="slider"
              aria-label="开始时间"
              aria-valuemin={MIN_M}
              aria-valuemax={endMinutes - STEP}
              aria-valuenow={startMinutes}
              aria-valuetext={minutesToTimeStr(startMinutes)}
              className={`pt-dual-thumb ${activeDrag === 'start' ? 'is-active' : ''} ${startMinutes >= viewEnd - 60 ? 'is-top' : ''}`}
              style={{ left: `${startPct}%` }}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => beginDrag('start', e)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={(e) => handleThumbKeyDown('start', e)}
            />

            <button
              type="button"
              role="slider"
              aria-label="结束时间"
              aria-valuemin={startMinutes + STEP}
              aria-valuemax={MAX_M}
              aria-valuenow={endMinutes}
              aria-valuetext={minutesToTimeStr(endMinutes)}
              className={`pt-dual-thumb ${activeDrag === 'end' ? 'is-active' : ''}`}
              style={{ left: `${endPct}%` }}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => beginDrag('end', e)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={(e) => handleThumbKeyDown('end', e)}
            />
          </div>

          <div className="pt-time-ticks" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t.ratio} className="mono">
                {t.label}
              </span>
            ))}
          </div>

          <div className="pt-preset-row">
            <span className="muted small">快捷：</span>
            {[
              { label: '1h', fn: () => applyDurationFromStart(60) },
              { label: '1.5h', fn: () => applyDurationFromStart(90) },
              { label: '2h', fn: () => applyDurationFromStart(120) },
              { label: '3h', fn: () => applyDurationFromStart(180) },
              { label: '00–24', fn: () => onChangeTimeRange(0, 1440) },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                className="btn btn-sm"
                onClick={p.fn}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
