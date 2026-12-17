import React, { useMemo, useState } from 'react';
import {
  MEMBER_COLOR_PRESETS,
  type BookingTier,
  type CalendarBooking,
} from '../../../shared/calendar.js';
import {
  combineLocalDateTime,
  formatDateShort,
  formatDurationMinutes,
  formatTime,
  getStartOfWeek,
  getWeekDays,
  isBookingActiveNow,
  isSameDay,
  toLocalDateInput,
  toLocalTimeInput,
} from './calendar-utils.js';

export interface CalendarProfile {
  memberName: string;
  memberColor: string;
  defaultTier: BookingTier;
}

interface CalendarTabProps {
  events: CalendarBooking[];
  mode: 'local' | 'apps-script';
  calendarName?: string;
  connected: boolean;
  error?: string;
  settings: CalendarProfile;
  busy: boolean;
  openCreateSignal: number;
  onRefresh: (rangeStart: string, rangeEnd: string) => Promise<void>;
  onCreate: (payload: {
    title: string;
    start: string;
    end: string;
    memberName: string;
    memberColor: string;
    tier: BookingTier;
    modelHint: string;
    notes: string;
    force?: boolean;
  }) => Promise<{ ok: boolean; conflict?: boolean; conflicts?: CalendarBooking[]; error?: string }>;
  onUpdate: (payload: {
    id: string;
    title: string;
    start: string;
    end: string;
    memberName: string;
    memberColor: string;
    tier: BookingTier;
    modelHint: string;
    notes: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRelease: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onGoSettings: () => void;
}

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export const CalendarView: React.FC<CalendarTabProps> = ({
  events,
  mode,
  calendarName,
  error,
  settings,
  busy,
  openCreateSignal,
  onRefresh,
  onCreate,
  onUpdate,
  onRelease,
  onDelete,
  onGoSettings,
}) => {
  const [viewMode, setViewMode] = useState<'week' | 'agenda'>('week');
  const [weekOffset, setWeekOffset] = useState(0);
  const [memberFilter, setMemberFilter] = useState<string>('ALL');
  const [showReleased, setShowReleased] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarBooking | null>(null);
  const [title, setTitle] = useState('');
  const [dateStr, setDateStr] = useState(toLocalDateInput(new Date()));
  const [startTime, setStartTime] = useState('20:00');
  const [endTime, setEndTime] = useState('22:00');
  const [memberName, setMemberName] = useState(settings.memberName);
  const [memberColor, setMemberColor] = useState(settings.memberColor);
  const [tier, setTier] = useState<BookingTier>(settings.defaultTier);
  const [modelHint, setModelHint] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [conflictItems, setConflictItems] = useState<CalendarBooking[]>([]);

  const lastSignalRef = React.useRef(openCreateSignal);
  React.useEffect(() => {
    if (openCreateSignal !== lastSignalRef.current) {
      lastSignalRef.current = openCreateSignal;
      openNewModal(new Date());
    }
  }, [openCreateSignal]);

  const weekStart = useMemo(() => {
    const base = getStartOfWeek(new Date());
    base.setDate(base.getDate() + weekOffset * 7);
    return base;
  }, [weekOffset]);

  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);
  const today = new Date();

  const members = useMemo(() => {
    const set = new Set<string>();
    events.forEach((e) => set.add(e.memberName));
    return Array.from(set);
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (!showReleased && e.status === 'released') return false;
      if (memberFilter !== 'ALL' && e.memberName !== memberFilter) return false;
      return true;
    });
  }, [events, memberFilter, showReleased]);

  function openNewModal(day: Date) {
    const startD = new Date(day);
    if (isSameDay(day, new Date())) {
      const now = new Date();
      now.setMinutes(Math.ceil(now.getMinutes() / 15) * 15, 0, 0);
      startD.setHours(now.getHours(), now.getMinutes(), 0, 0);
    } else {
      startD.setHours(20, 0, 0, 0);
    }
    const endD = new Date(startD.getTime() + 90 * 60000);
    setEditing(null);
    setTitle('');
    setDateStr(toLocalDateInput(startD));
    setStartTime(toLocalTimeInput(startD));
    setEndTime(toLocalTimeInput(endD));
    setMemberName(settings.memberName);
    setMemberColor(settings.memberColor);
    setTier(settings.defaultTier);
    setModelHint('');
    setNotes('');
    setFormError('');
    setConflictItems([]);
    setModalOpen(true);
  }

  function openEditModal(ev: CalendarBooking) {
    const s = new Date(ev.start);
    const e = new Date(ev.end);
    setEditing(ev);
    setTitle(ev.title);
    setDateStr(toLocalDateInput(s));
    setStartTime(toLocalTimeInput(s));
    setEndTime(toLocalTimeInput(e));
    setMemberName(ev.memberName);
    setMemberColor(ev.memberColor);
    setTier(ev.tier);
    setModelHint(ev.modelHint || '');
    setNotes(ev.notes || '');
    setFormError('');
    setConflictItems([]);
    setModalOpen(true);
  }

  function applyDurationPreset(mins: number) {
    const s = new Date(combineLocalDateTime(dateStr, startTime));
    if (Number.isNaN(s.getTime())) return;
    const e = new Date(s.getTime() + mins * 60000);
    setEndTime(toLocalTimeInput(e));
  }

  async function handleSubmit(force = false) {
    if (!title.trim()) {
      setFormError('请填写使用说明 / 任务名称');
      return;
    }
    const startIso = combineLocalDateTime(dateStr, startTime);
    const endIso = combineLocalDateTime(dateStr, endTime);
    if (new Date(endIso) <= new Date(startIso)) {
      setFormError('结束时间必须晚于开始时间');
      return;
    }

    setSubmitting(true);
    setFormError('');
    setConflictItems([]);
    try {
      if (editing) {
        const res = await onUpdate({
          id: editing.id,
          title: title.trim(),
          start: startIso,
          end: endIso,
          memberName: memberName.trim() || settings.memberName,
          memberColor,
          tier,
          modelHint: modelHint.trim(),
          notes: notes.trim(),
        });
        if (!res.ok) {
          setFormError(res.error || '更新失败');
        } else {
          setModalOpen(false);
        }
      } else {
        const res = await onCreate({
          title: title.trim(),
          start: startIso,
          end: endIso,
          memberName: memberName.trim() || settings.memberName,
          memberColor,
          tier,
          modelHint: modelHint.trim(),
          notes: notes.trim(),
          force,
        });
        if (!res.ok) {
          setFormError(res.error || '预约失败');
          if (res.conflict && res.conflicts) {
            setConflictItems(res.conflicts);
          }
        } else {
          setModalOpen(false);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function shiftWeek(delta: number) {
    const nextOffset = weekOffset + delta;
    setWeekOffset(nextOffset);
    const base = getStartOfWeek(new Date());
    base.setDate(base.getDate() + nextOffset * 7);
    const rangeStart = new Date(base);
    rangeStart.setDate(base.getDate() - 7);
    const rangeEnd = new Date(base);
    rangeEnd.setDate(base.getDate() + 21);
    await onRefresh(rangeStart.toISOString(), rangeEnd.toISOString());
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
      {/* Status Banner */}
      {mode === 'local' ? (
        <div className="banner info">
          <span>
            <strong>本地预览模式</strong>：你在这里的操作仅保存在本机。配好 Google Apps Script 后，家庭成员即可在插件与手机 Google 日历同时看到彼此预约。
          </span>
          <button className="btn btn-primary btn-sm" onClick={onGoSettings}>
            配置 Google 家庭日历
          </button>
        </div>
      ) : error ? (
        <div className="banner danger">
          <span>同步错误：{error}</span>
          <button className="btn btn-sm" onClick={onGoSettings}>检查配置</button>
        </div>
      ) : (
        <div className="banner" style={{ padding: '7px 12px' }}>
          <span>
            已连接 Google 日历：<strong>{calendarName || '家庭共享日历'}</strong>（双向同步：手机 Google 日历修改也会自动显示）
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
            独占档位自动拦截重叠
          </span>
        </div>
      )}

      {/* Toolbar */}
      <div className="toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={() => shiftWeek(-1)} disabled={busy}>
            ← 上周
          </button>
          <button
            className="btn btn-sm"
            onClick={() => shiftWeek(-weekOffset)}
            disabled={busy || weekOffset === 0}
          >
            本周
          </button>
          <button className="btn btn-sm" onClick={() => shiftWeek(1)} disabled={busy}>
            下周 →
          </button>
          <span style={{ fontWeight: 600, fontSize: 12.5, marginLeft: 4 }}>
            {formatDateShort(weekDays[0])} – {formatDateShort(weekDays[6])}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="filter-pills">
            <button
              className={`filter-pill ${viewMode === 'week' ? 'active' : ''}`}
              onClick={() => setViewMode('week')}
            >
              周历网格
            </button>
            <button
              className={`filter-pill ${viewMode === 'agenda' ? 'active' : ''}`}
              onClick={() => setViewMode('agenda')}
            >
              日程清单
            </button>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => openNewModal(new Date())}>
            + 申请时段
          </button>
        </div>
      </div>

      {/* Member filters */}
      <div className="toolbar" style={{ gap: 6 }}>
        <div className="filter-pills">
          <button
            className={`filter-pill ${memberFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setMemberFilter('ALL')}
          >
            全部成员
          </button>
          {members.map((m) => (
            <button
              key={m}
              className={`filter-pill ${memberFilter === m ? 'active' : ''}`}
              onClick={() => setMemberFilter(m)}
            >
              {m}
            </button>
          ))}
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--text-2)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={showReleased}
            onChange={(e) => setShowReleased(e.target.checked)}
          />
          显示已释放时段
        </label>
      </div>

      {/* Week Grid View */}
      {viewMode === 'week' ? (
        <div className="week-grid">
          {weekDays.map((day, i) => {
            const isToday = isSameDay(day, today);
            const dayEvents = filteredEvents.filter((e) => isSameDay(new Date(e.start), day));
            return (
              <div key={day.toISOString()} className={`day-col ${isToday ? 'today' : ''}`}>
                <div className="day-header">
                  <span>
                    {WEEKDAY_NAMES[i]} {formatDateShort(day)}
                  </span>
                  <button
                    className="btn btn-sm"
                    style={{ padding: '1px 5px', fontSize: 11 }}
                    onClick={() => openNewModal(day)}
                    title="在这一天申请时段"
                  >
                    +
                  </button>
                </div>
                <div className="day-events">
                  {dayEvents.length === 0 ? (
                    <div style={{ fontSize: 11, color: 'var(--text-3)', textAlign: 'center', padding: '16px 4px' }}>
                      空闲
                    </div>
                  ) : (
                    dayEvents.map((ev) => {
                      const active = isBookingActiveNow(ev);
                      return (
                        <div
                          key={ev.id}
                          className={`event-card ${ev.status === 'released' ? 'released' : ''} ${active ? 'now' : ''}`}
                          style={{ borderLeftColor: ev.memberColor }}
                          onClick={() => openEditModal(ev)}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                            <span style={{ fontWeight: 700, fontSize: 11.5 }}>
                              {formatTime(ev.start)}–{formatTime(ev.end)}
                            </span>
                            <span className={`chip ${ev.status === 'released' ? 'chip-released' : ev.tier === 'shared' ? 'chip-shared' : 'chip-exclusive'}`}>
                              {ev.status === 'released' ? '已释放' : ev.tier === 'shared' ? '轻度' : '独占'}
                            </span>
                          </div>
                          <div style={{ fontWeight: 600, fontSize: 12, wordBreak: 'break-word' }}>
                            {ev.memberName}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-2)', wordBreak: 'break-word' }}>
                            {ev.title}
                          </div>
                          {ev.source === 'google-calendar' && (
                            <span className="chip chip-source" style={{ alignSelf: 'flex-start', marginTop: 2 }}>
                              Google 日历直建
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Agenda List View (great for narrow aux_pane) */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filteredEvents.length === 0 ? (
            <div className="card empty-state">当前筛选条件下暂无预约记录。</div>
          ) : (
            filteredEvents.map((ev) => {
              const active = isBookingActiveNow(ev);
              return (
                <div
                  key={ev.id}
                  className={`event-card ${ev.status === 'released' ? 'released' : ''} ${active ? 'now' : ''}`}
                  style={{ borderLeftColor: ev.memberColor, padding: '10px 12px' }}
                  onClick={() => openEditModal(ev)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <strong>
                        {formatDateShort(ev.start)} {formatTime(ev.start)} – {formatTime(ev.end)}
                      </strong>
                      <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                        ({formatDurationMinutes(ev.start, ev.end)})
                      </span>
                      <span className={`chip ${ev.status === 'released' ? 'chip-released' : ev.tier === 'shared' ? 'chip-shared' : 'chip-exclusive'}`}>
                        {ev.status === 'released' ? '已释放' : ev.tier === 'shared' ? '轻度共用' : '重度独占'}
                      </span>
                      {active && <span className="status-pill live">正在使用</span>}
                      {ev.source === 'google-calendar' && (
                        <span className="chip chip-source">Google 日历</span>
                      )}
                    </div>
                    {active && (
                      <button
                        className="btn btn-success btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRelease(ev.id);
                        }}
                      >
                        提前释放
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: 13, marginTop: 3 }}>
                    <strong style={{ color: ev.memberColor }}>{ev.memberName}</strong> · {ev.title}
                  </div>
                  {(ev.modelHint || ev.notes) && (
                    <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 2 }}>
                      {ev.modelHint ? `[${ev.modelHint}] ` : ''}
                      {ev.notes}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Create / Edit Booking Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => !submitting && setModalOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>{editing ? '编辑预约时段' : '申请家庭额度时段'}</span>
              <button className="btn btn-sm" onClick={() => setModalOpen(false)}>
                ✕
              </button>
            </div>

            <div className="field">
              <label className="field-label">使用说明 / 任务标题 *</label>
              <input
                className="input"
                placeholder="例如：后端重构 / 跑论文实验 / 写前端页面"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-row">
              <div className="field">
                <label className="field-label">申请人</label>
                <input
                  className="input"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label">使用强度档位</label>
                <select
                  className="select"
                  value={tier}
                  onChange={(e) => setTier(e.target.value as BookingTier)}
                >
                  <option value="exclusive">重度独占（拦截重叠）</option>
                  <option value="shared">轻度共用（允许轻度并行）</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label className="field-label">成员颜色</label>
              <div className="color-swatches">
                {MEMBER_COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`swatch ${memberColor === c ? 'selected' : ''}`}
                    style={{ background: c }}
                    onClick={() => setMemberColor(c)}
                  />
                ))}
              </div>
            </div>

            <div className="field">
              <label className="field-label">日期</label>
              <input
                type="date"
                className="input"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
              />
            </div>

            <div className="form-row">
              <div className="field">
                <label className="field-label">开始时间</label>
                <input
                  type="time"
                  className="input"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label">结束时间</label>
                <input
                  type="time"
                  className="input"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--text-3)' }}>快捷时长：</span>
              {[30, 60, 90, 120, 180].map((m) => (
                <button
                  key={m}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => applyDurationPreset(m)}
                >
                  {m < 60 ? `${m}分钟` : `${m / 60}小时`}
                </button>
              ))}
            </div>

            <div className="field">
              <label className="field-label">计划模型 / 消耗档位（可选）</label>
              <input
                className="input"
                placeholder="例如：Gemini Pro High / Flash 轻度"
                value={modelHint}
                onChange={(e) => setModelHint(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label">备注（可选，会同步写入 Google 日历描述）</label>
              <textarea
                className="textarea"
                placeholder="提前用完会释放，如需插队可微信联系"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {formError && (
              <div className="banner danger" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                <div>{formError}</div>
                {conflictItems.length > 0 && (
                  <div style={{ fontSize: 11.5, marginTop: 4 }}>
                    冲突日程：
                    {conflictItems.map((c) => (
                      <div key={c.id}>
                        • {c.memberName}：{c.title} ({formatTime(c.start)}–{formatTime(c.end)})
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ marginTop: 6 }}
                      disabled={submitting}
                      onClick={() => handleSubmit(true)}
                    >
                      已和家人沟通，仍强制提交
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="modal-footer">
              {editing && (
                <>
                  {editing.status !== 'released' && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      disabled={submitting}
                      onClick={async () => {
                        setSubmitting(true);
                        await onRelease(editing.id);
                        setSubmitting(false);
                        setModalOpen(false);
                      }}
                    >
                      提前释放
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={submitting}
                    onClick={async () => {
                      setSubmitting(true);
                      await onDelete(editing.id);
                      setSubmitting(false);
                      setModalOpen(false);
                    }}
                  >
                    取消预约
                  </button>
                </>
              )}
              <div style={{ flex: 1 }} />
              <button
                type="button"
                className="btn"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
              >
                关闭
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={() => handleSubmit(false)}
              >
                {submitting ? '同步中...' : editing ? '保存修改' : '确认预约'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
