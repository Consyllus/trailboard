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
const RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=20`;
const RELEASES_ATOM = `https://github.com/${GITHUB_REPO}/releases.atom`;
const ALLOWED_URL_PREFIXES = [
  `https://github.com/${GITHUB_REPO}/`,
  `https://api.github.com/repos/${GITHUB_REPO}/`,
];
const GH_HEADERS = {
  'User-Agent': `trailboard/${APP_VERSION}`,
  Accept: 'application/vnd.github+json',
};
const ATOM_HEADERS = {
  'User-Agent': `trailboard/${APP_VERSION}`,
  Accept: 'application/atom+xml, application/xml, text/xml',
};

let cached: { at: number; info: UpdateInfo } | undefined;
let inflight: Promise<UpdateInfo> | undefined;

export function parseSemver(v: string): [number, number, number] | null {
  const m = v.trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareSemver(latest, current) > 0;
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
      .replace(/\s*\([0-9a-f]{7,40}\)\s*$/i, '') // 去掉 Atom 纯文本里的行尾 (hash)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // 其余 markdown 链接保留文字
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();
    if (text) items.push(`• ${text}`);
  }
  return items.join('\n');
}

interface GitHubRelease {
  tag_name?: string;
  body?: string;
  html_url?: string;
  zipball_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: Array<{ name: string; browser_download_url: string }>;
}

