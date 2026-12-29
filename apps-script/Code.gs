/**
 * 项目协作看板 · Google Apps Script 协作后端 v2
 * 本文件由 apps-script/src/*.gs 自动合并生成（npm run build:apps-script），请直接整份粘贴到 script.google.com。
 * 部署步骤见 apps-script/DEPLOY_GUIDE.md。
 */

/**
 * ==================== 配置区（请修改） ====================
 * Trailboard · Google Apps Script 协作后端 v2
 *
 * OWNER_SECRET：你的主密钥（只有你知道）。插件「设置 → 协作后端」里填同一个值。
 *   朋友不需要主密钥，他们用你分享的项目邀请码，只能访问被分享的那一个项目。
 * CALENDAR_ID：共享额度日历模块使用；留空自动找名为「家庭 / Family」的日历。
 * SPREADSHEET_ID / DRIVE_FOLDER_ID：留空会自动创建「Project Board 协作后端」表格和文档文件夹。
 */
const OWNER_SECRET = 'CHANGE_ME_TO_YOUR_SECRET';
const CALENDAR_ID = '';
const SPREADSHEET_ID = '';
const DRIVE_FOLDER_ID = '';
// =========================================================

const BACKEND_VERSION = 2;

// ---------- 路由与鉴权 ----------

function jsonOut(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function fail(message, extra) {
  const err = new Error(message);
  err.extra = extra || {};
  return err;
}

function assertConfigured() {
  if (!OWNER_SECRET || OWNER_SECRET === 'CHANGE_ME_TO_YOUR_SECRET') {
    throw fail('请先在 Code.gs 顶部修改 OWNER_SECRET 并重新部署');
  }
}

/** 兼容 v1：日历请求用 token 字段携带密钥 */
function isOwner(body) {
  const s = String(body.secret || body.token || '');
  return s.length > 0 && s === String(OWNER_SECRET);
}

function requireOwner(body) {
  if (!isOwner(body)) throw fail('主密钥校验失败 (unauthorized)');
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function handlePing(body) {
  requireOwner(body);
  const out = { ok: true, version: BACKEND_VERSION, projects: true, serverTime: new Date().toISOString() };
  try {
    const cal = resolveCalendar();
    out.calendarId = cal.getId();
    out.calendarName = cal.getName();
    out.timeZone = cal.getTimeZone();
  } catch (e) {
    // 日历不可用不影响项目功能
  }
  return out;
}

function route(body) {
  assertConfigured();
  const action = String(body.action || '');
  if (action === 'ping') return handlePing(body);
  if (action.indexOf('project.') === 0 || action.indexOf('timeline.') === 0 || action.indexOf('doc.') === 0) {
    return handleProjectAction(action, body);
  }
  return handleCalendarAction(action, body);
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    return jsonOut(route(JSON.parse(raw)));
  } catch (err) {
    return jsonOut(Object.assign({ ok: false, error: String(err && err.message ? err.message : err) }, (err && err.extra) || {}));
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    return jsonOut(route(Object.assign({ action: 'ping' }, params)));
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

// ---------- 表格存储（每张表第一行为表头） ----------

const SHEETS = {
  projects: ['id', 'token', 'title', 'owner', 'mainDoc', 'createdAt', 'updatedAt', 'deleted', 'repoUrl'],
  timeline: ['id', 'projectId', 'at', 'author', 'text', 'docs', 'source', 'conversationId'],
  members: ['projectId', 'name', 'role', 'joinedAt', 'lastSeenAt', 'running', 'runningAt'],
  docs: ['projectId', 'path', 'fileId', 'hash', 'mtime', 'size', 'updatedBy', 'deleted'],
};

function spreadsheet() {
  const props = PropertiesService.getScriptProperties();
  const id = SPREADSHEET_ID || props.getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.create('Project Board 协作后端');
  props.setProperty('SPREADSHEET_ID', ss.getId());
  return ss;
}

function sheet(name) {
  const ss = spreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange('A:Z').setNumberFormat('@'); // 全部按纯文本存，避免指纹 / 日期被自动转换
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);
    sh.setFrozenRows(1);
    const blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('工作表1');
    if (blank && ss.getSheets().length > 1) ss.deleteSheet(blank);
  } else if (sh.getLastColumn() < SHEETS[name].length) {
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);
  }
  return sh;
}

