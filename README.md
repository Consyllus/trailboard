# Trailboard

**English** | [简体中文](./README.zh-CN.md)

> A lightweight, agent-driven project trailboard for the **Google Antigravity** sidebar — recall where every parallel project or collaboration left off in 3 seconds, without the overhead of an issue tracker or the noise of a commit log.

---

## Why Trailboard

AI has made starting new projects nearly effortless, making it routine to juggle half a dozen ideas and collaborations at once. The real bottleneck is no longer writing code — it is **human working memory** when returning to a project days or weeks later.

Trailboard stays intentionally minimal:

- **Not Jira or Linear**: No progress bars, no WIP limits, and no granular subtask lists to babysit.
- **Not a second Git log**: Agents stay quiet during day-to-day coding instead of logging every tweak — recording only meaningful phase milestones and your current stopping point.
- **3-second context recall**: Every project card answers three questions at a glance — **What is this?** (`项目介绍.md`), **Where did we leave off in chat?** (live conversation tracking & jump), and **What stage are we at?** (curated milestone trail).

---

## Key Features

- **Personal Zones, Bidirectional Sticky Headers & Vertical Drag-and-Drop**
  - Clean monochrome single-column sidebar that natively adapts to Antigravity's light/dark theme and surface hierarchy.
  - Three personal zones — **Active** (`正在跟进`), **Parked** (`搁置中`), and **Archived** (`归档区`) — expanded by default with top-and-bottom sticky headers so every zone remains reachable regardless of list length.
  - Long-press any blank area on a card to reorder vertically (strict Y-axis lock) or drag directly into another zone (including bottom-docked zone headers). Enable *Disable Card Text Selection* (`禁用卡片文字选中`) under *Settings → Appearance* for effortless dragging.
  - Soft-deleted projects move to a **30-day Trash** (restorable anytime); permanent deletion only removes the board entry and **never deletes `.md` files on disk**.
- **Current-State Markdown Docs as Source of Truth**
  - Project overview (`项目介绍.md`), specs (`spec.md`), and issue notes (`issue_*.md`) live directly inside your project's docs folder. Clicking any `.md` opens Antigravity's native document viewer — no redundant custom renderer.
  - Early ideas default to `~/ProjectBoard/<project>` and can be migrated into a code repository (e.g., `<repo>/docs`) in one click, paired with a clickable remote repository link.
- **Live Host Conversation Tracking & One-Click Jump (Sidecar)**
  - Runs natively as an Antigravity Sidecar paired with an MCP server.
  - Bind the active left-pane conversation from any card's `⋯` menu to see a live green breathing dot above the timeline while it is running, and click to switch straight back to that conversation.
- **Low-Noise, Agent-Maintained Timeline**
  - Agents stay out of the way during routine edits and bug fixes. When wrapping up a phase, click **Summarize Progress** (`总结进展`) in the top-right bar (or ask your Agent in chat) to distill phase outcomes and your stopping point into the timeline via `log_progress` (auto-attributed as `<nickname-or-hostname>·<agent>`).
  - Manual timeline editing is off by default and can be toggled under *Settings → Developer Options*.
- **Per-Project Isolated Invite Sharing**
  - Powered by a free, self-hosted **Google Apps Script** backend (Google Sheets + Google Drive) deployed once by the project owner; collaborators join a single project using an isolated `FQP1:` invite code without seeing any other projects on your board.
  - Bidirectional `.md` sync with conflict preservation (concurrent edits are saved alongside as `*.conflict.md` for Agent-assisted merging). Personal zones and card order remain private to each user; collaborators cannot rename, delete, rotate invite codes, or re-share.
- **Pluggable Experimental Modules & In-App Updates**
  - **Conversations Monitor** (`对话监控`) and **Shared Quota Calendar** (`共享额度日历`) ship as opt-in experimental modules (off by default); disabling a module dynamically hides both its UI tab and its MCP tools from the Agent's context.
  - Built-in GitHub Releases updater with aggregated multi-version changelogs and SHA-256 verified one-click updates.

---

## Installation

Pre-built bundles (`dist/` and `sidecars/board/main.mjs`) are committed to the repository. Only **Node.js 20+** is required — **no `npm install` needed** for end users.

### Option 1: Antigravity CLI (Recommended)

