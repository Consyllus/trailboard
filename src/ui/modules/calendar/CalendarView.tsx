import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  TIMELINE_ACCENT_COLORS,
  TIMELINE_ACCENTS,
  resolveTimelineAccent,
  type BookingTier,
  type CalendarBooking,
  type TimelineAccent,
} from '../../../shared/calendar.js';
import {
  addDays,
  addMonths,
  avatarToneFor,
  combineLocalAllDayEnd,
  combineLocalDateMinutes,
  combineLocalDayStart,
  eventIntersectsDay,
  formatDateCN,
  formatDateShort,
  formatDurationHuman,
  formatRangeHuman,
  formatTime,
  getMonthGridDays,
  getStartOfDay,
  getWeekDays,
  initials,
  isBookingActiveNow,
  isBookingPast,
  isMultiDayEvent,
  isSameDay,
  isoToSliderMinutes,
  layoutDayTimedEvents,
  parseLocalDate,
  resolveBookingProgress,
  resolveBookingStatusLabel,
  toInclusiveAllDayEndInput,
  toLocalDateInput,
  weekdayShort,
  type CalendarViewMode,
} from './calendar-utils.js';
import { DateTimeRangePicker } from './DateTimeRangePicker.js';

export interface CalendarProfile {
  memberName: string;
  memberColor: string;
  defaultTier: BookingTier;
}

export interface CreateCalendarPayload {
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
  memberName: string;
  memberColor: string;
  tier: BookingTier;
  modelHint: string;
  notes: string;
  progress?: number | null;
  milestone?: boolean;
  accent?: TimelineAccent;
  force?: boolean;
}

export interface UpdateCalendarPayload {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
  memberName: string;
  memberColor: string;
  tier: BookingTier;
  modelHint: string;
  notes: string;
  progress?: number | null;
  milestone?: boolean;
  accent?: TimelineAccent;
}

interface CalendarTabProps {
  events: CalendarBooking[];
  mode: 'local' | 'apps-script';
  calendarName?: string;
  connected: boolean;
  error?: string;
  settings: CalendarProfile;
  busy: boolean;
  openCreateSignal: number;
  onRefresh: (rangeStart: string, rangeEnd: string) => Promise<void>;
  onCreate: (
    payload: CreateCalendarPayload
  ) => Promise<{ ok: boolean; conflict?: boolean; conflicts?: CalendarBooking[]; error?: string }>;
  onUpdate: (payload: UpdateCalendarPayload) => Promise<{ ok: boolean; error?: string }>;
  onRelease: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onGoSettings: () => void;
}

const VIEW_MODE_OPTIONS: { id: CalendarViewMode; label: string; short: string }[] = [
  { id: 'month', label: '月视图', short: '月' },
  { id: 'week', label: '周课表', short: '周' },
  { id: 'day', label: '日时间轴', short: '日' },
];

const MONTH_WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

const ACCENT_LABELS: Record<TimelineAccent, string> = {
  sky: '天蓝',
  violet: '紫罗兰',
  amber: '琥珀',
  emerald: '翡翠',
  rose: '玫红',
};

const SLOT_HOURS = 2; // 每格 2 小时
const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 22;
const DEFAULT_VISIBLE_HOURS = DEFAULT_END_HOUR - DEFAULT_START_HOUR; // 14h (08:00–22:00)
const FALLBACK_HOUR_HEIGHT = 32; // 默认每小时 32px（2 小时一格 = 64px，14 小时 = 448px）

const IconCalendarMini: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 2v4M16 2v4" />
    <rect width="18" height="18" x="3" y="4" rx="2" />
    <path d="M3 10h18" />
  </svg>
);

const IconDiamond: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z" />
  </svg>
);

