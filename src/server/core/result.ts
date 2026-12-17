import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** 工具成功结果：text 给 Agent 看，structured 给界面用 */
export function ok(text: string, structured?: unknown): CallToolResult {
  return {
    content: [{ type: 'text', text }],
    ...(structured !== undefined ? { structuredContent: structured as Record<string, unknown> } : {}),
  };
}

export function fail(text: string, structured?: unknown): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text }],
    structuredContent: { ok: false, error: text, ...((structured as object) || {}) },
  };
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** 业务层抛出、可直接展示给用户的错误 */
export class UserError extends Error {}