```bash
agy plugin install https://github.com/Consyllus/trailboard
```

> **Windows tip**: If `agy plugin install` encounters a transient `.git` file lock (`Access is denied`), download the clean `trailboard-vX.Y.Z.zip` archive from [GitHub Releases](https://github.com/Consyllus/trailboard/releases) and extract it to `%USERPROFILE%\.gemini\config\plugins\trailboard`, or run the manual install script below.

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

1. Open **Trailboard** from Antigravity's right-hand side pane (`+` menu), or ask your Agent in chat to open Trailboard.
2. Click **+ New** (`+ 新建`) to capture a new idea (stored under `~/ProjectBoard/` by default) or attach an existing code repository.
3. On a project card, click **`⋯` → Bind Current Conversation** (`绑定当前对话`) to monitor live status and jump back to that chat anytime.
4. At the end of a work phase, click **Summarize Progress** (`总结进展`) in the top-right bar so the left-pane Agent records a concise milestone entry.
5. **Joining a friend's shared project?** No backend setup required — click **Join** (`加入`) and paste their `FQP1:` invite code.

---

## Self-Hosted Collaboration Backend (Zero-Cost & Data-Sovereign)

Trailboard never routes your data through third-party cloud servers or paid databases. Cross-device sync and multi-user collaboration run entirely under **your own Google account** via free **Google Apps Script**:

- **Full data ownership**: Project metadata, timelines, and member presence live in your own **Google Sheet**; shared `.md` documents live in your own **Google Drive** folder.
- **Deploy once, share per project**: Only the project owner deploys [`apps-script/Code.gs`](./apps-script/Code.gs) once (~3 minutes on Google's free tier). Each shared project generates an isolated `FQP1:` invite code — collaborators only see that single project, never the rest of your board.
- **Zero setup for collaborators**: Teammates do not deploy Apps Script or handle secrets — they simply paste the `FQP1:` invite code to collaborate (tip: set a custom display nickname under *Settings → My Info* so shared timelines show your preferred name rather than your default machine hostname).
- **Conflict-safe sync & strict permission boundaries**: Bidirectional `.md` sync compares content fingerprints and preserves concurrent edits as `*.conflict.md` for Agent-assisted merging — never silently overwriting local work. Collaborators can edit docs and log milestones, while renaming, deleting, rotating invite codes, and unsharing remain strictly owner-only.

See [`apps-script/DEPLOY_GUIDE.md`](./apps-script/DEPLOY_GUIDE.md) for full instructions (or open *Settings → Developer Options* inside Trailboard to copy `Code.gs` in one click, view the 4-step deployment summary, and test connectivity).

---

## Standalone MCP Server

`dist/server.mjs` is a standard stdio MCP server compatible with other MCP clients (Claude Desktop, Cursor, etc.):

```json
{
  "mcpServers": {
    "trailboard": {
      "command": "node",
      "args": ["/path/to/trailboard/dist/server.mjs", "--data-dir=/path/to/data"]
    }
  }
}
```

---

## Development & Build

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the microkernel module layout and dependency boundaries.

```bash
npm install
npm run typecheck
npm run build                  # Builds UI, MCP server, Sidecar bundle, and Code.gs
agy plugin validate --strict .
.\scripts\install-plugin.ps1   # macOS / Linux: bash ./scripts/install-plugin.sh
```

Day-to-day development happens on the `dev` branch; merging `dev` into `main` triggers automated version bumps, changelog generation, and clean Release ZIP packaging via GitHub Actions and `release-please`.

---

## License & Dual Licensing

Copyright © 2026 [Consyllus](https://consyllus.com) & FalsenJing.

Trailboard is dual-licensed:

- **Open Source License ([GNU AGPL v3.0](./LICENSE))**: Free to use, study, modify, and redistribute under the GNU Affero General Public License v3.0. If you modify Trailboard and make it available to others (including over a network or as a hosted service), you must release the complete corresponding source code under AGPL-3.0.
- **Commercial License**: To embed Trailboard into closed-source commercial software, distribute proprietary modifications, or deploy commercially without AGPL-3.0 copyleft obligations, please contact [Consyllus](https://consyllus.com) at [hello@consyllus.com](mailto:hello@consyllus.com) for a commercial license.
