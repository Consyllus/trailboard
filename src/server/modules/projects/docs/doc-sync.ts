import fs from 'node:fs';
import type { RemoteAuth, RemoteClient } from '../sharing/remote-client.js';
import { removeDoc, resolveInside, writeDoc } from './fs-utils.js';
import { conflictPathFor, readSyncableDocs } from './scanner.js';

/**
 * 共享项目 md 文档的双向同步（三方对比）：
 *   L = 本地内容指纹，R = 后端指纹，S = 上次同步时的指纹
 * 只有一方改了 → 同步到另一方；两方都改了 → 保留本地，
 * 后端版本写到 xxx.conflict.md，由 Agent 合并后删除冲突文件，下次同步自动上传。
 */

const CONFLICT_MARK = 'conflict:';

export interface DocSyncPlan {
  puts: Array<{ path: string; content: string; baseHash: string | null }>;
  gets: string[];
  conflictGets: string[];
  deletesRemote: Array<{ path: string; baseHash: string | null }>;
  deletesLocal: string[];
  settle: Record<string, string | null>;
}

export interface DocSyncResult {
  pushed: number;
  pulled: number;
  conflicts: string[];
  state: Record<string, string>;
}

export function planDocSync(
  docsDir: string,
  local: Map<string, { content: string; hash: string }>,
  remote: Map<string, string>,
  state: Record<string, string>
): DocSyncPlan {
  const plan: DocSyncPlan = { puts: [], gets: [], conflictGets: [], deletesRemote: [], deletesLocal: [], settle: {} };
  const paths = new Set<string>([...local.keys(), ...remote.keys(), ...Object.keys(state)]);

  for (const p of paths) {
    const L = local.get(p)?.hash ?? null;
    const R = remote.get(p) ?? null;
    const S = state[p];
    const put = (baseHash: string | null) => plan.puts.push({ path: p, content: local.get(p)!.content, baseHash });

    if (S?.startsWith(CONFLICT_MARK)) {
      const marker = S.slice(CONFLICT_MARK.length);
      if (fs.existsSync(resolveInside(docsDir, conflictPathFor(p)))) {
        if (R && R !== marker) plan.conflictGets.push(p); // 后端又变了，刷新冲突副本
        continue;
      }
      // 冲突副本已被删除 = 已合并，以本地为准
      if (L) put(R);
      else if (R) plan.deletesRemote.push({ path: p, baseHash: R });
      else plan.settle[p] = null;
      continue;
    }

    if (L === R) {
      plan.settle[p] = L;
      continue;
    }

    if (S === undefined) {
      if (L && !R) put(null);
      else if (!L && R) plan.gets.push(p);
      else plan.conflictGets.push(p);
      continue;
    }

    const localChanged = L !== S;
    const remoteChanged = R !== S;
    if (localChanged && !remoteChanged) {
      if (L) put(R);
      else plan.deletesRemote.push({ path: p, baseHash: R });
    } else if (remoteChanged && !localChanged) {
      if (R) plan.gets.push(p);
      else plan.deletesLocal.push(p);
    } else if (!L && R) {
      plan.gets.push(p);
    } else if (L && !R) {
      put(null);
    } else {
      plan.conflictGets.push(p);
    }
  }
  return plan;
}

export async function syncDocs(opts: {
  client: RemoteClient;
  auth: RemoteAuth;
  remoteId: string;
  member: string;
  docsDir: string;
  remoteIndex: Array<{ path: string; hash: string }>;
  state: Record<string, string>;
}): Promise<DocSyncResult> {
  const { client, auth, remoteId, member, docsDir } = opts;
  fs.mkdirSync(docsDir, { recursive: true });
  const local = readSyncableDocs(docsDir);
  const remote = new Map(opts.remoteIndex.map((d) => [d.path, d.hash]));
  const state: Record<string, string> = { ...opts.state };
  const plan = planDocSync(docsDir, local, remote, state);
  const result: DocSyncResult = { pushed: 0, pulled: 0, conflicts: [], state };

  const setState = (p: string, v: string | null) => {
    if (v === null) delete state[p];
    else state[p] = v;
  };
  for (const [p, v] of Object.entries(plan.settle)) setState(p, v);
  for (const p of plan.deletesLocal) {
    removeDoc(docsDir, p);
    setState(p, null);
  }

  const needsNetwork = plan.puts.length || plan.gets.length || plan.conflictGets.length || plan.deletesRemote.length;
  if (!needsNetwork) return result;

  const res = await client.docBatch(auth, remoteId, member, {
    puts: plan.puts,
    gets: [...plan.gets, ...plan.conflictGets],
    deletes: plan.deletesRemote,
  });

  const writeConflict = (p: string, content: string, hash: string) => {
    writeDoc(docsDir, conflictPathFor(p), content);
    setState(p, CONFLICT_MARK + hash);
    result.conflicts.push(p);
  };

  for (const r of res.puts) {
    if (r.ok && r.hash) {
      setState(r.path, r.hash);
      result.pushed++;
    } else if (r.conflict && r.content !== undefined && r.hash) {
      writeConflict(r.path, r.content, r.hash);
    }
  }
  const conflictSet = new Set(plan.conflictGets);
  for (const r of res.gets) {
    if (!r.ok || r.content === undefined || !r.hash) continue;
    if (conflictSet.has(r.path)) {
      writeConflict(r.path, r.content, r.hash);
    } else {
      writeDoc(docsDir, r.path, r.content);
      setState(r.path, r.hash);
      result.pulled++;
    }
  }
  for (const r of res.deletes) {
    if (r.ok) setState(r.path, null);
  }
  return result;
}
