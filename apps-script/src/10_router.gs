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
