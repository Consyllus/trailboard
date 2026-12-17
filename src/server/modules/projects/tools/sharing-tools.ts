import { z } from 'zod';
import { errorMessage, ok } from '../../../core/result.js';
import { remoteClient } from '../sharing/remote-client.js';
import type { ProjectToolDeps } from './deps.js';

export function registerSharingTools({ tools, service, sharing, view }: ProjectToolDeps): void {
  tools.register({
    name: 'share_project',
    title: '分享项目',
    description:
      '所有者分享项目：action=share 首次发布并返回邀请码（已共享则直接返回邀请码）；rotate 重置邀请码使旧码失效；unshare 停止共享（协作者将无法再访问）。朋友只能看到被分享的这一个项目。',
    input: {
      projectId: z.string().min(1),
      action: z.enum(['share', 'rotate', 'unshare']).optional(),
    },
    handler: async ({ projectId, action }) => {
      if (action === 'unshare') {
        const p = await sharing.unshare(projectId);
        return ok(`已停止共享「${p.title}」，项目保留在本地`, { ok: true });
      }
      const res = action === 'rotate' ? await sharing.rotate(projectId) : await sharing.share(projectId);
      return ok(
        `${action === 'rotate' ? '已重置邀请码' : '已共享'}「${res.project.title}」。把下面的邀请码发给朋友，他在看板点「加入」粘贴即可：\n${res.invite}`,
        { ok: true, invite: res.invite, project: await view(res.project) }
      );
    },
  });

  tools.register({
    name: 'join_project',
    title: '加入共享项目',
    description: '粘贴朋友发来的邀请码（FQP1: 开头）加入共享项目；项目文档会下载到本地看板目录。',
    input: { inviteCode: z.string().min(8) },
    handler: async ({ inviteCode }) => {
      const p = await sharing.join(inviteCode);
      const v = await view(p);
      return ok(`已加入「${p.title}」（所有者：${p.share?.ownerName || '未知'}），文档 ${v.docs.length} 个，位于 ${p.docsDir}`, {
        ok: true,
        project: v,
      });
    },
  });

  tools.register({
    name: 'leave_project',
    title: '退出共享项目',
    description: '协作者退出共享项目并从看板移除（本地文档副本保留）。',
    input: { projectId: z.string().min(1) },
    handler: async ({ projectId }) => {
      const p = service.require(projectId);
      await service.purge(projectId);
      return ok(`已退出「${p.title}」`, { ok: true });
    },
  });

  tools.register({
    name: 'sync_projects',
    title: '同步共享项目',
    description: '立即与协作后端同步所有共享项目的时间线、成员和 md 文档，并报告冲突文件。',
    input: {},
    handler: async () => {
      const r = await sharing.syncAll({ force: true });
      const lines = [`已同步 ${r.synced} 个共享项目。`];
      for (const e of r.errors) lines.push(`- ✗ ${e.title}：${e.error}`);
      for (const c of r.conflicts) {
        lines.push(`- ⚠ ${c.title} 有冲突：${c.paths.join(', ')}（已生成 .conflict.md，请合并到原文件后删除冲突副本）`);
      }
      return ok(lines.join('\n'), { ok: true, report: r });
    },
  });

  tools.register({
    name: 'app_test_backend',
    title: '测试协作后端',
    description: '界面测试 Apps Script 协作后端连通性与主密钥',
    appOnly: true,
    input: { url: z.string().min(1), secret: z.string().min(1) },
    handler: async ({ url, secret }) => {
      try {
        const r = await remoteClient.ping(url.trim(), secret.trim());
        return ok('ok', { ok: true, ...r });
      } catch (err) {
        return ok('failed', { ok: false, error: errorMessage(err) });
      }
    },
  });
}
