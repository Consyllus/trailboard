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
