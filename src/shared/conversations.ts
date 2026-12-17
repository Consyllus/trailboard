// 对话监控模块类型

export type ConversationRunState =
  | 'RUN_STATE_RUNNING'
  | 'RUN_STATE_IDLE'
  | 'RUN_STATE_CANCELLING'
  | 'RUN_STATE_UNSPECIFIED';

export interface BoundProjectRef {
  projectId: string;
  projectTitle: string;
}

export interface LiveConversation {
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
  boundProjects: BoundProjectRef[];
}

export interface ConversationsSlice {
  connected: boolean;
  error?: string;
  items: LiveConversation[];
  runningCount: number;
  totalCount: number;
}
