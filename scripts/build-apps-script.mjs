import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'apps-script', 'src');
const outFile = path.join(root, 'apps-script', 'Code.gs');

const files = fs
  .readdirSync(srcDir)
  .filter((f) => f.endsWith('.gs'))
  .sort();

const header = [
  '/**',
  ' * 项目协作看板 · Google Apps Script 协作后端 v2',
  ' * 本文件由 apps-script/src/*.gs 自动合并生成（npm run build:apps-script），请直接整份粘贴到 script.google.com。',
  ' * 部署步骤见 apps-script/DEPLOY_GUIDE.md。',
  ' */',
  '',
].join('\n');

const body = files
  .map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8').trimEnd())
  .join('\n\n');

const output = `${header}\n${body}\n`;

// 语法校验（Apps Script V8 引擎兼容 ES2020）
new vm.Script(output, { filename: 'Code.gs' });

fs.writeFileSync(outFile, output, 'utf8');
console.log(`Built apps-script/Code.gs (${files.length} modules, ${output.length} bytes)`);