/** 汇总中间所有未安装版本的纯文本条目（仅 1 个版本时直接列条目，多个版本按新→旧分组） */
export function buildAggregatedNotes(missed: Array<{ version: string; body?: string }>): string {
  const sections = missed
    .map((r) => ({ version: r.version, text: cleanReleaseNotes(r.body || '') }))
    .filter((s) => s.text.length > 0);
  if (sections.length === 0) return '';
  if (sections.length === 1) return sections[0].text;
  return sections.map((s) => `v${s.version}\n${s.text}`).join('\n\n');
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;|&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function atomHtmlToMarkdownBody(escapedHtml: string): string {
  const html = decodeXmlEntities(escapedHtml).replace(/\r\n/g, '\n');
  const items: string[] = [];
  const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
  let m: RegExpExecArray | null;
  while ((m = liRe.exec(html))) {
    const text = decodeXmlEntities(m[1].replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (text) items.push(`- ${text}`);
  }
  return items.join('\n');
}

const STABLE_SEMVER_TAG_RE = /^v?\d+\.\d+\.\d+(?:\+[^\s-]+)?$/i;

interface AtomRelease {
  tagName: string;
  version: string;
  body: string;
  htmlUrl: string;
}

export function parseReleasesAtom(xml: string): AtomRelease[] {
  const entries: AtomRelease[] = [];
  const entryRe = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  let m: RegExpExecArray | null;
  while ((m = entryRe.exec(xml))) {
    const block = m[1];
    const linkMatch = block.match(/<link\b[^>]*\bhref="([^"]+)"/i);
    const idMatch = block.match(/<id\b[^>]*>([\s\S]*?)<\/id>/i);
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const contentMatch = block.match(/<content\b[^>]*>([\s\S]*?)<\/content>/i);

    const href = linkMatch ? decodeXmlEntities(linkMatch[1].trim()) : '';
    const hrefTag = href.match(/\/releases\/tag\/([^/?#]+)/i);
    const idTag = idMatch ? decodeXmlEntities(idMatch[1].trim()).split('/').pop() || '' : '';
    const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : '';
    const tag = ((hrefTag ? decodeURIComponent(hrefTag[1]) : '') || idTag || title).trim();

    if (!tag || !STABLE_SEMVER_TAG_RE.test(tag) || !parseSemver(tag)) continue;
    const version = tag.replace(/^v/i, '');
    entries.push({
      tagName: tag,
      version,
      body: contentMatch ? atomHtmlToMarkdownBody(contentMatch[1]) : '',
      htmlUrl: href || `https://github.com/${GITHUB_REPO}/releases/tag/${encodeURIComponent(tag)}`,
    });
  }
  entries.sort((a, b) => compareSemver(b.version, a.version));
  return entries;
}

async function runAtomFallback(currentVersion: string, checkedAt: string): Promise<UpdateInfo> {
  const res = await getBuffer(RELEASES_ATOM, ATOM_HEADERS, 12000);
  if (res.status === 404) {
    const info: UpdateInfo = { currentVersion, latestVersion: currentVersion, hasUpdate: false, checkedAt };
    cached = { at: Date.now(), info };
    return info;
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`GitHub Atom 返回 HTTP ${res.status}`);
  }
  const official = parseReleasesAtom(res.body.toString('utf8'));
  if (official.length === 0) {
    const info: UpdateInfo = { currentVersion, latestVersion: currentVersion, hasUpdate: false, checkedAt };
    cached = { at: Date.now(), info };
    return info;
  }
  const latest = official[0];
  const missed = official.filter((r) => isNewerVersion(r.version, currentVersion));
  const encodedTag = encodeURIComponent(latest.tagName);
  const info: UpdateInfo = {
    currentVersion,
    latestVersion: latest.version,
    hasUpdate: missed.length > 0,
    notes: buildAggregatedNotes(missed),
    releaseUrl: latest.htmlUrl || `https://github.com/${GITHUB_REPO}/releases`,
    assetUrl: `https://github.com/${GITHUB_REPO}/releases/download/${encodedTag}/trailboard-v${latest.version}.zip`,
    fallbackAssetUrl: `https://github.com/${GITHUB_REPO}/archive/refs/tags/${encodedTag}.zip`,
    sha256Url: `https://github.com/${GITHUB_REPO}/releases/download/${encodedTag}/SHA256SUMS.txt`,
    checkedAt,
  };
  cached = { at: Date.now(), info };
  return info;
}

async function runCheck(currentVersion: string): Promise<UpdateInfo> {
  const checkedAt = new Date().toISOString();
  try {
    const res = await getBuffer(RELEASES_API, GH_HEADERS, 12000);
    if (res.status === 403 || res.status === 429) {
      return await runAtomFallback(currentVersion, checkedAt);
    }
    if (res.status === 404) {
      const info: UpdateInfo = { currentVersion, latestVersion: currentVersion, hasUpdate: false, checkedAt };
      cached = { at: Date.now(), info };
      return info;
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`GitHub API 返回 HTTP ${res.status}`);
    }
    const raw = JSON.parse(res.body.toString('utf8')) as GitHubRelease[];
    const official = (Array.isArray(raw) ? raw : [])
      .filter((r) => !r.draft && !r.prerelease && parseSemver(String(r.tag_name || '')))
      .map((r) => ({ ...r, version: String(r.tag_name || '').replace(/^v/i, '') }))
      .sort((a, b) => compareSemver(b.version, a.version));

    if (official.length === 0) {
      const info: UpdateInfo = { currentVersion, latestVersion: currentVersion, hasUpdate: false, checkedAt };
      cached = { at: Date.now(), info };
      return info;
    }

    const latest = official[0];
    const missed = official.filter((r) => isNewerVersion(r.version, currentVersion));
    const assets = Array.isArray(latest.assets) ? latest.assets : [];
    const zipAsset = assets.find((a) => /^trailboard-v.*\.zip$/i.test(a.name));
    const shaAsset = assets.find((a) => a.name === 'SHA256SUMS.txt');
    const encodedTag = encodeURIComponent(String(latest.tag_name || `v${latest.version}`));
    const info: UpdateInfo = {
      currentVersion,
      latestVersion: latest.version,
      hasUpdate: missed.length > 0,
      notes: buildAggregatedNotes(missed),
      releaseUrl: latest.html_url || `https://github.com/${GITHUB_REPO}/releases`,
      assetUrl: zipAsset?.browser_download_url || latest.zipball_url,
      fallbackAssetUrl: `https://github.com/${GITHUB_REPO}/archive/refs/tags/${encodedTag}.zip`,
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
  if (info.fallbackAssetUrl) assertAllowedUrl(info.fallbackAssetUrl);
  if (info.sha256Url) assertAllowedUrl(info.sha256Url);

  const targetRoot = resolvePluginRoot();
  const normRoot = targetRoot.replace(/\\/g, '/').toLowerCase();
  const isInstalled = normRoot.includes('/.gemini/config/plugins/') || !fs.existsSync(path.join(targetRoot, 'src'));
  if (!isInstalled) {
    throw new UserError('当前直接从源码目录运行，请使用 git pull && npm run build 更新。');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trailboard-update-'));
  try {
    let zipRes = await getBuffer(info.assetUrl, { 'User-Agent': GH_HEADERS['User-Agent'] }, 60000);
    let usedFallbackArchive = false;
    if (zipRes.status === 404 && info.fallbackAssetUrl && info.fallbackAssetUrl !== info.assetUrl) {
      zipRes = await getBuffer(info.fallbackAssetUrl, { 'User-Agent': GH_HEADERS['User-Agent'] }, 60000);
      usedFallbackArchive = true;
    }
    if (zipRes.status < 200 || zipRes.status >= 300) {
      throw new UserError(`下载更新包失败 (HTTP ${zipRes.status})`);
    }

    if (!usedFallbackArchive && info.sha256Url) {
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
