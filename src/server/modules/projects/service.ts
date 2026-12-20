import fs from 'node:fs';
import path from 'node:path';
import type { BoundProjectRef } from '../../../shared/conversations.js';
import {
  DEFAULT_MAIN_DOC,
  TIMELINE_MAX_CHARS,
  TRASH_RETENTION_DAYS,
  type ProjectItem,
  type ProjectZone,
  type TimelineEntry,
} from '../../../shared/projects.js';
import { makeId, resolveMemberName } from '../../core/env.js';
import { UserError } from '../../core/result.js';
import type { SettingsStore } from '../../core/settings-store.js';
import { isEmptyDir, isPathInside, resolveInside, safeDirName, toPosix } from './docs/fs-utils.js';
import { scanDocs } from './docs/scanner.js';
import type { ProjectStore } from './store.js';

/**
 * 共享层通过这些钩子介入本地操作（由 sharing 子模块实现）。
 * 只对 project.share 存在的项目调用。
 */
export interface ProjectSyncHooks {
  assertCanRename(p: ProjectItem): void;
  onRenamed(p: ProjectItem): Promise<void>;
  onTimelineAdded(p: ProjectItem, entries: TimelineEntry[]): Promise<void>;
  onTimelineEdited(p: ProjectItem, entryId: string, patch: { text?: string; delete?: boolean }): Promise<void>;
  onPurged(p: ProjectItem): Promise<void>;
}

export interface RegisterInput {
  title: string;
  rootDir?: string;
  docsDir?: string;
  repoUrl?: string;
  mainDoc?: string;
  zone?: ProjectZone;
  intro?: string;
}

export interface ProjectRef {
  projectId?: string;
  path?: string;
}

function introTemplate(title: string, intro?: string): string {
  return [
    `# ${title}`,
    '',
    '## 产品理念',
    '',
    intro?.trim() || '（由 Agent 补充：这是什么、给谁用、解决什么问题）',
    '',
  ].join('\n');
}

export class ProjectsService {
  private hooks?: ProjectSyncHooks;

  constructor(
    private readonly store: ProjectStore,
    private readonly settings: SettingsStore,
    private readonly agentAuthor: () => string
  ) {}

  setSyncHooks(hooks: ProjectSyncHooks): void {
    this.hooks = hooks;
  }

  // ---------- 查询 ----------

  list(opts: { trash?: boolean } = {}): ProjectItem[] {
    return this.store.load().filter((p) => (opts.trash ? Boolean(p.deletedAt) : !p.deletedAt));
  }

  get(id: string): ProjectItem | undefined {
    return this.store.load().find((p) => p.id === id);
  }

  require(id: string): ProjectItem {
    const p = this.get(id);
    if (!p) throw new UserError(`找不到项目 ${id}`);
    return p;
  }

  /** 按 ID、标题或路径（工作区 / 文档目录）定位项目 */
  find(ref: ProjectRef): ProjectItem | undefined {
    const all = this.list();
    if (ref.projectId) {
      return all.find((p) => p.id === ref.projectId) || all.find((p) => p.title === ref.projectId);
    }
    if (ref.path) {
      const matches = all
        .flatMap((p) => [p.rootDir, p.docsDir].filter(Boolean).map((dir) => ({ p, dir: dir as string })))
        .filter(({ dir }) => isPathInside(ref.path!, dir))
        .sort((a, b) => b.dir.length - a.dir.length);
      return matches[0]?.p;
    }
    return undefined;
  }

  resolve(ref: ProjectRef): ProjectItem {
    const p = this.find(ref);
    if (!p) {
      throw new UserError(
        ref.path
          ? `没有项目匹配路径 ${ref.path}。可以先用 register_project 登记。`
          : `找不到项目 ${ref.projectId || ''}`
      );
    }
    return p;
  }

  // ---------- 登记 / 修改 ----------

