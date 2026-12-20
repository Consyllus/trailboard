---
name: trailboard
description: >-
  Open and operate Trailboard (项目协作看板) in Google Antigravity. Use whenever
  the user asks to open Trailboard / the project board, check where a project
  left off, summarize and log a milestone to the timeline, register/update/move/
  delete/restore a project, bind a conversation to a project, share/join/sync a
  shared project, or manage optional conversations/calendar tools when enabled.
---

# Trailboard · 工具使用手册

## 1. Trailboard 工具汇总

以下工具均由 Trailboard MCP Server 提供（前缀视宿主命名空间而定，例如 `trailboard_trailboard`）：

| 分类 | 工具名 | 用途 |
| :--- | :--- | :--- |
| 看板界面 | `open_dashboard` | 打开看板（参数：`view?` = `board`/`project`/`conversations`/`calendar`/`settings`，`projectId?`） |
| 项目查询 | `list_projects` | 列出看板上的项目（可按分区过滤或含垃圾箱） |
| 项目查询 | `find_project` | 按工作区或文件绝对路径匹配对应项目 |
| 项目查询 | `get_project_context` | 一次获取项目的文档清单与最近时间线 |
| 项目管理 | `register_project` | 登记新项目（不传目录建在看板目录；传 `rootDir` 指向代码仓库） |
| 项目管理 | `update_project` | 修改标题、个人分区、文档目录（可 `moveDocs` 迁移）、`rootDir`、`repoUrl` |
| 项目管理 | `delete_project` / `restore_project` | 移入垃圾箱（`permanent=true` 彻底删除看板记录）/ 从垃圾箱恢复 |
| 对话绑定 | `bind_conversation` | 绑定或解绑当前对话与项目（`action`: `bind` / `unbind`） |
| 时间线 | `log_progress` | 向项目时间线追加一条进展（可传 `docs` 关联相对路径文档） |
| 时间线 | `edit_timeline` | 修改或删除指定时间线条目 |
| 项目共享 | `share_project` | 生成/重置邀请码或停止共享（`action`: `share` / `rotate` / `unshare`） |
| 项目共享 | `join_project` / `leave_project` | 通过 `FQP1:` 邀请码加入他人项目 / 退出共享项目 |
| 项目共享 | `sync_projects` | 立即与协作后端双向同步时间线、成员与 `.md` 文档 |
| 可选模块 | `list_conversations` | （对话监控开启时）查看本机对话运行状态 |
| 可选模块 | `list/create/update/delete_calendar_booking` | （共享额度日历开启时）管理共享额度预约时段 |

## 2. 打开看板界面

- 在支持侧边栏胶囊的宿主（如 Antigravity）中，优先输出 `[Trailboard](sidecar://trailboard/board/)`。
- 需要直接定位到指定项目或全局视图时，调用 `open_dashboard`。

## 3. 标准操作流

1. **接上项目进度（开工前）**
   - 调用 `find_project(path="<当前工作区路径>")` 定位项目；
   - 调用 `get_project_context(projectId=...)` 获取文档清单与最近时间线，再按需直接读取对应 `.md` 文件了解细节；
   - 若文档清单中存在 `*.conflict.md`，先协助用户将冲突内容合并回原文件并删除 `*.conflict.md`，再调用 `sync_projects`。
2. **记录阶段进展（仅在指令触发时执行）**
   - **触发条件**：常规开发、修小 bug、微调样式时不要主动写时间线；仅在用户明确要求或点击看板「总结进展」按钮时写入。
   - 写入前按需更新项目文档目录中的相关 `.md` 文件（如 `项目介绍.md`、`spec.md`、`issue_*.md`）；
   - 调用 `log_progress` 追加一条简洁记录（`docs` 传相对文档目录的路径），内容写明「完成了哪一阶段 + 当前停驻点/下一步」，不写琐碎改动流水。
3. **登记新想法 vs 已有代码仓库**
   - 新想法：调用 `register_project(title="...", intro="...")`（不传目录，自动创建 `项目介绍.md`）。
   - 已有仓库：调用 `register_project(title="...", rootDir="...", repoUrl?)`，或用 `update_project(projectId=..., docsDir="...", moveDocs=true, repoUrl?)` 迁入仓库。

## 4. 操作红线

- 协作者不可修改项目标题、删除/彻底清除项目、重置邀请码或转分享他人项目。
- `delete_project` 仅移除看板记录，绝不删除磁盘上的 `.md` 文件。

## 5. 按需查阅文档（常规调用勿读）

- 需回答产品理念、分区/时间线/对话跟踪设计、共享冲突机制或权限细节 → 读取 [references/product.md](references/product.md)
- 需协助部署 Google Apps Script 协作后端或排查连接故障 → 读取插件根目录下的 `apps-script/DEPLOY_GUIDE.md`
