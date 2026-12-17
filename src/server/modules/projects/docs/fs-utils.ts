import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

export function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function safeDirName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  return cleaned.slice(0, 80) || 'project';
}

/** 返回 docsDir 内的绝对路径，防止路径穿越 */
export function resolveInside(docsDir: string, rel: string): string {
  const root = path.resolve(docsDir);
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    throw new Error(`非法文档路径：${rel}`);
  }
  return abs;
}

export function writeDoc(docsDir: string, rel: string, content: string): void {
  const abs = resolveInside(docsDir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

export function removeDoc(docsDir: string, rel: string): void {
  try {
    fs.unlinkSync(resolveInside(docsDir, rel));
  } catch {
    // 已不存在
  }
}

function norm(p: string): string {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
}

export function isPathInside(child: string, parent: string): boolean {
  const c = norm(child);
  const p = norm(parent);
  return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
}

/** 目录不存在或为空 */
export function isEmptyDir(dir: string): boolean {
  try {
    return fs.readdirSync(dir).length === 0;
  } catch {
    return true;
  }
}
