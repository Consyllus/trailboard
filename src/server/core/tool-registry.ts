import type { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z, type ZodRawShape } from 'zod';
import { errorMessage, fail, UserError } from './result.js';

export interface ToolSpec<S extends ZodRawShape> {
  name: string;
  title: string;
  description: string;
  input?: S;
  /** 仅供看板界面调用，对 Agent 隐藏 */
  appOnly?: boolean;
  meta?: Record<string, unknown>;
  handler: (args: z.infer<z.ZodObject<S>>) => Promise<CallToolResult>;
}

/** 某个模块专属的工具注册器 */
export interface ModuleTools {
  register<S extends ZodRawShape>(spec: ToolSpec<S>): void;
}

const APP_ONLY_META = { ui: { visibility: ['app'] } };

/**
 * 按模块归组注册 MCP 工具。
 * 模块关闭时，它的工具全部 disable()，从工具列表中隐藏。
 */
export class ToolRegistry {
  private readonly byModule = new Map<string, RegisteredTool[]>();
  private readonly handlers = new Map<string, (args: Record<string, unknown>) => Promise<CallToolResult>>();

  constructor(private readonly server: McpServer) {}

  forModule(moduleId: string): ModuleTools {
    return {
      register: (spec) => {
        const meta = spec.appOnly ? { ...APP_ONLY_META, ...(spec.meta || {}) } : spec.meta;
        const wrapped = async (args: any): Promise<CallToolResult> => {
          try {
            return await spec.handler(args || {});
          } catch (err) {
            if (!(err instanceof UserError)) console.error(`[tool ${spec.name}]`, err);
            return fail(errorMessage(err));
          }
        };
        this.handlers.set(spec.name, wrapped);
        const tool = (this.server.registerTool as any)(
          spec.name,
          {
            title: spec.title,
            description: spec.description,
            inputSchema: spec.input || {},
            ...(meta ? { _meta: meta } : {}),
          },
          wrapped
        ) as RegisteredTool;
        const list = this.byModule.get(moduleId) || [];
        list.push(tool);
        this.byModule.set(moduleId, list);
      },
    };
  }

  /** 供 Sidecar HTTP API 直接复用同套工具逻辑 */
  async invoke(name: string, args: Record<string, unknown> = {}): Promise<CallToolResult> {
    const fn = this.handlers.get(name);
    if (!fn) return fail(`未知工具：${name}`);
    return fn(args);
  }

  setModuleEnabled(moduleId: string, enabled: boolean): void {
    for (const tool of this.byModule.get(moduleId) || []) {
      if (enabled && !tool.enabled) tool.enable();
      if (!enabled && tool.enabled) tool.disable();
    }
  }
}
