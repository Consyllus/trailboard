// ---------- 共享额度日历（可选模块，沿用 v1 逻辑，仅所有者主密钥可访问） ----------

const META_START = '---FQH_META---';
const META_END = '---END_FQH_META---';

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

function buildCalendarTitle(memberName, tier, title, status) {
  const tag = tier === 'shared' ? '轻度' : '独占';
  const prefix = status === 'released' ? '[已释放]' : '';
  return prefix + '[' + (memberName || '成员') + '·' + tag + '] ' + (title || 'Antigravity 使用');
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
  let memberColor = (meta && meta.memberColor) || '#3b82f6';
  let modelHint = (meta && meta.modelHint) || '';

  if (isManaged && meta.title) {
    title = meta.title;
  } else if (!isManaged) {
    // 兼容在手机 Google 日历直接创建的事件
    const m = rawTitle.match(/^\[([^\]]+)\]\s*(.+)$/);
    if (m) {
      memberName = m[1];
      title = m[2];
    }
  }

  return {
    id: ev.getId(),
    title: title,
    rawTitle: rawTitle,
    start: ev.getStartTime().toISOString(),
    end: ev.getEndTime().toISOString(),
    allDay: ev.isAllDayEvent(),
    memberName: memberName,
    memberColor: memberColor,
    tier: tier,
    status: status,
    modelHint: modelHint,
    notes: cleanNotes,
    source: isManaged ? 'plugin' : 'google-calendar',
    updatedAt: ev.getLastUpdated ? ev.getLastUpdated().toISOString() : new Date().toISOString(),
  };
}

function handleList(cal, startIso, endIso) {
  const now = new Date();
  const start = startIso ? new Date(startIso) : new Date(now.getTime() - 7 * 86400000);
  const end = endIso ? new Date(endIso) : new Date(now.getTime() + 14 * 86400000);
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
  const start = new Date(body.start);
  const end = new Date(body.end);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
    throw new Error('无效的预约起止时间');
  }

  const tier = body.tier === 'shared' ? 'shared' : 'exclusive';
  const status = body.status || 'booked';
  const memberName = String(body.memberName || '成员').trim();
  const title = String(body.title || 'Antigravity 使用').trim();
  const memberColor = String(body.memberColor || '#3b82f6');
  const modelHint = String(body.modelHint || '').trim();
  const notes = String(body.notes || '').trim();

  // 服务端防重度撞车二次校验（除非显式 force=true）
  if (!body.force) {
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
    tier: tier,
    status: status,
    title: title,
    modelHint: modelHint,
  };
  const calTitle = buildCalendarTitle(memberName, tier, title, status);
  const description = buildDescription(notes, meta);
  const created = cal.createEvent(calTitle, start, end, { description: description });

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
  const start = body.start ? new Date(body.start) : new Date(current.start);
  const end = body.end ? new Date(body.end) : new Date(current.end);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
    throw new Error('无效的起止时间');
  }

  const memberName = body.memberName !== undefined ? String(body.memberName).trim() : current.memberName;
  const memberColor = body.memberColor !== undefined ? String(body.memberColor) : current.memberColor;
  const tier = body.tier !== undefined ? (body.tier === 'shared' ? 'shared' : 'exclusive') : current.tier;
  const status = body.status !== undefined ? String(body.status) : current.status;
  const title = body.title !== undefined ? String(body.title).trim() : current.title;
  const modelHint = body.modelHint !== undefined ? String(body.modelHint).trim() : current.modelHint;
  const notes = body.notes !== undefined ? String(body.notes).trim() : current.notes;

  const meta = {
    v: 1,
    memberName: memberName,
    memberColor: memberColor,
    tier: tier,
    status: status,
    title: title,
    modelHint: modelHint,
  };

  ev.setTime(start, end);
  ev.setTitle(buildCalendarTitle(memberName, tier, title, status));
  ev.setDescription(buildDescription(notes, meta));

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
  if (now > start && now < origEnd) {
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