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

export interface ProjectItem {
  id: string;
  title: string;
  zone: ProjectZone;
  docsDir: string;
  rootDir?: string;
  /** 远程仓库链接（如 https://github.com/owner/repo） */
  repoUrl?: string;
  mainDoc?: string;
  conversationIds: string[];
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
  /** 本机绑定且正在运行的对话数（对话模块关闭时为 0） */
  runningLocal: number;
}

export const DEFAULT_MAIN_DOC = '项目介绍.md';
export const TRASH_RETENTION_DAYS = 30;
export const INVITE_PREFIX = 'FQP1:';
