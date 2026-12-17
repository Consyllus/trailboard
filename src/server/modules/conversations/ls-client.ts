import type { ConversationRunState } from '../../../shared/conversations.js';

/** 本机 Antigravity ConversationService 的最小客户端 */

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

function lsConfig(): { address: string; csrf: string } | null {
  const address = (process.env.ANTIGRAVITY_LS_ADDRESS || '').trim();
  const csrf = (process.env.ANTIGRAVITY_CSRF_TOKEN || '').trim();
  return address && csrf ? { address, csrf } : null;
}

async function call(method: string, body: unknown): Promise<any> {
  const ls = lsConfig();
  if (!ls) {
    throw new Error('未检测到本机 Antigravity ConversationService（ANTIGRAVITY_LS_ADDRESS / ANTIGRAVITY_CSRF_TOKEN）');
  }
  const res = await fetch(`http://${ls.address}/product.v1.ConversationService/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Connect-Protocol-Version': '1',
      'x-antigravity-csrf-token': ls.csrf,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`ConversationService ${method} 返回 HTTP ${res.status}`);
  return res.json();
}

function normalizeRunState(raw: unknown): ConversationRunState {
  return raw === 'RUN_STATE_RUNNING' || raw === 'RUN_STATE_IDLE' || raw === 'RUN_STATE_CANCELLING'
    ? raw
    : 'RUN_STATE_UNSPECIFIED';
}

export async function fetchConversations(includeArchived: boolean): Promise<RawConversation[]> {
  const data = (await call('ListConversations', { pageSize: 100, includeArchived })) as { conversations?: any[] };
  const list = Array.isArray(data.conversations) ? data.conversations : [];
  return list.map((c) => {
    const id = String(c.id || '');
    const ann = c.annotations || {};
    const meta = c.metadata || {};
    const state = c.state || {};
    const title = String(ann.title || '').trim();
    const summary = String(state.summary || '').trim();
    return {
      id,
      title: title || summary.slice(0, 60) || `对话 ${id.slice(0, 8)}`,
      summary,
      runState: normalizeRunState(state.runState),
      updateTime: String(state.updateTime || meta.createTime || ''),
      createTime: meta.createTime ? String(meta.createTime) : undefined,
      tags: Array.from(new Set([...(meta.tags || []), ...(ann.tags || [])].map(String))),
      pinned: Boolean(ann.pinned),
      starred: Boolean(ann.starred),
      archived: Boolean(ann.archived),
    };
  });
}

export async function updateAnnotations(
  conversationId: string,
  annotations: { title?: string; pinned?: boolean; starred?: boolean; archived?: boolean }
): Promise<void> {
  await call('UpdateConversation', { conversationId, annotations });
}
