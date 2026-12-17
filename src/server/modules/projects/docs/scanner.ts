import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ProjectDoc } from '../../../../shared/projects.js';
import { sha256, toPosix } from './fs-utils.js';

const MAX_DEPTH = 3;
const MAX_DOCS = 300;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', '__pycache__', 'venv']);

export const CONFLICT_SUFFIX = '.conflict.md';

export function isConflictFile(rel: string): boolean {
  return rel.toLowerCase().endsWith(CONFLICT_SUFFIX);
}

export function conflictPathFor(rel: string): string {
  return rel.replace(/\.md$/i, '') + CONFLICT_SUFFIX;
}

function readTitle(absPath: string): string | undefined {
  try {
    const fd = fs.openSync(absPath, 'r');
    const buf = Buffer.alloc(4096);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const head = buf.subarray(0, n).toString('utf8').replace(/^\uFEFF/, '');
    const m = head.match(/^#\s+(.+?)\s*#*\s*$/m);
    return m ? m[1].trim() : undefined;
  } catch {
    return undefined;
  }
}

function groupFor(rel: string): string | undefined {
  if (isConflictFile(rel)) return '冲突待合并';
  const parts = rel.split('/');
  if (parts.length > 1) return parts.slice(0, -1).join('/');
  const lower = parts[0].toLowerCase();
  if (lower.startsWith('issue_') || lower.startsWith('issue-')) return 'issues';
  return undefined;
}

/** 扫描文档目录（最多 3 层）下的所有 .md */
export function scanDocs(docsDir: string): { docs: ProjectDoc[]; error?: string } {
  if (!docsDir) return { docs: [], error: '未设置文档目录' };
  if (!fs.existsSync(docsDir)) return { docs: [], error: `文档目录不存在：${docsDir}` };
  const out: ProjectDoc[] = [];

  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (out.length >= MAX_DOCS) return;
      if (ent.name.startsWith('.')) continue;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (depth < MAX_DEPTH && !SKIP_DIRS.has(ent.name)) walk(abs, depth + 1);
        continue;
      }
      if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.md')) continue;
      try {
        const st = fs.statSync(abs);
        const rel = toPosix(path.relative(docsDir, abs));
        out.push({
          path: rel,
          name: ent.name,
          title: readTitle(abs),
          group: groupFor(rel),
          mtime: st.mtime.toISOString(),
          size: st.size,
          absPath: abs,
          uri: pathToFileURL(abs).href,
          conflict: isConflictFile(rel),
        });
      } catch {
        // 跳过无法读取的文件
      }
    }
  };

  walk(docsDir, 0);
  out.sort((a, b) => {
    const ga = a.group || '';
    const gb = b.group || '';
    if (ga !== gb) return ga === '' ? -1 : gb === '' ? 1 : ga.localeCompare(gb, 'zh-CN');
    return a.path.localeCompare(b.path, 'zh-CN');
  });
  return { docs: out };
}

/** 读取可同步的 md：相对路径 → { 内容, 指纹 }（排除冲突副本） */
export function readSyncableDocs(docsDir: string): Map<string, { content: string; hash: string }> {
  const map = new Map<string, { content: string; hash: string }>();
  for (const d of scanDocs(docsDir).docs) {
    if (d.conflict) continue;
    try {
      const content = fs.readFileSync(d.absPath, 'utf8');
      map.set(d.path, { content, hash: sha256(content) });
    } catch {
      // ignore
    }
  }
  return map;
}
