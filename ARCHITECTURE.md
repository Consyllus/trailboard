# 架构说明

本插件采用「核心框架 + 可插拔模块」结构。每个业务模块自带存储、业务逻辑、MCP 工具和界面，
通过核心框架注册；关闭模块时，它的工具会从 Agent 的工具列表中隐藏，界面入口也会消失。

```
src/
├─ shared/                     # 服务端与界面共享的类型（按模块拆分）
│  ├─ projects.ts  conversations.ts  calendar.ts  settings.ts  snapshot.ts
│  └─ index.ts
├─ server/
│  ├─ index.ts                 # 启动入口：组装核心 + 加载模块
│  ├─ core/                    # 与业务无关的框架层
│  │  ├─ module.ts             # ServerModule 接口（模块契约）
│  │  ├─ module-host.ts        # 模块加载、启停、快照聚合
│  │  ├─ tool-registry.ts      # 按模块注册 MCP 工具，支持启用/隐藏
│  │  ├─ services.ts           # 模块间服务注册表（解耦依赖）
│  │  ├─ settings-store.ts     # 设置读写与旧版迁移
│  │  ├─ json-file.ts  ids.ts  data-dir.ts  result.ts  ui-resource.ts
│  └─ modules/
│     ├─ dashboard/            # 核心：看板入口、快照、设置
│     ├─ projects/             # 核心：项目、文档、时间线、共享
│     │  ├─ docs/              #   文档扫描与双向同步
│     │  └─ sharing/           #   协作后端客户端、邀请码、共享服务
│     ├─ conversations/        # 可选模块：对话运行状态
│     └─ calendar/             # 可选模块：共享额度日历
└─ ui/
   ├─ App.tsx                  # 外壳：顶栏 + 按模块生成的导航
   ├─ core/                    # 宿主桥接、上下文、通用组件、格式化
   ├─ modules/
   │  ├─ registry.ts           # 界面模块注册表
   │  ├─ projects/  conversations/  calendar/  settings/
   └─ styles/                  # 按模块拆分的样式
```

## 依赖规则

- `core/` 不依赖任何 `modules/`。
- 模块之间**不直接 import**，通过 `services` 注册表按名字获取可选服务
  （例如 projects 模块在 conversations 模块关闭时自动降级，不显示运行状态）。
- `shared/` 只放类型和常量，不放逻辑。

## 新增一个模块

1. 在 `src/shared/` 增加该模块的类型，并在 `snapshot.ts` 中加入它的快照切片。
2. 在 `src/server/modules/<name>/index.ts` 导出一个 `ServerModule`，在 `register()` 中用
   `ctx.tools.register()` 注册工具，在 `snapshot()` 中返回快照切片。
3. 在 `src/server/index.ts` 的模块列表中加入它。
4. 在 `src/ui/modules/<name>/` 写视图，并在 `src/ui/modules/registry.ts` 注册。
5. 如需开关，在 `HubSettings.modules` 中加入对应字段。
