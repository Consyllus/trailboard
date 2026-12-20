# Trailboard

**English** | [简体中文](./README.zh-CN.md)

> A lightweight, Agent-driven, human-browsable project trail board for **Google Antigravity** — recall where every parallel side project or collaboration left off in seconds, without turning your board into a heavy tracker or noisy commit log.

---

## Why Trailboard

AI makes starting new projects effortless, so developers routinely juggle several ideas and collaborations at once. The real bottleneck is no longer writing code—it is **human working memory** when returning to a project days or weeks later.

Trailboard stays intentionally minimal:

- **Not Jira / Linear**: No progress bars, no WIP limits, and no manual subtask lists to babysit.
- **Not a second Git log**: Agents do not spam the timeline on every small tweak—only meaningful phase milestones and where work stopped.
- **3-second human recall**: Every project card answers three questions at a glance—*What is this?* (`项目介绍.md`), *Where did we leave off in chat?* (live conversation tracker), and *What stage are we at?* (sparse milestone trail).

---

## Key Features

- **Personal Zones, Sticky Docking & Vertical Drag-and-Drop**
  - Monochrome single-column sidebar following Antigravity's native light/dark theme.
  - Three personal zones—**正在跟进 (Active)**, **搁置中 (Parked)**, and **归档区 (Archived)**—expanded by default with bidirectional top/bottom sticky headers so every zone stays reachable on screen.
  - Long-press any blank area on a card to reorder vertically (strict Y-axis lock) or drop directly onto another zone (including bottom-docked headers). Optional *Disable Card Text Selection* toggle in Settings for uninterrupted dragging.
  - 30-day **Trash** for soft deletion—deleting a project never deletes `.md` files on disk.
- **Current-State Markdown Docs as Source of Truth**
  - Project intro (`项目介绍.md`), specs (`spec.md`), and issues (`issue_*.md`) live directly in your project's docs folder. Clicking any `.md` opens Antigravity's native document viewer—no custom renderer.
  - New ideas default to `~/ProjectBoard/<project>` and can be relocated into a code repository (`<repo>/docs`) with one click, alongside a clickable remote repository URL.
- **Live Host Conversation Tracking & 1-Click Jump (Sidecar)**
  - Runs as a native Antigravity Sidecar alongside the MCP server.
  - Bind the active left-hand conversation from any card's `⋯` menu, see live status (**进行中 / Running**, **未读 / Unread**, or quiet idle), and click to switch straight back to that conversation.
- **Lightweight Agent-Driven Timeline**
  - Agents stay quiet during routine coding. Click **「总结进展」** in the top bar (or ask your Agent explicitly) at the end of a phase to summarize progress and append a milestone via `log_progress` (auto-tagged `<nickname-or-machine>·<agent>`).
  - Manual timeline editing is off by default and available under *Settings → Developer Options*.
- **Per-Project Invite Sharing**
  - Self-hosted on free **Google Apps Script** (Google Sheets + Google Drive). Only the project owner deploys once; collaborators join a single project with an isolated `FQP1:` invite code.
  - Bidirectional `.md` sync with conflict preservation (`*.conflict.md` for Agent-assisted merge). Personal zones and sort order stay private per user; collaborators cannot rename, delete, rotate invites, or re-share.
- **Toggleable Experimental Modules & In-App Updates**
  - Optional **Conversations Monitor** and **Shared Quota Calendar** modules (both off by default, experimental); disabling a module dynamically hides both its UI tab and MCP tools.
  - Built-in GitHub Releases updater with aggregated multi-version release notes and SHA-256 verification.

---

## Installation

Pre-built bundles (`dist/` and `sidecars/board/main.mjs`) are included. Only **Node.js 20+** is required—**no `npm install` needed** for end users.

### Option 1: Antigravity CLI (Recommended)

```bash
agy plugin install https://github.com/Consyllus/trailboard
```

