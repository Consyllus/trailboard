import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_MAIN_DOC, type ProjectItem, type TimelineEntry } from '../../../../shared/projects.js';
import { makeId, resolveMemberName } from '../../../core/env.js';
import { errorMessage, UserError } from '../../../core/result.js';
import type { SettingsStore } from '../../../core/settings-store.js';
import { syncDocs } from '../docs/doc-sync.js';
import { isEmptyDir, safeDirName } from '../docs/fs-utils.js';
import type { ProjectSyncHooks, ProjectsService } from '../service.js';
import { decodeInvite, encodeInvite } from './invite-code.js';
import { remoteClient, type RemoteAuth, type RemoteClient, type RemoteProject } from './remote-client.js';

const MIN_SYNC_INTERVAL_MS = 20000;

export interface SyncReport {
  synced: number;
  errors: Array<{ projectId: string; title: string; error: string }>;
  conflicts: Array<{ projectId: string; title: string; paths: string[] }>;
  skipped?: boolean;
}

/** 返回 本地项目 ID → 本机绑定且运行中的对话数（对话模块关闭时返回空表） */
export type PresenceProvider = () => Promise<Map<string, number>>;

const byTime = (a: TimelineEntry, b: TimelineEntry) => a.at.localeCompare(b.at);

/**
 * 按项目共享：所有者发布 / 重置邀请码 / 停止共享，协作者加入 / 退出，
 * 以及时间线、成员、文档的定期同步。实现 ProjectSyncHooks 接入本地操作。
 */
export class SharingService implements ProjectSyncHooks {
  private inflight?: Promise<SyncReport>;
  private lastSyncAt = 0;

  constructor(
    private readonly projects: ProjectsService,
    private readonly settings: SettingsStore,
    private readonly presence: PresenceProvider,
    private readonly client: RemoteClient = remoteClient
  ) {}

  // ---------- 工具方法 ----------

  authFor(p: ProjectItem): RemoteAuth {
    const share = p.share!;
    const s = this.settings.get();
    const ownerSecret = share.role === 'owner' && s.backend.secret && s.backend.url === share.url ? s.backend.secret : undefined;
    return { url: share.url, secret: ownerSecret, projectToken: share.token };
  }

  inviteFor(p: ProjectItem): string {
    if (!p.share || p.share.role !== 'owner') throw new UserError('只有项目所有者可以分享邀请码');
    return encodeInvite({ url: p.share.url, remoteId: p.share.remoteId, token: p.share.token, title: p.title });
  }

  private member(): string {
    return resolveMemberName(this.settings.get().memberName);
  }

  private requireOwner(p: ProjectItem): void {
    if (!p.share) throw new UserError('该项目尚未共享');
    if (p.share.role !== 'owner') throw new UserError('只有项目所有者可以执行此操作（协作者不能转分享、重置邀请码或删除项目）');
  }

  // ---------- ProjectSyncHooks ----------

  assertCanRename(p: ProjectItem): void {
    if (p.share?.role !== 'owner') throw new UserError('协作者不能修改项目标题');
  }

  async onRenamed(p: ProjectItem): Promise<void> {
    try {
      await this.client.rename(this.authFor(p), p.share!.remoteId, p.title);
    } catch (err) {
      this.markError(p.id, err);
      throw new UserError(`本地已改名，但同步到协作后端失败：${errorMessage(err)}`);
    }
  }

  async onTimelineAdded(p: ProjectItem, entries: TimelineEntry[]): Promise<void> {
    try {
      await this.client.addTimeline(this.authFor(p), p.share!.remoteId, this.member(), entries.map(stripLocal));
      const ids = new Set(entries.map((e) => e.id));
      this.projects.patch(p.id, (x) => {
        x.timeline = x.timeline.map((e) => (ids.has(e.id) ? stripLocal(e) : e));
        if (x.share) x.share.syncError = undefined;
      });
    } catch (err) {
      // 保持 pending，下次同步重试
      this.markError(p.id, err);
    }
  }

  async onTimelineEdited(p: ProjectItem, entryId: string, patch: { text?: string; delete?: boolean }): Promise<void> {
    const entry = p.timeline.find((e) => e.id === entryId);
    if (entry?.pending) return; // 尚未推送，下次同步会带上最新内容
    try {
      await this.client.updateTimeline(this.authFor(p), p.share!.remoteId, this.member(), entryId, patch);
    } catch (err) {
      throw new UserError(`本地已修改，但同步到协作后端失败：${errorMessage(err)}`);
    }
  }

