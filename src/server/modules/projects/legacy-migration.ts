import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_MAIN_DOC, type ProjectItem, type ProjectZone } from '../../../shared/projects.js';
import { makeId, resolveAgentAuthor } from '../../core/env.js';
import { readJson } from '../../core/json-file.js';
import { safeDirName } from './docs/fs-utils.js';

/** v1（额度协同看板）projects.json 的结构 */
interface LegacyTask {
  title: string;
  status: 'todo' | 'in_progress' | 'blocked' | 'done';
  notes?: string;
  conversationIds?: string[];
}

interface LegacyProject {
  id: string;
  name: string;
  description?: string;
  status?: 'active' | 'paused' | 'completed';
  createdAt?: string;
  tasks?: LegacyTask[];
}

function legacyIntro(lp: LegacyProject): string {
  const lines = [`# ${lp.name}`, '', '## 产品理念', '', lp.description || '（待补充）', ''];
  const tasks = lp.tasks || [];
  if (tasks.length) {
    lines.push('## 任务（从旧版看板迁移）', '');
    for (const t of tasks) {
      lines.push(`- [${t.status === 'done' ? 'x' : ' '}] ${t.title}${t.status === 'blocked' ? '（阻塞）' : ''}`);
      if (t.notes) lines.push(`  - ${t.notes}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * v1 → v2：任务清单写进 项目介绍.md，状态映射为个人分区。
 * 跳过 v1 自动生成的示例项目。
 */
export function migrateLegacyProjects(legacyPath: string, projectsRoot: string, memberName: string): ProjectItem[] {
  const legacy = readJson<LegacyProject[]>(legacyPath, []);
  if (!Array.isArray(legacy)) return [];
  const out: ProjectItem[] = [];
  for (const lp of legacy) {
    if ((lp.description || '').startsWith('示例项目')) continue;
    const now = new Date().toISOString();
    const docsDir = path.join(projectsRoot, safeDirName(lp.name));
    const zone: ProjectZone = lp.status === 'paused' ? 'parked' : lp.status === 'completed' ? 'archived' : 'active';
    try {
      fs.mkdirSync(docsDir, { recursive: true });
      const intro = path.join(docsDir, DEFAULT_MAIN_DOC);
      if (!fs.existsSync(intro)) fs.writeFileSync(intro, legacyIntro(lp), 'utf8');
    } catch {
      // 目录创建失败时仍保留项目记录
    }
    out.push({
      id: lp.id || makeId('proj'),
      title: lp.name,
      zone,
      docsDir,
      mainDoc: DEFAULT_MAIN_DOC,
      conversationIds: Array.from(new Set((lp.tasks || []).flatMap((t) => t.conversationIds || []))),
      timeline: [
        {
          id: makeId('tl'),
          at: now,
          author: resolveAgentAuthor(memberName),
          text: `从旧版看板迁移，任务清单已写入 ${DEFAULT_MAIN_DOC}`,
          docs: [DEFAULT_MAIN_DOC],
          source: 'agent',
        },
      ],
      createdAt: lp.createdAt || now,
      updatedAt: now,
    });
  }
  return out;
}
