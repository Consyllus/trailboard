# Changelog

## [1.4.0](https://github.com/Consyllus/trailboard/compare/v1.3.0...v1.4.0) (2026-12-29)


### 改进

* **calendar:** 升级日历为月/周/日多视图并支持跨天排期、进度里程碑、语义色板与时间段滑块选择 ([ac987da](https://github.com/Consyllus/trailboard/commit/ac987da19973e49e16c7af2820db0936ae199362))
* **calendar:** 升级日历为月/周/日多视图并支持跨天排期、进度里程碑、语义色板与时间段滑块选择 ([d69392c](https://github.com/Consyllus/trailboard/commit/d69392cc9b1b8853c73291abf6c614f5c7270ce7))

## [1.3.0](https://github.com/Consyllus/trailboard/compare/v1.2.0...v1.3.0) (2026-12-24)


### 改进

* 限制时间线单条 50 字上限、卡片 4 行截断并在菜单新增卡片收起功能 ([3c4769b](https://github.com/Consyllus/trailboard/commit/3c4769b4c279f15db3170d18371d8717a874a96e))


### 修复

* **updater:** GitHub API 403/429 限流时自动回退 releases.atom 与直连下载 ([ab5e0a3](https://github.com/Consyllus/trailboard/commit/ab5e0a39877d5ec5fed8a23293de732ef575b536))

## [1.2.0](https://github.com/Consyllus/trailboard/compare/v1.1.1...v1.2.0) (2026-12-20)


### 改进

* 为顶栏总结进展按钮添加原地二次确认与失焦恢复交互 ([e19544e](https://github.com/Consyllus/trailboard/commit/e19544e9298366915a27040404b7cce749a91d30))
* 加宽卡片左侧分区色条并为卡片空白区域添加抓手光标提示 ([1606cfb](https://github.com/Consyllus/trailboard/commit/1606cfb60c4f6ea2329bb1aa6a046381b7cafa2a))
* 动态适配宿主浅层底色作为卡片背景并保持色相统一 ([9540864](https://github.com/Consyllus/trailboard/commit/95408647772e2eec2cd04695dc4458a38727d870))
* 合并顶栏导航与同步按钮为单行并移除主文档胶囊改用灰色下划线 ([650b740](https://github.com/Consyllus/trailboard/commit/650b7408286b3155c4476a6e702e8b2fb8ee812c))
* 在看板工具栏右侧新增总结进展一键直发按钮并收紧产品理念与 Skill 约定 ([e1f9891](https://github.com/Consyllus/trailboard/commit/e1f9891b6e8726bd67a658dda867c79b11d57c87))
* 增强卡片明度分层与微阴影并提升无障碍对比度 ([5b19845](https://github.com/Consyllus/trailboard/commit/5b19845f95b2d80524689e5cd7ccd56303067c04))
* 对话跟踪区无状态时隐藏标签并优化行内视觉居中 ([ef52af4](https://github.com/Consyllus/trailboard/commit/ef52af4f5b4cde0c785bfb26fdb96d6b49a46287))
* 建立页面与卡片统一栅格系统对齐各列标签与按钮 ([cb90825](https://github.com/Consyllus/trailboard/commit/cb90825fdf25de55e38a0969b26636fcc1375981))
* 接入 Sidecar 侧边栏、将主文档移至标题右侧并新增对话跟踪区与一键跳转 ([e869ac6](https://github.com/Consyllus/trailboard/commit/e869ac65c88f2310b6b829550cf6a49708a921f0))
* 搁置中与归档区默认展开并支持分区标题上下双向吸附视口 ([ded443d](https://github.com/Consyllus/trailboard/commit/ded443d25c64a6782a0ac2937c3ecacb204a84eb))
* 支持左键长按卡片空白区纵轴吸附拖拽排序与跨分区移动 ([d3539cd](https://github.com/Consyllus/trailboard/commit/d3539cdc5bb93e04948545605d63af238efb744a))
* 移除对话跟踪未读标记并简化为仅运行中展示绿色呼吸点 ([ff8a0a4](https://github.com/Consyllus/trailboard/commit/ff8a0a4fc14eeccf7ffdc88a1e6789a669d2625a))
* 设置页新增禁用卡片文字选中开关并将总结进展移至顶栏右侧独立样式 ([f6be2b0](https://github.com/Consyllus/trailboard/commit/f6be2b0016f7fa4b4169ab741f1af70dec1b83d9))
* 跨版本更新时自动汇总展示中间全部版本的更新条目 ([458aba4](https://github.com/Consyllus/trailboard/commit/458aba4a838d747e410a163fdd8c5dc2e9cba237))
* 项目支持关联远程仓库链接并在详情页一键跳转 ([ebc8b4f](https://github.com/Consyllus/trailboard/commit/ebc8b4f7fdcbe85968ed37c2547ef5bf97ebf53f))


### 修复

* 移除亮色硬编码混白并直接复用宿主卡片表面配色与实时主题同步 ([1594d2a](https://github.com/Consyllus/trailboard/commit/1594d2a760183d656ecd4acbf67effcc6628bad4))
* 移除滚动容器顶部内边距消除分区标题吸顶时的卡片断层 ([55b941b](https://github.com/Consyllus/trailboard/commit/55b941be224c2de57bbe323b9e62a46f0ee2afdd))

## [1.1.1](https://github.com/Consyllus/trailboard/compare/v1.1.0...v1.1.1) (2026-12-17)


### 改进

* 昵称默认留空、实验模块默认关闭并精简更新日志为纯文本条目 ([43a6194](https://github.com/Consyllus/trailboard/commit/43a6194ab34b80997162d3ce6824a325b33b2cd1))

## [1.1.0](https://github.com/Consyllus/trailboard/compare/v1.0.0...v1.1.0) (2026-12-17)


### 改进

* **settings:** 将协作后端收纳进可折叠的开发者选项 ([e85c7b5](https://github.com/Consyllus/trailboard/commit/e85c7b5b335131208fbfa6a7e1d8e0d94d404de7))
* **timeline:** 固定时间线作者列两行排布并精简引用文档样式 ([693996d](https://github.com/Consyllus/trailboard/commit/693996d0c8d38bac2132e15f1c17c0c57eabd9ed))
* **updater:** 支持检查 GitHub Release 新版本、展示更新日志与一键更新 ([6f3b01f](https://github.com/Consyllus/trailboard/commit/6f3b01f01e459cdc0864f3467e26cd24347adee8))
