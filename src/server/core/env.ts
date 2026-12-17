import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function resolveDataDir(cliArgs: string[] = process.argv.slice(2)): string {
  for (const arg of cliArgs) {
    if (arg.startsWith('--data-dir=')) {
      const val = arg.slice('--data-dir='.length).trim();
      if (val && !val.includes('${')) return path.resolve(val);
    }
  }
  const envDir = (process.env.TRAILBOARD_DATA || '').trim();
  if (envDir && !envDir.includes('${')) return path.resolve(envDir);
  return path.join(os.homedir(), '.gemini', 'antigravity', 'plugin-data', 'trailboard');
}

export function getMachineName(): string {
  try {
    const host = os.hostname().trim();
    if (host) return host;
  } catch {
    // ignore
  }
  try {
    const user = os.userInfo().username.trim();
    if (user) return user;
  } catch {
    // ignore
  }
  return 'local';
}

export function normalizeAgentName(clientName?: string): string {
  const raw = (clientName || '').trim();
  if (!raw) return 'antigravity';
  const low = raw.toLowerCase();
  if (low.includes('antigravity') || low.includes('jetski') || low.includes('gemini')) return 'antigravity';
  if (low.includes('claude')) return 'claude-code';
  if (low.includes('cursor')) return 'cursor';
  if (low.includes('windsurf')) return 'windsurf';
  if (low.includes('codex')) return 'codex';
  return raw;
}

/** 有效成员名：昵称留空（或旧版默认「我」）时回退到本机名称 */
export function resolveMemberName(memberName?: string): string {
  const trimmed = (memberName || '').trim();
  return !trimmed || trimmed === '我' ? getMachineName() : trimmed;
}

/** Agent 写入时间线时的默认作者名：<机器名或昵称>·<agent> */
export function resolveAgentAuthor(memberName?: string, clientName?: string): string {
  return `${resolveMemberName(memberName)}·${normalizeAgentName(clientName)}`;
}
