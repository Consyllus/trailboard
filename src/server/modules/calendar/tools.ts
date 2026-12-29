import { z } from 'zod';
import { TIMELINE_ACCENT_COLORS, resolveTimelineAccent } from '../../../shared/calendar.js';
import type { SettingsStore } from '../../core/settings-store.js';
import type { ModuleTools } from '../../core/tool-registry.js';
import { resolveMemberName } from '../../core/env.js';
import { ok } from '../../core/result.js';
import type { CalendarAdapter } from './adapters/types.js';

const accentEnum = z.enum(['sky', 'violet', 'amber', 'emerald', 'rose']);

export function defaultRange(): { rangeStart: string; rangeEnd: string } {
  const now = new Date();
  const start = new Date(now);
  start.setDate(now.getDate() - 14);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setDate(now.getDate() + 70);
  end.setHours(23, 59, 59, 999);
  return { rangeStart: start.toISOString(), rangeEnd: end.toISOString() };
}

export function registerCalendarTools(tools: ModuleTools, settings: SettingsStore, adapter: () => CalendarAdapter): void {
  tools.register({
    name: 'list_calendar_bookings',
    title: '查询共享额度日历',
    description: '查询指定时间范围内的共享额度预约与时间轴排期（已配置 Google 日历时走 Apps Script，否则为本地预览）。',
    input: {
      rangeStart: z.string().optional().describe('起始 ISO 时间，默认前 14 天'),
      rangeEnd: z.string().optional().describe('结束 ISO 时间，默认后 70 天'),
    },
    handler: async (args) => {
      const def = defaultRange();
      const rangeStart = args.rangeStart || def.rangeStart;
      const rangeEnd = args.rangeEnd || def.rangeEnd;
      const res = await adapter().listEvents(rangeStart, rangeEnd);
      if (!res.connected) return ok(`读取共享日历失败：${res.error}`, { ...res, rangeStart, rangeEnd });
      const lines = res.events
        .slice(0, 30)
        .map((e) => {
          const pct = typeof e.progress === 'number' ? `·${e.progress}%` : '';
          const ms = e.milestone ? ' ◆' : '';
          return `- [${e.memberName}·${e.tier === 'shared' ? '轻度' : '独占'}${e.status === 'released' ? '·已释放' : ''}${pct}] ${e.title}${ms} (${e.start} ~ ${e.end})`;
        });
      return ok(`日历（${res.calendarName || res.mode}）共 ${res.events.length} 条记录：\n${lines.join('\n') || '暂无记录'}`, {
        ...res,
        rangeStart,
        rangeEnd,
      });
    },
  });

  tools.register({
    name: 'create_calendar_booking',
    title: '申请额度时段 / 创建时间轴日程',
    description: '在共享日历上创建小时级预约或跨天排期，支持进度、里程碑与色板，默认检测独占冲突。',
    input: {
      title: z.string().min(1),
      start: z.string().describe('开始时间（ISO 8601）'),
      end: z.string().describe('结束时间（ISO 8601）'),
      allDay: z.boolean().optional().describe('是否为全天/跨天排期（全天排期不触发小时级独占冲突）'),
      memberName: z.string().optional(),
      memberColor: z.string().optional(),
      tier: z.enum(['exclusive', 'shared']).optional().describe('exclusive=重度独占，shared=轻度共用'),
      modelHint: z.string().optional(),
      notes: z.string().optional(),
      progress: z.number().min(0).max(100).nullable().optional().describe('完成进度 0-100，传 null 或省略表示无进度'),
      milestone: z.boolean().optional().describe('是否标记为里程碑'),
      accent: accentEnum.optional().describe('时间轴色板：sky / violet / amber / emerald / rose'),
      force: z.boolean().optional().describe('忽略冲突强制预约'),
    },
    handler: async (args) => {
      const s = settings.get();
      const accent = resolveTimelineAccent(args.accent, args.memberColor || s.memberColor);
      const res = await adapter().createEvent({
        ...args,
        memberName: args.memberName || resolveMemberName(s.memberName),
        memberColor: args.memberColor || TIMELINE_ACCENT_COLORS[accent],
        accent,
        tier: args.tier || s.calendar.defaultTier,
      });
      const text = res.ok
        ? `已预约：[${res.event?.memberName}] ${res.event?.title} (${res.event?.start} ~ ${res.event?.end})`
        : `${res.conflict ? '预约冲突' : '预约失败'}：${res.error}`;
      return ok(text, res);
    },
  });

  tools.register({
    name: 'update_calendar_booking',
    title: '修改或提前释放预约',
    description: '修改预约的时间、标题、档位、进度、里程碑、色板、备注，或 releaseEarly=true 提前释放剩余时段。',
    input: {
      id: z.string().min(1),
      releaseEarly: z.boolean().optional(),
      title: z.string().optional(),
      start: z.string().optional(),
      end: z.string().optional(),
      allDay: z.boolean().optional(),
      memberName: z.string().optional(),
      memberColor: z.string().optional(),
      tier: z.enum(['exclusive', 'shared']).optional(),
      status: z.enum(['booked', 'active', 'released']).optional(),
      modelHint: z.string().optional(),
      notes: z.string().optional(),
      progress: z.number().min(0).max(100).nullable().optional(),
      milestone: z.boolean().optional(),
      accent: accentEnum.optional(),
    },
    handler: async ({ releaseEarly, ...patch }) => {
      const res = releaseEarly ? await adapter().releaseEvent(patch.id) : await adapter().updateEvent(patch);
      const label = releaseEarly ? '已提前释放时段' : '已更新预约';
      return ok(res.ok ? `${label}：${res.event?.title || patch.id}` : `操作失败：${res.error}`, res);
    },
  });

  tools.register({
    name: 'delete_calendar_booking',
    title: '取消日历预约',
    description: '删除一条共享日历上的预约。',
    input: { id: z.string().min(1) },
    handler: async ({ id }) => {
      const res = await adapter().deleteEvent(id);
      return ok(res.ok ? `已取消预约 ${id}` : `取消失败：${res.error}`, res);
    },
  });
}
