import type { ShareMember, TimelineEntry } from '../../../../shared/projects.js';
import { describeNetworkError, postJson } from '../../../core/http.js';

/**
 * Google Apps Script 协作后端客户端（apps-script/Code.gs 中的 project.* / timeline.* / doc.* 动作）。
 */

export interface RemoteDocMeta {
  path: string;
  hash: string;
  mtime: string;
  size?: number;
  updatedBy?: string;
}

export interface RemoteProject {
  id: string;
  title: string;
  owner: string;
  mainDoc?: string;
  repoUrl?: string;
  /** 仅在用所有者主密钥访问时返回 */
  token?: string;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
  timeline: TimelineEntry[];
  docs: RemoteDocMeta[];
  members: ShareMember[];
}

export interface RemoteAuth {
  url: string;
  /** 所有者主密钥：拥有全部权限 */
  secret?: string;
  /** 项目令牌：协作者只能访问该项目 */
  projectToken?: string;
}

export class RemoteError extends Error {
  constructor(message: string, readonly data?: any) {
    super(message);
  }

  /** 后端明确表示项目已删除或令牌失效 */
  get revoked(): boolean {
    return this.data?.code === 'revoked';
  }
}

async function post(url: string, payload: Record<string, unknown>, timeoutMs = 30000): Promise<any> {
  const cleanUrl = url.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new RemoteError('Apps Script 地址格式不正确，请粘贴以 https://script.google.com/macros/s/.../exec 开头的完整链接。');
  }
  let res: { status: number; text: string };
  try {
    res = await postJson(cleanUrl, payload, timeoutMs);
  } catch (err) {
    throw new RemoteError(`无法连接协作后端：${describeNetworkError(err)}`);
  }
  const text = res.text.trim();
  if (res.status < 200 || res.status >= 300) throw new RemoteError(`协作后端请求失败 (HTTP ${res.status})`);
  if (text.startsWith('<')) {
    throw new RemoteError('协作后端返回了网页而不是 JSON：请确认 Apps Script 已部署为「任何人」可访问的 Web 应用，且地址以 /exec 结尾。');
  }
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new RemoteError(`无法解析协作后端响应：${text.slice(0, 140)}`);
  }
  if (!data.ok) throw new RemoteError(data.error || '协作后端返回错误', data);
  return data;
}

const auth = (a: RemoteAuth) => ({
  ...(a.secret ? { secret: a.secret } : {}),
  ...(a.projectToken ? { projectToken: a.projectToken } : {}),
});

export const remoteClient = {
  async ping(url: string, secret: string) {
    const started = Date.now();
    const data = await post(url, { action: 'ping', secret, token: secret }, 25000);
    return {
      version: Number(data.version || 1),
      projects: Boolean(data.projects),
      calendarName: data.calendarName as string | undefined,
      latencyMs: Date.now() - started,
    };
  },

  async publish(url: string, secret: string, input: { title: string; owner: string; mainDoc?: string; repoUrl?: string; timeline: TimelineEntry[] }) {
    const data = await post(url, { action: 'project.publish', secret, ...input });
    return data.project as RemoteProject;
  },

  async join(url: string, id: string, projectToken: string, member: string) {
    const data = await post(url, { action: 'project.join', id, projectToken, member });
    return data.project as RemoteProject;
  },

  async pull(
    url: string,
    items: Array<{ id: string; secret?: string; projectToken?: string }>,
    member: string,
    presence: Record<string, number>
  ): Promise<Array<{ id: string; ok: boolean; error?: string; project?: RemoteProject }>> {
    const data = await post(url, { action: 'project.pull', items, member, presence });
    return data.projects || [];
  },

  async addTimeline(a: RemoteAuth, id: string, member: string, entries: TimelineEntry[]) {
    const data = await post(a.url, { action: 'timeline.add', id, member, entries, ...auth(a) });
    return (data.entries || []) as TimelineEntry[];
  },

  async updateTimeline(a: RemoteAuth, id: string, member: string, entryId: string, patch: { text?: string; delete?: boolean }) {
    await post(a.url, { action: 'timeline.update', id, member, entryId, ...patch, ...auth(a) });
  },

  async rename(a: RemoteAuth, id: string, title: string) {
    await post(a.url, { action: 'project.rename', id, title, ...auth(a) });
  },

  async rotate(a: RemoteAuth, id: string) {
    const data = await post(a.url, { action: 'project.rotate', id, ...auth(a) });
    return data.token as string;
  },

  async remove(a: RemoteAuth, id: string) {
    await post(a.url, { action: 'project.delete', id, ...auth(a) });
  },

  async leave(a: RemoteAuth, id: string, member: string) {
    await post(a.url, { action: 'project.leave', id, member, ...auth(a) });
  },

  async docBatch(
    a: RemoteAuth,
    id: string,
    member: string,
    batch: {
      puts: Array<{ path: string; content: string; baseHash: string | null }>;
      gets: string[];
      deletes: Array<{ path: string; baseHash: string | null }>;
    }
  ): Promise<{
    puts: Array<{ path: string; ok: boolean; hash?: string; conflict?: boolean; content?: string; error?: string }>;
    gets: Array<{ path: string; ok: boolean; content?: string; hash?: string; error?: string }>;
    deletes: Array<{ path: string; ok: boolean; conflict?: boolean; error?: string }>;
  }> {
    const data = await post(a.url, { action: 'doc.batch', id, member, ...batch, ...auth(a) }, 90000);
    return { puts: data.puts || [], gets: data.gets || [], deletes: data.deletes || [] };
  },
};

export type RemoteClient = typeof remoteClient;
