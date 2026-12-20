# Trailboard

> Lightweight Agent-driven, human-browsable project trail board for **Google Antigravity** — recall where every side project or collaboration left off in seconds, without turning your board into a noisy commit log.
>
> 面向 Google Antigravity 侧边栏的**轻量 Agent 驱动、人类浏览的项目路标板**——帮你在多项目并行时一眼记住推进到哪、一键跳回对话上下文，并支持按项目邀请朋友协作（模块化架构详见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)）。

## Features / 核心能力

1. **Personal Zones & Sticky Sidebar / 个人分区与双向吸附侧边栏**
   - Monochrome single-column sidebar following host light/dark theme, with 3 personal zones (**正在跟进** / **搁置中** / **归档区**, all expanded by default with top/bottom sticky docking) plus a 30-day **垃圾箱** (never deletes `.md` files on disk). No artificial progress bars or limits.
   - Each card stays ultra-scannable: project title + right-aligned `项目介绍.md` (opens in Antigravity's native document viewer), bound conversation tracker, and a sparse milestone timeline.
2. **Markdown Docs as Source of Truth / 当前态文档即事实源**
   - Project detail page scans all `.md` files in the project's docs folder (`项目介绍.md`, `spec.md`, `issue_*.md`, etc., auto-grouped by subfolder and `issue_*`) and supports clickable remote repository links (`repoUrl`).
   - New ideas live in your board directory (`~/ProjectBoard/<project>`), and can be relocated into a code repo (`<repo>/docs`) with one click once work starts.
3. **Lightweight Agent-Driven Timeline / 轻量克制的推进路标**
   - Designed for **human recall**, not per-commit noise: Agents do not spam the timeline on every small tweak.
   - Click the **「总结进展」** button in the board toolbar (or ask your Agent) whenever you finish a meaningful phase to summarize where things stand and record a milestone via `log_progress` (auto-tagged `<machine-or-nickname>·<agent>`). Manual editing stays off by default under Settings → Developer Options.
4. **Live Conversation Tracker & Jump (Sidecar) / 宿主对话跟踪与一键跳转**
   - Runs as a native Antigravity Sidecar alongside the MCP server: bind the current left-hand conversation from any card's `...` menu, see live status (**进行中** / **未读** / idle), and click to jump straight back to that conversation.
5. **Per-Project Invite Sharing / 按项目邀请码共享**
   - Powered by a free, self-hosted **Google Apps Script** backend (Google Sheets + Google Drive, see [`apps-script/DEPLOY_GUIDE.md`](./apps-script/DEPLOY_GUIDE.md)).
   - Only the owner deploys once; friends just paste a `FQP1:` invite code to join that single project.
   - Bidirectional `.md` sync with conflict preservation (`.conflict.md` for Agent-assisted merge). Collaborators cannot rename, delete, rotate invite codes, or re-share the project.
6. **Toggleable Experimental Modules / 可开关实验性模块**
   - **对话监控** & **共享额度日历** (both off by default, marked experimental): toggle anytime in Settings; disabling a module hides both its UI tab and MCP tools.

---

## Install / 安装（适合朋友直接安装）

Pre-built bundles are included in `dist/`. Only **Node.js 20+** is required — **no `npm install` needed**.

### Option A: Antigravity CLI (Recommended)
```bash
agy plugin install https://github.com/Consyllus/trailboard
```

### Option B: Manual Install (Windows PowerShell)
```powershell
git clone https://github.com/Consyllus/trailboard.git
cd trailboard
.\scripts\install-plugin.ps1
```

### Option B: Manual Install (macOS / Linux)
```bash
git clone https://github.com/Consyllus/trailboard.git
cd trailboard
bash ./scripts/install-plugin.sh
```

After installation, open **Trailboard** from the Antigravity side pane (`+`) or say `打开 Trailboard 项目看板` in chat.

> **Joining a friend's project?** You do **not** need to set up Google Apps Script. Just open Trailboard → click **加入** → paste the `FQP1:` invite code your friend sent you.

---

## Sharing Backend Setup / 配置共享后端

Only the project owner needs to deploy [`apps-script/Code.gs`](./apps-script/Code.gs) once. Step-by-step instructions are in [`apps-script/DEPLOY_GUIDE.md`](./apps-script/DEPLOY_GUIDE.md) (also accessible directly inside Trailboard's Settings tab).

## Standalone MCP Server / 作为独立 MCP Server 使用

`dist/server.mjs` is a standard stdio MCP server and can be added to other MCP clients (Claude Desktop, Cursor, etc.):

```json
{
  "command": "node",
  "args": ["/path/to/dist/server.mjs", "--data-dir=/path/to/data"]
}
```

## Development / 开发构建

```bash
npm install
npm run typecheck
npm run build
.\scripts\install-plugin.ps1
```

## License / 开源协议与商业双授权

Copyright © 2026 [Consyllus](https://consyllus.com) & FalsenJing.

Trailboard is dual-licensed:

- **Open Source License ([GNU AGPL v3.0](./LICENSE))**: Free to use, modify, and redistribute under the terms of the GNU Affero General Public License v3.0. If you modify Trailboard and provide it to others (including over a network / as a hosted service), you must release your complete corresponding source code under AGPL-3.0.
- **Commercial License / 商业授权**: If you wish to embed Trailboard in a closed-source commercial product, redistribute proprietary modifications, or deploy commercially without AGPL-3.0 copyleft obligations, please contact [Consyllus](https://consyllus.com) for a commercial license.
