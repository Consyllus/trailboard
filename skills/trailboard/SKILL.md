---
name: trailboard
description: >-
  Open and operate Trailboard (项目协作看板): an Agent-driven, shareable project
  tracker for Google Antigravity organized by personal zones (正在跟进 / 搁置中 /
  归档区), backed by project Markdown documents and an Agent-maintained timeline,
  with per-project invite-code sharing (Google Sheets + Drive via Apps Script)
  and toggleable Conversations & Shared Quota Calendar modules. Use whenever the
  user asks to open Trailboard / the project board, check where a project left
  off, register/move/share/join a project, log progress to the timeline, sync
  shared project docs, monitor conversations, or manage shared quota calendar
  bookings (when the calendar module is enabled).
---

# Trailboard · 项目协作看板（Agent 驱动）

本插件是一个**由 Agent 驱动的可共享项目跟踪看板**，解决“想法多、隔了很久想不起项目做到哪了”以及“和朋友协作推进项目”两个问题。

- **个人分区**：`active`（正在跟进，含新想法）、`parked`（搁置中）、`archived`（归档区，达到当前阶段需求后归档）；删除先进垃圾箱（30 天后自动清除，磁盘上的 `.md` 文档保留）。分区是**各自的**，不影响协作者。
- **项目文档即事实源**：不再维护结构化任务列表；产品理念（`项目介绍.md`）、规格（`spec.md`）、路线图、问题（`issue_*.md`）全部是项目文档目录里的 `.md` 文件。看板点文档直接复用 Antigravity 文档浏览器打开。
- **时间线由 Agent 维护**：默认关闭人工编辑，只记录关键进展与关联文档，让人过很久回头也能一眼看懂推进到哪了。
- **按项目共享**：通过 Google Apps Script（Sheets + Drive）同步时间线、成员与 `.md` 文档；每个项目独立邀请码（`FQP1:...`），朋友只能看到被分享的这一个项目。
- **可开关模块**：`对话监控`（默认开）与 `共享额度日历`（默认关）可在设置页随时启停，关闭时对应工具自动隐藏。

## Agent 工作约定（重要）

1. **开始工作 / 接上进度**：
   - 先用 `find_project(path="<当前工作区路径>")` 查找对应项目；
   - 找到后调用 `get_project_context(projectId=...)` 一次拿到文档清单和最近时间线，再按需读取相关 `.md`（如 `项目介绍.md`、`spec.md`、`issue_*.md`）。
   - 如果文档列表里出现 `*.conflict.md`，说明多人同时改了同一份文档——帮用户合并回原文件后删除 `.conflict.md`，再调用 `sync_projects`。
2. **完成一段有意义的工作后**：
   - 先更新项目文档目录中的相关 `.md`（例如修改 `spec.md`、新建或更新 `issue_xxx.md`、完善 `项目介绍.md`）；
   - 再调用 `log_progress` 追加一条简洁的一句话进展，并用 `docs` 参数关联本次修改的文档相对路径（例如 `docs: ["issue_登录失败.md"]`）。
   - 时间线只记**里程碑或有意义的进展**，不要把琐碎的中间调试步骤都写进去。
3. **记录新想法 vs 正式开工**：
   - 新想法：调用 `register_project(title="...", intro="...")`（不传目录，自动建在看板目录下并生成 `项目介绍.md`）。
   - 已有代码仓库 / 正式开工：登记时传 `rootDir`（文档默认 `<rootDir>/docs`），或用 `update_project(projectId=..., docsDir="...", moveDocs=true)` 把想法文档迁入代码仓库。

## 常用工具

- **看板**：侧边栏打开 `[Trailboard](sidecar://trailboard/board/)`，或调用 `open_dashboard(view?: "board" | "project" | "conversations" | "calendar" | "settings", projectId?)`
- **项目**：`list_projects`、`find_project`、`get_project_context`、`register_project`、`update_project`、`delete_project`、`restore_project`、`bind_conversation`（绑定后在卡片时间线上方显示进行中 / 未读 / 无状态并支持一键跳转）
- **时间线**：`log_progress`、`edit_timeline`
- **共享**：`share_project(action: "share" | "rotate" | "unshare")`、`join_project(inviteCode)`、`leave_project`、`sync_projects`
- **对话模块（开启时可用）**：`list_conversations`
- **日历模块（开启时可用）**：`list_calendar_bookings`、`create_calendar_booking`、`update_calendar_booking`、`delete_calendar_booking`

## 权限边界

协作者只能查看/编辑文档、通过 Agent 记时间线、调整自己看板里的分区；**不能**改项目标题、删除项目、重置邀请码或转分享他人的项目。
