---
name: trailboard
description: >-
  Open and operate Trailboard (项目协作看板) in Google Antigravity. Use whenever
  the user asks to open Trailboard / the project board, check where a project
  left off, register/update/move/delete/restore a project, log or edit timeline
  progress, bind a conversation to a project, share/join/sync a shared project,
  or manage optional conversations/calendar tools when enabled.
---

# Trailboard · Agent 操作手册

## 1. 打开看板界面

- 优先在回复中给出侧边栏胶囊链接：`[Trailboard](sidecar://trailboard/board/)`（支持左侧对话读取与一键跳转）。
- 需要切到特定视图或全局视图时，可调用 `open_dashboard(view?: "board" | "project" | "conversations" | "calendar" | "settings", projectId?)`。

## 2. 标准工作流

1. **接上项目进度（开工前）**
   - 调用 `find_project(path="<当前工作区路径>")` 定位项目；
   - 调用 `get_project_context(projectId=...)` 一次拿到文档清单与最近时间线，再按需 `read_file` 阅读相关 `.md`；
   - 若文档列表出现 `*.conflict.md`，先帮用户将冲突内容合并回原文件、删除 `.conflict.md`，再调用 `sync_projects`。
2. **记录阶段性进展（完工后）**
   - 先更新项目文档目录里的 `.md`（如 `项目介绍.md`、`spec.md`、`issue_*.md`）；
   - 再调用 `log_progress` 追加一句话进展，并用 `docs` 传相对文档目录的路径（如 `["spec.md"]`）。
   - **约束**：只记录里程碑或有意义的阶段进展，不要记录琐碎的中间调试步骤。
3. **登记新想法 vs 已有代码仓库**
   - 新想法：`register_project(title="...", intro="...")`（不传目录，自动建在看板目录下并生成 `项目介绍.md`）。
   - 已有仓库 / 正式开工：`register_project(title="...", rootDir="...", repoUrl?)`（文档默认 `<rootDir>/docs`），或用 `update_project(projectId=..., docsDir="...", moveDocs=true, repoUrl?)` 迁移文档。

## 3. 工具速查

- **项目**：`list_projects`、`find_project`、`get_project_context`、`register_project`、`update_project`、`delete_project`、`restore_project`、`bind_conversation`
- **时间线**：`log_progress`、`edit_timeline`
- **共享**：`share_project(action: "share" | "rotate" | "unshare")`、`join_project(inviteCode)`、`leave_project`、`sync_projects`
- **可选模块（仅用户开启后可用）**：`list_conversations`；`list_calendar_bookings`、`create_calendar_booking`、`update_calendar_booking`、`delete_calendar_booking`

## 4. 操作红线

- 协作者不可改项目标题、删除/彻底清除项目、重置邀请码或转分享他人项目。
- 删除项目仅清理看板记录，不会删除磁盘上的 `.md` 文件。

## 5. 按需参考文档（不要常规预读）

仅在遇到以下特定问题时再读取对应文件：

- 用户询问 **Trailboard 的产品设计理念、分区/时间线/对话跟踪规则、共享同步机制或权限细节** → 读取 [references/product.md](references/product.md)
- 用户询问 **Google Apps Script 协作后端部署步骤、连接失败排障或邀请码生成** → 读取插件根目录下的 `apps-script/DEPLOY_GUIDE.md`