export const CalendarView: React.FC<CalendarTabProps> = ({
  events,
  mode,
  calendarName,
  error,
  settings,
  busy,
  openCreateSignal,
  onRefresh,
  onCreate,
  onUpdate,
  onRelease,
  onDelete,
  onGoSettings,
}) => {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => getStartOfDay(new Date()));
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => toLocalDateInput(new Date()));
  const [memberFilter, setMemberFilter] = useState<string>('ALL');
  const [showReleased, setShowReleased] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement | null>(null);
  const timegridScrollRef = useRef<HTMLDivElement | null>(null);
  const hScrollTrackRef = useRef<HTMLDivElement | null>(null);
  const hScrollDragRef = useRef<{
    pointerId: number;
    originX: number;
    originScrollLeft: number;
    usableTrackPx: number;
    maxScroll: number;
  } | null>(null);
  const [hScrollDragging, setHScrollDragging] = useState(false);
  const [hScroll, setHScroll] = useState({
    thumbWidthPct: 56,
    thumbLeftPct: 0,
    scrollable: false,
  });
  const [hourHeight, setHourHeight] = useState(FALLBACK_HOUR_HEIGHT);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarBooking | null>(null);
  const [scheduleKind, setScheduleKind] = useState<'slot' | 'span'>('slot');
  const [title, setTitle] = useState('');
  const [dateStr, setDateStr] = useState(toLocalDateInput(new Date()));
  const [endDateStr, setEndDateStr] = useState(toLocalDateInput(addDays(new Date(), 6)));
  const [allDay, setAllDay] = useState(true);
  const [startMinutes, setStartMinutes] = useState(10 * 60);
  const [endMinutes, setEndMinutes] = useState(12 * 60);
  const [memberName, setMemberName] = useState(settings.memberName);
  const [accent, setAccent] = useState<TimelineAccent>(() =>
    resolveTimelineAccent(undefined, settings.memberColor)
  );
  const [tier, setTier] = useState<BookingTier>(settings.defaultTier);
  const [noProgress, setNoProgress] = useState(true);
  const [progress, setProgress] = useState<number>(0);
  const [milestone, setMilestone] = useState(false);
  const [modelHint, setModelHint] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [conflictItems, setConflictItems] = useState<CalendarBooking[]>([]);

  const lastSignalRef = useRef(openCreateSignal);
  useEffect(() => {
    if (openCreateSignal !== lastSignalRef.current) {
      lastSignalRef.current = openCreateSignal;
      openNewModal(new Date());
    }
  }, [openCreateSignal]);

  // 点击外部关闭视图下拉菜单
  useEffect(() => {
    if (!viewMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target as Node)) {
        setViewMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [viewMenuOpen]);

  // 同步周视图横向滚动条把手状态 + 动态计算每小时高度使 08:00–22:00 完整一屏可见
  const syncGridMetrics = React.useCallback(() => {
    const el = timegridScrollRef.current;
    if (!el) return;

    // 1) 动态适配高度：让默认 14 小时（08:00–22:00）刚好铺满可见高度，无须垂直滚动
    const headerEl = el.querySelector('.cal-tg-header') as HTMLElement | null;
    const alldayEl = el.querySelector('.cal-tg-allday-row') as HTMLElement | null;
    const headerH = (headerEl?.offsetHeight ?? 42) + (alldayEl?.offsetHeight ?? 0);
    const availH = el.clientHeight - headerH - 8; // 留出底部横向滚动条空间
    if (availH > 120) {
      const nextH = Math.max(26, Math.min(54, availH / DEFAULT_VISIBLE_HOURS));
      setHourHeight((prev) => (Math.abs(prev - nextH) > 0.4 ? nextH : prev));
    }

    // 2) 横向滚动把手同步
    if (viewMode !== 'week') {
      setHScroll((prev) => (prev.scrollable ? { thumbWidthPct: 100, thumbLeftPct: 0, scrollable: false } : prev));
      return;
    }
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 2) {
      setHScroll((prev) => (prev.scrollable ? { thumbWidthPct: 100, thumbLeftPct: 0, scrollable: false } : prev));
      return;
    }
    const thumbWidthPct = Math.max(24, Math.min(84, (el.clientWidth / el.scrollWidth) * 100));
    const ratio = el.scrollLeft / maxScroll;
    const thumbLeftPct = ratio * (100 - thumbWidthPct);
    setHScroll({ thumbWidthPct, thumbLeftPct, scrollable: true });
  }, [viewMode]);

  useEffect(() => {
    syncGridMetrics();
    const el = timegridScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncGridMetrics());
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncGridMetrics, anchorDate, events.length]);

  function handleHScrollTrackClick(e: React.MouseEvent<HTMLDivElement>) {
    const el = timegridScrollRef.current;
    const track = hScrollTrackRef.current;
    if (!el || !track) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 0) return;
    const rect = track.getBoundingClientRect();
    const thumbPx = (hScroll.thumbWidthPct / 100) * rect.width;
    const usable = Math.max(1, rect.width - thumbPx);
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - thumbPx / 2) / usable));
    el.scrollTo({ left: ratio * maxScroll, behavior: 'smooth' });
  }

  function handleHScrollThumbDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const el = timegridScrollRef.current;
    const track = hScrollTrackRef.current;
    if (!el || !track) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = track.getBoundingClientRect();
    const thumbPx = (hScroll.thumbWidthPct / 100) * rect.width;
    hScrollDragRef.current = {
      pointerId: e.pointerId,
      originX: e.clientX,
      originScrollLeft: el.scrollLeft,
      usableTrackPx: Math.max(1, rect.width - thumbPx),
      maxScroll,
    };
    setHScrollDragging(true);
  }

  function handleHScrollThumbMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = hScrollDragRef.current;
    const el = timegridScrollRef.current;
    if (!drag || !el || drag.pointerId !== e.pointerId) return;
    const deltaScroll = ((e.clientX - drag.originX) / drag.usableTrackPx) * drag.maxScroll;
    el.scrollLeft = Math.max(0, Math.min(drag.maxScroll, drag.originScrollLeft + deltaScroll));
  }

  function handleHScrollThumbUp(e: React.PointerEvent<HTMLDivElement>) {
    const drag = hScrollDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    hScrollDragRef.current = null;
    setHScrollDragging(false);
  }

  const now = new Date();
  const nowMs = now.getTime();
  const nowMinutesOfDay = now.getHours() * 60 + now.getMinutes();

  const members = useMemo(() => {
    const set = new Set<string>();
    events.forEach((e) => set.add(e.memberName));
    return Array.from(set);
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events
      .filter((e) => {
        if (!showReleased && e.status === 'released') return false;
        if (memberFilter !== 'ALL' && e.memberName !== memberFilter) return false;
        return true;
      })
      .sort((a, b) => a.start.localeCompare(b.start));
  }, [events, memberFilter, showReleased]);

  const bookedDates = useMemo(() => {
    const set = new Set<string>();
    for (const e of events) {
      if (e.status === 'released') continue;
      const s = new Date(e.start);
      if (!Number.isNaN(s.getTime())) set.add(toLocalDateInput(s));
    }
    return set;
  }, [events]);

  const monthCells = useMemo(
    () => getMonthGridDays(anchorDate.getFullYear(), anchorDate.getMonth(), now),
    [anchorDate]
  );

  const weekDays = useMemo(() => getWeekDays(anchorDate), [anchorDate]);

  const activeDays = useMemo(
    () => (viewMode === 'day' ? [anchorDate] : weekDays),
    [viewMode, anchorDate, weekDays]
  );

  // 动态计算周/日纵轴起止小时：默认 08:00–22:00（每 2 小时一格），有更早或更晚日程时按 2 小时对齐自动扩展
  const { startHour, endHour } = useMemo(() => {
    let minH = DEFAULT_START_HOUR;
    let maxH = DEFAULT_END_HOUR;
    for (const day of activeDays) {
      const dayStartMs = getStartOfDay(day).getTime();
      const dayEndMs = addDays(getStartOfDay(day), 1).getTime();
      for (const ev of filteredEvents) {
        if (ev.allDay || !eventIntersectsDay(ev, day)) continue;
        const s = Math.max(dayStartMs, new Date(ev.start).getTime());
        const e = Math.min(dayEndMs, new Date(ev.end).getTime());
        const sH = Math.floor((s - dayStartMs) / 3600000);
        const eH = Math.ceil((e - dayStartMs) / 3600000);
        if (sH < minH) minH = Math.max(0, sH);
        if (eH > maxH) maxH = Math.min(24, eH);
      }
    }
    const alignedStart = Math.floor(minH / SLOT_HOURS) * SLOT_HOURS;
    const alignedEnd = Math.min(24, Math.ceil(maxH / SLOT_HOURS) * SLOT_HOURS);
    return { startHour: alignedStart, endHour: Math.max(alignedStart + SLOT_HOURS, alignedEnd) };
  }, [activeDays, filteredEvents]);

  const slotMarks = useMemo(() => {
    const marks: number[] = [];
    for (let h = startHour; h < endHour; h += SLOT_HOURS) {
      marks.push(h);
    }
    return marks;
  }, [startHour, endHour]);
  const slotHeight = hourHeight * SLOT_HOURS;

  const selectedDayDate = useMemo(() => parseLocalDate(selectedDayKey), [selectedDayKey]);

  const selectedDayEvents = useMemo(
    () => filteredEvents.filter((ev) => eventIntersectsDay(ev, selectedDayDate)),
    [filteredEvents, selectedDayDate]
  );

  async function fetchRangeFor(nextMode: CalendarViewMode, nextAnchor: Date) {
    let rangeStart: Date;
    let rangeEnd: Date;
    if (nextMode === 'month') {
      rangeStart = addDays(new Date(nextAnchor.getFullYear(), nextAnchor.getMonth(), 1), -7);
      rangeEnd = addDays(new Date(nextAnchor.getFullYear(), nextAnchor.getMonth() + 1, 0), 10);
    } else if (nextMode === 'week') {
      const mon = getWeekDays(nextAnchor)[0];
      rangeStart = addDays(mon, -7);
      rangeEnd = addDays(mon, 21);
    } else {
      rangeStart = addDays(nextAnchor, -7);
      rangeEnd = addDays(nextAnchor, 14);
    }
    await onRefresh(rangeStart.toISOString(), rangeEnd.toISOString());
  }

  async function handleModeChange(nextMode: CalendarViewMode) {
    setViewMenuOpen(false);
    if (nextMode === viewMode) return;
    setViewMode(nextMode);
    await fetchRangeFor(nextMode, anchorDate);
  }

  async function shiftAnchor(delta: number) {
    let next: Date;
    if (viewMode === 'month') {
      next = addMonths(anchorDate, delta);
    } else if (viewMode === 'week') {
      next = addDays(anchorDate, delta * 7);
    } else {
      next = addDays(anchorDate, delta);
    }
    setAnchorDate(next);
    setSelectedDayKey(toLocalDateInput(next));
    await fetchRangeFor(viewMode, next);
  }

  async function jumpToday() {
    const t = getStartOfDay(new Date());
    setAnchorDate(t);
    setSelectedDayKey(toLocalDateInput(t));
    await fetchRangeFor(viewMode, t);
  }

  function openNewModal(day: Date, presetStartMins?: number, presetDurationMins = 90) {
    let nextStartMins = 10 * 60;
    let nextEndMins = 12 * 60;
    if (typeof presetStartMins === 'number') {
      nextStartMins = Math.max(0, Math.min(23 * 60 + 30, Math.floor(presetStartMins / 15) * 15));
      nextEndMins = Math.min(1440, nextStartMins + presetDurationMins);
      if (nextEndMins <= nextStartMins) nextEndMins = Math.min(1440, nextStartMins + 60);
    } else if (isSameDay(day, new Date())) {
      const cur = new Date();
      const rounded = Math.ceil((cur.getHours() * 60 + cur.getMinutes()) / 15) * 15;
      if (rounded >= 8 * 60 && rounded <= 19 * 60 + 30) {
        nextStartMins = rounded;
        nextEndMins = Math.min(20 * 60, nextStartMins + 90);
      }
    }

    setEditing(null);
    setScheduleKind('slot');
    setTitle('');
    setDateStr(toLocalDateInput(day));
    setEndDateStr(toLocalDateInput(addDays(day, 6)));
    setAllDay(true);
    setStartMinutes(nextStartMins);
    setEndMinutes(nextEndMins);
    setMemberName(settings.memberName);
    setAccent(resolveTimelineAccent(undefined, settings.memberColor));
    setTier(settings.defaultTier);
    setNoProgress(true);
    setProgress(0);
    setMilestone(false);
    setModelHint('');
    setNotes('');
    setFormError('');
    setConflictItems([]);
    setModalOpen(true);
  }

  function openEditModal(ev: CalendarBooking) {
    const s = new Date(ev.start);
    const e = new Date(ev.end);
    const multi = isMultiDayEvent(ev);
    const sMins = ev.allDay ? 9 * 60 : Math.floor(isoToSliderMinutes(ev.start, false) / 15) * 15;
    const rawEMins = ev.allDay ? 18 * 60 : Math.ceil(isoToSliderMinutes(ev.end, true) / 15) * 15;
    const eMins = Math.min(1440, Math.max(sMins + 15, rawEMins));

    setEditing(ev);
    setScheduleKind(multi ? 'span' : 'slot');
    setTitle(ev.title);
    setDateStr(toLocalDateInput(s));
    setEndDateStr(
      ev.allDay ? toInclusiveAllDayEndInput(ev.end, ev.start) : toLocalDateInput(e)
    );
    setAllDay(Boolean(ev.allDay));
    setStartMinutes(sMins);
    setEndMinutes(eMins);
    setMemberName(ev.memberName);
    setAccent(resolveTimelineAccent(ev.accent, ev.memberColor));
    setTier(ev.tier);
    const existingProgress = resolveBookingProgress(ev);
    setNoProgress(existingProgress === undefined);
    setProgress(existingProgress ?? 0);
    setMilestone(Boolean(ev.milestone));
    setModelHint(ev.modelHint || '');
    setNotes(ev.notes || '');
    setFormError('');
    setConflictItems([]);
    setModalOpen(true);
  }

  function applySpanPreset(days: number) {
    const [y, mo, da] = dateStr.split('-').map(Number);
    const s = new Date(y, (mo || 1) - 1, da || 1);
    if (Number.isNaN(s.getTime())) return;
    setEndDateStr(toLocalDateInput(addDays(s, Math.max(0, days - 1))));
  }

  async function handleSubmit(force = false) {
    if (!title.trim()) {
      setFormError('请填写任务 / 日程名称');
      return;
    }

    let startIso: string;
    let endIso: string;
    let isAllDay = false;

    if (scheduleKind === 'span') {
      if (allDay) {
        startIso = combineLocalDayStart(dateStr);
        endIso = combineLocalAllDayEnd(endDateStr);
        isAllDay = true;
      } else {
        startIso = combineLocalDateMinutes(dateStr, startMinutes);
        endIso = combineLocalDateMinutes(endDateStr, endMinutes);
      }
    } else {
      startIso = combineLocalDateMinutes(dateStr, startMinutes);
      endIso = combineLocalDateMinutes(dateStr, endMinutes);
    }

    if (new Date(endIso) <= new Date(startIso)) {
      setFormError('结束时间必须晚于开始时间');
      return;
    }

    const memberColor = TIMELINE_ACCENT_COLORS[accent];
    const progressValue = noProgress ? null : Math.max(0, Math.min(100, Math.round(progress)));

    setSubmitting(true);
    setFormError('');
    setConflictItems([]);
    try {
      if (editing) {
        const res = await onUpdate({
          id: editing.id,
          title: title.trim(),
          start: startIso,
          end: endIso,
          allDay: isAllDay,
          memberName: memberName.trim() || settings.memberName || '成员',
          memberColor,
          accent,
          tier,
          progress: progressValue,
          milestone,
          modelHint: modelHint.trim(),
          notes: notes.trim(),
        });
        if (!res.ok) setFormError(res.error || '更新失败');
        else setModalOpen(false);
      } else {
        const res = await onCreate({
          title: title.trim(),
          start: startIso,
          end: endIso,
          allDay: isAllDay,
          memberName: memberName.trim() || settings.memberName || '成员',
          memberColor,
          accent,
          tier,
          progress: progressValue,
          milestone,
          modelHint: modelHint.trim(),
          notes: notes.trim(),
          force,
        });
        if (!res.ok) {
          setFormError(res.error || '创建失败');
          if (res.conflict && res.conflicts) setConflictItems(res.conflicts);
        } else {
          setModalOpen(false);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleTimeColumnClick(day: Date, e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = Math.max(0, e.clientY - rect.top);
    const rawMins = startHour * 60 + (y / hourHeight) * 60;
    const snapped = Math.floor(rawMins / 30) * 30;
    openNewModal(day, snapped, 120);
  }

  const headerTitle = useMemo(() => {
    if (viewMode === 'month') {
      return `${anchorDate.getFullYear()}年${anchorDate.getMonth() + 1}月`;
    }
    if (viewMode === 'week') {
      return `${formatDateShort(weekDays[0])} – ${formatDateShort(weekDays[6])}`;
    }
    return `${formatDateCN(anchorDate)} 周${weekdayShort(anchorDate)}`;
  }, [viewMode, anchorDate, weekDays]);

  const activeViewOption = VIEW_MODE_OPTIONS.find((o) => o.id === viewMode) ?? VIEW_MODE_OPTIONS[0];
  const totalGridHeight = (endHour - startHour) * hourHeight;
  const allDayEventsByDay = useMemo(() => {
    return activeDays.map((day) =>
      filteredEvents.filter((ev) => ev.allDay && eventIntersectsDay(ev, day))
    );
  }, [activeDays, filteredEvents]);
  const hasAnyAllDay = allDayEventsByDay.some((list) => list.length > 0);

  return (
    <div className="cal-card">
      {/* 顶栏：左侧视图切换 + 今天 | 中间区间翻页 | 右侧新建 */}
      <div className="cal-topbar">
        <div className="cal-topbar-left">
          <div className="cal-view-wrap" ref={viewMenuRef}>
            <button
              type="button"
              className="cal-view-trigger"
              aria-haspopup="listbox"
              aria-expanded={viewMenuOpen}
              onClick={() => setViewMenuOpen((v) => !v)}
            >
              <span>{activeViewOption.short}</span>
              <span className="cal-caret" aria-hidden="true">⌄</span>
            </button>
            {viewMenuOpen && (
              <div className="cal-view-menu" role="listbox">
                {VIEW_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={opt.id === viewMode}
                    className={`cal-view-option ${opt.id === viewMode ? 'is-active' : ''}`}
                    onClick={() => void handleModeChange(opt.id)}
                  >
                    <span>{opt.label}</span>
                    {opt.id === viewMode && <span className="cal-check-mark">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="cal-btn-today"
            onClick={() => void jumpToday()}
            disabled={busy}
            title="回到今天"
          >
            <IconCalendarMini className="cal-svg-xs" />
            <span>今天</span>
          </button>
        </div>

        <div className="cal-topbar-center">
          <button
            type="button"
            className="cal-nav-arrow"
            onClick={() => void shiftAnchor(-1)}
            disabled={busy}
            aria-label="上一区间"
          >
            ‹
          </button>
          <span className="cal-heading-title">{headerTitle}</span>
          <button
            type="button"
            className="cal-nav-arrow"
            onClick={() => void shiftAnchor(1)}
            disabled={busy}
            aria-label="下一区间"
          >
            ›
          </button>
        </div>

        <div className="cal-topbar-right">
          <button
            type="button"
            className="cal-btn-new"
            onClick={() => openNewModal(viewMode === 'month' ? selectedDayDate : anchorDate)}
          >
            + 新建
          </button>
        </div>
      </div>

      {/* 仅云端同步异常时提示错误 */}
      {mode === 'apps-script' && error && (
        <div className="pt-banner is-danger">
          <span>同步错误：{error}</span>
          <button type="button" className="btn btn-sm" onClick={onGoSettings}>
            检查配置
          </button>
        </div>
      )}

      {/* 紧凑筛选条 + 周视图日期左右滑动把手 */}
      <div className="cal-filter-bar">
        <div className="filter-pills">
          <button
            type="button"
            className={`filter-pill ${memberFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setMemberFilter('ALL')}
          >
            全部
          </button>
          {members.map((m) => (
            <button
              key={m}
              type="button"
              className={`filter-pill ${memberFilter === m ? 'active' : ''}`}
              onClick={() => setMemberFilter(m)}
            >
              {m}
            </button>
          ))}
        </div>

        {viewMode === 'week' && hScroll.scrollable && (
          <div
            ref={hScrollTrackRef}
            className="cal-hscroll-track"
            title="按住左右拖动滑动日期列"
            onClick={handleHScrollTrackClick}
          >
            <div className="cal-hscroll-rail" aria-hidden="true" />
            <div
              className={`cal-hscroll-thumb ${hScrollDragging ? 'is-dragging' : ''}`}
              style={{
                width: `${hScroll.thumbWidthPct}%`,
                left: `${hScroll.thumbLeftPct}%`,
              }}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={handleHScrollThumbDown}
              onPointerMove={handleHScrollThumbMove}
              onPointerUp={handleHScrollThumbUp}
              onPointerCancel={handleHScrollThumbUp}
            >
              <span className="cal-hscroll-grip" aria-hidden="true" />
            </div>
          </div>
        )}

        <div className="cal-filter-right">
          {mode === 'apps-script' && !error && (
            <span className="pt-sync-pill" title={calendarName ? `已连接：${calendarName}` : 'Google 日历已连接'}>
              Google 同步
            </span>
          )}
          <label className="pt-check-inline">
            <input
              type="checkbox"
              checked={showReleased}
              onChange={(e) => setShowReleased(e.target.checked)}
            />
            <span>已释放</span>
          </label>
        </div>
      </div>

      {/* ================= 月视图（宽屏完整月历 / 窄栏上方月历+下方当日排班） ================= */}
      {viewMode === 'month' && (
        <div className="cal-month-shell">
          <div className="cal-month-board">
            <div className="cal-month-weekdays">
              {MONTH_WEEKDAYS.map((w) => (
                <div key={w} className="cal-month-weekday">
                  {w}
                </div>
              ))}
            </div>

            <div className="cal-month-grid">
              {monthCells.map((cell) => {
                const dayEvents = filteredEvents.filter((ev) => eventIntersectsDay(ev, cell.date));
                const isSelected = cell.key === selectedDayKey;
                return (
                  <div
                    key={cell.key}
                    className={[
                      'cal-month-cell',
                      !cell.inCurrentMonth ? 'is-outside' : '',
                      cell.isToday ? 'is-today' : '',
                      isSelected ? 'is-selected' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => setSelectedDayKey(cell.key)}
                    onDoubleClick={() => openNewModal(cell.date)}
                  >
                    <div className="cal-cell-head">
                      <span className="cal-cell-num">{cell.day}</span>
                      {dayEvents.length > 0 && (
                        <span className="cal-cell-count">{dayEvents.length}</span>
                      )}
                    </div>

                    {/* 宽屏：直接显示截图同款彩色事件条 */}
                    <div className="cal-cell-pills">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const acc = resolveTimelineAccent(ev.accent, ev.memberColor);
                        const past = isBookingPast(ev, nowMs);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            className={`cal-ev-pill cal-pastel-${acc} ${past ? 'is-past' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(ev);
                            }}
                            title={`${formatRangeHuman(ev)} · ${ev.title}`}
                          >
                            {!ev.allDay && (
                              <span className="cal-ev-pill-time">{formatTime(ev.start)}</span>
                            )}
                            <span className="cal-ev-pill-title">{ev.title}</span>
                          </button>
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <span className="cal-cell-more">+{dayEvents.length - 3}</span>
                      )}
                    </div>

                    {/* 窄栏：精简色条点阵指示忙闲 */}
                    <div className="cal-cell-dots" aria-hidden="true">
                      {dayEvents.slice(0, 4).map((ev) => {
                        const acc = resolveTimelineAccent(ev.accent, ev.memberColor);
                        return (
                          <span
                            key={ev.id}
                            className={`cal-mini-bar cal-dot-${acc} ${ev.status === 'released' ? 'is-released' : ''}`}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 窄栏专属：底部选中日排班详情（宽屏时自动隐藏） */}
          <div className="cal-month-agenda">
            <div className="cal-agenda-head">
              <span className="cal-agenda-title">
                {formatDateCN(selectedDayDate)} 周{weekdayShort(selectedDayDate)}
                <span className="muted small" style={{ marginLeft: 6 }}>
                  {selectedDayEvents.length > 0 ? `${selectedDayEvents.length} 项排班` : '全天空闲'}
                </span>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => openNewModal(selectedDayDate)}
              >
                + 排班
              </button>
            </div>

            <div className="cal-agenda-list">
              {selectedDayEvents.length === 0 ? (
                <div className="cal-agenda-empty">
                  <span>这一天暂无日程，全天可自由安排复习</span>
                </div>
              ) : (
                selectedDayEvents.map((ev) => {
                  const acc = resolveTimelineAccent(ev.accent, ev.memberColor);
                  const past = isBookingPast(ev, nowMs);
                  const live = isBookingActiveNow(ev, nowMs);
                  const pct = resolveBookingProgress(ev);
                  return (
                    <div
                      key={ev.id}
                      className={`cal-agenda-item cal-pastel-${acc} ${past ? 'is-past' : ''} ${live ? 'is-live' : ''}`}
                      onClick={() => openEditModal(ev)}
                    >
                      <div className="cal-agenda-row">
                        <span className="cal-agenda-time mono">
                          {ev.allDay ? '全天' : `${formatTime(ev.start)}–${formatTime(ev.end)}`}
                        </span>
                        <span className="cal-agenda-ev-title">
                          {ev.title}
                          {ev.milestone && <IconDiamond className="pt-svg-diamond" />}
                        </span>
                        <span className={`cal-tier-chip ${ev.tier === 'shared' ? 'is-shared' : 'is-exclusive'}`}>
                          {ev.tier === 'shared' ? '轻' : '独'}
                        </span>
                      </div>
                      <div className="cal-agenda-sub">
                        <span className={`pt-avatar pt-tone-${avatarToneFor(ev.memberName)}`}>
                          {initials(ev.memberName)}
                        </span>
                        <span>{ev.memberName}</span>
                        <span className="muted">· {formatDurationHuman(ev)}</span>
                        <span className="muted">· {resolveBookingStatusLabel(ev, nowMs)}</span>
                        {pct !== undefined && <span className="cal-agenda-pct mono">{pct}%</span>}
                        {ev.status !== 'released' && live && (
                          <button
                            type="button"
                            className="btn btn-sm btn-success cal-agenda-rel"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onRelease(ev.id);
                            }}
                          >
                            提前释放
                          </button>
                        )}
                      </div>
                      {ev.notes && <div className="cal-agenda-notes">{ev.notes}</div>}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= 周课表 / 日时间轴（纵轴小时 × 横轴日期，一眼看清阻塞与空闲块） ================= */}
      {(viewMode === 'week' || viewMode === 'day') && (
        <div className="cal-timegrid-shell">
          <div
            ref={timegridScrollRef}
            className="cal-timegrid-scroll"
            onScroll={syncGridMetrics}
          >
            <div
              className={`cal-timegrid-inner ${viewMode === 'day' ? 'is-day' : 'is-week'}`}
              style={{
                minWidth: viewMode === 'week' ? 44 + 7 * 78 : undefined,
              }}
            >
              {/* 顶部吸顶日期表头 */}
              <div className="cal-tg-header">
                <div className="cal-tg-corner">时间</div>
                <div
                  className="cal-tg-day-heads"
                  style={{ gridTemplateColumns: `repeat(${activeDays.length}, minmax(0, 1fr))` }}
                >
                  {activeDays.map((day) => {
                    const isToday = isSameDay(day, now);
                    return (
                      <button
                        key={toLocalDateInput(day)}
                        type="button"
                        className={`cal-tg-day-head ${isToday ? 'is-today' : ''}`}
                        onClick={() => {
                          setSelectedDayKey(toLocalDateInput(day));
                          if (viewMode === 'week') {
                            setAnchorDate(day);
                            setViewMode('day');
                          }
                        }}
                        title={viewMode === 'week' ? '点击聚焦这一天' : undefined}
                      >
                        <span className="cal-tg-dow">周{weekdayShort(day)}</span>
                        <span className="cal-tg-date">{formatDateShort(day)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 全天排期栏（仅存在全天日程时出现） */}
              {hasAnyAllDay && (
                <div className="cal-tg-allday-row">
                  <div className="cal-tg-allday-label">全天</div>
                  <div
                    className="cal-tg-allday-cols"
                    style={{ gridTemplateColumns: `repeat(${activeDays.length}, minmax(0, 1fr))` }}
                  >
                    {allDayEventsByDay.map((list, idx) => (
                      <div key={toLocalDateInput(activeDays[idx])} className="cal-tg-allday-cell">
                        {list.map((ev) => {
                          const acc = resolveTimelineAccent(ev.accent, ev.memberColor);
                          const past = isBookingPast(ev, nowMs);
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              className={`cal-ev-pill cal-pastel-${acc} ${past ? 'is-past' : ''}`}
                              onClick={() => openEditModal(ev)}
                              title={ev.title}
                            >
                              <span className="cal-ev-pill-title">{ev.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 纵轴时间网格主体（每 2 小时一格） */}
              <div className="cal-tg-body" style={{ height: totalGridHeight }}>
                {/* 左侧吸顶时间刻度 */}
                <div className="cal-tg-axis">
                  {slotMarks.map((h, idx) => (
                    <div key={h} className="cal-tg-axis-slot" style={{ height: slotHeight }}>
                      <span className="cal-tg-hour mono">
                        {String(h).padStart(2, '0')}:00
                      </span>
                      {idx === slotMarks.length - 1 && (
                        <span className="cal-tg-hour-end mono">
                          {String(endHour).padStart(2, '0')}:00
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* 右侧按天分列的时间块画布 */}
                <div
                  className="cal-tg-cols"
                  style={{ gridTemplateColumns: `repeat(${activeDays.length}, minmax(0, 1fr))` }}
                >
                  {activeDays.map((day) => {
                    const dayKey = toLocalDateInput(day);
                    const isToday = isSameDay(day, now);
                    const positioned = layoutDayTimedEvents(filteredEvents, day);
                    const showNowLine =
                      isToday &&
                      nowMinutesOfDay >= startHour * 60 &&
                      nowMinutesOfDay <= endHour * 60;
                    const nowTopPx = ((nowMinutesOfDay - startHour * 60) / 60) * hourHeight;

                    return (
                      <div
                        key={dayKey}
                        className={`cal-tg-col ${isToday ? 'is-today' : ''}`}
                        style={{ height: totalGridHeight }}
                        onClick={(e) => handleTimeColumnClick(day, e)}
                      >
                        {/* 每 2 小时水平分割线 */}
                        {slotMarks.map((h) => (
                          <div
                            key={h}
                            className="cal-tg-hour-line"
                            style={{ top: (h - startHour) * hourHeight, height: slotHeight }}
                            aria-hidden="true"
                          />
                        ))}

                        {/* 事件时间块 */}
                        {positioned.map(({ event: ev, startMin, endMin, col, colCount }) => {
                          const visStart = Math.max(startHour * 60, startMin);
                          const visEnd = Math.min(endHour * 60, endMin);
                          if (visEnd <= visStart) return null;
                          const topPx = ((visStart - startHour * 60) / 60) * hourHeight;
                          const heightPx = Math.max(20, ((visEnd - visStart) / 60) * hourHeight - 2);
                          const widthPct = 100 / colCount;
                          const leftPct = col * widthPct;
                          const acc = resolveTimelineAccent(ev.accent, ev.memberColor);
                          const past = isBookingPast(ev, nowMs);
                          const pct = resolveBookingProgress(ev);
                          const compact = heightPx < 34;

                          return (
                            <button
                              key={ev.id}
                              type="button"
                              className={[
                                'cal-tg-event',
                                `cal-pastel-${acc}`,
                                past ? 'is-past' : '',
                                ev.status === 'released' ? 'is-released' : '',
                                compact ? 'is-compact' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                              style={{
                                top: topPx + 1,
                                height: heightPx,
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditModal(ev);
                              }}
                              title={`${formatRangeHuman(ev)} · ${ev.memberName} · ${ev.title}${ev.notes ? `\n${ev.notes}` : ''}`}
                            >
                              <div className="cal-tg-ev-title">
                                {ev.title}
                                {ev.milestone && <IconDiamond className="pt-svg-diamond" />}
                              </div>
                              {!compact && (
                                <div className="cal-tg-ev-time mono">
                                  {formatTime(ev.start)}–{formatTime(ev.end)}
                                </div>
                              )}
                              {viewMode === 'day' && heightPx >= 58 && ev.notes && (
                                <div className="cal-tg-ev-notes">{ev.notes}</div>
                              )}
                              {pct !== undefined && (
                                <div className="cal-tg-ev-prog" aria-hidden="true">
                                  <span style={{ width: `${pct}%` }} />
                                </div>
                              )}
                            </button>
                          );
                        })}

                        {/* 今日当前时刻红线 */}
                        {showNowLine && (
                          <div
                            className="cal-tg-now-line"
                            style={{ top: nowTopPx }}
                            aria-hidden="true"
                          >
                            <span className="cal-tg-now-dot" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 底部极简本地预览提示 */}
      {mode === 'local' && (
        <div className="pt-local-footnote">
          <button
            type="button"
            className="link-btn muted"
            onClick={onGoSettings}
            title="前往设置页配置 Google 日历同步"
          >
            本地预览模式
          </button>
        </div>
      )}

      {/* 新建 / 编辑弹窗 */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => !submitting && setModalOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>{editing ? '编辑日程 / 排班' : '新建日程 / 复习块'}</span>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>
                ✕
              </button>
            </div>

            <div className="pt-kind-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={scheduleKind === 'slot'}
                className={`pt-kind-tab ${scheduleKind === 'slot' ? 'is-active' : ''}`}
                onClick={() => setScheduleKind('slot')}
              >
                单日时段排班
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scheduleKind === 'span'}
                className={`pt-kind-tab ${scheduleKind === 'span' ? 'is-active' : ''}`}
                onClick={() => {
                  setScheduleKind('span');
                  if (endDateStr < dateStr) setEndDateStr(toLocalDateInput(addDays(new Date(dateStr), 6)));
                }}
              >
                跨天排期
              </button>
            </div>

            <div className="field">
              <label className="field-label">任务 / 课程 / 复习内容 *</label>
              <input
                className="input"
                placeholder="例如：复习操作系统 P2 / 上课：机器学习"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-row">
              <div className="field">
                <label className="field-label">负责人 / 申请人</label>
                <input
                  className="input"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label">占用档位</label>
                <select
                  className="select"
                  value={tier}
                  onChange={(e) => setTier(e.target.value as BookingTier)}
                >
                  <option value="exclusive">重度独占（阻塞重叠）</option>
                  <option value="shared">轻度共用（允许并行）</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label className="field-label">色板（同步映射至 Google 日历事件颜色）</label>
              <div className="pt-accent-picker">
                {TIMELINE_ACCENTS.map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    className={`pt-accent-chip ${accent === acc ? 'is-selected' : ''}`}
                    onClick={() => setAccent(acc)}
                  >
                    <span
                      className="pt-accent-chip-dot"
                      style={{ background: TIMELINE_ACCENT_COLORS[acc] }}
                    />
                    <span>{ACCENT_LABELS[acc]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <div className="pt-date-field-head">
                <label className="field-label" style={{ margin: 0 }}>
                  {scheduleKind === 'slot' ? '选择日期与当日时段' : '选择起止日期'}
                </label>
                {scheduleKind === 'span' && (
                  <label className="pt-check-inline">
                    <input
                      type="checkbox"
                      checked={allDay}
                      onChange={(e) => setAllDay(e.target.checked)}
                    />
                    <span>全天排期</span>
                  </label>
                )}
              </div>

              <DateTimeRangePicker
                mode={scheduleKind === 'slot' ? 'single' : 'range'}
                startDate={dateStr}
                endDate={endDateStr}
                onChangeDate={(nextStart, nextEnd) => {
                  setDateStr(nextStart);
                  if (nextEnd) setEndDateStr(nextEnd);
                }}
                showTimeSlider={scheduleKind === 'slot' || !allDay}
                startMinutes={startMinutes}
                endMinutes={endMinutes}
                onChangeTimeRange={(sMins, eMins) => {
                  setStartMinutes(sMins);
                  setEndMinutes(eMins);
                }}
                bookedDates={bookedDates}
              />

              {scheduleKind === 'span' && (
                <div className="pt-preset-row" style={{ marginTop: 4 }}>
                  <span className="muted small">快捷跨度：</span>
                  {[
                    { label: '3 天', days: 3 },
                    { label: '1 周', days: 7 },
                    { label: '2 周', days: 14 },
                    { label: '4 周', days: 28 },
                  ].map((p) => (
                    <button
                      key={p.days}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => applySpanPreset(p.days)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-progress-editor">
              <div className="pt-progress-editor-head">
                <label className="field-label" style={{ margin: 0 }}>
                  完成进度：{noProgress ? '无进度' : `${progress}%`}
                </label>
                <div className="pt-progress-editor-toggles">
                  <label className="pt-check-inline">
                    <input
                      type="checkbox"
                      checked={noProgress}
                      onChange={(e) => setNoProgress(e.target.checked)}
                    />
                    <span>无进度</span>
                  </label>
                  <label className="pt-check-inline">
                    <input
                      type="checkbox"
                      checked={milestone}
                      onChange={(e) => setMilestone(e.target.checked)}
                    />
                    <span>里程碑 ◆</span>
                  </label>
                </div>
              </div>
              {!noProgress && (
                <>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={progress}
                    onChange={(e) => setProgress(Number(e.target.value))}
                    className="pt-range-slider"
                  />
                  <div className="pt-preset-row">
                    {[0, 25, 50, 75, 100].map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={`btn btn-sm ${progress === v ? 'primary' : ''}`}
                        onClick={() => setProgress(v)}
                      >
                        {v}%
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="field">
              <label className="field-label">标签 / 模型（可选）</label>
              <input
                className="input"
                placeholder="例如：操作系统 / Gemini Pro High"
                value={modelHint}
                onChange={(e) => setModelHint(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label">备注（可选，会同步写入 Google 日历描述）</label>
              <textarea
                className="textarea"
                rows={2}
                placeholder="教室地点、复习章节或注意事项"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {formError && (
              <div className="pt-banner is-danger" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <div>{formError}</div>
                {conflictItems.length > 0 && (
                  <div style={{ fontSize: 11.5, marginTop: 4 }}>
                    冲突日程：
                    {conflictItems.map((c) => (
                      <div key={c.id}>
                        • {c.memberName}：{c.title} ({formatTime(c.start)}–{formatTime(c.end)})
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ marginTop: 6 }}
                      disabled={submitting}
                      onClick={() => void handleSubmit(true)}
                    >
                      忽略冲突，仍强制提交
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="modal-footer">
              {editing && (
                <>
                  {editing.status !== 'released' && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      disabled={submitting}
                      onClick={async () => {
                        setSubmitting(true);
                        await onRelease(editing.id);
                        setSubmitting(false);
                        setModalOpen(false);
                      }}
                    >
                      提前释放
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={submitting}
                    onClick={async () => {
                      setSubmitting(true);
                      await onDelete(editing.id);
                      setSubmitting(false);
                      setModalOpen(false);
                    }}
                  >
                    删除
                  </button>
                </>
              )}
              <div style={{ flex: 1 }} />
              <button
                type="button"
                className="btn"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
              >
                关闭
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={submitting}
                onClick={() => void handleSubmit(false)}
              >
                {submitting ? '同步中...' : editing ? '保存修改' : '确认创建'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
