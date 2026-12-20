# Trailboard

[English](./README.md) | **简体中文**

> 面向 **Google Antigravity** 侧边栏的**轻量级项目路标板（Agent 记录 · 人类浏览）**——在多项目并行或跨周回归时，3 秒找回上次的停驻点；既不做重型任务管理器，也不沦为刷屏的代码流水账。

---

## 为什么做 Trailboard

AI 编程把启动新项目的门槛降到了极低，同时推进三五个灵感或与朋友协作已成为常态。如今真正的瓶颈不再是写代码，而是**人的工作记忆有限——隔几天再回头，早已忘了每个项目停在哪个节点**。

Trailboard 坚持克制的设计边界：

- **不做 Jira / Linear**：不设进度条与在制品（WIP）上限，无需手动拆解和维护琐碎的子任务清单。
- **不做第二份 Git 日志**：常规编码时 Agent 保持安静，不在每次小改后刷屏，只在阶段收尾留下一条高信噪比路标。
- **3 秒找回上下文**：每张项目卡片一眼回答三个问题——**这是什么**（`项目介绍.md`）、**上次聊到哪**（对话实时跟踪与跳转）、**推进到哪一步**（精炼阶段时间线）。

---

## 核心特性

- **个人分区、顶底双向吸附与纵轴长按拖拽**
  - 极简黑白单列侧边栏，原生跟随 Antigravity 明暗主题与卡片层级底色。
  - 内置 **正在跟进**、**搁置中**、**归档区** 三个个人分区，默认全部展开；分区标题支持**顶底双向粘性吸附**，卡片再多也能在视口边缘随时定位与切换。
  - 左键长按卡片空白处即可沿**纵轴锁定拖拽**排序，或直接跨区拖放（支持直接拖入底部吸附的「搁置中 / 归档区」标题栏）；「设置 → 外观」可选开启「禁用卡片文字选中」，让拖拽更顺手。
  - 删除项目先移入 **30 天垃圾箱**（随时可恢复）；彻底删除也仅移除看板记录，**绝不删除磁盘上的 `.md` 文件**。
- **当前态 Markdown 文档即事实源**
  - 产品理念（`项目介绍.md`）、规格说明（`spec.md`）、问题单（`issue_*.md`）全部留在项目文档目录中；点击任意 `.md` 直接复用 Antigravity 原生文档浏览器打开，不重复造渲染器。
  - 新想法默认落盘在 `~/ProjectBoard/<项目名>`，正式立项后可一键迁移至代码仓库（如 `<repo>/docs`），并支持关联可点击的远程仓库地址。
- **宿主对话实时跟踪与一键跳转（Sidecar）**
  - 以 Antigravity 原生 Sidecar 与 MCP Server 双模协同运行。
  - 在卡片右上角 `⋯` 菜单一键「绑定当前对话」，对话运行中在时间线上方显示**绿色呼吸点**，空闲时保持静默；点击即可一键切回左侧对应对话。
- **低打扰、高信噪比的 Agent 时间线**
  - 写代码、修小 bug 时 Agent 保持零打扰；阶段收尾时，点击顶栏右上角 **「总结进展」** 胶囊（或在对话中口头交代），即可让左侧对话提炼本阶段成果与当前停驻点并写入时间线（自动署名 `<昵称或本机名>·<agent>`）。
  - 手动编辑时间线默认关闭，可在「设置 → 开发者选项」中按需开启。
- **按项目隔离的邀请码协作**
  - 基于免费的个人 **Google Apps Script**（Google Sheets + Google Drive）自托管后端，仅项目所有者部署一次；协作者粘贴独立的 `FQP1:` 邀请码即可加入单个项目，互不暴露看板上的其他项目。
  - 支持 `.md` 文档双向同步与冲突保护（并发修改自动另存为 `*.conflict.md`，交由 Agent 协助合并）。个人分区与排序仅限本人视图；协作者不可改名、删项目、重置邀请码或二次分享。
- **可插拔实验性模块与插件内一键更新**
  - **对话监控**与**共享额度日历**均为可选实验性模块（默认关闭）；关闭后不仅隐藏界面标签页，也会动态卸载对应 MCP 工具，不占用 Agent 上下文。
  - 内置 GitHub Releases 更新检查，支持跨版本汇总更新日志并通过 SHA-256 校验一键更新。

---

## 安装方式

仓库已附带预构建产物（`dist/` 与 `sidecars/board/main.mjs`），运行环境仅需 **Node.js 20+**，普通用户**无需执行 `npm install`**。

### 方式一：Antigravity CLI（推荐）

```bash
agy plugin install https://github.com/Consyllus/trailboard
```

