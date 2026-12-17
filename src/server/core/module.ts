import type { DashboardSnapshot, DashboardView } from '../../shared/snapshot.js';
import type { OptionalModuleId } from '../../shared/settings.js';
import type { ServiceRegistry } from './services.js';
import type { SettingsStore } from './settings-store.js';
import type { ModuleTools } from './tool-registry.js';

export interface SnapshotRequest {
  view?: DashboardView;
  focusProjectId?: string;
  /** 日历查询范围 */
  rangeStart?: string;
  rangeEnd?: string;
  /** 是否刷新远端数据（协作后端 / Google 日历），否则用缓存 */
  refreshRemote?: boolean;
  /** 仅刷新这些模块的切片；不传表示全部 */
  only?: string[];
}

/** 核心框架暴露给模块的宿主能力 */
export interface HostApi {
  buildSnapshot(req: SnapshotRequest): Promise<DashboardSnapshot>;
  summarize(snap: DashboardSnapshot): string;
  /** 根据设置重新应用模块开关 */
  applyModuleToggles(): void;
  isEnabled(moduleId: string): boolean;
  /** Agent 写入时间线时使用的作者标识（机器名/昵称 + Agent 名） */
  agentAuthor(): string;
}

export interface ModuleContext {
  dataDir: string;
  settings: SettingsStore;
  tools: ModuleTools;
  services: ServiceRegistry;
  host: HostApi;
}

/** 模块贡献给快照的切片（只能写自己的键） */
export type SnapshotSlice = Partial<Pick<DashboardSnapshot, 'projects' | 'conversations' | 'calendar' | 'guides' | 'update'>>;

export interface ServerModule {
  /** 模块 ID；可选模块与 HubSettings.modules 的键一致 */
  id: string;
  title: string;
  /** 设置为可选模块时，由 settings.modules[optional] 控制启停 */
  optional?: OptionalModuleId;
  register(ctx: ModuleContext): void;
  snapshot?(req: SnapshotRequest): Promise<SnapshotSlice>;
  /** open_dashboard 返回给 Agent 的一行摘要 */
  summary?(snap: DashboardSnapshot): string | undefined;
}
