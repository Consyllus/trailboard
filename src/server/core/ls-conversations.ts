import type { ConversationRunState } from '../../shared/conversations.js';

/**
 * 本机 Antigravity ConversationService 共享客户端。
 * 供 Sidecar 面板、项目对话跟踪区与可选的对话监控模块复用。
 */

export interface RawConversation {
  id: string;
  title: string;
  summary: string;
  runState: ConversationRunState;
  updateTime: string;
  createTime?: string;
  tags: string[];
  pinned: boolean;
  starred: boolean;
  archived: boolean;
}

const LIST_CACHE_MS = 2500;
let listCache: { at: number; includeArchived: boolean; items: RawConversation[] } | undefined;

function lsConfig(): { baseUrl: string; csrf: string } | null {
  const address = (process.env.ANTIGRAVITY_LS_ADDRESS || '').trim();
  const csrf = (process.env.ANTIGRAVITY_CSRF_TOKEN || '').trim();
  if (!address || !csrf) return null;
  const baseUrl = /^https?:\/\//i.test(address) ? address.replace(/\/+$/, '') : `http://${address}`;
  return { baseUrl, csrf };
}

export function isLsAvailable(): boolean {
  return Boolean(lsConfig());
}

async function callLs(method: string, body: unknown, timeoutMs = 3000): Promise<any> {
  const ls = lsConfig();
  if (!ls) {
    throw new Error('未检测到本机 Antigravity ConversationService（ANTIGRAVITY_LS_ADDRESS / ANTIGRAVITY_CSRF_TOKEN）');
  }
  const res = await fetch(`${ls.baseUrl}/product.v1.ConversationService/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Connect-Protocol-Version': '1',
      'x-antigravity-csrf-token': ls.csrf,
      'x-codeium-csrf-token': ls.csrf,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`ConversationService ${method} 返回 HTTP ${res.status}`);
  return res.json();
}

function normalizeRunState(raw: unknown): ConversationRunState {
  return raw === 'RUN_STATE_RUNNING' || raw === 'RUN_STATE_IDLE' || raw === 'RUN_STATE_CANCELLING'
    ? raw
    : 'RUN_STATE_UNSPECIFIED';
}

function cleanLabel(raw: unknown): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseConversation(c: any): RawConversation {
  const id = String(c?.id || '');
  const ann = c?.annotations || {};
  const meta = c?.metadata || {};
  const state = c?.state || {};
  const title = cleanLabel(ann.title);
  const summary = cleanLabel(state.summary);
  return {
    id,
    title: title || summary.slice(0, 48) || `对话 ${id.slice(0, 8)}`,
    summary,
    runState: normalizeRunState(state.runState),
    updateTime: String(state.updateTime || meta.createTime || ''),
    createTime: meta.createTime ? String(meta.createTime) : undefined,
    tags: Array.from(new Set([...(meta.tags || []), ...(ann.tags || [])].map(String))),
    pinned: Boolean(ann.pinned),
    starred: Boolean(ann.starred),
    archived: Boolean(ann.archived),
  };
}

export function invalidateConversationsCache(): void {
  listCache = undefined;
}

export async function fetchConversations(includeArchived = false): Promise<RawConversation[]> {
  if (listCache && listCache.includeArchived === includeArchived && Date.now() - listCache.at < LIST_CACHE_MS) {
    return listCache.items;
  }
  const data = (await callLs('ListConversations', { pageSize: 100, includeArchived })) as { conversations?: any[] };
  const list = Array.isArray(data.conversations) ? data.conversations.map(parseConversation).filter((c) => c.id) : [];
  listCache = { at: Date.now(), includeArchived, items: list };
  return list;
}

export async function getConversationById(conversationId: string): Promise<RawConversation | null> {
  const cid = conversationId.trim();
  if (!cid || !isLsAvailable()) return null;
  try {
    const data = await callLs('GetConversation', { conversationId: cid }, 2500);
    const conv = data?.conversation || data;
    if (!conv?.id) return null;
    return parseConversation(conv);
  } catch {
    return null;
  }
}

/** 批量解析一组对话 ID 的实时状态（先走列表缓存，缺失的再按 ID 补查，失败不抛错） */
export async function fetchConversationsMap(ids: string[]): Promise<Map<string, RawConversation>> {
  const map = new Map<string, RawConversation>();
  const unique = Array.from(new Set(ids.map((s) => s.trim()).filter(Boolean)));
  if (!unique.length || !isLsAvailable()) return map;
  try {
    const listed = await fetchConversations(false);
    for (const item of listed) map.set(item.id, item);
  } catch {
    // 列表失败时仍可按单条兜底
  }
  const missing = unique.filter((id) => !map.has(id)).slice(0, 12);
  if (missing.length) {
    const fetched = await Promise.all(missing.map((id) => getConversationById(id)));
    for (const item of fetched) {
      if (item) map.set(item.id, item);
    }
  }
  return map;
}

/** 解析当前宿主对话信息（优先用显式传入 ID，其次环境变量，最后最近活跃对话） */
export async function resolveHostConversationInfo(
  explicitId?: string
): Promise<{ ok: boolean; conversationId: string; title: string; updateTime?: string }> {
  let cid = (explicitId || '').trim() || (process.env.ANTIGRAVITY_CONVERSATION_ID || '').trim();
  let conv: RawConversation | null = null;
  if (cid) {
    conv = await getConversationById(cid);
  } else if (isLsAvailable()) {
    try {
      const list = await fetchConversations(false);
      if (list.length) {
        conv = list[0];
        cid = conv.id;
      }
    } catch {
      // ignore
    }
  }
  if (!cid) return { ok: false, conversationId: '', title: '' };
  return {
    ok: true,
    conversationId: cid,
    title: conv?.title || `对话 ${cid.slice(0, 8)}`,
    updateTime: conv?.updateTime,
  };
}

export async function updateConversationAnnotations(
  conversationId: string,
  annotations: { title?: string; pinned?: boolean; starred?: boolean; archived?: boolean }
): Promise<void> {
  await callLs('UpdateConversation', { conversationId, annotations });
  invalidateConversationsCache();
}