> **Windows 提示**：若 `agy plugin install` 偶发 `.git` 目录占用导致的 `Access is denied`，可前往 [GitHub Releases](https://github.com/Consyllus/trailboard/releases) 下载纯净安装包 `trailboard-vX.Y.Z.zip`，解压至 `%USERPROFILE%\.gemini\config\plugins\trailboard`，或改用下方手动安装脚本。

### 方式二：手动安装脚本

**Windows（PowerShell）：**

```powershell
git clone https://github.com/Consyllus/trailboard.git
cd trailboard
.\scripts\install-plugin.ps1
```

**macOS / Linux：**

```bash
git clone https://github.com/Consyllus/trailboard.git
cd trailboard
bash ./scripts/install-plugin.sh
```

---

## 快速上手

1. 从 Antigravity 右侧边栏 `+` 菜单打开 **Trailboard**，或直接在对话中让 Agent 打开看板。
2. 点击 **+ 新建** 记录一个新想法（默认保存在 `~/ProjectBoard/`），或直接关联已有代码仓库。
3. 在项目卡片右上角点击 **`⋯` → 绑定当前对话**，实时跟踪对话状态并随时一键跳回。
4. 阶段收尾时，点击顶栏右上角 **总结进展**，让左侧对话提炼核心推进并记入时间线。
5. **只加入朋友分享的项目？** 无需部署任何后端，打开看板点击 **加入**，粘贴朋友发来的 `FQP1:` 邀请码即可。

---

## 自部署协作后端（零成本 · 数据自主）

Trailboard 不依赖任何第三方云服务或付费数据库，跨设备同步与多人协作完全运行在**你自己的 Google 账号**下（基于免费的 **Google Apps Script**）：

- **数据完全归你所有**：项目元数据、时间线与成员在线状态存放在你自己的 **Google Sheets** 中，共享 `.md` 文档存放在你自己的 **Google Drive** 文件夹中。
- **部署一次，按项目隔离分享**：仅项目所有者免费部署一次 [`apps-script/Code.gs`](./apps-script/Code.gs)（约 3 分钟）。每个共享项目都会生成独立的 `FQP1:` 邀请码，协作者只能访问该单一项目，无法看到你看板中的其他内容。
- **协作者零配置**：受邀朋友无需部署 Apps Script 或配置密钥，粘贴 `FQP1:` 邀请码即可加入协作（建议在「设置 → 我的信息」中填写自定义昵称，避免多人协作时默认展示本机计算机名）。
- **冲突安全同步与清晰权限边界**：`.md` 文档采用内容指纹双向比对，多人并发修改时自动保留 `*.conflict.md` 副本供 Agent 协助合并，绝不静默覆盖；协作者可共同维护文档与时间线，而重命名、删除项目、重置邀请码与停止共享仅限所有者操作。

完整部署说明见 [`apps-script/DEPLOY_GUIDE.md`](./apps-script/DEPLOY_GUIDE.md)（也可在插件「设置 → 开发者选项」中一键复制 `Code.gs`、查看 4 步部署指引并测试连通性）。

---

## 作为独立 MCP Server 使用

`dist/server.mjs` 是标准 stdio MCP Server，同样可接入其他支持 MCP 的客户端（如 Claude Desktop、Cursor 等）：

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

## 开发与构建

微内核模块化架构与依赖边界详见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)。

```bash
npm install
npm run typecheck
npm run build                  # 依次构建 UI、MCP Server、Sidecar 与 Code.gs
agy plugin validate --strict .
.\scripts\install-plugin.ps1   # macOS / Linux：bash ./scripts/install-plugin.sh
```

日常开发在 `dev` 分支进行；合并 `dev` 至 `main` 后，由 GitHub Actions 与 `release-please` 自动完成版本升级、更新日志生成及纯净 Release ZIP 打包发布。

---

## 开源协议与商业双授权

Copyright © 2026 [Consyllus](https://consyllus.com) & FalsenJing.

Trailboard 采用双授权模式：

- **开源协议（[GNU AGPL v3.0](./LICENSE)）**：允许免费使用、学习、修改与再分发；但若你修改了 Trailboard 并向他人提供服务（包括通过网络部署或提供托管服务），必须同样以 AGPL-3.0 协议公开完整的对应源代码。
- **商业授权**：如需将 Trailboard 嵌入闭源商业产品、分发专有修改版本，或在不触发 AGPL-3.0 开源义务的前提下进行商业化部署，请联系 [Consyllus](https://consyllus.com)（[hello@consyllus.com](mailto:hello@consyllus.com)）获取商业授权。
