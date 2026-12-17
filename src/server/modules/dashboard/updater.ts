import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { UpdateInfo } from '../../../shared/snapshot.js';
import { APP_VERSION, GITHUB_REPO } from '../../../shared/version.js';
import { describeNetworkError, getBuffer } from '../../core/http.js';
import { UserError } from '../../core/result.js';
import { resolvePluginRoot } from './guides.js';

const CACHE_TTL_MS = 6 * 3600 * 1000;
const RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const ALLOWED_URL_PREFIXES = [
  `https://github.com/${GITHUB_REPO}/`,
  `https://api.github.com/repos/${GITHUB_REPO}/`,
];
const GH_HEADERS = {
  'User-Agent': `trailboard/${APP_VERSION}`,
  Accept: 'application/vnd.github+json',
};

let cached: { at: number; info: UpdateInfo } | undefined;
let inflight: Promise<UpdateInfo> | undefined;

export function parseSemver(v: string): [number, number, number] | null {
  const m = v.trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function readLocalVersion(): string {
  try {
    const p = path.join(resolvePluginRoot(), 'plugin.json');
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (typeof raw?.version === 'string' && raw.version.trim()) return raw.version.trim();
  } catch {
    // 回退到编译期版本号
  }
  return APP_VERSION;
}

export async function checkForUpdate(force = false): Promise<UpdateInfo> {
  const currentVersion = readLocalVersion();
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { ...cached.info, currentVersion };
  }
  if (inflight) return inflight;
  inflight = runCheck(currentVersion).finally(() => {
    inflight = undefined;
  });
  return inflight;
}

/** 将 GitHub Release Markdown 转为纯文字更新条目（去掉标题、链接与 Markdown 符号） */
export function cleanReleaseNotes(raw: string): string {
  const items: string[] = [];
  for (const line of raw.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // 跳过 ## [1.1.0](...) / ### 改进 等 Markdown 标题行
    if (/^#{1,6}\s+/.test(trimmed)) continue;
    // 仅提取列表项（支持 * / -）
    const m = trimmed.match(/^[-*]\s+(.+)$/);
    if (!m) continue;
    const text = m[1]
      .replace(/^\*\*[^*]+:\*\*\s*/u, '') // 去掉 **scope:**
      .replace(/\s*\(\[[0-9a-f]{7,}\]\([^)]+\)\)\s*$/i, '') // 去掉行尾 commit hash 链接
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // 其余 markdown 链接保留文字
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();
    if (text) items.push(`• ${text}`);
  }
  return items.join('\n');
}

async function runCheck(currentVersion: string): Promise<UpdateInfo> {
  const checkedAt = new Date().toISOString();
  try {
    const res = await getBuffer(RELEASE_API, GH_HEADERS, 12000);
    if (res.status === 404) {
      const info: UpdateInfo = { currentVersion, latestVersion: currentVersion, hasUpdate: false, checkedAt };
      cached = { at: Date.now(), info };
      return info;
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`GitHub API 返回 HTTP ${res.status}`);
    }
    const data = JSON.parse(res.body.toString('utf8')) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      zipball_url?: string;
      assets?: Array<{ name: string; browser_download_url: string }>;
    };
    const latestVersion = String(data.tag_name || '').replace(/^v/i, '') || currentVersion;
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const zipAsset = assets.find((a) => /^trailboard-v.*\.zip$/i.test(a.name));
    const shaAsset = assets.find((a) => a.name === 'SHA256SUMS.txt');
    const info: UpdateInfo = {
      currentVersion,
      latestVersion,
      hasUpdate: isNewerVersion(latestVersion, currentVersion),
      notes: cleanReleaseNotes(data.body || ''),
      releaseUrl: data.html_url || `https://github.com/${GITHUB_REPO}/releases`,
      assetUrl: zipAsset?.browser_download_url || data.zipball_url,
      sha256Url: shaAsset?.browser_download_url,
      checkedAt,
    };
    cached = { at: Date.now(), info };
    return info;
  } catch (err) {
    return {
      currentVersion,
      hasUpdate: false,
      checkedAt,
      error: `检查更新失败：${describeNetworkError(err)}`,
    };
  }
}

