import type { CalendarSlice } from './calendar.js';
import type { ConversationsSlice } from './conversations.js';
import type { ProjectView } from './projects.js';
import type { HubSettings } from './settings.js';

export type DashboardView = 'board' | 'project' | 'conversations' | 'calendar' | 'settings';

export type GuideDocId = 'deploy' | 'script' | 'readme' | 'skill';

export interface GuideDoc {
  id: GuideDocId;
  label: string;
  name: string;
  absPath: string;
  uri: string;
}

/**
 * 看板快照：每个模块贡献一个切片。
 * 可选模块关闭时对应切片为 undefined。
 */
export interface DashboardSnapshot {
  view?: DashboardView;
  focusProjectId?: string;
  generatedAt: string;
  settings: HubSettings;
  guides?: GuideDoc[];
  projects: {
    items: ProjectView[];
    trash: ProjectView[];
  };
  conversations?: ConversationsSlice;
  calendar?: CalendarSlice;
}
