# Trailboard

[English](./README.md) | **简体中文**

> 面向 **Google Antigravity** 侧边栏的**轻量 Agent 驱动、人类浏览的项目路标板**——让你在多项目并行或跨周回归时 3 秒想起推进到哪了，既不做重型任务管理器，也不变成吵闹的代码流水账。

---

## 为什么做 Trailboard

AI 编程让开新项目的门槛降到了极低，开发者很容易同时推进三五个想法或和朋友协作的项目；真正的瓶颈早已不是写代码，而是**人的工作记忆有限——隔几天回头忘了每个项目停在哪个节点**。

Trailboard 坚持克制的设计边界：

- **不做 Jira / Linear**：没有进度条、没有数量上限，也不需要人工维护琐碎子任务列表。
- **不做第二份 Git 日志**：常规开发不让 Agent 每改两行就刷屏，只在阶段收尾留下一条高信噪比路标。
- **3 秒人类回看**：每张卡片一眼回答三个问题——**这是什么**（`项目介绍.md`）、**上次聊到哪**（对话跟踪与跳转）、**推进到哪一阶段**（精炼时间线）。

---

## 核心特性

- **个人分区、双向粘性吸附与纵轴长按拖拽**
  - 极简黑白单列侧边栏，原生跟随 Antigravity 明暗主题与卡片底色。
  - 三个个人分区——**正在跟进**、**搁置中**、**归档区**——默认全部展开，标题支持上下双向粘性吸附视口，卡片再多也不会把分区标签挤出屏幕。
  - 左键长按卡片空白区即可**锁定纵轴**拖拽排序，或直接拖入其他分区（支持直接拖到底边吸附的「搁置中 / 归档区」标题栏）；设置页可选开启「禁用卡片文字选中」让拖拽更顺手。
  - 删除先进 **30 天垃圾箱**（可恢复），彻底删除仅移除看板记录，**绝不删除磁盘上的 `.md` 文件**。
- **当前态 Markdown 文档即事实源**
  - 产品理念（`项目介绍.md`）、规格（`spec.md`）、问题单（`issue_*.md`）全部留在项目文档目录中；点击任意 `.md` 直接复用 Antigravity 原生文档浏览器打开，不自建渲染器。
  - 新想法默认存放在 `~/ProjectBoard/<项目名>`，正式开工后可一键迁移至代码仓库（`<repo>/docs`），并支持关联可点击的远程仓库链接。
- **宿主对话实时跟踪与一键跳转（Sidecar）**
  - 以 Antigravity 原生 Sidecar 与 MCP Server 双模协同运行。
  - 在卡片 `⋯` 菜单一键「绑定当前对话」，时间线上方实时显示 **进行中** / **未读** / 无状态，点击即可直接切回左侧对应对话并清除未读。
- **轻量克制的 Agent 时间线**
  - 常规写代码、修小 bug 时 Agent 保持零打扰；完成一个阶段后，点顶栏右侧 **「总结进展」** 胶囊（或口头告知 Agent）即可让左侧对话总结阶段成果与当前停驻点，写入时间线（自动署名 `<昵称或本机名>·<agent>`）。
  - 手动编辑时间线默认关闭，可在「设置 → 开发者选项」按需开启。
- **按项目邀请码共享**
  - 基于免费的个人 **Google Apps Script**（Google Sheets + Google Drive）后端，仅项目所有者部署一次；朋友粘贴独立 `FQP1:` 邀请码即可加入单个项目，互不暴露各自的其他项目。
  - 支持 `.md` 文档双向同步与冲突保留（冲突版本另存为 `*.conflict.md` 供 Agent 协助合并）。个人分区与排序仅属本人；协作者不可改标题、删除项目、重置邀请码或转分享。
- **可开关实验性模块与插件内一键更新**
  - **对话监控**与**共享额度日历**均为可开关实验性模块（默认关闭），关闭后对应标签页与 MCP 工具自动隐藏。
  - 内置 GitHub Releases 更新检查，支持跨版本汇总更新日志与 SHA-256 校验一键更新。

---

## 安装方式

仓库已附带预构建产物（`dist/` 与 `sidecars/board/main.mjs`），仅需 **Node.js 20+**，普通用户**无需执行 `npm install`**。