> **Windows tip**: If `agy plugin install` hits a transient `.git` rename lock (`Access is denied`), download the clean `trailboard-vX.Y.Z.zip` from [GitHub Releases](https://github.com/Consyllus/trailboard/releases) and extract it to `%USERPROFILE%\.gemini\config\plugins\trailboard`, or run the manual install script below.

### Option 2: Manual Install Script

**Windows (PowerShell):**

```powershell
git clone https://github.com/Consyllus/trailboard.git
cd trailboard
.\scripts\install-plugin.ps1
```

**macOS / Linux:**

```bash
git clone https://github.com/Consyllus/trailboard.git
cd trailboard
bash ./scripts/install-plugin.sh
```

---

## Quick Start

1. Open **Trailboard** from Antigravity's side pane (`+` menu), or ask your Agent to open Trailboard.
2. Click **+ 新建** to capture an idea (stored in `~/ProjectBoard/`) or attach an existing code repository.
3. Click **`⋯` → 绑定当前对话** on a card to track and jump back to your current left-hand conversation.
4. When wrapping up a milestone, click **总结进展** in the top-right bar to have the left-hand Agent record a clean trail entry.
5. **Joining a friend's shared project?** You do **not** need to deploy Google Apps Script—open Trailboard, click **加入**, and paste the `FQP1:` invite code.

---

## Self-Hosted Collaboration Backend (Zero-Cost & Privacy-First)

Trailboard does not rely on any third-party cloud service or paid database. Cross-device and multi-person collaboration runs entirely on **your own Google account** via **Google Apps Script**:

- **Your data stays yours**: Project metadata, timelines, and member presence live in your own **Google Sheet**; shared `.md` documents live in your own **Google Drive** folder.
- **Deploy once, share per project**: Only the project owner deploys [`apps-script/Code.gs`](./apps-script/Code.gs) once (takes ~3 minutes, free tier). Each shared project gets its own isolated `FQP1:` invite code—friends only see the single project you shared, never the rest of your board.
- **Zero setup for collaborators**: Friends joining your project do not need to deploy Apps Script or configure any backend—just paste the `FQP1:` invite code.
- **Conflict-safe sync & clear permissions**: Bidirectional `.md` sync uses content fingerprints and preserves concurrent edits as `*.conflict.md` for Agent-assisted merging. Collaborators can edit docs and log timeline milestones, while renaming, deleting, rotating invite codes, and stopping sharing remain owner-only.

See the step-by-step [`apps-script/DEPLOY_GUIDE.md`](./apps-script/DEPLOY_GUIDE.md) (also available inside *Settings → Developer Options* with one-click `Code.gs` copy and connection testing).

---

## Standalone MCP Server

`dist/server.mjs` is a standard stdio MCP server usable from other MCP-compatible clients (Claude Desktop, Cursor, etc.):

```json
{
  "command": "node",
  "args": ["/path/to/trailboard/dist/server.mjs", "--data-dir=/path/to/data"]
}
```

---

## Development

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the modular core/module layout and dependency boundaries.

```bash
npm install
npm run typecheck
npm run build        # Builds UI, MCP server, Sidecar bundle, and Code.gs
agy plugin validate --strict .
.\scripts\install-plugin.ps1   # or: bash ./scripts/install-plugin.sh
```

Routine development happens on the `dev` branch; merging `dev` into `main` triggers automated versioning, changelog generation, and clean Release ZIP packaging via `release-please`.

---

## License & Dual Licensing

Copyright © 2026 [Consyllus](https://consyllus.com) & FalsenJing.

Trailboard is dual-licensed:

- **Open Source License ([GNU AGPL v3.0](./LICENSE))**: Free to use, study, modify, and redistribute under the GNU Affero General Public License v3.0. If you modify Trailboard and make it available to others (including over a network or as a hosted service), you must release your complete corresponding source code under AGPL-3.0.
- **Commercial License**: To embed Trailboard in a closed-source commercial product, distribute proprietary modifications, or deploy commercially without AGPL-3.0 copyleft obligations, please contact [Consyllus](https://consyllus.com).
