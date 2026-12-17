import type { ConversationsSlice, LiveConversation } from '../../../shared/conversations.js';
import { errorMessage } from '../../core/result.js';
import type { ServiceRegistry } from '../../core/services.js';
import { fetchConversations, type RawConversation } from './ls-client.js';

const CACHE_MS = 3000;

const rank = (c: LiveConversation) =>
  c.runState === 'RUN_STATE_RUNNING' ? 0 : c.runState === 'RUN_STATE_CANCELLING' ? 1 : 2;

/** 对话监控服务：带短缓存，供本模块工具和项目模块（运行状态 / presence）复用 */
export class ConversationsService {
  private cache?: { at: number; includeArchived: boolean; raw: RawConversation[] };

  constructor(private readonly services: ServiceRegistry) {}

  private async raw(includeArchived: boolean): Promise<RawConversation[]> {
    if (this.cache && this.cache.includeArchived === includeArchived && Date.now() - this.cache.at < CACHE_MS) {
      return this.cache.raw;
    }
    const raw = await fetchConversations(includeArchived);
    this.cache = { at: Date.now(), includeArchived, raw };
    return raw;
  }

  invalidate(): void {
    this.cache = undefined;
  }

  async list(includeArchived = false): Promise<ConversationsSlice> {
    try {
      const bindings = this.services.get('projects')?.bindingsIndex() ?? new Map();
      const items: LiveConversation[] = (await this.raw(includeArchived)).map((c) => ({
        ...c,
        boundProjects: bindings.get(c.id) || [],
      }));
      items.sort((a, b) => {
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.updateTime).getTime() - new Date(a.updateTime).getTime();
      });
      return {
        connected: true,
        items,
        runningCount: items.filter((i) => i.runState === 'RUN_STATE_RUNNING').length,
        totalCount: items.length,
      };
    } catch (err) {
      return { connected: false, error: errorMessage(err), items: [], runningCount: 0, totalCount: 0 };
    }
  }

  async runningIds(): Promise<Set<string>> {
    const raw = await this.raw(false);
    return new Set(raw.filter((c) => c.runState === 'RUN_STATE_RUNNING').map((c) => c.id));
  }
}
