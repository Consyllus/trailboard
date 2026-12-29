import type { CalendarBooking, TimelineAccent } from '../../../shared/calendar.js';

export type CalendarViewMode = 'month' | 'week' | 'day';

export interface MonthDayCell {
  date: Date;
  key: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export interface PositionedDayEvent {
  event: CalendarBooking;
  startMin: number;
  endMin: number;
  col: number;
  colCount: number;
}

const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
const AVATAR_ACCENTS: TimelineAccent[] = ['sky', 'violet', 'amber', 'emerald', 'rose'];

export function weekdayShort(date: Date): string {
  return WEEKDAY_SHORT[date.getDay()] ?? '';
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function formatDateShort(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatDateCN(isoOrDate: string | Date, includeYear = false): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const base = `${d.getMonth() + 1}月${d.getDate()}日`;
  return includeYear ? `${d.getFullYear()}年${base}` : base;
}

export function toLocalDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, mo, da] = dateStr.split('-').map(Number);
  if (!y || !mo || !da) return new Date();
  return new Date(y, mo - 1, da, 0, 0, 0, 0);
}

export function toLocalTimeInput(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function minutesToTimeStr(mins: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(mins)));
  if (clamped >= 1440) return '24:00';
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function timeStrToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h)) return 0;
  if (h >= 24) return 1440;
  return Math.max(0, Math.min(1440, h * 60 + (Number.isNaN(m) ? 0 : m)));
}

/** 把 Date/ISO 转为 0..1440 分钟；结束时刻为 23:59 时自动映射回 24:00（1440）以便滑块展示 */
export function isoToSliderMinutes(iso: string, isEnd = false): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return isEnd ? 1320 : 1200;
  const h = d.getHours();
  const m = d.getMinutes();
  if (isEnd && h === 23 && m === 59) return 1440;
  return Math.max(0, Math.min(1440, h * 60 + m));
}

export function formatDurationMinutesText(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  if (safe < 60) return `${safe} 分钟`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分`;
}

/** 合成当日 ISO 时间；24:00 自动降级为当日 23:59 以兼容 Google 日历与单日范围判断 */
export function combineLocalDateTime(dateStr: string, timeStr: string): string {
  const [y, mo, da] = dateStr.split('-').map(Number);
  const [rawH, rawMi] = timeStr.split(':').map(Number);
  let h = rawH || 0;
  let mi = rawMi || 0;
  if (h >= 24) {
    h = 23;
    mi = 59;
  }
  const d = new Date(y, (mo || 1) - 1, da || 1, h, mi, 0, 0);
  return d.toISOString();
}

export function combineLocalDateMinutes(dateStr: string, minutes: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(minutes)));
  const effective = clamped >= 1440 ? 23 * 60 + 59 : clamped;
  const [y, mo, da] = dateStr.split('-').map(Number);
  const h = Math.floor(effective / 60);
  const mi = effective % 60;
  return new Date(y, (mo || 1) - 1, da || 1, h, mi, 0, 0).toISOString();
}

export function combineLocalDayStart(dateStr: string): string {
  const [y, mo, da] = dateStr.split('-').map(Number);
  return new Date(y, (mo || 1) - 1, da || 1, 0, 0, 0, 0).toISOString();
}

/** 全天事件在日历标准里结束时间是次日 00:00（左闭右开） */
export function combineLocalAllDayEnd(inclusiveEndDateStr: string): string {
  const [y, mo, da] = inclusiveEndDateStr.split('-').map(Number);
  return new Date(y, (mo || 1) - 1, (da || 1) + 1, 0, 0, 0, 0).toISOString();
}

export function toInclusiveAllDayEndInput(endIso: string, startIso: string): string {
  const end = new Date(endIso);
  const start = new Date(startIso);
  if (Number.isNaN(end.getTime())) return toLocalDateInput(new Date());
  const adjusted = new Date(end.getTime() - 1000);
  if (adjusted.getTime() < start.getTime()) return toLocalDateInput(start);
  return toLocalDateInput(adjusted);
}

export function getStartOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function getStartOfWeek(date: Date): Date {
  const d = getStartOfDay(date);
  const day = d.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function addDays(date: Date, amount: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

export function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1, 0, 0, 0, 0);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isMultiDayEvent(ev: CalendarBooking): boolean {
  if (ev.allDay) return true;
  const s = new Date(ev.start);
  const e = new Date(ev.end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return false;
  return !isSameDay(s, new Date(e.getTime() - 1000));
}

export function isBookingActiveNow(ev: CalendarBooking, nowMs = Date.now()): boolean {
  if (ev.status === 'released') return false;
  const s = new Date(ev.start).getTime();
  const e = new Date(ev.end).getTime();
  return nowMs >= s && nowMs <= e;
}

export function isBookingPast(ev: CalendarBooking, nowMs = Date.now()): boolean {
  if (ev.status === 'released') return true;
  const e = new Date(ev.end).getTime();
  return !Number.isNaN(e) && e < nowMs;
}

/** 负责人头像缩写：中文取前 1-2 字，英文取首字母 */
export function initials(name: string): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return '?';
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');
  }
  if (/[\u4e00-\u9fa5]/.test(trimmed)) {
    return trimmed.slice(0, 2);
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export function avatarToneFor(name: string): TimelineAccent {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 9973;
  }
  return AVATAR_ACCENTS[hash % AVATAR_ACCENTS.length] ?? 'sky';
}

/** 获取显式进度（0–100）；未设置时返回 undefined（无进度） */
export function resolveBookingProgress(ev: CalendarBooking): number | undefined {
  if (typeof ev.progress === 'number' && !Number.isNaN(ev.progress)) {
    return Math.max(0, Math.min(100, Math.round(ev.progress)));
  }
  return undefined;
}

export function resolveBookingStatusLabel(ev: CalendarBooking, nowMs = Date.now()): string {
  if (ev.status === 'released') return '已释放';
  const pct = resolveBookingProgress(ev);
  if (isBookingActiveNow(ev, nowMs)) return '进行中';
  if (pct !== undefined && pct >= 100) return '已完成';
  const endMs = new Date(ev.end).getTime();
  if (!Number.isNaN(endMs) && nowMs > endMs) return '已结束';
  return '已预约';
}

export function formatRangeHuman(ev: CalendarBooking): string {
  const s = new Date(ev.start);
  const e = new Date(ev.end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return '';

  const nowYear = new Date().getFullYear();
  const needYear = s.getFullYear() !== nowYear || e.getFullYear() !== nowYear;

  if (ev.allDay) {
    const inclusiveEnd = new Date(Math.max(s.getTime(), e.getTime() - 1000));
    if (isSameDay(s, inclusiveEnd)) {
      return `${formatDateCN(s, needYear)} 全天`;
    }
    return `${formatDateCN(s, needYear)} – ${formatDateCN(inclusiveEnd, needYear)}`;
  }

  if (isSameDay(s, e)) {
    return `${formatDateCN(s, needYear)} ${formatTime(ev.start)}–${formatTime(ev.end)}`;
  }
  return `${formatDateCN(s, needYear)} ${formatTime(ev.start)} – ${formatDateCN(e, needYear)} ${formatTime(ev.end)}`;
}

export function formatDurationHuman(ev: CalendarBooking): string {
  const ms = Math.max(0, new Date(ev.end).getTime() - new Date(ev.start).getTime());
  const mins = Math.round(ms / 60000);
  if (ev.allDay || mins >= 24 * 60) {
    const days = Math.max(1, Math.round(ms / 86400000));
    if (days >= 7 && days % 7 === 0) return `${days / 7} 周`;
    return `${days} 天`;
  }
  if (mins < 60) return `${mins} 分钟`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分`;
}

