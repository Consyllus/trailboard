import type { SettingsStore } from '../../../core/settings-store.js';
import type { ModuleTools } from '../../../core/tool-registry.js';
import type { ProjectsService } from '../service.js';
import type { SharingService } from '../sharing/sharing-service.js';
import type { ProjectItem, ProjectView } from '../../../../shared/projects.js';

/** 项目模块各工具文件共享的依赖 */
export interface ProjectToolDeps {
  tools: ModuleTools;
  service: ProjectsService;
  sharing: SharingService;
  settings: SettingsStore;
  view(p: ProjectItem): Promise<ProjectView>;
}
