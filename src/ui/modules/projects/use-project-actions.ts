import { useCallback } from 'react';
import type { ProjectView, ProjectZone } from '../../../shared/projects.js';
import { useDashboard } from '../../core/context.js';

/** 项目相关的界面操作：调用工具 → 刷新项目切片 → 提示 */
export function useProjectActions() {
  const { callTool, refresh, patchSnapshot, toast, resolveHostConversation } = useDashboard();

  const run = useCallback(
    async (tool: string, args: Record<string, unknown>, success?: string): Promise<any | null> => {
      try {
        const res = await callTool<any>(tool, args);
        if (res && res.ok === false) {
          toast(res.error || '操作失败');
          return null;
        }
        if (success) toast(success);
        await refresh({ only: ['projects'] });
        return res;
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [callTool, refresh, toast]
  );

  const toggleCurrentConversation = useCallback(
    async (p: ProjectView) => {
      const info = await resolveHostConversation();
      if (!info.ok || !info.conversationId) {
        toast('未检测到左侧当前对话，请在右侧栏 Trailboard 面板内重试');
        return null;
      }
      const alreadyBound = p.conversationIds.includes(info.conversationId);
      return run(
        'bind_conversation',
        {
          projectId: p.id,
          conversationId: info.conversationId,
          action: alreadyBound ? 'unbind' : 'bind',
          ...(info.title ? { title: info.title } : {}),
        },
        alreadyBound ? '已解绑当前对话' : '已绑定当前对话'
      );
    },
    [resolveHostConversation, run, toast]
  );

  const reorder = useCallback(
    async (p: ProjectView, targetZone: ProjectZone, targetIndex: number) => {
      // 乐观更新本地快照，避免松手瞬间卡片回弹闪烁
      patchSnapshot((snap) => {
        const list = snap.projects.items.slice();
        const curIdx = list.findIndex((x) => x.id === p.id);
        if (curIdx === -1) return snap;
        const [moved] = list.splice(curIdx, 1);
        const updated: ProjectView = { ...moved, zone: targetZone };
        const zonePositions: number[] = [];
        list.forEach((item, i) => {
          if (item.zone === targetZone) zonePositions.push(i);
        });
        const clamped = Math.max(0, Math.min(targetIndex, zonePositions.length));
        if (zonePositions.length === 0) list.push(updated);
        else if (clamped >= zonePositions.length) list.splice(zonePositions[zonePositions.length - 1] + 1, 0, updated);
        else list.splice(zonePositions[clamped], 0, updated);
        return { ...snap, projects: { ...snap.projects, items: list } };
      });
      return run('app_reorder_project', { projectId: p.id, zone: targetZone, index: targetIndex });
    },
    [patchSnapshot, run]
  );

  const toggleCollapsed = useCallback(
    async (p: ProjectView) => {
      const next = !p.collapsed;
      patchSnapshot((snap) => ({
        ...snap,
        projects: {
          ...snap.projects,
          items: snap.projects.items.map((item) => (item.id === p.id ? { ...item, collapsed: next || undefined } : item)),
        },
      }));
      return run('update_project', { projectId: p.id, collapsed: next });
    },
    [patchSnapshot, run]
  );

  return {
    create: (args: { title: string; intro?: string; rootDir?: string; docsDir?: string; repoUrl?: string }) =>
      run('register_project', args, '已创建项目'),
    rename: (p: ProjectView, title: string) => run('update_project', { projectId: p.id, title }, '已改名'),
    move: (p: ProjectView, zone: ProjectZone) => run('update_project', { projectId: p.id, zone }),
    toggleCollapsed,
    reorder,
    relocate: (p: ProjectView, args: { docsDir?: string; moveDocs?: boolean; repoUrl?: string }) =>
      run('update_project', { projectId: p.id, ...args }, '已保存项目路径与仓库'),
    trash: (p: ProjectView) => run('delete_project', { projectId: p.id }, `已把「${p.title}」移到垃圾箱`),
    restore: (p: ProjectView) => run('restore_project', { projectId: p.id }, '已恢复'),
    purge: (p: ProjectView) => run('delete_project', { projectId: p.id, permanent: true }, '已彻底删除'),
    share: (p: ProjectView, action: 'share' | 'rotate' | 'unshare') =>
      run('share_project', { projectId: p.id, action }, action === 'unshare' ? '已停止共享' : undefined),
    join: (inviteCode: string) => run('join_project', { inviteCode }, '已加入项目'),
    addManual: (p: ProjectView, text: string) => run('app_add_timeline', { projectId: p.id, text }),
    toggleCurrentConversation,
    unbindConversation: (p: ProjectView, conversationId: string) =>
      run('bind_conversation', { projectId: p.id, conversationId, action: 'unbind' }, '已解绑对话'),
    sync: () => run('sync_projects', {}, '已同步共享项目'),
  };
}
