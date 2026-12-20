import os from 'node:os';
import path from 'node:path';
import type { DeepPartial, HubSettings } from '../../shared/settings.js';
import { readJson, writeJson } from './json-file.js';

export const DEFAULT_SETTINGS: HubSettings = {
  memberName: '',
  memberColor: '#3b82f6',
  projectsRoot: path.join(os.homedir(), 'ProjectBoard'),
  modules: { conversations: false, calendar: false },
  appearance: { disableCardSelection: false },
  developer: { enabled: false, manualTimeline: false },
  backend: { url: '', secret: '' },
  calendar: { syncMode: 'local', defaultTier: 'exclusive', calendarName: '', calendarId: '' },
  autoRefreshSeconds: 15,
};

/** v1（额度协同看板）的扁平配置 */
interface LegacySettings {
  defaultTier?: 'exclusive' | 'shared';
  syncMode?: 'local' | 'apps-script';
  appsScriptUrl?: string;
  familyToken?: string;
  calendarName?: string;
  calendarId?: string;
}

type Listener = (next: HubSettings, prev: HubSettings) => void;

export class SettingsStore {
  private readonly filePath: string;
  private readonly listeners = new Set<Listener>();

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'config.json');
  }

  get(): HubSettings {
    const saved = readJson<Partial<HubSettings> & LegacySettings>(this.filePath, {});
    const s: HubSettings = {
      ...DEFAULT_SETTINGS,
      memberName: saved.memberName !== undefined ? (saved.memberName === '我' ? '' : saved.memberName) : DEFAULT_SETTINGS.memberName,
      memberColor: saved.memberColor || DEFAULT_SETTINGS.memberColor,
      projectsRoot: saved.projectsRoot || DEFAULT_SETTINGS.projectsRoot,
      autoRefreshSeconds: saved.autoRefreshSeconds || DEFAULT_SETTINGS.autoRefreshSeconds,
      modules: { ...DEFAULT_SETTINGS.modules, ...(saved.modules || {}) },
      appearance: { ...DEFAULT_SETTINGS.appearance, ...(saved.appearance || {}) },
      developer: { ...DEFAULT_SETTINGS.developer, ...(saved.developer || {}) },
      backend: { ...DEFAULT_SETTINGS.backend, ...(saved.backend || {}) },
      calendar: { ...DEFAULT_SETTINGS.calendar, ...(saved.calendar || {}) },
    };
    const isLegacy = saved.modules === undefined && (saved.syncMode !== undefined || saved.appsScriptUrl !== undefined);
    if (isLegacy) {
      s.backend = { url: saved.appsScriptUrl || '', secret: saved.familyToken || '' };
      s.calendar = {
        syncMode: saved.syncMode || 'local',
        defaultTier: saved.defaultTier || 'exclusive',
        calendarName: saved.calendarName || '',
        calendarId: saved.calendarId || '',
      };
      // 旧版真正连上了 Google 日历的，保留日历模块
      s.modules.calendar = saved.syncMode === 'apps-script' && Boolean(saved.appsScriptUrl);
    }
    return s;
  }

  save(patch: DeepPartial<HubSettings>): HubSettings {
    const prev = this.get();
    const next: HubSettings = {
      ...prev,
      ...(patch as Partial<HubSettings>),
      modules: { ...prev.modules, ...(patch.modules || {}) },
      appearance: { ...prev.appearance, ...(patch.appearance || {}) },
      developer: { ...prev.developer, ...(patch.developer || {}) },
      backend: { ...prev.backend, ...(patch.backend || {}) },
      calendar: { ...prev.calendar, ...(patch.calendar || {}) },
    };
    writeJson(this.filePath, next);
    for (const fn of this.listeners) fn(next, prev);
    return next;
  }

  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
