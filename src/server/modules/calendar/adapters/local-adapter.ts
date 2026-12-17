import type { CalendarBooking } from '../../../../shared/calendar.js';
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
    const s = new Date(input.start);
    const e = new Date(input.end);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) {
      return { ok: false, error: '无效的预约起止时间（结束时间必须晚于开始时间）' };
    }
    const all = this.store.load();
    if (!input.force) {
      const conflicts = findHardConflicts(all, input.start, input.end, input.tier);
      if (conflicts.length) {
        return {
          ok: false,
          conflict: true,
          conflicts,
          error: `与已有独占预约冲突（${conflicts.map((c) => `${c.memberName}: ${c.title}`).join('、')}）`,
        };
      }
    }
    const created: CalendarBooking = {
      id: makeId('loc'),
      title: input.title.trim() || 'Antigravity 使用',
      start: s.toISOString(),
      end: e.toISOString(),
      memberName: input.memberName.trim() || '成员',
      memberColor: input.memberColor || '#3b82f6',
      tier: input.tier,
      status: 'booked',
      modelHint: (input.modelHint || '').trim(),
      notes: (input.notes || '').trim(),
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
    const next: CalendarBooking = {
      ...prev,
      title: pick(input.title?.trim(), prev.title),
      start: input.start !== undefined ? new Date(input.start).toISOString() : prev.start,
      end: input.end !== undefined ? new Date(input.end).toISOString() : prev.end,
      memberName: pick(input.memberName?.trim(), prev.memberName),
      memberColor: pick(input.memberColor, prev.memberColor),
      tier: pick(input.tier, prev.tier),
      status: pick(input.status, prev.status),
      modelHint: pick(input.modelHint?.trim(), prev.modelHint),
      notes: pick(input.notes?.trim(), prev.notes),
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
