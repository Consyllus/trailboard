import type { BookingTier, SyncMode } from './calendar.js';

/** 可开关模块（项目模块为核心，不可关闭） */
export type OptionalModuleId = 'conversations' | 'calendar';

export const OPTIONAL_MODULE_LABELS: Record<OptionalModuleId, string> = {
  conversations: '对话监控',
  calendar: '共享额度日历',
};

export interface HubSettings {
  memberName: string;
  memberColor: string;
  /** 新想法默认存放的看板目录 */
  projectsRoot: string;
  modules: Record<OptionalModuleId, boolean>;
  appearance: {
    /** 禁用卡片内文字选中，只保留点击跳转与长按拖拽 */
    disableCardSelection: boolean;
  };
  developer: {
    /** 展开开发者选项（含协作后端、手动编辑时间线、刷新间隔） */
    enabled: boolean;
    /** 允许在界面上手动编辑时间线（默认关闭，由 Agent 维护） */
    manualTimeline: boolean;
  };
  /** Google Apps Script 协作后端（所有者主密钥） */
  backend: {
    url: string;
    secret: string;
  };
  calendar: {
    syncMode: SyncMode;
    defaultTier: BookingTier;
    calendarName?: string;
    calendarId?: string;
  };
  autoRefreshSeconds: number;
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};
