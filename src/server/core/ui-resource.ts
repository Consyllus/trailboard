import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export const APP_URI = 'ui://trailboard/app.html';
const APP_MIME = 'text/html;profile=mcp-app';

/** 打开侧边栏看板的工具 _meta */
export const PANE_META = {
  ui: { resourceUri: APP_URI },
  'com.google.antigravity/ui': {
    entrypoints: [
      { type: 'aux_pane', title: 'Trailboard', hideFloatingComposer: true },
      { type: 'global', title: 'Trailboard' },
    ],
  },
};

const here = path.dirname(fileURLToPath(import.meta.url));

function loadAppHtml(): string {
  const override = (process.env.TRAILBOARD_UI_HTML || '').trim();
  const candidates = [
    ...(override ? [override] : []),
    path.join(here, 'index.html'),
    path.resolve(here, '..', 'dist', 'index.html'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  }
  return '<!DOCTYPE html><html><body style="font-family:monospace;padding:24px;">UI 未构建：请在插件源码目录运行 npm run build。</body></html>';
}

export function registerUiResource(server: McpServer): void {
  server.registerResource(
    'trailboard-app',
    APP_URI,
    { description: 'Trailboard 项目协作看板界面', mimeType: APP_MIME, _meta: { ui: { prefersBorder: false } } },
    async () => ({
      contents: [{ uri: APP_URI, mimeType: APP_MIME, text: loadAppHtml(), _meta: { ui: { prefersBorder: false } } }],
    })
  );
}
