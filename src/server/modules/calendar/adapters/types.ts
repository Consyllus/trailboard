import type { BookingStatus, BookingTier, CalendarBooking, SyncMode, TimelineAccent } from '../../../../shared/calendar.js';

export interface ListCalendarResult {
  mode: SyncMode;
  connected: boolean;
  calendarName?: string;
  calendarId?: string;
  error?: string;
  events: CalendarBooking[];
}

export interface CreateBookingInput {
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
  memberName: string;
  memberColor: string;
  tier: BookingTier;
  modelHint?: string;
  notes?: string;
  progress?: number | null;
  milestone?: boolean;
  accent?: TimelineAccent;
  force?: boolean;
}

export interface UpdateBookingInput {
  id: string;
  title?: string;
  start?: string;
  end?: string;
  allDay?: boolean;
  memberName?: string;
  memberColor?: string;
  tier?: BookingTier;
  status?: BookingStatus;
  modelHint?: string;
  notes?: string;
  progress?: number | null;
  milestone?: boolean;
  accent?: TimelineAccent;
}

export interface MutationResult {
  ok: boolean;
  conflict?: boolean;
  conflicts?: CalendarBooking[];
  error?: string;
  event?: CalendarBooking;
  deleted?: boolean;
}

export interface PingResult {
  ok: boolean;
  calendarId?: string;
  calendarName?: string;
  timeZone?: string;
  latencyMs: number;
  error?: string;
}

export interface CalendarAdapter {
  readonly mode: SyncMode;
  ping(): Promise<PingResult>;
  listEvents(startIso: string, endIso: string): Promise<ListCalendarResult>;
  createEvent(input: CreateBookingInput): Promise<MutationResult>;
  updateEvent(input: UpdateBookingInput): Promise<MutationResult>;
  releaseEvent(id: string): Promise<MutationResult>;
  deleteEvent(id: string): Promise<MutationResult>;
}

/** 与已有预约的硬冲突：任一方为独占且时间重叠 */
export function findHardConflicts(
  existing: CalendarBooking[],
  startIso: string,
  endIso: string,
  tier: BookingTier,
  excludeId?: string
): CalendarBooking[] {
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return [];
  return existing.filter((ev) => {
    if (excludeId && ev.id === excludeId) return false;
    if (ev.status === 'released' || ev.allDay) return false;
    const overlaps = new Date(ev.start).getTime() < e && new Date(ev.end).getTime() > s;
    return overlaps && (tier === 'exclusive' || ev.tier === 'exclusive');
  });
}

/** 提前释放：进行中的预约把结束时间提前到现在（至少保留 1 分钟） */
export function releasedEnd(startIso: string, endIso: string): string {
  const now = Date.now();
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (now > start && now < end) return new Date(Math.max(start + 60000, now)).toISOString();
  return endIso;
}