  async onPurged(p: ProjectItem): Promise<void> {
    const auth = this.authFor(p);
    if (p.share!.role === 'owner') await this.client.remove(auth, p.share!.remoteId);
    else await this.client.leave(auth, p.share!.remoteId, this.member());
  }

  // ---------- 所有者操作 ----------

  async share(id: string): Promise<{ project: ProjectItem; invite: string }> {
    const p = this.projects.require(id);
    if (p.share) {
      this.requireOwner(p);
      return { project: p, invite: this.inviteFor(p) };
    }
    const { url, secret } = this.settings.get().backend;
    if (!url || !secret) throw new UserError('请先在「设置 → 开发者选项 → 协作后端」中填写 Apps Script 地址和主密钥');
    const rp = await this.client.publish(url, secret, {
      title: p.title,
      owner: this.member(),
      mainDoc: p.mainDoc,
      repoUrl: p.repoUrl,
      timeline: p.timeline.map(stripLocal),
    });
    if (!rp.token) throw new UserError('协作后端没有返回项目令牌，请确认 Code.gs 为 v2 版本');
    const shared = this.projects.patch(id, (x) => {
      x.share = {
        remoteId: rp.id,
        url,
        token: rp.token!,
        role: 'owner',
        ownerName: rp.owner,
        members: rp.members,
        docState: {},
        lastSyncAt: new Date().toISOString(),
      };
    })!;
    await this.syncOne(shared, rp).catch((err) => this.markError(id, err));
    const fresh = this.projects.require(id);
    return { project: fresh, invite: this.inviteFor(fresh) };
  }

  async rotate(id: string): Promise<{ project: ProjectItem; invite: string }> {
    const p = this.projects.require(id);
    this.requireOwner(p);
    const token = await this.client.rotate(this.authFor(p), p.share!.remoteId);
    const next = this.projects.patch(id, (x) => {
      x.share!.token = token;
    })!;
    return { project: next, invite: this.inviteFor(next) };
  }

  async unshare(id: string): Promise<ProjectItem> {
    const p = this.projects.require(id);
    this.requireOwner(p);
    await this.client.remove(this.authFor(p), p.share!.remoteId);
    return this.projects.patch(id, (x) => {
      delete x.share;
      x.timeline = x.timeline.map(stripLocal);
    })!;
  }

  // ---------- 协作者操作 ----------

  async join(code: string): Promise<ProjectItem> {
    const invite = decodeInvite(code);
    if (!invite) throw new UserError('邀请码格式无效，请确认完整复制了以 FQP1: 开头的整段内容');
    const existing = this.projects
      .list()
      .concat(this.projects.list({ trash: true }))
      .find((p) => p.share?.remoteId === invite.remoteId && p.share.url === invite.url);
    if (existing) {
      if (existing.deletedAt) this.projects.restore(existing.id);
      return this.projects.require(existing.id);
    }

    const rp = await this.client.join(invite.url, invite.remoteId, invite.token, this.member());
    const now = new Date().toISOString();
    const project: ProjectItem = {
      id: makeId('proj'),
      title: rp.title,
      zone: 'active',
      docsDir: this.pickDocsDir(rp.title),
      ...(rp.repoUrl ? { repoUrl: rp.repoUrl } : {}),
      mainDoc: rp.mainDoc || DEFAULT_MAIN_DOC,
      conversationIds: [],
      timeline: rp.timeline.slice().sort(byTime),
      share: {
        remoteId: rp.id,
        url: invite.url,
        token: invite.token,
        role: 'collaborator',
        ownerName: rp.owner,
        members: rp.members,
        docState: {},
        lastSyncAt: now,
      },
      createdAt: now,
      updatedAt: now,
    };
    fs.mkdirSync(project.docsDir, { recursive: true });
    this.projects.insert(project);
    await this.syncOne(project, rp).catch((err) => this.markError(project.id, err));
    return this.projects.require(project.id);
  }

  private pickDocsDir(title: string): string {
    const root = this.settings.get().projectsRoot;
    const base = path.join(root, safeDirName(title));
    if (isEmptyDir(base)) return base;
    for (let i = 2; i < 100; i++) {
      const candidate = `${base} (共享${i === 2 ? '' : i - 1})`;
      if (isEmptyDir(candidate)) return candidate;
    }
    return `${base} (${Date.now().toString(36)})`;
  }

