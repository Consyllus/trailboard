import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { App } from '@modelcontextprotocol/ext-apps';
import type { DashboardSnapshot } from '../shared/snapshot.js';
import { DashboardProvider, type DashboardContextValue, type Route } from './core/context.js';
import {
  applyHostContext,
  createHostApp,
  getHostConversationId,
  isSidecarMode,
  makeToolCaller,
  observeSidecarTheme,
  openConversationInHost,
  openExternalLink,
  openFileInHost,
  resolveHostConversation,
  sendMessageToHost,
  syncSidecarTheme,
} from './core/host-bridge.js';
import { UpdateModal } from './core/UpdateModal.js';
import { ProjectDetail } from './modules/projects/ProjectDetail.js';
import { moduleIdForView, UI_MODULES } from './modules/registry.js';

type RefreshOpts = Parameters<DashboardContextValue['refresh']>[0];
const SLICE_KEYS = ['projects', 'conversations', 'calendar'] as const;

function routeFromSnapshot(s: DashboardSnapshot): Route | null {
  if (s.view === 'project' && s.focusProjectId) return { name: 'project', projectId: s.focusProjectId };
  if (s.view && s.view !== 'board') return { name: 'module', moduleId: moduleIdForView(s.view) };
  if (s.view === 'board') return { name: 'board' };
  return null;
}