/** 读取整张表为对象数组；_row 为表格行号 */
function readRows(name) {
  const sh = sheet(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const headers = SHEETS[name];
  const values = sh.getRange(2, 1, last - 1, headers.length).getValues();
  return values.map(function (row, i) {
    const obj = { _row: i + 2 };
    headers.forEach(function (h, j) {
      obj[h] = row[j] instanceof Date ? row[j].toISOString() : row[j];
    });
    return obj;
  });
}

function toRow(name, obj) {
  return SHEETS[name].map(function (h) {
    const v = obj[h];
    if (v === undefined || v === null) return '';
    const s = typeof v === 'string' ? v : String(v);
    return /^[=+\-@]/.test(s) ? "'" + s : s; // 防止被当成公式
  });
}

function truthy(v) {
  return v === true || String(v).toUpperCase() === 'TRUE';
}

function appendRows(name, objs) {
  if (!objs.length) return;
  const sh = sheet(name);
  sh.getRange(sh.getLastRow() + 1, 1, objs.length, SHEETS[name].length).setValues(
    objs.map(function (o) {
      return toRow(name, o);
    })
  );
}

function updateRow(name, obj) {
  sheet(name).getRange(obj._row, 1, 1, SHEETS[name].length).setValues([toRow(name, obj)]);
}

function deleteRow(name, obj) {
  sheet(name).deleteRow(obj._row);
}

function sha256Hex(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes
    .map(function (b) {
      const v = (b + 256) % 256;
      return (v < 16 ? '0' : '') + v.toString(16);
    })
    .join('');
}

function newId(prefix) {
  return prefix + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function nowIso() {
  return new Date().toISOString();
}

// ---------- 项目共享：project.* / timeline.* ----------

const PRESENCE_TTL_MS = 3 * 60 * 1000;
const TIMELINE_LIMIT = 500;

function revoked(message) {
  return fail(message || '项目已停止共享或邀请码已失效', { code: 'revoked' });
}

/** 校验对某个项目的访问权：所有者主密钥或该项目令牌 */
function authProject(body, id) {
  const pid = String(id || body.id || '');
  const project = readRows('projects').filter(function (p) {
    return p.id === pid;
  })[0];
  if (!project) throw revoked('项目不存在');
  const owner = isOwner(body);
  if (!owner) {
    if (truthy(project.deleted)) throw revoked();
    if (!body.projectToken || String(body.projectToken) !== String(project.token)) throw revoked('邀请码已失效');
  }
  return { project: project, owner: owner };
}

function serializeTimeline(rows) {
  return rows
    .map(function (t) {
      const e = { id: t.id, at: t.at, author: t.author, text: t.text, source: t.source || 'agent' };
      if (t.docs) {
        try {
          e.docs = JSON.parse(t.docs);
        } catch (err) {
          // ignore
        }
      }
      if (t.conversationId) e.conversationId = t.conversationId;
      return e;
    })
    .sort(function (a, b) {
      return String(a.at).localeCompare(String(b.at));
    })
    .slice(-TIMELINE_LIMIT);
}

function serializeProject(project, includeToken) {
  const pid = project.id;
  const now = Date.now();
  const timeline = readRows('timeline').filter(function (t) {
    return t.projectId === pid;
  });
  const docs = readRows('docs')
    .filter(function (d) {
      return d.projectId === pid && !truthy(d.deleted);
    })
    .map(function (d) {
      return { path: d.path, hash: d.hash, mtime: d.mtime, size: Number(d.size || 0), updatedBy: d.updatedBy };
    });
  const members = readRows('members')
    .filter(function (m) {
      return m.projectId === pid;
    })
    .map(function (m) {
      const fresh = m.runningAt && now - new Date(m.runningAt).getTime() < PRESENCE_TTL_MS;
      return {
        name: m.name,
        role: m.role,
        joinedAt: m.joinedAt,
        lastSeenAt: m.lastSeenAt,
        running: fresh ? Number(m.running || 0) : 0,
        runningAt: m.runningAt,
      };
    });
  const out = {
    id: pid,
    title: project.title,
    owner: project.owner,
    mainDoc: project.mainDoc || undefined,
    repoUrl: project.repoUrl || undefined,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    deleted: truthy(project.deleted),
    timeline: serializeTimeline(timeline),
    docs: docs,
    members: members,
  };
  if (includeToken) out.token = project.token;
  return out;
}

/** 记录成员最近访问和 presence（本机运行中的对话数） */
function touchMember(pid, name, role, running) {
  if (!name) return;
  const rows = readRows('members').filter(function (m) {
    return m.projectId === pid && m.name === name;
  });
  const now = nowIso();
  if (rows.length) {
    const m = rows[0];
    m.lastSeenAt = now;
    if (running !== undefined) {
      m.running = Number(running || 0);
      m.runningAt = now;
    }
    updateRow('members', m);
  } else {
    appendRows('members', [
      { projectId: pid, name: name, role: role, joinedAt: now, lastSeenAt: now, running: Number(running || 0), runningAt: now },
    ]);
  }
}

function addTimelineEntries(pid, entries, fallbackAuthor) {
  const existing = {};
  readRows('timeline').forEach(function (t) {
    if (t.projectId === pid) existing[t.id] = true;
  });
  const fresh = (entries || [])
    .filter(function (e) {
      return e && e.id && !existing[e.id] && String(e.text || '').trim();
    })
    .map(function (e) {
      return {
        id: e.id,
        projectId: pid,
        at: e.at || nowIso(),
        author: e.author || fallbackAuthor || '成员',
        text: String(e.text).trim(),
        docs: e.docs && e.docs.length ? JSON.stringify(e.docs) : '',
        source: e.source || 'agent',
        conversationId: e.conversationId || '',
      };
    });
  appendRows('timeline', fresh);
  return fresh;
}

function handleProjectAction(action, body) {
  switch (action) {
    case 'project.publish':
      return withLock(function () {
        requireOwner(body);
        const now = nowIso();
        const project = {
          id: newId('rp'),
          token: Utilities.getUuid().replace(/-/g, ''),
          title: String(body.title || '未命名项目'),
          owner: String(body.owner || '所有者'),
          mainDoc: String(body.mainDoc || ''),
          repoUrl: String(body.repoUrl || ''),
          createdAt: now,
          updatedAt: now,
          deleted: 'FALSE',
        };
        appendRows('projects', [project]);
        appendRows('members', [{ projectId: project.id, name: project.owner, role: 'owner', joinedAt: now, lastSeenAt: now, running: 0, runningAt: '' }]);
        addTimelineEntries(project.id, body.timeline, project.owner);
        return { ok: true, project: serializeProject(readRows('projects').filter(function (p) { return p.id === project.id; })[0], true) };
      });

    case 'project.join':
      return withLock(function () {
        const a = authProject(body);
        touchMember(a.project.id, String(body.member || ''), a.owner ? 'owner' : 'collaborator');
        return { ok: true, project: serializeProject(a.project, a.owner) };
      });

    case 'project.pull':
      return withLock(function () {
        const presence = body.presence || {};
        const results = (body.items || []).map(function (item) {
          try {
            const a = authProject(Object.assign({}, item, { action: action }), item.id);
            touchMember(a.project.id, String(body.member || ''), a.owner ? 'owner' : 'collaborator', presence[item.id]);
            return { id: item.id, ok: true, project: serializeProject(a.project, a.owner) };
          } catch (err) {
            return Object.assign({ id: item.id, ok: false, error: String(err.message || err) }, err.extra || {});
          }
        });
        return { ok: true, projects: results };
      });

    case 'timeline.add':
      return withLock(function () {
        const a = authProject(body);
        const added = addTimelineEntries(a.project.id, body.entries, String(body.member || ''));
        a.project.updatedAt = nowIso();
        updateRow('projects', a.project);
        return { ok: true, entries: added.length };
      });

    case 'timeline.update':
      return withLock(function () {
        const a = authProject(body);
        const row = readRows('timeline').filter(function (t) {
          return t.projectId === a.project.id && t.id === body.entryId;
        })[0];
        if (!row) return { ok: true, missing: true };
        if (body.delete) deleteRow('timeline', row);
        else if (body.text !== undefined) {
          row.text = String(body.text).trim();
          updateRow('timeline', row);
        }
        return { ok: true };
      });

    case 'project.rename':
      return withLock(function () {
        requireOwner(body);
        const a = authProject(body);
        a.project.title = String(body.title || a.project.title);
        a.project.updatedAt = nowIso();
        updateRow('projects', a.project);
        return { ok: true };
      });

    case 'project.rotate':
      return withLock(function () {
        requireOwner(body);
        const a = authProject(body);
        a.project.token = Utilities.getUuid().replace(/-/g, '');
        updateRow('projects', a.project);
        return { ok: true, token: a.project.token };
      });

    case 'project.delete':
      return withLock(function () {
        requireOwner(body);
        const a = authProject(body);
        a.project.deleted = 'TRUE';
        a.project.updatedAt = nowIso();
        updateRow('projects', a.project);
        return { ok: true };
      });

    case 'project.leave':
      return withLock(function () {
        const a = authProject(body);
        readRows('members')
          .filter(function (m) {
            return m.projectId === a.project.id && m.name === body.member && m.role !== 'owner';
          })
          .reverse()
          .forEach(function (m) {
            deleteRow('members', m);
          });
        return { ok: true };
      });

    case 'doc.batch':
      return withLock(function () {
        const a = authProject(body);
        return handleDocBatch(a.project, body);
      });
  }
  throw fail('不支持的操作：' + action);
}

// ---------- 项目文档：存放在 Google Drive，每个项目一个文件夹 ----------

function docsRootFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = DRIVE_FOLDER_ID || props.getProperty('DRIVE_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  const folder = DriveApp.createFolder('Project Board 文档');
  props.setProperty('DRIVE_FOLDER_ID', folder.getId());
  return folder;
}

function projectFolder(project) {
  const root = docsRootFolder();
  const it = root.getFoldersByName(project.id);
  return it.hasNext() ? it.next() : root.createFolder(project.id);
}

function driveName(path) {
  return String(path).replace(/\//g, '__');
}

function readContent(fileId) {
  return DriveApp.getFileById(fileId).getBlob().getDataAsString('UTF-8');
}

/**
 * 批量同步：puts（带 baseHash 做乐观并发校验）、gets、deletes。
 * 后端当前版本与 baseHash 不一致时返回 conflict 和后端内容，由客户端生成冲突副本。
 */
function handleDocBatch(project, body) {
  const pid = project.id;
  const member = String(body.member || '');
  const rows = readRows('docs').filter(function (d) {
    return d.projectId === pid;
  });
  const current = function (path) {
    return rows.filter(function (d) {
      return d.path === path && !truthy(d.deleted);
    })[0];
  };
  const anyRow = function (path) {
    return rows.filter(function (d) {
      return d.path === path;
    })[0];
  };
  let folder = null;
  const getFolder = function () {
    folder = folder || projectFolder(project);
    return folder;
  };

  const puts = (body.puts || []).map(function (p) {
    try {
      const content = String(p.content || '');
      const hash = sha256Hex(content);
      const cur = current(p.path);
      if (cur && cur.hash !== hash && (p.baseHash || null) !== cur.hash) {
        return { path: p.path, ok: false, conflict: true, hash: cur.hash, content: readContent(cur.fileId) };
      }
      const row = anyRow(p.path);
      let fileId = row && row.fileId;
      if (fileId) {
        try {
          const file = DriveApp.getFileById(fileId);
          file.setContent(content);
          if (file.isTrashed()) file.setTrashed(false);
        } catch (e) {
          fileId = '';
        }
      }
      if (!fileId) fileId = getFolder().createFile(driveName(p.path), content, 'text/markdown').getId();
      const next = { projectId: pid, path: p.path, fileId: fileId, hash: hash, mtime: nowIso(), size: content.length, updatedBy: member, deleted: 'FALSE' };
      if (row) {
        next._row = row._row;
        updateRow('docs', next);
        Object.assign(row, next);
      } else {
        appendRows('docs', [next]);
        rows.push(next);
      }
      return { path: p.path, ok: true, hash: hash };
    } catch (err) {
      return { path: p.path, ok: false, error: String(err.message || err) };
    }
  });

  const gets = (body.gets || []).map(function (path) {
    const cur = current(path);
    if (!cur) return { path: path, ok: false, error: '文档不存在' };
    try {
      return { path: path, ok: true, content: readContent(cur.fileId), hash: cur.hash };
    } catch (err) {
      return { path: path, ok: false, error: String(err.message || err) };
    }
  });

  const deletes = (body.deletes || []).map(function (d) {
    const cur = current(d.path);
    if (!cur) return { path: d.path, ok: true };
    if (d.baseHash && d.baseHash !== cur.hash) return { path: d.path, ok: false, conflict: true };
    try {
      DriveApp.getFileById(cur.fileId).setTrashed(true);
    } catch (e) {
      // 文件已不存在
    }
    cur.deleted = 'TRUE';
    cur.updatedBy = member;
    cur.mtime = nowIso();
    updateRow('docs', cur);
    return { path: d.path, ok: true };
  });

  return { ok: true, puts: puts, gets: gets, deletes: deletes };
}

// ---------- 共享额度日历 / 项目时间轴（可选模块，向下兼容 v1，仅所有者主密钥可访问） ----------

const META_START = '---FQH_META---';
const META_END = '---END_FQH_META---';

const ACCENT_HEX_MAP = {
  sky: '#0ea5e9',
  violet: '#8b5cf6',
  amber: '#f59e0b',
  emerald: '#10b981',
  rose: '#f43f5e',
};

function resolveAccentName(accent, color) {
  if (accent && ACCENT_HEX_MAP[accent]) return accent;
  const c = String(color || '').trim().toLowerCase();
  if (c === '#8b5cf6' || c === '#6366f1' || c === '#a855f7') return 'violet';
  if (c === '#f59e0b' || c === '#eab308' || c === '#f97316') return 'amber';
  if (c === '#10b981' || c === '#22c55e' || c === '#14b8a6') return 'emerald';
  if (c === '#f43f5e' || c === '#ec4899' || c === '#ef4444') return 'rose';
  return 'sky';
}

function accentToGoogleEventColor(accent) {
  if (typeof CalendarApp === 'undefined' || !CalendarApp.EventColor) return null;
  if (accent === 'violet') return CalendarApp.EventColor.MAUVE;
  if (accent === 'amber') return CalendarApp.EventColor.YELLOW;
  if (accent === 'emerald') return CalendarApp.EventColor.PALE_GREEN;
  if (accent === 'rose') return CalendarApp.EventColor.PALE_RED;
  return CalendarApp.EventColor.CYAN;
}

function googleEventColorToAccent(colorValue) {
  if (!colorValue || typeof CalendarApp === 'undefined' || !CalendarApp.EventColor) return null;
  const c = String(colorValue);
  const EC = CalendarApp.EventColor;
  if (c === String(EC.MAUVE)) return 'violet';
  if (c === String(EC.YELLOW) || c === String(EC.ORANGE)) return 'amber';
  if (c === String(EC.PALE_GREEN) || c === String(EC.GREEN)) return 'emerald';
  if (c === String(EC.PALE_RED) || c === String(EC.RED)) return 'rose';
  if (c === String(EC.CYAN) || c === String(EC.BLUE) || c === String(EC.PALE_BLUE)) return 'sky';
  return null;
}

function clampProgressValue(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (isNaN(n)) return undefined;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** 兼容 24:00 写法：后台自动规范为当日 23:59 */
function normalizeTime24Iso(value) {
  return String(value || '').replace(/([T\s])24:00(:00(\.000)?)?(?=$|[Zz]|[+-]\d{2}:?\d{2})/, '$123:59$2');
}

function applyEventColorSafe(ev, accent) {
  try {
    const gc = accentToGoogleEventColor(accent);
    if (gc && ev.setColor) ev.setColor(gc);
  } catch (err) {
    // 部分只读或受限日历不支持单独设色，静默忽略
  }
}

function resolveCalendar() {
  if (CALENDAR_ID && CALENDAR_ID.trim()) {
    const cal = CalendarApp.getCalendarById(CALENDAR_ID.trim());
    if (!cal) {
      throw new Error('找不到指定的 CALENDAR_ID，请检查日历 ID 及读写权限');
    }
    return cal;
  }

  // 自动优先匹配 Google One 家庭组共享日历
  const all = CalendarApp.getAllCalendars();
  for (let i = 0; i < all.length; i++) {
    const c = all[i];
    const id = String(c.getId() || '').toLowerCase();
    const name = String(c.getName() || '').trim();
    if (
      id.indexOf('family') === 0 ||
      name === '家庭' ||
      name === '家庭组' ||
      name.toLowerCase() === 'family'
    ) {
      return c;
    }
  }

  return CalendarApp.getDefaultCalendar();
}

function parseMetaFromDescription(rawDesc) {
  const desc = String(rawDesc || '');
  const sIdx = desc.indexOf(META_START);
  const eIdx = desc.indexOf(META_END);
  if (sIdx === -1 || eIdx === -1 || eIdx <= sIdx) {
    return { meta: null, cleanNotes: desc.trim() };
  }
  const jsonPart = desc.slice(sIdx + META_START.length, eIdx).trim();
  const before = desc.slice(0, sIdx).trim();
  const after = desc.slice(eIdx + META_END.length).trim();
  const cleanNotes = [before, after].filter(Boolean).join('\n').trim();
  try {
    return { meta: JSON.parse(jsonPart), cleanNotes };
  } catch (err) {
    return { meta: null, cleanNotes: desc.trim() };
  }
}

function buildDescription(notes, meta) {
  const safeNotes = String(notes || '').trim();
  const metaBlock = META_START + '\n' + JSON.stringify(meta) + '\n' + META_END;
  return safeNotes ? (safeNotes + '\n\n' + metaBlock) : metaBlock;
}

function buildCalendarTitle(memberName, tier, title, status, progress, milestone) {
  const tag = tier === 'shared' ? '轻度' : '独占';
  const prefix = status === 'released' ? '[已释放]' : '';
  const pct = typeof progress === 'number' && !isNaN(progress) && progress > 0
    ? '·' + Math.max(0, Math.min(100, Math.round(progress))) + '%'
    : '';
  const suffix = milestone ? ' ◆' : '';
  return prefix + '[' + (memberName || '成员') + '·' + tag + pct + '] ' + (title || 'Antigravity 使用') + suffix;
}

function serializeEvent(ev) {
  const rawTitle = String(ev.getTitle() || '');
  const { meta, cleanNotes } = parseMetaFromDescription(ev.getDescription());
  const creators = ev.getCreators ? ev.getCreators() : [];
  const fallbackMember = creators && creators.length > 0
    ? String(creators[0]).split('@')[0]
    : 'Google日历';

  const isManaged = Boolean(meta && meta.v);
  let title = rawTitle;
  let memberName = (meta && meta.memberName) || fallbackMember;
  let tier = (meta && meta.tier) || 'exclusive';
  let status = (meta && meta.status) || 'booked';
  let memberColor = (meta && meta.memberColor) || '';
  let accent = (meta && meta.accent) || '';
  let modelHint = (meta && meta.modelHint) || '';
  let progress = meta ? clampProgressValue(meta.progress) : undefined;
  let milestone = meta ? Boolean(meta.milestone) : false;

  if (isManaged && meta.title) {
    title = meta.title;
  } else if (!isManaged) {
    // 兼容在手机/网页 Google 日历直接创建的事件：[成员·轻度·60%] 任务名 ◆
    let rest = rawTitle.trim();
    if (rest.indexOf('[已释放]') === 0) {
      status = 'released';
      rest = rest.slice('[已释放]'.length).trim();
    }
    const m = rest.match(/^\[([^\]]+)\]\s*(.+)$/);
    if (m) {
      const parts = m[1].split(/[·|\/]/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (parts.length > 0) memberName = parts[0];
      for (let i = 1; i < parts.length; i++) {
        const p = parts[i];
        if (p === '轻度' || p.toLowerCase() === 'shared') tier = 'shared';
        else if (p === '独占' || p.toLowerCase() === 'exclusive') tier = 'exclusive';
        else if (/^\d{1,3}%$/.test(p)) progress = clampProgressValue(parseInt(p, 10));
      }
      rest = m[2].trim();
    }
    if (/[◆◇]\s*$/.test(rest) || /#milestone\b/i.test(rest) || /\[里程碑\]/.test(rest)) {
      milestone = true;
      rest = rest.replace(/[◆◇]\s*$/, '').replace(/#milestone\b/ig, '').replace(/\[里程碑\]/g, '').trim();
    }
    if (progress === undefined) {
      const titlePct = rest.match(/\b(\d{1,3})%\s*$/);
      if (titlePct) {
        progress = clampProgressValue(parseInt(titlePct[1], 10));
        rest = rest.slice(0, titlePct.index).trim();
      }
    }
    if (!milestone && (/#milestone\b/i.test(cleanNotes) || /\[里程碑\]/.test(cleanNotes))) {
      milestone = true;
    }
    if (progress === undefined) {
      const descPct = cleanNotes.match(/(?:进度|progress)\s*[:：]\s*(\d{1,3})%/i);
      if (descPct) progress = clampProgressValue(parseInt(descPct[1], 10));
    }
    title = rest || rawTitle;

    // 尝试根据 Google 日历原生颜色推导语义色板
    try {
      const gAccent = ev.getColor ? googleEventColorToAccent(ev.getColor()) : null;
      if (gAccent) {
        accent = gAccent;
        memberColor = ACCENT_HEX_MAP[gAccent];
      }
    } catch (err) {}
  }

  accent = resolveAccentName(accent, memberColor);
  if (!memberColor) memberColor = ACCENT_HEX_MAP[accent] || '#0ea5e9';

  const result = {
    id: ev.getId(),
    title: title,
    rawTitle: rawTitle,
    start: ev.getStartTime().toISOString(),
    end: ev.getEndTime().toISOString(),
    allDay: ev.isAllDayEvent(),
    memberName: memberName,
    memberColor: memberColor,
    accent: accent,
    tier: tier,
    status: status,
    modelHint: modelHint,
    notes: cleanNotes,
    milestone: milestone,
    source: isManaged ? 'plugin' : 'google-calendar',
    updatedAt: ev.getLastUpdated ? ev.getLastUpdated().toISOString() : new Date().toISOString(),
  };
  if (progress !== undefined) result.progress = progress;
  return result;
}

function handleList(cal, startIso, endIso) {
  const now = new Date();
  const start = startIso ? new Date(startIso) : new Date(now.getTime() - 14 * 86400000);
  const end = endIso ? new Date(endIso) : new Date(now.getTime() + 70 * 86400000);
  const events = cal.getEvents(start, end);
  return {
    ok: true,
    calendarId: cal.getId(),
    calendarName: cal.getName(),
    timeZone: cal.getTimeZone(),
    events: events.map(serializeEvent),
  };
}

function handleCreate(cal, body) {
  const start = new Date(normalizeTime24Iso(body.start));
  const end = new Date(normalizeTime24Iso(body.end));
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
    throw new Error('无效的预约起止时间');
  }

  const allDay = Boolean(body.allDay);
  const tier = body.tier === 'shared' ? 'shared' : 'exclusive';
  const status = body.status || 'booked';
  const memberName = String(body.memberName || '成员').trim();
  const title = String(body.title || 'Antigravity 使用').trim();
  const accent = resolveAccentName(body.accent, body.memberColor);
  const memberColor = String(body.memberColor || ACCENT_HEX_MAP[accent]);
  const modelHint = String(body.modelHint || '').trim();
  const notes = String(body.notes || '').trim();
  const progress = clampProgressValue(body.progress);
  const milestone = Boolean(body.milestone);

  // 服务端防重度撞车二次校验（全天排期与显式 force=true 除外）
  if (!body.force && !allDay) {
    const overlapping = cal.getEvents(start, end).map(serializeEvent).filter(function (e) {
      return e.status !== 'released' && !e.allDay;
    });
    const hardConflicts = overlapping.filter(function (e) {
      return tier === 'exclusive' || e.tier === 'exclusive';
    });
    if (hardConflicts.length > 0) {
      return {
        ok: false,
        conflict: true,
        error: '该时段与已有独占预约冲突',
        conflicts: hardConflicts,
      };
    }
  }

  const meta = {
    v: 1,
    memberName: memberName,
    memberColor: memberColor,
    accent: accent,
    tier: tier,
    status: status,
    title: title,
    modelHint: modelHint,
    milestone: milestone,
  };
  if (progress !== undefined) meta.progress = progress;

  const calTitle = buildCalendarTitle(memberName, tier, title, status, progress, milestone);
  const description = buildDescription(notes, meta);
  let created;
  if (allDay) {
    const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    created = diffDays > 1
      ? cal.createAllDayEvent(calTitle, start, end, { description: description })
      : cal.createAllDayEvent(calTitle, start, { description: description });
  } else {
    created = cal.createEvent(calTitle, start, end, { description: description });
  }
  applyEventColorSafe(created, accent);

  return {
    ok: true,
    calendarId: cal.getId(),
    calendarName: cal.getName(),
    event: serializeEvent(created),
  };
}

function handleUpdate(cal, body) {
  const id = String(body.id || '').trim();
  if (!id) throw new Error('缺少事件 ID');
  const ev = cal.getEventById(id);
  if (!ev) throw new Error('找不到对应的日历事件（可能已被他人删除）');

  const current = serializeEvent(ev);
  const start = body.start ? new Date(normalizeTime24Iso(body.start)) : new Date(current.start);
  const end = body.end ? new Date(normalizeTime24Iso(body.end)) : new Date(current.end);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
    throw new Error('无效的起止时间');
  }

  const allDay = body.allDay !== undefined ? Boolean(body.allDay) : Boolean(current.allDay);
  const memberName = body.memberName !== undefined ? String(body.memberName).trim() : current.memberName;
  const memberColor = body.memberColor !== undefined ? String(body.memberColor) : current.memberColor;
  const accent = resolveAccentName(body.accent !== undefined ? body.accent : current.accent, memberColor);
  const tier = body.tier !== undefined ? (body.tier === 'shared' ? 'shared' : 'exclusive') : current.tier;
  const status = body.status !== undefined ? String(body.status) : current.status;
  const title = body.title !== undefined ? String(body.title).trim() : current.title;
  const modelHint = body.modelHint !== undefined ? String(body.modelHint).trim() : current.modelHint;
  const notes = body.notes !== undefined ? String(body.notes).trim() : current.notes;
  const progress = body.progress === null
    ? undefined
    : body.progress !== undefined
      ? clampProgressValue(body.progress)
      : current.progress;
  const milestone = body.milestone !== undefined ? Boolean(body.milestone) : Boolean(current.milestone);

  const meta = {
    v: 1,
    memberName: memberName,
    memberColor: memberColor,
    accent: accent,
    tier: tier,
    status: status,
    title: title,
    modelHint: modelHint,
    milestone: milestone,
  };
  if (progress !== undefined) meta.progress = progress;

  if (allDay) {
    const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    if (diffDays > 1 && ev.setAllDayDates) ev.setAllDayDates(start, end);
    else if (ev.setAllDayDate) ev.setAllDayDate(start);
  } else {
    ev.setTime(start, end);
  }
  ev.setTitle(buildCalendarTitle(memberName, tier, title, status, progress, milestone));
  ev.setDescription(buildDescription(notes, meta));
  applyEventColorSafe(ev, accent);

  return {
    ok: true,
    event: serializeEvent(ev),
  };
}

function handleRelease(cal, body) {
  const id = String(body.id || '').trim();
  if (!id) throw new Error('缺少事件 ID');
  const ev = cal.getEventById(id);
  if (!ev) throw new Error('找不到对应的日历事件');

  const current = serializeEvent(ev);
  const now = new Date();
  const start = new Date(current.start);
  const origEnd = new Date(current.end);

  // 如果已经开始且尚未结束，把结束时间提前到当前时刻（至少保留 1 分钟以便记录）
  let newEnd = origEnd;
  if (!current.allDay && now > start && now < origEnd) {
    newEnd = new Date(Math.max(start.getTime() + 60000, now.getTime()));
  }

  return handleUpdate(cal, {
    id: id,
    start: start.toISOString(),
    end: newEnd.toISOString(),
    status: 'released',
  });
}

function handleDelete(cal, body) {
  const id = String(body.id || '').trim();
  if (!id) throw new Error('缺少事件 ID');
  const ev = cal.getEventById(id);
  if (!ev) return { ok: true, deleted: false };
  ev.deleteEvent();
  return { ok: true, deleted: true };
}

function handleCalendarAction(action, body) {
  requireOwner(body);
  const cal = resolveCalendar();
  if (action === 'list') return handleList(cal, body.start, body.end);
  if (action === 'create') return handleCreate(cal, body);
  if (action === 'update') return handleUpdate(cal, body);
  if (action === 'release') return handleRelease(cal, body);
  if (action === 'delete') return handleDelete(cal, body);
  throw fail('不支持的操作：' + action);
}
