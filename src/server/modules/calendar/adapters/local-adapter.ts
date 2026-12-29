import {
  resolveTimelineAccent,
  TIMELINE_ACCENT_COLORS,
  type CalendarBooking,
} from '../../../../shared/calendar.js';
import { makeId } from '../../../core/env.js';
import type { LocalBookingStore } from '../local-store.js';
import {
  findHardConflicts,
  releasedEnd,
  type CalendarAdapter,
  type CreateBookingInput,
  type ListCalendarResult,
  type MutationResult,
  type PingResult,
  type UpdateBookingInput,
} from './types.js';

function clampProgress(value: number | null | undefined): number | undefined {
  if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** 兼容 24:00 写法：后台统一规范为当日 23:59 */
function normalizeTime24(iso: string): string {
  return String(iso || '').replace(/([T\s])24:00(:00(\.000)?)?(?=$|[Zz]|[+-]\d{2}:?\d{2})/, '$123:59$2');
}

/** 未连接 Google 日历时的本地预览模式 */
export class LocalCalendarAdapter implements CalendarAdapter {
  readonly mode = 'local' as const;

  constructor(private readonly store: LocalBookingStore) {}

  async ping(): Promise<PingResult> {
    return {
      ok: true,
      calendarId: 'local-preview',
      calendarName: '本地预览日历',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      latencyMs: 1,
    };
  }

  async listEvents(startIso: string, endIso: string): Promise<ListCalendarResult> {
    const s = new Date(startIso).getTime();
    const e = new Date(endIso).getTime();
    const events = this.store
      .load()
      .filter((ev) => new Date(ev.end).getTime() >= s && new Date(ev.start).getTime() <= e)
      .sort((a, b) => a.start.localeCompare(b.start));
    return { mode: 'local', connected: true, calendarId: 'local-preview', calendarName: '本地预览模式', events };
  }

  async createEvent(input: CreateBookingInput): Promise<MutationResult> {
    const startNorm = normalizeTime24(input.start);
    const endNorm = normalizeTime24(input.end);
    const s = new Date(startNorm);
    const e = new Date(endNorm);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) {
      return { ok: false, error: '无效的预约起止时间（结束时间必须晚于开始时间）' };
    }
    const all = this.store.load();
    if (!input.force && !input.allDay) {
      const conflicts = findHardConflicts(all, startNorm, endNorm, input.tier);
      if (conflicts.length) {
        return {
          ok: false,
          conflict: true,
          conflicts,
          error: `与已有独占预约冲突（${conflicts.map((c) => `${c.memberName}: ${c.title}`).join('、')}）`,
        };
      }
    }
    const accent = resolveTimelineAccent(input.accent, input.memberColor);
    const created: CalendarBooking = {
      id: makeId('loc'),
      title: input.title.trim() || 'Antigravity 使用',
      start: s.toISOString(),
      end: e.toISOString(),
      allDay: Boolean(input.allDay),
      memberName: input.memberName.trim() || '成员',
      memberColor: input.memberColor || TIMELINE_ACCENT_COLORS[accent],
      tier: input.tier,
      status: 'booked',
      modelHint: (input.modelHint || '').trim(),
      notes: (input.notes || '').trim(),
      progress: clampProgress(input.progress),
      milestone: Boolean(input.milestone),
      accent,
      source: 'local',
      updatedAt: new Date().toISOString(),
    };
    this.store.save([...all, created]);
    return { ok: true, event: created };
  }

  async updateEvent(input: UpdateBookingInput): Promise<MutationResult> {
    const all = this.store.load();
    const idx = all.findIndex((x) => x.id === input.id);
    if (idx === -1) return { ok: false, error: '找不到该预约记录' };
    const prev = all[idx];
    const pick = <T>(v: T | undefined, fallback: T) => (v !== undefined ? v : fallback);
    const nextColor = pick(input.memberColor, prev.memberColor);
    const nextAccent =
      input.accent !== undefined
        ? resolveTimelineAccent(input.accent, nextColor)
        : input.memberColor !== undefined
          ? resolveTimelineAccent(undefined, nextColor)
          : prev.accent ?? resolveTimelineAccent(undefined, prev.memberColor);
    const next: CalendarBooking = {
      ...prev,
      title: pick(input.title?.trim(), prev.title),
      start: input.start !== undefined ? new Date(normalizeTime24(input.start)).toISOString() : prev.start,
      end: input.end !== undefined ? new Date(normalizeTime24(input.end)).toISOString() : prev.end,
      allDay: pick(input.allDay, prev.allDay),
      memberName: pick(input.memberName?.trim(), prev.memberName),
      memberColor: nextColor,
      tier: pick(input.tier, prev.tier),
      status: pick(input.status, prev.status),
      modelHint: pick(input.modelHint?.trim(), prev.modelHint),
      notes: pick(input.notes?.trim(), prev.notes),
      progress:
        input.progress === null
          ? undefined
          : input.progress !== undefined
            ? clampProgress(input.progress)
            : prev.progress,
      milestone: pick(input.milestone, prev.milestone),
      accent: nextAccent,
      updatedAt: new Date().toISOString(),
    };
    if (new Date(next.end) <= new Date(next.start)) return { ok: false, error: '结束时间必须晚于开始时间' };
    all[idx] = next;
    this.store.save(all);
    return { ok: true, event: next };
  }

  async releaseEvent(id: string): Promise<MutationResult> {
    const prev = this.store.load().find((x) => x.id === id);
    if (!prev) return { ok: false, error: '找不到该预约记录' };
    return this.updateEvent({ id, end: releasedEnd(prev.start, prev.end), status: 'released' });
  }

  async deleteEvent(id: string): Promise<MutationResult> {
    const all = this.store.load();
    const filtered = all.filter((x) => x.id !== id);
    this.store.save(filtered);
    return { ok: true, deleted: filtered.length !== all.length };
  }
}