/** 非阻塞获取缓存的更新信息；如过期则在后台静默刷新一次 */
export function getUpdateSnapshot(): UpdateInfo {
  const currentVersion = readLocalVersion();
  if (!cached || Date.now() - cached.at >= CACHE_TTL_MS) {
    void checkForUpdate(false).catch(() => undefined);
  }
  return cached ? { ...cached.info, currentVersion } : { currentVersion, hasUpdate: false };
}

function assertAllowedUrl(url: string): void {
  if (!ALLOWED_URL_PREFIXES.some((p) => url.startsWith(p))) {
    throw new UserError(`拒绝下载非官方仓库的更新包：${url}`);
  }
}

function extractZip(zipPath: string, outDir: string): void {
  fs.mkdirSync(outDir, { recursive: true });
  if (process.platform === 'win32') {
    const cmd = `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${outDir.replace(/'/g, "''")}' -Force`;
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], {
      timeout: 30000,
      windowsHide: true,
    });
  } else {
    execFileSync('unzip', ['-qo', zipPath, '-d', outDir], { timeout: 30000 });
  }
}

function findPluginRootInDir(dir: string): string | null {
  if (fs.existsSync(path.join(dir, 'plugin.json'))) return dir;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory() && fs.existsSync(path.join(dir, ent.name, 'plugin.json'))) {
      return path.join(dir, ent.name);
    }
  }
  return null;
}

function copyTree(srcDir: string, dstDir: string): void {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (ent.name === '.git' || ent.name === 'node_modules') continue;
    const s = path.join(srcDir, ent.name);
    const d = path.join(dstDir, ent.name);
    if (ent.isDirectory()) {
      copyTree(s, d);
    } else if (ent.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

export async function applyUpdate(): Promise<{ ok: boolean; version: string; message: string }> {
  const info = await checkForUpdate(true);
  if (info.error) throw new UserError(info.error);
  if (!info.hasUpdate || !info.assetUrl || !info.latestVersion) {
    return { ok: true, version: info.currentVersion, message: `当前已是最新版本 v${info.currentVersion}` };
  }
  assertAllowedUrl(info.assetUrl);
  if (info.sha256Url) assertAllowedUrl(info.sha256Url);

  const targetRoot = resolvePluginRoot();
  const normRoot = targetRoot.replace(/\\/g, '/').toLowerCase();
  const isInstalled = normRoot.includes('/.gemini/config/plugins/') || !fs.existsSync(path.join(targetRoot, 'src'));
  if (!isInstalled) {
    throw new UserError('当前直接从源码目录运行，请使用 git pull && npm run build 更新。');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trailboard-update-'));
  try {
    const zipRes = await getBuffer(info.assetUrl, { 'User-Agent': GH_HEADERS['User-Agent'] }, 60000);
    if (zipRes.status < 200 || zipRes.status >= 300) {
      throw new UserError(`下载更新包失败 (HTTP ${zipRes.status})`);
    }

    if (info.sha256Url) {
      const shaRes = await getBuffer(info.sha256Url, { 'User-Agent': GH_HEADERS['User-Agent'] }, 15000);
      if (shaRes.status >= 200 && shaRes.status < 300) {
        const expected = shaRes.body.toString('utf8').trim().split(/\s+/)[0]?.toLowerCase();
        const actual = crypto.createHash('sha256').update(zipRes.body).digest('hex').toLowerCase();
        if (expected && /^[a-f0-9]{64}$/.test(expected) && actual !== expected) {
          throw new UserError('更新包 SHA-256 校验不匹配，已中止更新。');
        }
      }
    }

    const zipPath = path.join(tmpDir, 'release.zip');
    const extractDir = path.join(tmpDir, 'extracted');
    fs.writeFileSync(zipPath, zipRes.body);
    extractZip(zipPath, extractDir);

    const stagedRoot = findPluginRootInDir(extractDir);
    if (!stagedRoot || !fs.existsSync(path.join(stagedRoot, 'dist', 'server.mjs')) || !fs.existsSync(path.join(stagedRoot, 'dist', 'index.html'))) {
      throw new UserError('更新包结构不完整（缺少 plugin.json 或 dist/ 构建产物），已中止更新。');
    }

    copyTree(stagedRoot, targetRoot);
    cached = {
      at: Date.now(),
      info: { ...info, currentVersion: info.latestVersion, hasUpdate: false },
    };
    return {
      ok: true,
      version: info.latestVersion,
      message: `已更新到 v${info.latestVersion}，请在插件页重载 Trailboard 或重启 Antigravity 生效。`,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