/** 生成月历网格（周日为第一列，自动按 5 周或 6 周补齐） */
export function getMonthGridDays(year: number, month: number, today = new Date()): MonthDayCell[] {
  const firstOfMonth = new Date(year, month, 1, 0, 0, 0, 0);
  const startOffset = firstOfMonth.getDay(); // 0=Sun
  const gridStart = addDays(firstOfMonth, -startOffset);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

  return Array.from({ length: totalCells }, (_, i) => {
    const date = addDays(gridStart, i);
    return {
      date,
      key: toLocalDateInput(date),
      day: date.getDate(),
      inCurrentMonth: date.getMonth() === month,
      isToday: isSameDay(date, today),
    };
  });
}

/** 生成周课表 7 天（周一到周日） */
export function getWeekDays(anchor: Date): Date[] {
  const monday = getStartOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** 判断日程是否与某一天（00:00–次日 00:00）存在交集 */
export function eventIntersectsDay(ev: CalendarBooking, day: Date): boolean {
  const dayStart = getStartOfDay(day).getTime();
  const dayEnd = addDays(getStartOfDay(day), 1).getTime();
  const s = new Date(ev.start).getTime();
  const e = new Date(ev.end).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return false;
  return e > dayStart && s < dayEnd;
}

/** 把某一天内的非全天日程按时间重叠分列排布，避免重叠互相遮挡 */
export function layoutDayTimedEvents(
  events: CalendarBooking[],
  day: Date
): PositionedDayEvent[] {
  const dayStartMs = getStartOfDay(day).getTime();
  const dayEndMs = addDays(getStartOfDay(day), 1).getTime();

  const items = events
    .filter((ev) => !ev.allDay && eventIntersectsDay(ev, day))
    .map((event) => {
      const rawStart = new Date(event.start).getTime();
      const rawEnd = new Date(event.end).getTime();
      const clampedStart = Math.max(dayStartMs, Math.min(rawStart, dayEndMs));
      const clampedEnd = Math.max(clampedStart + 15 * 60000, Math.min(rawEnd, dayEndMs));
      const startMin = (clampedStart - dayStartMs) / 60000;
      const endMin = Math.min(1440, (clampedEnd - dayStartMs) / 60000);
      return { event, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const placed: PositionedDayEvent[] = [];
  let cluster: Array<{ event: CalendarBooking; startMin: number; endMin: number; col: number }> = [];
  let clusterEnd = -1;
  let colEnds: number[] = [];

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const colCount = Math.max(1, colEnds.length);
    for (const item of cluster) {
      placed.push({ ...item, colCount });
    }
    cluster = [];
    colEnds = [];
    clusterEnd = -1;
  };

  for (const item of items) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    let col = colEnds.findIndex((end) => end <= item.startMin);
    if (col === -1) {
      col = colEnds.length;
      colEnds.push(item.endMin);
    } else {
      colEnds[col] = item.endMin;
    }
    cluster.push({ ...item, col });
    if (item.endMin > clusterEnd) clusterEnd = item.endMin;
  }
  flushCluster();

  return placed;
}
