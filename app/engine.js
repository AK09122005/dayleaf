/*
 * Dayleaf — pure habit logic (no DOM, no storage).
 * Runs in the browser (window.DayleafEngine) and in Node (module.exports) for tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DayleafEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const APP_VERSION = '1.0.0';
  const BACKUP_FORMAT = 'dayleaf-backup';
  const VERSION = 1;
  const FREE_HABIT_LIMIT = 3;
  const PRO_PRODUCT_ID = 'dayleaf_pro';
  const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
  const WEEKDAYS = [1, 2, 3, 4, 5];
  const WEEKENDS = [0, 6];
  const DAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_ORDER_MONDAY = [1, 2, 3, 4, 5, 6, 0];

  const COLORS = {
    forest: { name: 'Forest', hex: '#2F6B4F' },
    teal: { name: 'Teal', hex: '#177E89' },
    amber: { name: 'Amber', hex: '#C47A16' },
    coral: { name: 'Coral', hex: '#D65C45' },
    berry: { name: 'Berry', hex: '#B5466B' },
    plum: { name: 'Plum', hex: '#7A4C95' },
    ocean: { name: 'Ocean', hex: '#3A6EA5' },
    moss: { name: 'Moss', hex: '#668A2C' }
  };

  const EMOJIS = [
    '🌱', '📖', '💧', '🏃', '🧘', '🌙', '✍️', '🥗',
    '💪', '🚶', '🧹', '💊', '🎸', '🎨', '🧠', '☀️',
    '🙏', '💤', '📵', '🚭', '🧴', '🦷', '💰', '📚',
    '🚴', '🏊', '🍎', '☕', '🎯', '❤️', '🧺', '🌿'
  ];

  const STARTERS = [
    {
      key: 'read',
      name: 'Read 10 pages',
      emoji: '📖',
      color: 'amber',
      days: ALL_DAYS.slice(),
      goal: { type: 'count', target: 10, unit: 'pages' }
    },
    {
      key: 'water',
      name: 'Drink 8 glasses of water',
      emoji: '💧',
      color: 'teal',
      days: ALL_DAYS.slice(),
      goal: { type: 'count', target: 8, unit: 'glasses' }
    },
    {
      key: 'walk',
      name: 'Walk 20 minutes',
      emoji: '🚶',
      color: 'forest',
      days: ALL_DAYS.slice(),
      goal: { type: 'check', target: 1, unit: '' }
    },
    {
      key: 'meditate',
      name: 'Meditate for 5 minutes',
      emoji: '🧘',
      color: 'plum',
      days: ALL_DAYS.slice(),
      goal: { type: 'check', target: 1, unit: '' }
    },
    {
      key: 'sleep',
      name: 'Lights out by 11 PM',
      emoji: '🌙',
      color: 'ocean',
      days: ALL_DAYS.slice(),
      goal: { type: 'check', target: 1, unit: '' }
    },
    {
      key: 'journal',
      name: 'Write one journal entry',
      emoji: '✍️',
      color: 'coral',
      days: ALL_DAYS.slice(),
      goal: { type: 'check', target: 1, unit: '' }
    }
  ];

  /* ------------------------------------------------------------------ */
  /* Dates                                                               */
  /* ------------------------------------------------------------------ */

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toKey(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function fromKey(key) {
    const parts = String(key).split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  }

  function isDateKey(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    const parts = key.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    return d.getFullYear() === parts[0] && d.getMonth() === parts[1] - 1 && d.getDate() === parts[2];
  }

  function todayKey(now) {
    if (typeof now === 'string' && isDateKey(now)) return now;
    return toKey(now instanceof Date ? now : new Date());
  }

  function addDays(key, n) {
    const d = fromKey(key);
    d.setDate(d.getDate() + n);
    return toKey(d);
  }

  function diffDays(a, b) {
    return Math.round((fromKey(a).getTime() - fromKey(b).getTime()) / 86400000);
  }

  function dayOfWeek(key) {
    return fromKey(key).getDay();
  }

  function startOfWeek(key, weekStart) {
    const ws = weekStart === 0 ? 0 : 1;
    const offset = (dayOfWeek(key) - ws + 7) % 7;
    return addDays(key, -offset);
  }

  function parseReminder(value) {
    if (typeof value !== 'string') return null;
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
    return m ? value : null;
  }

  function formatReminder(value) {
    const parsed = parseReminder(value);
    if (!parsed) return '';
    const h = Number(parsed.slice(0, 2));
    const m = parsed.slice(3, 5);
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + m + ' ' + suffix;
  }

  /* ------------------------------------------------------------------ */
  /* State creation & validation                                         */
  /* ------------------------------------------------------------------ */

  function createDefaultState() {
    return {
      version: VERSION,
      profile: { name: '' },
      settings: { theme: 'system', weekStart: 1, onboarded: false },
      habits: [],
      logs: {}
    };
  }

  function makeId() {
    return 'h_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function normalizeDays(days) {
    if (!Array.isArray(days)) return ALL_DAYS.slice();
    const set = new Set(days.filter(function (d) { return Number.isInteger(d) && d >= 0 && d <= 6; }));
    const out = ALL_DAYS.filter(function (d) { return set.has(d); });
    return out.length ? out : ALL_DAYS.slice();
  }

  function sameDays(a, b) {
    return a.length === b.length && a.every(function (d, i) { return d === b[i]; });
  }

  function scheduleLabel(days) {
    const norm = normalizeDays(days);
    if (norm.length === 7) return 'Every day';
    if (sameDays(norm, WEEKDAYS)) return 'Weekdays';
    if (sameDays(norm, WEEKENDS)) return 'Weekends';
    return norm.map(function (d) { return DAY_SHORT[d]; }).join(' ');
  }

  function habitTarget(habit) {
    if (habit && habit.goal && habit.goal.type === 'count') {
      const t = Math.round(Number(habit.goal.target));
      return Math.min(50, Math.max(2, Number.isFinite(t) ? t : 2));
    }
    return 1;
  }

  function isScheduled(habit, key) {
    return !!(habit && Array.isArray(habit.days) && habit.days.indexOf(dayOfWeek(key)) !== -1);
  }

  function sanitizeHabit(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
    if (!name) return null;

    let id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(raw.id) ? raw.id : fallbackId;
    const color = typeof raw.color === 'string' && Object.prototype.hasOwnProperty.call(COLORS, raw.color) ? raw.color : 'forest';
    const days = normalizeDays(raw.days);
    const goalRaw = raw.goal && typeof raw.goal === 'object' ? raw.goal : {};
    const isCount = goalRaw.type === 'count';
    let target = 1;
    if (isCount) {
      const t = Math.round(Number(goalRaw.target));
      target = Math.min(50, Math.max(2, Number.isFinite(t) ? t : 2));
    }
    const unit = isCount && typeof goalRaw.unit === 'string' ? goalRaw.unit.trim().slice(0, 14) : '';
    const today = todayKey();
    const created = isDateKey(raw.createdAt) ? raw.createdAt : today;
    return {
      id: id,
      name: name,
      emoji: typeof raw.emoji === 'string' && raw.emoji.trim() ? Array.from(raw.emoji.trim()).slice(0, 4).join('') : '🌱',
      color: color,
      days: days,
      goal: { type: isCount ? 'count' : 'check', target: target, unit: unit },
      reminder: parseReminder(raw.reminder),
      createdAt: created > today ? today : created
    };
  }

  function extractBackup(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('That does not look like a Dayleaf backup.');
    }
    if (raw.format === BACKUP_FORMAT) {
      const v = Number(raw.version);
      if (Number.isFinite(v) && v > VERSION) {
        throw new Error('This backup was made with a newer version of Dayleaf.');
      }
      return raw.data && typeof raw.data === 'object' ? raw.data : null;
    }
    // Be forgiving with a raw state object too.
    if (Object.prototype.hasOwnProperty.call(raw, 'habits')) return raw;
    return null;
  }

  /**
   * Validate and clean any untrusted state (localStorage or import).
   * Throws a user-readable Error if nothing usable is found.
   */
  function sanitizeState(raw) {
    const source = extractBackup(raw);
    if (!source) throw new Error('That does not look like a Dayleaf backup.');
    if (!Array.isArray(source.habits)) throw new Error('That backup has no habits list.');

    const state = createDefaultState();
    const profile = source.profile && typeof source.profile === 'object' ? source.profile : {};
    state.profile.name = typeof profile.name === 'string'
      ? profile.name.trim().replace(/\s+/g, ' ').slice(0, 24)
      : '';

    const settings = source.settings && typeof source.settings === 'object' ? source.settings : {};
    state.settings.theme = ['system', 'light', 'dark'].indexOf(settings.theme) !== -1 ? settings.theme : 'system';
    state.settings.weekStart = settings.weekStart === 0 ? 0 : 1;
    state.settings.onboarded = typeof settings.onboarded === 'boolean'
      ? settings.onboarded
      : (source.habits.length > 0 || !!state.profile.name);

    const ids = new Set();
    const logsIn = source.logs && typeof source.logs === 'object' ? source.logs : {};
    const today = todayKey();

    source.habits.forEach(function (entry, index) {
      let seed = 'h_' + (index + 1);
      while (ids.has(seed)) seed += '_';
      const habit = sanitizeHabit(entry, seed);
      if (!habit) return;
      if (ids.has(habit.id)) habit.id = makeId();
      while (ids.has(habit.id)) habit.id = makeId();
      ids.add(habit.id);
      state.habits.push(habit);

      const rawLogs = logsIn[entry && entry.id] && typeof logsIn[entry.id] === 'object' ? logsIn[entry.id] : {};
      const target = habitTarget(habit);
      const cleanLogs = {};
      Object.keys(rawLogs).forEach(function (key) {
        if (!isDateKey(key) || key > today) return;
        const rec = rawLogs[key];
        const val = rec && typeof rec === 'object' ? Math.round(Number(rec.v)) : NaN;
        if (!Number.isFinite(val) || val <= 0) return;
        cleanLogs[key] = { v: Math.min(target, val) };
      });
      if (Object.keys(cleanLogs).length) state.logs[habit.id] = cleanLogs;
    });

    if (source.habits.length > 0 && state.habits.length === 0) {
      throw new Error('No readable habits were found in that backup.');
    }
    return state;
  }

  function makeBackup(state, now) {
    const stamp = now instanceof Date ? now : new Date();
    return {
      format: BACKUP_FORMAT,
      version: VERSION,
      appVersion: APP_VERSION,
      exportedAt: stamp.toISOString(),
      data: state
    };
  }

  function createHabit(fields, today) {
    const day = todayKey(today);
    const src = fields || {};
    const goal = src.goal && src.goal.type === 'count'
      ? { type: 'count', target: Math.min(50, Math.max(2, Math.round(Number(src.goal.target) || 2))), unit: String(src.goal.unit || '').trim().slice(0, 14) }
      : { type: 'check', target: 1, unit: '' };
    return {
      id: src.id || makeId(),
      name: String(src.name || '').trim().replace(/\s+/g, ' ').slice(0, 40),
      emoji: src.emoji || '🌱',
      color: Object.prototype.hasOwnProperty.call(COLORS, src.color) ? src.color : 'forest',
      days: normalizeDays(src.days),
      goal: goal,
      reminder: parseReminder(src.reminder),
      createdAt: day
    };
  }

  function habitFromStarter(starter, today) {
    const tpl = STARTERS.find(function (s) { return s.key === starter; }) || STARTERS[0];
    return createHabit({
      name: tpl.name,
      emoji: tpl.emoji,
      color: tpl.color,
      days: tpl.days,
      goal: tpl.goal
    }, today);
  }

  /* ------------------------------------------------------------------ */
  /* Check-ins                                                           */
  /* ------------------------------------------------------------------ */

  function findHabit(state, habitId) {
    for (let i = 0; i < state.habits.length; i++) {
      if (state.habits[i].id === habitId) return state.habits[i];
    }
    return null;
  }

  function logValue(state, habitId, key) {
    const log = state.logs && state.logs[habitId] && state.logs[habitId][key];
    const v = log ? Number(log.v) : 0;
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  function isDone(state, habit, key) {
    const h = typeof habit === 'string' ? findHabit(state, habit) : habit;
    if (!h) return false;
    return logValue(state, h.id, key) >= habitTarget(h);
  }

  /**
   * Toggle (check goal) or add one step (count goal). Tapping a finished count
   * habit resets it to zero. Mutates state.logs; UI re-renders from state.
   */
  function recordProgress(state, habitId, key) {
    const habit = findHabit(state, habitId);
    if (!habit) return { ok: false };
    const target = habitTarget(habit);
    const before = logValue(state, habitId, key);
    let next;
    if (target === 1) next = before >= 1 ? 0 : 1;
    else next = before >= target ? 0 : Math.min(target, before + 1);

    if (next <= 0) {
      if (state.logs[habitId]) {
        delete state.logs[habitId][key];
        if (Object.keys(state.logs[habitId]).length === 0) delete state.logs[habitId];
      }
    } else {
      if (!state.logs[habitId]) state.logs[habitId] = {};
      state.logs[habitId][key] = { v: next };
    }
    return {
      ok: true,
      value: next,
      target: target,
      done: next >= target,
      justCompleted: next >= target && before < target,
      reset: next === 0 && before > 0,
      emoji: habit.emoji,
      name: habit.name
    };
  }

  /* ------------------------------------------------------------------ */
  /* Derived stats                                                       */
  /* ------------------------------------------------------------------ */

  function activeHabitsForDay(state, key) {
    return state.habits.filter(function (h) { return h.createdAt <= key && isScheduled(h, key); });
  }

  function dayStats(state, key) {
    const list = activeHabitsForDay(state, key);
    let done = 0;
    list.forEach(function (h) { if (isDone(state, h, key)) done++; });
    const total = list.length;
    return {
      key: key,
      done: done,
      total: total,
      ratio: total ? done / total : 0,
      perfect: total > 0 && done === total,
      empty: total === 0
    };
  }

  function levelFor(done, total) {
    if (!total || done <= 0) return 0;
    const ratio = done / total;
    if (ratio >= 1) return 4;
    if (ratio >= 0.67) return 3;
    if (ratio >= 0.34) return 2;
    return 1;
  }

  function currentStreak(state, habitId, today) {
    const day = todayKey(today);
    const habit = typeof habitId === 'string' ? findHabit(state, habitId) : habitId;
    if (!habit || habit.createdAt > day) return 0;
    let cursor = day;
    // A scheduled habit that is not yet done today keeps yesterday's streak alive.
    if (isScheduled(habit, cursor) && !isDone(state, habit, cursor)) cursor = addDays(cursor, -1);
    let streak = 0;
    let guard = 0;
    while (cursor >= habit.createdAt && guard < 4000) {
      guard++;
      if (isScheduled(habit, cursor)) {
        if (isDone(state, habit, cursor)) streak++;
        else break;
      }
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function earliestLogKey(state, habitId) {
    const logs = state.logs[habitId];
    if (!logs) return null;
    const keys = Object.keys(logs).filter(function (k) { return logs[k] && logs[k].v > 0; }).sort();
    return keys.length ? keys[0] : null;
  }

  function bestStreak(state, habitId, today) {
    const day = todayKey(today);
    const habit = typeof habitId === 'string' ? findHabit(state, habitId) : habitId;
    if (!habit) return 0;
    const firstLog = earliestLogKey(state, habit.id);
    let cursor = habit.createdAt;
    if (firstLog && firstLog < cursor) cursor = firstLog;
    if (cursor > day) return 0;
    let best = 0;
    let run = 0;
    let guard = 0;
    while (cursor <= day && guard < 20000) {
      guard++;
      if (isScheduled(habit, cursor)) {
        if (isDone(state, habit, cursor)) {
          run++;
          if (run > best) best = run;
        } else {
          run = 0;
        }
      }
      cursor = addDays(cursor, 1);
    }
    return best;
  }

  function totalCheckIns(state) {
    let total = 0;
    state.habits.forEach(function (h) {
      const logs = state.logs[h.id] || {};
      const target = habitTarget(h);
      Object.keys(logs).forEach(function (k) {
        if (logs[k] && Number(logs[k].v) >= target) total++;
      });
    });
    return total;
  }

  function rangeStats(state, today, days) {
    const day = todayKey(today);
    const span = Math.max(1, days || 30);
    let done = 0;
    let scheduled = 0;
    let perfectDays = 0;
    const daily = [];
    for (let i = span - 1; i >= 0; i--) {
      const key = addDays(day, -i);
      const stats = dayStats(state, key);
      daily.push(stats);
      done += stats.done;
      scheduled += stats.total;
      if (stats.perfect) perfectDays++;
    }
    return {
      days: span,
      done: done,
      scheduled: scheduled,
      rate: scheduled ? done / scheduled : 0,
      perfectDays: perfectDays,
      daily: daily
    };
  }

  function weekdayStrength(state, today, days) {
    const day = todayKey(today);
    const span = days || 84;
    const buckets = ALL_DAYS.map(function (d) { return { day: d, name: DAY_LONG[d], done: 0, scheduled: 0, rate: 0 }; });
    for (let i = span - 1; i >= 0; i--) {
      const key = addDays(day, -i);
      const stats = dayStats(state, key);
      const bucket = buckets[dayOfWeek(key)];
      bucket.done += stats.done;
      bucket.scheduled += stats.total;
    }
    buckets.forEach(function (b) { b.rate = b.scheduled ? b.done / b.scheduled : 0; });
    let best = null;
    buckets.forEach(function (b) {
      if (b.scheduled > 0 && (!best || b.rate > best.rate || (b.rate === best.rate && b.scheduled > best.scheduled))) best = b;
    });
    return { buckets: buckets, best: best };
  }

  function weekBars(state, today, weekStart) {
    const day = todayKey(today);
    const start = startOfWeek(day, weekStart);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const key = addDays(start, i);
      out.push({
        key: key,
        day: dayOfWeek(key),
        stats: dayStats(state, key),
        isToday: key === day,
        isFuture: key > day
      });
    }
    return out;
  }

  /**
   * 12-week calendar: columns are weeks, rows are weekdays (in weekStart order).
   * Week-major flat list, intended for CSS grid-auto-flow: column.
   */
  function heatmapWeeks(state, today, weeks, weekStart) {
    const day = todayKey(today);
    const count = weeks || 12;
    const firstWeek = addDays(startOfWeek(day, weekStart), -(count - 1) * 7);
    const cells = [];
    for (let w = 0; w < count; w++) {
      for (let r = 0; r < 7; r++) {
        const key = addDays(firstWeek, w * 7 + r);
        const future = key > day;
        const stats = dayStats(state, key);
        cells.push({
          key: key,
          week: w,
          row: r,
          future: future,
          done: stats.done,
          total: stats.total,
          ratio: stats.ratio,
          level: future || stats.empty ? 0 : levelFor(stats.done, stats.total),
          empty: stats.empty
        });
      }
    }
    return {
      cells: cells,
      weeks: count,
      start: firstWeek,
      end: addDays(firstWeek, count * 7 - 1),
      weekStart: weekStart === 0 ? 0 : 1
    };
  }

  function buildReminderSchedule(state) {
    const list = [];
    state.habits.forEach(function (h) {
      if (!h.reminder) return;
      const parsed = parseReminder(h.reminder);
      if (!parsed || !h.days.length) return;
      list.push({
        id: h.id,
        title: h.name,
        emoji: h.emoji,
        hour: Number(parsed.slice(0, 2)),
        minute: Number(parsed.slice(3, 5)),
        days: normalizeDays(h.days)
      });
    });
    return list;
  }

  return {
    APP_VERSION: APP_VERSION,
    BACKUP_FORMAT: BACKUP_FORMAT,
    VERSION: VERSION,
    FREE_HABIT_LIMIT: FREE_HABIT_LIMIT,
    PRO_PRODUCT_ID: PRO_PRODUCT_ID,
    ALL_DAYS: ALL_DAYS,
    WEEKDAYS: WEEKDAYS,
    WEEKENDS: WEEKENDS,
    DAY_SHORT: DAY_SHORT,
    DAY_LONG: DAY_LONG,
    DAY_ORDER_MONDAY: DAY_ORDER_MONDAY,
    COLORS: COLORS,
    EMOJIS: EMOJIS,
    STARTERS: STARTERS,

    pad2: pad2,
    toKey: toKey,
    fromKey: fromKey,
    isDateKey: isDateKey,
    todayKey: todayKey,
    addDays: addDays,
    diffDays: diffDays,
    dayOfWeek: dayOfWeek,
    startOfWeek: startOfWeek,
    parseReminder: parseReminder,
    formatReminder: formatReminder,

    createDefaultState: createDefaultState,
    makeId: makeId,
    normalizeDays: normalizeDays,
    sameDays: sameDays,
    scheduleLabel: scheduleLabel,
    habitTarget: habitTarget,
    isScheduled: isScheduled,
    sanitizeState: sanitizeState,
    makeBackup: makeBackup,
    createHabit: createHabit,
    habitFromStarter: habitFromStarter,

    findHabit: findHabit,
    logValue: logValue,
    isDone: isDone,
    recordProgress: recordProgress,

    activeHabitsForDay: activeHabitsForDay,
    dayStats: dayStats,
    levelFor: levelFor,
    currentStreak: currentStreak,
    bestStreak: bestStreak,
    totalCheckIns: totalCheckIns,
    rangeStats: rangeStats,
    weekdayStrength: weekdayStrength,
    weekBars: weekBars,
    heatmapWeeks: heatmapWeeks,
    buildReminderSchedule: buildReminderSchedule
  };
});
