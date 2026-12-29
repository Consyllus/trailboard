import React, { useState } from 'react';
import type { BookingTier, CalendarBooking } from '../../../shared/calendar.js';
import { useDashboard } from '../../core/context.js';
import { CalendarView, type CreateCalendarPayload, type UpdateCalendarPayload } from './CalendarView.js';

type MutRes = { ok: boolean; conflict?: boolean; conflicts?: CalendarBooking[]; error?: string; event?: CalendarBooking };

/** 日历模块入口：把工具调用接到 ProjectTimeline 双尺度时间轴视图 */
export const CalendarModuleView: React.FC = () => {
  const { snapshot, callTool, refresh, toast, navigate } = useDashboard();
  const [busy, setBusy] = useState(false);
  const cal = snapshot.calendar;
  if (!cal) return null;

  const mutate = async (tool: string, args: Record<string, unknown>, success: string): Promise<MutRes> => {
    const res = (await callTool<MutRes>(tool, args)) || { ok: false, error: '未连接到服务端' };
    if (res.ok) {
      toast(success);
      await refresh({ only: ['calendar'], remote: true });
    } else if (!res.conflict && res.error) {
      toast(res.error);
    }
    return res;
  };

  return (
    <div className="calendar-module">
      <CalendarView
        events={cal.events}
        mode={cal.mode}
        calendarName={cal.calendarName}
        connected={cal.connected}
        error={cal.error}
        settings={{
          memberName: snapshot.settings.memberName,
          memberColor: snapshot.settings.memberColor,
          defaultTier: snapshot.settings.calendar.defaultTier as BookingTier,
        }}
        busy={busy}
        openCreateSignal={0}
        onRefresh={async (rangeStart, rangeEnd) => {
          setBusy(true);
          await refresh({ only: ['calendar'], remote: true, rangeStart, rangeEnd });
          setBusy(false);
        }}
        onCreate={(p: CreateCalendarPayload) => mutate('create_calendar_booking', { ...p }, '已创建日程')}
        onUpdate={(p: UpdateCalendarPayload) => mutate('update_calendar_booking', { ...p }, '日程已更新')}
        onRelease={async (id) => void (await mutate('update_calendar_booking', { id, releaseEarly: true }, '已提前释放'))}
        onDelete={async (id) => void (await mutate('delete_calendar_booking', { id }, '日程已删除'))}
        onGoSettings={() => navigate({ name: 'module', moduleId: 'settings' })}
      />
    </div>
  );
};
