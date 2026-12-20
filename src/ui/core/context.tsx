import React, { createContext, useContext } from 'react';
import type { DashboardSnapshot } from '../../shared/snapshot.js';
import type { ToolCaller } from './host-bridge.js';

export type Route = { name: 'board' } | { name: 'project'; projectId: string } | { name: 'module'; moduleId: string };

export interface DashboardContextValue {
  snapshot: DashboardSnapshot;
  callTool: ToolCaller;
  /** 重新拉取快照；only 可限定模块，remote=true 时同步协作后端 */
  refresh: (opts?: { only?: string[]; remote?: boolean; rangeStart?: string; rangeEnd?: string }) => Promise<void>;
  patchSnapshot: (fn: (s: DashboardSnapshot) => DashboardSnapshot) => void;
  toast: (msg: string) => void;
  openDoc: (uri: string, absPath: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  openConversation: (conversationId: string, projectId?: string, readAt?: string) => Promise<void>;
  sendHostMessage: (text: string, successToast?: string) => Promise<boolean>;
  hostConversationId: string;
  resolveHostConversation: () => Promise<{ ok: boolean; conversationId: string; title: string }>;
  route: Route;
  navigate: (r: Route) => void;
}

export const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error('useDashboard 必须在 DashboardContext 内使用');
  return ctx;
}

export const DashboardProvider = DashboardContext.Provider as React.Provider<DashboardContextValue | null>;
