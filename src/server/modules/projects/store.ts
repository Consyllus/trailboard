import path from 'node:path';
import type { ProjectItem } from '../../../shared/projects.js';
import { readJson, writeJson } from '../../core/json-file.js';
import type { SettingsStore } from '../../core/settings-store.js';
import { migrateLegacyProjects } from './legacy-migration.js';
import fs from 'node:fs';

interface BoardFile {
  version: 2;
  projects: ProjectItem[];
}

/** 项目持久化：<dataDir>/board.json */
export class ProjectStore {
  private readonly boardPath: string;
  private readonly legacyPath: string;

  constructor(dataDir: string, private readonly settings: SettingsStore) {
    this.boardPath = path.join(dataDir, 'board.json');
    this.legacyPath = path.join(dataDir, 'projects.json');
  }

  load(): ProjectItem[] {
    if (!fs.existsSync(this.boardPath)) {
      const s = this.settings.get();
      const migrated = migrateLegacyProjects(this.legacyPath, s.projectsRoot, s.memberName);
      this.save(migrated);
      return migrated;
    }
    const data = readJson<BoardFile>(this.boardPath, { version: 2, projects: [] });
    return (Array.isArray(data.projects) ? data.projects : []).map((p) => ({
      ...p,
      zone: p.zone || 'active',
      conversationIds: Array.isArray(p.conversationIds) ? p.conversationIds : [],
      conversationMeta: p.conversationMeta && typeof p.conversationMeta === 'object' ? p.conversationMeta : undefined,
      timeline: Array.isArray(p.timeline) ? p.timeline : [],
    }));
  }

  save(projects: ProjectItem[]): void {
    writeJson(this.boardPath, { version: 2, projects } satisfies BoardFile);
  }

  /** 读-改-写；mutator 返回值透传 */
  update<T>(mutator: (projects: ProjectItem[]) => T): T {
    const projects = this.load();
    const result = mutator(projects);
    this.save(projects);
    return result;
  }
}
