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

export interface UpdateInfo {
  currentVersion: string;
  latestVersion?: string;
  hasUpdate: boolean;
  notes?: string;
  releaseUrl?: string;
  assetUrl?: string;
  fallbackAssetUrl?: string;
  sha256Url?: string;
  checkedAt?: string;
  error?: string;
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
  update?: UpdateInfo;
  projects: {
    items: ProjectView[];
    trash: ProjectView[];
  };
  conversations?: ConversationsSlice;
  calendar?: CalendarSlice;
}
