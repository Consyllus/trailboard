import type { CalendarBooking } from '../../../../shared/calendar.js';
import { describeNetworkError, postJson } from '../../../core/http.js';
import { errorMessage } from '../../../core/result.js';
import type {
  CalendarAdapter,
  CreateBookingInput,
  ListCalendarResult,
  MutationResult,
  PingResult,
  UpdateBookingInput,
} from './types.js';

/** 通过 Google Apps Script 双向同步 Google 共享日历 */
export class AppsScriptCalendarAdapter implements CalendarAdapter {
  readonly mode = 'apps-script' as const;

  constructor(
    private readonly url: string,
    private readonly secret: string
  ) {}

  private async request(payload: Record<string, unknown>): Promise<any> {
    let res: { status: number; text: string };
    try {
      res = await postJson(this.url, { ...payload, token: this.secret, secret: this.secret }, 20000);
    } catch (err) {
      throw new Error(`无法连接 Google Apps Script：${describeNetworkError(err)}`);
    }
    const text = res.text.trim();
    if (res.status < 200 || res.status >= 300) throw new Error(`Google Apps Script 请求失败 (HTTP ${res.status})`);
    if (text.startsWith('<')) {
      throw new Error('Apps Script 返回了网页而非 JSON：请确认部署权限为「任何人」，且 URL 以 /exec 结尾。');
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`无法解析 Apps Script 响应：${text.slice(0, 140)}`);
    }
  }

  private async mutate(payload: Record<string, unknown>, fallbackError: string): Promise<MutationResult> {
    try {
      const data = await this.request(payload);
      if (!data.ok) {
        return {
          ok: false,
          conflict: Boolean(data.conflict),
          conflicts: Array.isArray(data.conflicts) ? data.conflicts : undefined,
          error: data.error || fallbackError,
        };
      }
      return { ok: true, event: data.event, deleted: data.deleted };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  async ping(): Promise<PingResult> {
    const started = Date.now();
    try {
      const data = await this.request({ action: 'ping' });
      const latencyMs = Date.now() - started;
      if (!data.ok) return { ok: false, latencyMs, error: data.error || '连接校验失败' };
      return { ok: true, calendarId: data.calendarId, calendarName: data.calendarName, timeZone: data.timeZone, latencyMs };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - started, error: errorMessage(err) };
    }
  }

  async listEvents(startIso: string, endIso: string): Promise<ListCalendarResult> {
    try {
      const data = await this.request({ action: 'list', start: startIso, end: endIso });
      if (!data.ok) return { mode: this.mode, connected: false, error: data.error || '拉取日历失败', events: [] };
      const events: CalendarBooking[] = Array.isArray(data.events) ? data.events : [];
      events.sort((a, b) => a.start.localeCompare(b.start));
      return { mode: this.mode, connected: true, calendarId: data.calendarId, calendarName: data.calendarName, events };
    } catch (err) {
      return { mode: this.mode, connected: false, error: errorMessage(err), events: [] };
    }
  }

  createEvent(input: CreateBookingInput): Promise<MutationResult> {
    return this.mutate({ action: 'create', ...input }, '创建日历预约失败');
  }

  updateEvent(input: UpdateBookingInput): Promise<MutationResult> {
    return this.mutate({ action: 'update', ...input }, '更新预约失败');
  }

  releaseEvent(id: string): Promise<MutationResult> {
    return this.mutate({ action: 'release', id }, '提前释放失败');
  }

  deleteEvent(id: string): Promise<MutationResult> {
    return this.mutate({ action: 'delete', id }, '删除预约失败');
  }
}
