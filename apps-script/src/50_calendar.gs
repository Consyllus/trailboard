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