  register(input: RegisterInput, source: TimelineEntry['source'] = 'agent'): ProjectItem {
    const s = this.settings.get();
    const title = input.title.trim();
    if (!title) throw new UserError('项目标题不能为空');
    const rootDir = input.rootDir ? path.resolve(input.rootDir) : undefined;
    let docsDir = input.docsDir
      ? path.resolve(input.docsDir)
      : rootDir
        ? path.join(rootDir, 'docs')
        : path.join(s.projectsRoot, safeDirName(title));

    const all = this.store.load();
    const clash = all.find((p) => !p.deletedAt && path.resolve(p.docsDir) === docsDir);
    if (clash) {
      if (input.docsDir || rootDir) throw new UserError(`该文档目录已属于项目「${clash.title}」`);
      docsDir = `${docsDir} (${Date.now().toString(36).slice(-4)})`;
    }

    fs.mkdirSync(docsDir, { recursive: true });
    const mainDoc = toPosix(input.mainDoc || DEFAULT_MAIN_DOC);
    const mainAbs = resolveInside(docsDir, mainDoc);
    if (!fs.existsSync(mainAbs)) {
      fs.mkdirSync(path.dirname(mainAbs), { recursive: true });
      fs.writeFileSync(mainAbs, introTemplate(title, input.intro), 'utf8');
    }

    const now = new Date().toISOString();
    const project: ProjectItem = {
      id: makeId('proj'),
      title,
      zone: input.zone || 'active',
      docsDir,
      rootDir,
      ...(input.repoUrl?.trim() ? { repoUrl: input.repoUrl.trim() } : {}),
      mainDoc,
      conversationIds: [],
      timeline: [
        {
          id: makeId('tl'),
          at: now,
          author: source === 'agent' ? this.agentAuthor() : resolveMemberName(s.memberName),
          text: '创建项目',
          docs: [mainDoc],
          source,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    this.store.update((list) => list.unshift(project));
    return project;
  }

  async update(
    id: string,
    patch: { title?: string; zone?: ProjectZone; collapsed?: boolean; docsDir?: string; rootDir?: string; repoUrl?: string; mainDoc?: string },
    opts: { moveDocs?: boolean } = {}
  ): Promise<ProjectItem> {
    const cur = this.require(id);
    const renamed = patch.title !== undefined && patch.title.trim() && patch.title.trim() !== cur.title;
    if (renamed && cur.share) this.hooks?.assertCanRename(cur);

    let docsDir = cur.docsDir;
    if (patch.docsDir && path.resolve(patch.docsDir) !== path.resolve(cur.docsDir)) {
      docsDir = path.resolve(patch.docsDir);
      fs.mkdirSync(docsDir, { recursive: true });
      if (opts.moveDocs) moveMarkdown(cur.docsDir, docsDir);
    }

    const next = this.store.update((list) => {
      const p = list.find((x) => x.id === id)!;
      if (renamed) p.title = patch.title!.trim();
      if (patch.zone) p.zone = patch.zone;
      if (patch.collapsed !== undefined) {
        if (patch.collapsed) p.collapsed = true;
        else delete p.collapsed;
      }
      if (patch.rootDir !== undefined) p.rootDir = patch.rootDir ? path.resolve(patch.rootDir) : undefined;
      if (patch.repoUrl !== undefined) p.repoUrl = patch.repoUrl.trim() || undefined;
      if (patch.mainDoc) p.mainDoc = toPosix(patch.mainDoc);
      p.docsDir = docsDir;
      p.updatedAt = new Date().toISOString();
      return { ...p };
    });
    if (renamed && next.share) await this.hooks?.onRenamed(next);
    return next;
  }

  /** 拖拽调整个人看板中的项目排序与所在分区（仅影响本地视图，不触发远端同步） */
  reorder(id: string, zone: ProjectZone, targetIndex: number): ProjectItem {
    return this.store.update((list) => {
      const curIdx = list.findIndex((x) => x.id === id && !x.deletedAt);
      if (curIdx === -1) throw new UserError(`找不到项目 ${id}`);
      const [item] = list.splice(curIdx, 1);
      item.zone = zone;
      item.updatedAt = new Date().toISOString();

      const zoneIndices: number[] = [];
      list.forEach((p, i) => {
        if (!p.deletedAt && p.zone === zone) zoneIndices.push(i);
      });
      const clamped = Math.max(0, Math.min(Math.floor(targetIndex), zoneIndices.length));
      if (zoneIndices.length === 0) {
        list.push(item);
      } else if (clamped >= zoneIndices.length) {
        list.splice(zoneIndices[zoneIndices.length - 1] + 1, 0, item);
      } else {
        list.splice(zoneIndices[clamped], 0, item);
      }
      return { ...item };
    });
  }

  // ---------- 时间线 ----------

  async logProgress(
    ref: ProjectRef,
    input: { text: string; docs?: string[]; conversationId?: string; source?: TimelineEntry['source'] }
  ): Promise<{ project: ProjectItem; entry: TimelineEntry }> {
    const target = this.resolve(ref);
    const text = assertTimelineText(input.text);
    const source = input.source || 'agent';
    const entry: TimelineEntry = {
      id: makeId('tl'),
      at: new Date().toISOString(),
      author: source === 'agent' ? this.agentAuthor() : resolveMemberName(this.settings.get().memberName),
      text,
      docs: normalizeDocRefs(target.docsDir, input.docs),
      source,
      ...(input.conversationId ? { conversationId: input.conversationId } : {}),
      ...(target.share ? { pending: true } : {}),
    };
    const project = this.store.update((list) => {
      const p = list.find((x) => x.id === target.id)!;
      p.timeline.push(entry);
      p.updatedAt = entry.at;
      return { ...p };
    });
    if (project.share) await this.hooks?.onTimelineAdded(project, [entry]);
    return { project: this.require(project.id), entry };
  }

  async editTimeline(id: string, entryId: string, patch: { text?: string; delete?: boolean }): Promise<ProjectItem> {
    const validatedText = !patch.delete && patch.text !== undefined ? assertTimelineText(patch.text) : undefined;
    const project = this.store.update((list) => {
      const p = list.find((x) => x.id === id);
      if (!p) throw new UserError(`找不到项目 ${id}`);
      const idx = p.timeline.findIndex((e) => e.id === entryId);
      if (idx === -1) throw new UserError(`找不到时间线条目 ${entryId}`);
      if (patch.delete) p.timeline.splice(idx, 1);
      else if (validatedText !== undefined) p.timeline[idx] = { ...p.timeline[idx], text: validatedText };
      return { ...p };
    });
    if (project.share) await this.hooks?.onTimelineEdited(project, entryId, { ...patch, ...(validatedText !== undefined ? { text: validatedText } : {}) });
    return project;
  }

  // ---------- 对话绑定 ----------

  bindConversation(
    id: string,
    conversationId: string,
    action: 'bind' | 'unbind',
    meta?: { title?: string }
  ): ProjectItem {
    const cid = conversationId.trim();
    if (!cid) throw new UserError('对话 ID 不能为空');
    return this.store.update((list) => {
      const p = list.find((x) => x.id === id);
      if (!p) throw new UserError(`找不到项目 ${id}`);
      const set = new Set(p.conversationIds);
      const nextMeta = { ...(p.conversationMeta || {}) };
      if (action === 'bind') {
        set.add(cid);
        const now = new Date().toISOString();
        const prev = nextMeta[cid] || {};
        nextMeta[cid] = {
          title: meta?.title?.trim() || prev.title,
          boundAt: prev.boundAt || now,
        };
      } else {
        set.delete(cid);
        delete nextMeta[cid];
      }
      p.conversationIds = Array.from(set);
      p.conversationMeta = Object.keys(nextMeta).length ? nextMeta : undefined;
      return { ...p };
    });
  }

  bindingsIndex(): Map<string, BoundProjectRef[]> {
    const map = new Map<string, BoundProjectRef[]>();
    for (const p of this.list()) {
      for (const cid of p.conversationIds) {
        const refs = map.get(cid) || [];
        refs.push({ projectId: p.id, projectTitle: p.title });
        map.set(cid, refs);
      }
    }
    return map;
  }

  // ---------- 垃圾箱 ----------

  trash(id: string): ProjectItem {
    return this.store.update((list) => {
      const p = list.find((x) => x.id === id);
      if (!p) throw new UserError(`找不到项目 ${id}`);
      p.deletedAt = new Date().toISOString();
      return { ...p };
    });
  }

  restore(id: string): ProjectItem {
    return this.store.update((list) => {
      const p = list.find((x) => x.id === id);
      if (!p) throw new UserError(`找不到项目 ${id}`);
      delete p.deletedAt;
      return { ...p };
    });
  }

  /** 彻底删除看板记录（磁盘上的 md 文档保留） */
  async purge(id: string): Promise<void> {
    const p = this.require(id);
    if (p.share && !p.share.revoked) await this.hooks?.onPurged(p);
    this.store.update((list) => {
      const idx = list.findIndex((x) => x.id === id);
      if (idx !== -1) list.splice(idx, 1);
    });
  }

  async autoPurge(): Promise<void> {
    const cutoff = Date.now() - TRASH_RETENTION_DAYS * 86400000;
    for (const p of this.list({ trash: true })) {
      if (p.deletedAt && new Date(p.deletedAt).getTime() < cutoff) {
        await this.purge(p.id).catch(() => undefined);
      }
    }
  }

  /** 共享层写回远端数据用 */
  patch(id: string, mutator: (p: ProjectItem) => void): ProjectItem | undefined {
    return this.store.update((list) => {
      const p = list.find((x) => x.id === id);
      if (!p) return undefined;
      mutator(p);
      return { ...p };
    });
  }

  insert(project: ProjectItem): void {
    this.store.update((list) => list.unshift(project));
  }
}

/** 校验单条时间线内容：去换行与多余空白，并执行硬性字数上限 */
export function assertTimelineText(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) throw new UserError('时间线内容不能为空');
  const len = Array.from(text).length;
  if (len > TIMELINE_MAX_CHARS) {
    throw new UserError(`时间线单条最多 ${TIMELINE_MAX_CHARS} 字（当前 ${len} 字），请精简为一句话路标，细节请写入项目 .md 文档`);
  }
  return text;
}

/** 把绝对路径 / 反斜杠路径统一为相对文档目录的 posix 路径 */
export function normalizeDocRefs(docsDir: string, docs?: string[]): string[] | undefined {
  if (!docs?.length) return undefined;
  return docs.map((d) => (path.isAbsolute(d) ? toPosix(path.relative(docsDir, d)) : toPosix(d)));
}

function moveMarkdown(fromDir: string, toDir: string): void {
  for (const doc of scanDocs(fromDir).docs) {
    const target = resolveInside(toDir, doc.path);
    if (fs.existsSync(target)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(doc.absPath, target);
    fs.unlinkSync(doc.absPath);
  }
  if (isEmptyDir(fromDir)) {
    try {
      fs.rmdirSync(fromDir);
    } catch {
      // ignore
    }
  }
}