### 方式一：Antigravity CLI（推荐）

```bash
agy plugin install https://github.com/Consyllus/trailboard
```

> **Windows 提示**：若 `agy plugin install` 偶发 `.git` 文件占用导致的 `Access is denied`，可直接从 [GitHub Releases](https://github.com/Consyllus/trailboard/releases) 下载纯净的 `trailboard-vX.Y.Z.zip` 解压到 `%USERPROFILE%\.gemini\config\plugins\trailboard`，或使用下方手动安装脚本。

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

1. 从 Antigravity 右侧边栏 `+` 菜单打开 **Trailboard**，或在对话中让 Agent 打开看板。
2. 点击 **+ 新建** 记录一个新想法（默认落盘到 `~/ProjectBoard/`）或关联已有代码仓库。
3. 在项目卡片右上角点 **`⋯` → 绑定当前对话**，随时跟踪状态并一键跳回该对话。
4. 一个阶段收尾时，点顶栏右上角 **总结进展**，让左侧对话总结核心推进并记入时间线。
5. **只加入朋友分享的项目？** 无需部署 Google Apps Script，打开看板点 **加入**，粘贴朋友发来的 `FQP1:` 邀请码即可。

---

## 自部署协作后端（零成本 · 数据自主）

Trailboard 不依赖任何第三方云服务或付费数据库，跨端与多人协作完全运行在**你自己的 Google 账号**上（基于 **Google Apps Script**）：

- **数据完全自主**：项目元数据、时间线与成员在线状态保存在你自己的 **Google Sheets**，共享的 `.md` 文档保存在你自己的 **Google Drive** 目录中。
- **部署一次，按项目隔离分享**：仅项目所有者免费部署一次 [`apps-script/Code.gs`](./apps-script/Code.gs)（约 3 分钟）。每个分享出去的项目都会生成独立的 `FQP1:` 邀请码，朋友只能看到你分享的这一个项目，看不到你看板里的其他项目。
- **协作者零配置**：受邀加入的朋友完全不需要部署 Apps Script 或配置任何后端，粘贴 `FQP1:` 邀请码即可直接协作。
- **冲突安全同步与权限边界**：`.md` 文档双向同步基于内容指纹比对，多人同时修改时自动保留 `*.conflict.md` 副本交由 Agent 协助合并；协作者可共同编辑文档与记时间线，而改标题、删项目、重置邀请码和停止共享仅限所有者操作。

完整部署步骤见 [`apps-script/DEPLOY_GUIDE.md`](./apps-script/DEPLOY_GUIDE.md)（也可在「设置 → 开发者选项」中一键复制 `Code.gs`、查看图文步骤并测试连通性）。

---

## 作为独立 MCP Server 使用

`dist/server.mjs` 是标准 stdio MCP Server，也可接入其他支持 MCP 的客户端（Claude Desktop、Cursor 等）：

```json
{
  "command": "node",
  "args": ["/path/to/trailboard/dist/server.mjs", "--data-dir=/path/to/data"]
}
```

---

## 开发与构建

模块化微内核设计与依赖边界详见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)。

```bash
npm install
npm run typecheck
npm run build        # 依次构建 UI、MCP Server、Sidecar 与 Code.gs
agy plugin validate --strict .
.\scripts\install-plugin.ps1   # 或：bash ./scripts/install-plugin.sh
```

日常开发在 `dev` 分支进行；攒批合并 `dev` 至 `main` 后，由 `release-please` 自动完成版本升级、更新日志生成与纯净 Release ZIP 打包发布。

---

## 开源协议与商业双授权

Copyright © 2026 [Consyllus](https://consyllus.com) & FalsenJing.

Trailboard 采用双授权协议：

- **开源协议（[GNU AGPL v3.0](./LICENSE)）**：允许免费使用、学习、修改与再分发；但若你修改了 Trailboard 并向他人提供服务（包括网络部署或托管服务），必须同样以 AGPL-3.0 开源完整的对应源代码。
- **商业授权**：如需将 Trailboard 嵌入闭源商业产品、分发专有修改版本或规避 AGPL-3.0 传染性条款进行商业化部署，请联系 [Consyllus](https://consyllus.com) 获取商业授权。
