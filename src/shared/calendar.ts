// 共享额度日历 / 项目时间轴模块类型

export type BookingTier = 'exclusive' | 'shared';
export type BookingStatus = 'booked' | 'active' | 'released';
export type BookingSource = 'plugin' | 'google-calendar' | 'local';
export type SyncMode = 'local' | 'apps-script';
export type TimelineAccent = 'sky' | 'violet' | 'amber' | 'emerald' | 'rose';

export interface CalendarBooking {
  id: string;
  title: string;
  rawTitle?: string;
  start: string;
  end: string;
  allDay?: boolean;
  memberName: string;
  memberColor: string;
  tier: BookingTier;
  status: BookingStatus;
  modelHint: string;
  notes: string;
  source: BookingSource;
  updatedAt: string;
  /** 完成进度 0–100（可选；未设置时界面可按当前时间推进自动推算） */
  progress?: number;
  /** 是否标记为里程碑（横条末端显示琥珀色菱形，同步到 Google 日历标题带 ◆） */
  milestone?: boolean;
  /** 时间轴语义色板（缺省时根据 memberColor 自动映射） */
  accent?: TimelineAccent;
}

export interface CalendarSlice {
  mode: SyncMode;
  connected: boolean;
  calendarName?: string;
  calendarId?: string;
  error?: string;
  rangeStart: string;
  rangeEnd: string;
  events: CalendarBooking[];
}

export const TIMELINE_ACCENT_COLORS: Record<TimelineAccent, string> = {
  sky: '#0ea5e9',
  violet: '#8b5cf6',
  amber: '#f59e0b',
  emerald: '#10b981',
  rose: '#f43f5e',
};

export const TIMELINE_ACCENTS: TimelineAccent[] = ['sky', 'violet', 'amber', 'emerald', 'rose'];

export const MEMBER_COLOR_PRESETS = [
  '#0ea5e9',
  '#8b5cf6',
  '#f59e0b',
  '#10b981',
  '#f43f5e',
  '#3b82f6',
  '#06b6d4',
  '#6366f1',
];

/** 把历史/自定义颜色稳定映射到 5 种时间轴语义色 */
export function resolveTimelineAccent(accent?: TimelineAccent, color?: string): TimelineAccent {
  if (accent && accent in TIMELINE_ACCENT_COLORS) return accent;
  const c = (color || '').trim().toLowerCase();
  if (c === '#8b5cf6' || c === '#6366f1' || c === '#a855f7') return 'violet';
  if (c === '#f59e0b' || c === '#eab308' || c === '#f97316') return 'amber';
  if (c === '#10b981' || c === '#22c55e' || c === '#14b8a6') return 'emerald';
  if (c === '#f43f5e' || c === '#ec4899' || c === '#ef4444') return 'rose';
  return 'sky';
}
