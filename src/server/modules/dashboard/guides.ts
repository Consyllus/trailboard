import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { GuideDoc, GuideDocId } from '../../../shared/snapshot.js';
import { UserError } from '../../core/result.js';

const GUIDE_SPECS: Array<{ id: GuideDocId; label: string; rel: string }> = [
  { id: 'deploy', label: '协作后端部署指南', rel: 'apps-script/DEPLOY_GUIDE.md' },
  { id: 'script', label: 'Google Apps Script 源码', rel: 'apps-script/Code.gs' },
  { id: 'readme', label: '插件使用说明', rel: 'README.md' },
  { id: 'skill', label: 'Agent 协作约定', rel: 'skills/trailboard/SKILL.md' },
];

const here = path.dirname(fileURLToPath(import.meta.url));

export function resolvePluginRoot(): string {
  const candidates = [
    path.resolve(here, '..'),
    path.resolve(here, '..', '..'),
    path.resolve(here, '..', '..', '..', '..'),
    process.cwd(),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'apps-script', 'DEPLOY_GUIDE.md'))) return dir;
  }
  return candidates[0];
}

export function listGuides(): GuideDoc[] {
  const root = resolvePluginRoot();
  const out: GuideDoc[] = [];
  for (const spec of GUIDE_SPECS) {
    const absPath = path.join(root, spec.rel);
    if (!fs.existsSync(absPath)) continue;
    out.push({
      id: spec.id,
      label: spec.label,
      name: spec.rel,
      absPath,
      uri: pathToFileURL(absPath).href,
    });
  }
  return out;
}

export function readGuideContent(id: GuideDocId): string {
  const guide = listGuides().find((g) => g.id === id);
  if (!guide) throw new UserError(`找不到插件文档：${id}`);
  return fs.readFileSync(guide.absPath, 'utf8');
}
