import type { TimelineEntry } from '../../shared/projects.js';

export function formatRelative(iso?: string): string {
  if (!iso) return '-';
  const sec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (Number.isNaN(sec)) return '-';
  if (sec < 60) return '刚刚';
  if (sec < 3600) return `${Math.floor(sec / 60)}分钟前`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}小时前`;
  const days = Math.floor(sec / 86400);
  if (days === 1) return '昨天';
  if (days < 30) return `${days}天前`;
  return new Date(iso).toISOString().slice(0, 10);
}

export function formatMonthDay(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function dayLabel(iso: string): string {
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  const md = formatMonthDay(iso);
  if (dayKey(iso) === dayKey(today.toISOString())) return `今天 ${md}`;
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return `昨天 ${md}`;
  return md;
}

/** 新→旧排序的条目按天分组 */
export function groupByDay(entries: TimelineEntry[]): Array<{ label: string; items: TimelineEntry[] }> {
  const groups: Array<{ key: string; label: string; items: TimelineEntry[] }> = [];
  for (const e of entries) {
    const key = dayKey(e.at);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(e);
    else groups.push({ key, label: dayLabel(e.at), items: [e] });
  }
  return groups;
}

/** 近 N 天的条目（以本地日期计，含今天） */
export function withinDays(entries: TimelineEntry[], days: number): TimelineEntry[] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return entries.filter((e) => new Date(e.at).getTime() >= start.getTime());
}
