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
