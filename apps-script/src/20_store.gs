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