export const DashboardApp: React.FC = () => {
  const appRef = useRef<App | null>(null);
  const [connected, setConnected] = useState(false);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [route, setRoute] = useState<Route>({ name: 'board' });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [hostConversationId, setHostConversationId] = useState(() => getHostConversationId());
  const toastTimer = useRef<number | null>(null);
  const rangeRef = useRef<{ rangeStart?: string; rangeEnd?: string }>({});

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const call: DashboardContextValue['callTool'] = useCallback(
    (name, args) => makeToolCaller(appRef.current)(name, args),
    []
  );

  const refresh = useCallback(
    async (opts: RefreshOpts = {}) => {
      if (opts.rangeStart) rangeRef.current = { rangeStart: opts.rangeStart, rangeEnd: opts.rangeEnd };
      const data = await makeToolCaller(appRef.current)<DashboardSnapshot>('app_get_snapshot', {
        ...rangeRef.current,
        ...(opts.only ? { only: opts.only } : {}),
        refreshRemote: Boolean(opts.remote),
      });
      if (!data) return;
      setSnapshot((prev) => {
        if (!prev || !opts.only) return data;
        const next: DashboardSnapshot = { ...prev, settings: data.settings, generatedAt: data.generatedAt };
        for (const key of SLICE_KEYS) {
          if (opts.only.includes(key)) (next as any)[key] = (data as any)[key];
        }
        return next;
      });
    },
    []
  );

  const openDoc = useCallback(
    async (uri: string, absPath: string) => {
      if (await openFileInHost(appRef.current, uri)) return;
      try {
        await navigator.clipboard.writeText(absPath);
        toast('宿主无法直接打开该文件，路径已复制');
      } catch {
        toast(`宿主无法直接打开：${absPath}`);
      }
    },
    [toast]
  );

  const openExternal = useCallback(
    async (url: string) => {
      if (await openExternalLink(appRef.current, url)) return;
      try {
        await navigator.clipboard.writeText(url);
        toast('链接已复制到剪贴板');
      } catch {
        toast(url);
      }
    },
    [toast]
  );

  const openConversation = useCallback(
    async (conversationId: string, projectId?: string, readAt?: string) => {
      const jumped = await openConversationInHost(conversationId);
      if (projectId) {
        void makeToolCaller(appRef.current)('app_mark_conversation_read', {
          projectId,
          conversationId,
          ...(readAt ? { readAt } : {}),
        })
          .then(() => refresh({ only: ['projects'] }))
          .catch(() => undefined);
      }
      if (jumped) return;
      const link = `conversation://${conversationId}`;
      try {
        await navigator.clipboard.writeText(link);
        toast('当前入口不支持直接切换对话，已复制对话链接');
      } catch {
        toast(`对话链接：${link}`);
      }
    },
    [refresh, toast]
  );

  const sendHostMessage = useCallback(
    async (text: string, successToast = '已发送给左侧对话') => {
      const sent = await sendMessageToHost(appRef.current, text);
      if (sent) {
        toast(successToast);
        return true;
      }
      try {
        await navigator.clipboard.writeText(text);
        toast('当前视图无法直发左侧对话，已复制总结指令');
      } catch {
        toast('当前视图不支持直发左侧对话');
      }
      return false;
    },
    [toast]
  );

  // 连接宿主：Sidecar 模式直连本地 HTTP API；MCP App 模式走 ext-apps 握手
  useEffect(() => {
    let disposed = false;
    if (isSidecarMode()) {
      syncSidecarTheme();
      setConnected(true);
      setHostConversationId(getHostConversationId());
      void refresh({ remote: true }).catch(() => undefined);
      const syncHost = () => {
        if (disposed) return;
        syncSidecarTheme();
        setHostConversationId(getHostConversationId());
      };
      const stopThemeObs = observeSidecarTheme(() => {
        if (!disposed) syncSidecarTheme();
      });
      window.addEventListener('focus', syncHost);
      document.addEventListener('visibilitychange', syncHost);
      return () => {
        disposed = true;
        stopThemeObs();
        window.removeEventListener('focus', syncHost);
        document.removeEventListener('visibilitychange', syncHost);
      };
    }

    const app = createHostApp();
    appRef.current = app;
    app.ontoolresult = (result) => {
      const sc = result?.structuredContent as DashboardSnapshot | undefined;
      if (disposed || !sc?.projects || !sc.settings) return;
      setSnapshot(sc);
      const r = routeFromSnapshot(sc);
      if (r) setRoute(r);
    };
    app.onhostcontextchanged = (ctx) => applyHostContext(ctx as any);
    app
      .connect()
      .then(() => {
        if (disposed) return;
        setConnected(true);
        applyHostContext(app.getHostContext() as any);
        setTimeout(() => {
          if (!disposed) setSnapshot((cur) => (cur ? cur : (void refresh({ remote: true }), cur)));
        }, 350);
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, [refresh]);

  // 后台轮询：本地数据每个周期刷新，远端（协作后端 / 日历）每 4 个周期
  const interval = Math.max(5, snapshot?.settings.autoRefreshSeconds || 15);
  useEffect(() => {
    if (!connected) return;
    let tick = 0;
    const timer = window.setInterval(() => {
      tick += 1;
      if (isSidecarMode()) setHostConversationId(getHostConversationId());
      void refresh({ remote: tick % 4 === 0 }).catch(() => undefined);
    }, interval * 1000);
    return () => window.clearInterval(timer);
  }, [connected, interval, refresh]);

  if (!snapshot) {
    return <div className="loading mono muted">正在加载 Trailboard…</div>;
  }

  const modules = UI_MODULES.filter((m) => m.isEnabled(snapshot));
  const activeId = route.name === 'module' ? route.moduleId : 'board';
  const active = modules.find((m) => m.id === activeId) || modules[0];

  const ctx: DashboardContextValue = {
    snapshot,
    callTool: call,
    refresh,
    patchSnapshot: (fn) => setSnapshot((s) => (s ? fn(s) : s)),
    toast,
    openDoc,
    openExternal,
    openConversation,
    sendHostMessage,
    hostConversationId,
    resolveHostConversation,
    route,
    navigate: setRoute,
  };

  return (
    <DashboardProvider value={ctx}>
      <div className="shell">
        <header className="topbar">
          <nav className="nav-tabs" aria-label="主导航">
            {modules.map((m) => (
              <button
                key={m.id}
                className={`nav-tab ${m.id === active.id ? 'active' : ''}`}
                onClick={() => setRoute(m.id === 'board' ? { name: 'board' } : { name: 'module', moduleId: m.id })}
              >
                {m.label}
                {m.badge?.(snapshot) && <span className="nav-badge">{m.badge(snapshot)}</span>}
              </button>
            ))}
          </nav>
          <div className="topbar-actions">
            {snapshot.update?.hasUpdate && snapshot.update.latestVersion && (
              <button
                className="update-pill mono"
                title="查看更新日志并一键更新"
                onClick={() => setUpdateOpen(true)}
              >
                ↑ v{snapshot.update.latestVersion}
              </button>
            )}
            <button
              className="link-btn muted small"
              disabled={syncing}
              title="立即同步共享项目和日历"
              onClick={async () => {
                setSyncing(true);
                await refresh({ remote: true });
                setSyncing(false);
              }}
            >
              {syncing ? '同步中…' : '↻ 同步'}
            </button>
          </div>
        </header>
        <main className="main">
          {route.name === 'project' ? <ProjectDetail projectId={route.projectId} /> : <active.View />}
        </main>
        {updateOpen && snapshot.update && (
          <UpdateModal info={snapshot.update} onClose={() => setUpdateOpen(false)} />
        )}
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </div>
    </DashboardProvider>
  );
};
