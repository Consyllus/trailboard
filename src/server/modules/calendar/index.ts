import type { ModuleContext, ServerModule, SnapshotRequest, SnapshotSlice } from '../../core/module.js';
import type { SettingsStore } from '../../core/settings-store.js';
import { AppsScriptCalendarAdapter } from './adapters/apps-script-adapter.js';
import { LocalCalendarAdapter } from './adapters/local-adapter.js';
import type { CalendarAdapter, ListCalendarResult } from './adapters/types.js';
import { LocalBookingStore } from './local-store.js';
import { defaultRange, registerCalendarTools } from './tools.js';

const CALENDAR_CACHE_MS = 60000;

/** 可选模块：Google 共享额度日历（未连接时为本地预览） */
export function createCalendarModule(): ServerModule {
  let settings: SettingsStore;
  let localStore: LocalBookingStore;
  let cache: { key: string; at: number; res: ListCalendarResult } | undefined;

  const adapter = (): CalendarAdapter => {
    const s = settings.get();
    const url = s.backend.url.trim();
    const secret = s.backend.secret.trim();
    if (s.calendar.syncMode === 'apps-script' && url && secret) return new AppsScriptCalendarAdapter(url, secret);
    return new LocalCalendarAdapter(localStore);
  };

  return {
    id: 'calendar',
    title: '共享额度日历',
    optional: 'calendar',

    register(ctx: ModuleContext) {
      settings = ctx.settings;
      localStore = new LocalBookingStore(ctx.dataDir);
      registerCalendarTools(ctx.tools, ctx.settings, () => {
        cache = undefined;
        return adapter();
      });
    },

    async snapshot(req: SnapshotRequest): Promise<SnapshotSlice> {
      const def = defaultRange();
      const rangeStart = req.rangeStart || def.rangeStart;
      const rangeEnd = req.rangeEnd || def.rangeEnd;
      const key = `${settings.get().calendar.syncMode}|${rangeStart}|${rangeEnd}`;
      let res = cache && cache.key === key && Date.now() - cache.at < CALENDAR_CACHE_MS && !req.refreshRemote ? cache.res : undefined;
      if (!res) {
        res = await adapter().listEvents(rangeStart, rangeEnd);
        cache = { key, at: Date.now(), res };
      }
      return {
        calendar: {
          mode: res.mode,
          connected: res.connected,
          calendarName: res.calendarName,
          calendarId: res.calendarId,
          error: res.error,
          rangeStart,
          rangeEnd,
          events: res.events,
        },
      };
    },

    summary(snap) {
      const c = snap.calendar;
      if (!c) return undefined;
      const label = c.mode === 'apps-script' ? `Google 共享日历（${c.calendarName || (c.connected ? '已连接' : '连接异常')}）` : '本地预览';
      return `日历：${label}，${c.events.length} 条预约`;
    },
  };
}
