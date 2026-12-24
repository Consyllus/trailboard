// 项目模块类型

/** 个人分区：每个人自己的看板视图，不随共享同步 */
export type ProjectZone = 'active' | 'parked' | 'archived';

export const ZONE_ORDER: ProjectZone[] = ['active', 'parked', 'archived'];

export const ZONE_LABELS: Record<ProjectZone, string> = {
  active: '正在跟进',
  parked: '搁置中',
  archived: '归档区',
};

export type ProjectRole = 'owner' | 'collaborator';

export interface TimelineEntry {
  id: string;
  at: string;
  /** 成员昵称（谁的 Agent / 谁写的） */
  author: string;
  text: string;
  /** 关联文档（相对文档目录，posix 分隔符） */
  docs?: string[];
  source: 'agent' | 'manual';
  conversationId?: string;
  /** 共享项目：尚未推送到协作后端 */
  pending?: boolean;
}

export interface ProjectDoc {
  path: string;
  name: string;
  title?: string;
  group?: string;
  mtime: string;
  size: number;
  absPath: string;
  uri: string;
  conflict?: boolean;
}

export interface ShareMember {
  name: string;
  role: ProjectRole;
  joinedAt?: string;
  lastSeenAt?: string;
  /** 该成员绑定到此项目且正在运行的对话数 */
  running?: number;
  runningAt?: string;
}

export interface ProjectShare {
  remoteId: string;
  url: string;
  token: string;
  role: ProjectRole;
  ownerName?: string;
  members?: ShareMember[];
  /** 文档路径 → 上次同步时的内容指纹（或 conflict:<远端指纹>） */
  docState?: Record<string, string>;
  lastSyncAt?: string;
  syncError?: string;
  /** 所有者已删除 / 停止共享 */
  revoked?: boolean;
}

export type TrackedConversationStatus = 'running' | 'idle';

export interface ConversationMeta {
  /** 绑定或最近一次拉取到的对话标题 */
  title?: string;
  /** 绑定时间 */
  boundAt?: string;
}

export interface TrackedConversation {
  id: string;
  title: string;
  status: TrackedConversationStatus;
  updateTime?: string;
  /** 是否与本机 ConversationService 实时连通 */
  live: boolean;
}

export interface ProjectItem {
  id: string;
  title: string;
  zone: ProjectZone;
  /** 个人看板中是否收起该卡片（仅显示标题栏，不同步给协作者） */
  collapsed?: boolean;
  docsDir: string;
  rootDir?: string;
  /** 远程仓库链接（如 https://github.com/owner/repo） */
  repoUrl?: string;
  mainDoc?: string;
  conversationIds: string[];
  /** 本地对话跟踪元数据（标题缓存、已读水位线），不随共享同步 */
  conversationMeta?: Record<string, ConversationMeta>;
  timeline: TimelineEntry[];
  share?: ProjectShare;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface ProjectView extends ProjectItem {
  docs: ProjectDoc[];
  docsError?: string;
  mainDocInfo?: ProjectDoc;
  /** 本机绑定且正在运行的对话数 */
  runningLocal: number;
  /** 绑定到该项目的本机对话实时状态（进行中 / 未读 / 无状态） */
  trackedConversations: TrackedConversation[];
}

export const DEFAULT_MAIN_DOC = '项目介绍.md';
export const TIMELINE_MAX_CHARS = 50;
export const TRASH_RETENTION_DAYS = 30;
export const INVITE_PREFIX = 'FQP1:';