  // ---------- 同步 ----------

  async syncAll(opts: { force?: boolean } = {}): Promise<SyncReport> {
    if (this.inflight) return this.inflight;
    if (!opts.force && Date.now() - this.lastSyncAt < MIN_SYNC_INTERVAL_MS) {
      return { synced: 0, errors: [], conflicts: [], skipped: true };
    }
    this.inflight = this.runSync().finally(() => {
      this.inflight = undefined;
      this.lastSyncAt = Date.now();
    });
    return this.inflight;
  }

  private async runSync(): Promise<SyncReport> {
    const report: SyncReport = { synced: 0, errors: [], conflicts: [] };
    const shared = this.projects.list().filter((p) => p.share && !p.share.revoked);
    if (!shared.length) return report;
    const running = await this.presence().catch(() => new Map<string, number>());

    const groups = new Map<string, ProjectItem[]>();
    for (const p of shared) groups.set(p.share!.url, [...(groups.get(p.share!.url) || []), p]);

    for (const [url, list] of groups) {
      for (const p of list) {
        const pending = p.timeline.filter((e) => e.pending);
        if (pending.length) await this.onTimelineAdded(p, pending);
      }
      let results: Awaited<ReturnType<RemoteClient['pull']>>;
      try {
        results = await this.client.pull(
          url,
          list.map((p) => ({ id: p.share!.remoteId, ...this.authFields(p) })),
          this.member(),
          Object.fromEntries(list.map((p) => [p.share!.remoteId, running.get(p.id) || 0]))
        );
      } catch (err) {
        for (const p of list) {
          this.markError(p.id, err);
          report.errors.push({ projectId: p.id, title: p.title, error: errorMessage(err) });
        }
        continue;
      }
      for (const p of list) {
        const r = results.find((x) => x.id === p.share!.remoteId);
        if (!r?.ok || !r.project) {
          const error = r?.error || '协作后端未返回该项目';
          if ((r as any)?.code === 'revoked') this.projects.patch(p.id, (x) => (x.share!.revoked = true));
          else this.markError(p.id, error);
          report.errors.push({ projectId: p.id, title: p.title, error });
          continue;
        }
        try {
          const conflicts = await this.syncOne(this.projects.require(p.id), r.project);
          report.synced++;
          if (conflicts.length) report.conflicts.push({ projectId: p.id, title: p.title, paths: conflicts });
        } catch (err) {
          this.markError(p.id, err);
          report.errors.push({ projectId: p.id, title: p.title, error: errorMessage(err) });
        }
      }
    }
    return report;
  }

  private authFields(p: ProjectItem): { secret?: string; projectToken?: string } {
    const a = this.authFor(p);
    return { ...(a.secret ? { secret: a.secret } : {}), projectToken: a.projectToken };
  }

  /** 合并远端项目到本地，并同步文档；返回冲突文件列表 */
  private async syncOne(p: ProjectItem, rp: RemoteProject): Promise<string[]> {
    const merged = this.projects.patch(p.id, (x) => {
      const remoteIds = new Set(rp.timeline.map((e) => e.id));
      const pending = x.timeline.filter((e) => e.pending && !remoteIds.has(e.id));
      x.title = rp.title;
      if (rp.repoUrl !== undefined) x.repoUrl = rp.repoUrl || undefined;
      x.timeline = [...rp.timeline, ...pending].sort(byTime);
      x.share = {
        ...x.share!,
        token: rp.token || x.share!.token,
        ownerName: rp.owner,
        members: rp.members,
        revoked: rp.deleted ? true : undefined,
        lastSyncAt: new Date().toISOString(),
        syncError: undefined,
      };
    })!;
    if (merged.share!.revoked) return [];

    const res = await syncDocs({
      client: this.client,
      auth: this.authFor(merged),
      remoteId: merged.share!.remoteId,
      member: this.member(),
      docsDir: merged.docsDir,
      remoteIndex: rp.docs,
      state: merged.share!.docState || {},
    });
    this.projects.patch(p.id, (x) => {
      x.share!.docState = res.state;
    });
    return res.conflicts;
  }

  private markError(projectId: string, err: unknown): void {
    this.projects.patch(projectId, (x) => {
      if (x.share) x.share.syncError = typeof err === 'string' ? err : errorMessage(err);
    });
  }
}

function stripLocal(e: TimelineEntry): TimelineEntry {
  const { pending: _pending, ...rest } = e;
  return rest;
}
