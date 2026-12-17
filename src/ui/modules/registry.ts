import type React from 'react';
import type { DashboardSnapshot } from '../../shared/snapshot.js';
import { CalendarModuleView } from './calendar/index.js';
import { ConversationsView } from './conversations/ConversationsView.js';
import { BoardView } from './projects/BoardView.js';
import { SettingsView } from './settings/SettingsView.js';

/**
 * 界面模块注册表：导航按这里生成。
 * 可选模块根据快照里是否有对应切片决定是否显示。
 */
export interface UiModule {
  id: string;
  label: string;
  isEnabled(s: DashboardSnapshot): boolean;
  badge?(s: DashboardSnapshot): string | undefined;
  View: React.FC;
}

export const UI_MODULES: UiModule[] = [
  {
    id: 'board',
    label: '看板',
    isEnabled: () => true,
    View: BoardView,
  },
  {
    id: 'conversations',
    label: '对话',
    isEnabled: (s) => Boolean(s.conversations),
    badge: (s) => (s.conversations?.runningCount ? `${s.conversations.runningCount}` : undefined),
    View: ConversationsView,
  },
  {
    id: 'calendar',
    label: '日历',
    isEnabled: (s) => Boolean(s.calendar),
    View: CalendarModuleView,
  },
  {
    id: 'settings',
    label: '设置',
    isEnabled: () => true,
    View: SettingsView,
  },
];

/** 快照里的 view 名 → 界面模块 ID */
export function moduleIdForView(view?: string): string {
  if (view === 'conversations' || view === 'calendar' || view === 'settings') return view;
  return 'board';
}
