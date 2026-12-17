// 共享额度日历模块类型

export type BookingTier = 'exclusive' | 'shared';
export type BookingStatus = 'booked' | 'active' | 'released';
export type BookingSource = 'plugin' | 'google-calendar' | 'local';
export type SyncMode = 'local' | 'apps-script';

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

export const MEMBER_COLOR_PRESETS = [
  '#3b82f6',
  '#8b5cf6',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#ef4444',
  '#6366f1',
];
