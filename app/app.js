/*
 * Dayleaf — app shell, screens and interactions.
 * Depends on: config.js, engine.js, licensing.js, index.html (SVG sprite, roots).
 */
(function () {
  'use strict';

  const CFG = Object.assign({
    distribution: 'direct',
    paymentUrl: '',
    priceLabel: '',
    supportEmail: '',
    privacyUrl: ''
  }, window.DAYLEAF_CONFIG || {});
  const E = window.DayleafEngine;
  const LIC = window.DayleafLicense;

  const STORAGE_KEY = 'dayleaf.state.v1';
  const PRO_KEY = 'dayleaf.pro.v1';

  const overlayRoot = document.getElementById('overlay-root');
  const toastRoot = document.getElementById('toast-root');
  const fab = document.getElementById('fab');
  const nav = document.getElementById('bottom-nav');
  const mainEl = document.getElementById('main');

  const IS_PLAY = CFG.distribution === 'play';
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  const $ = function (sel, scope) { return (scope || document).querySelector(sel); };
  const $$ = function (sel, scope) { return Array.from((scope || document).querySelectorAll(sel)); };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function icon(name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>';
  }

  function bridge() { return window.DayleafNative || null; }

  function haptic(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) { /* ignore */ }
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : (many || one + 's'));
  }

  function parseMaybeJson(value) {
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch (e) { return null; }
  }

  /* ------------------------------------------------------------------ */
  /* Persisted state                                                     */
  /* ------------------------------------------------------------------ */

  function freshState() { return E.createDefaultState(); }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshState();
      return E.sanitizeState(JSON.parse(raw));
    } catch (e) {
      return freshState();
    }
  }

  let S = loadState();
  let currentDay = E.todayKey();
  let activeTab = 'today';

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(S));
    } catch (e) {
      toast('Could not save — device storage is full or blocked.', 'x');
    }
  }

  function hasNotifPermission() {
    const b = bridge();
    if (b && typeof b.hasNotificationPermission === 'function') {
      try { return !!b.hasNotificationPermission(); } catch (e) { return false; }
    }
    return false;
  }

  function syncReminders() {
    const b = bridge();
    if (b && typeof b.syncReminders === 'function') {
      try { b.syncReminders(JSON.stringify(E.buildReminderSchedule(S))); } catch (e) { /* ignore */ }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Pro entitlement (stored separately from habit data / backups)       */
  /* ------------------------------------------------------------------ */

  function loadPro() {
    try {
      const p = JSON.parse(localStorage.getItem(PRO_KEY) || 'null');
      if (!p || !p.active) return { active: false };
      if (p.source === 'license') {
        const res = LIC.verifyKey(p.key || '');
        if (!res.valid) return { active: false };
        p.license = res.license;
        return p;
      }
      if (p.source === 'play') return p;
    } catch (e) { /* ignore */ }
    return { active: false };
  }

  let pro = loadPro();

  function isPro() { return !!(pro && pro.active); }

  function savePro() {
    try {
      if (isPro()) localStorage.setItem(PRO_KEY, JSON.stringify(pro));
      else localStorage.removeItem(PRO_KEY);
    } catch (e) { /* ignore */ }
  }

  function grantPro(source, data) {
    pro = Object.assign({ active: true, source: source, activatedAt: new Date().toISOString() }, data || {});
    savePro();
  }

  function proSourceLabel() {
    if (!isPro()) return '';
    if (pro.source === 'play') return 'Google Play purchase';
    return 'License ' + (pro.license ? pro.license.id : 'key');
  }

  /* ------------------------------------------------------------------ */
  /* Theme                                                               */
  /* ------------------------------------------------------------------ */

  let nativeDark = null;
  const mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function effectiveTheme() {
    if (S.settings.theme === 'light' || S.settings.theme === 'dark') return S.settings.theme;
    if (nativeDark !== null) return nativeDark ? 'dark' : 'light';
    return mqDark && mqDark.matches ? 'dark' : 'light';
  }

  function applyTheme() {
    const t = effectiveTheme();
    document.documentElement.setAttribute('data-theme', t);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0D1611' : '#F5F1E7');
  }

  if (mqDark) {
    const onChange = function () {
      if (S.settings.theme === 'system' && nativeDark === null) applyTheme();
    };
    if (mqDark.addEventListener) mqDark.addEventListener('change', onChange);
    else if (mqDark.addListener) mqDark.addListener(onChange);
  }

  /* ------------------------------------------------------------------ */
  /* Toasts                                                              */
  /* ------------------------------------------------------------------ */

  function toast(message, ico) {
    if (!toastRoot) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<span class="toast-ico">' + icon(ico || 'check') + '</span><span>' + esc(message) + '</span>';
    toastRoot.appendChild(el);
    while (toastRoot.children.length > 2) toastRoot.removeChild(toastRoot.firstElementChild);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 240);
    }, 2600);
  }

  /* ------------------------------------------------------------------ */
  /* Confetti                                                            */
  /* ------------------------------------------------------------------ */

  let confettiRun = 0;

  function confetti(kind) {
    if (reduceMotion) return;
    const canvas = document.getElementById('confetti');
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palette = kind === 'gold'
      ? ['#F2B45F', '#E8995F', '#F6E7C7', '#F5D9A8', '#2B6A4D', '#FBF6E9']
      : ['#2B6A4D', '#7BC69C', '#F2B45F', '#EE8A6D', '#FBF6E9', '#DCEEDF'];
    const count = kind === 'gold' ? 90 : 64;
    const parts = [];
    for (let i = 0; i < count; i++) {
      const originX = width / 2 + (Math.random() - 0.5) * width * 0.35;
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.15;
      const speed = height * (0.011 + Math.random() * 0.017);
      parts.push({
        x: originX,
        y: height * (kind === 'gold' ? 0.62 : 0.9),
        vx: Math.cos(angle) * speed + (Math.random() - 0.5) * width * 0.008,
        vy: Math.sin(angle) * speed,
        size: 5 + Math.random() * 7,
        color: palette[Math.floor(Math.random() * palette.length)],
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.26,
        round: Math.random() > 0.65,
        wobble: Math.random() * Math.PI * 2
      });
    }

    const my = ++confettiRun;
    const start = performance.now();
    const gravity = height * 0.00062;
    const duration = kind === 'gold' ? 2300 : 1900;

    function frame(now) {
      if (my !== confettiRun) return;
      const elapsed = now - start;
      const alpha = Math.max(0, 1 - Math.max(0, elapsed - duration * 0.65) / (duration * 0.35));
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = alpha;
      parts.forEach(function (p) {
        p.vy += gravity * 16;
        p.vx *= 0.992;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        p.wobble += 0.1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        const w = p.size * (0.65 + Math.abs(Math.cos(p.wobble)) * 0.5);
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-w / 2, -p.size * 0.32, w, p.size * 0.64);
        }
        ctx.restore();
      });
      if (elapsed < duration) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, width, height);
    }
    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ */
  /* Overlay manager (sheets, dialogs; back button & history aware)      */
  /* ------------------------------------------------------------------ */

  const overlayStack = [];
  let historyGuard = false;
  let suppressPop = false;
  let onboardingActive = false;

  function updateChrome() {
    const locked = overlayStack.length > 0 || onboardingActive;
    document.body.classList.toggle('no-scroll', locked);
    document.body.classList.toggle('is-onboarding', onboardingActive);
    if (fab) fab.classList.toggle('is-hidden', onboardingActive || overlayStack.length > 0 || activeTab !== 'today');
  }

  function pushOverlay(el, opts) {
    opts = opts || {};
    const entry = { el: el, onClose: opts.onClose, onBack: opts.onBack };
    overlayStack.push(entry);
    overlayRoot.appendChild(el);
    if (overlayStack.length === 1 && !historyGuard) {
      try { history.pushState({ dayleafOverlay: true }, ''); historyGuard = true; } catch (e) { /* file:// may block */ }
    }
    updateChrome();
    return entry;
  }

  function popOverlayVisual() {
    const entry = overlayStack.pop();
    if (!entry) return null;
    if (entry.el && entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
    if (entry.onClose) { try { entry.onClose(); } catch (e) { /* ignore */ } }
    updateChrome();
    return entry;
  }

  function closeTopOverlay(opts) {
    opts = opts || {};
    if (!overlayStack.length) return false;
    popOverlayVisual();
    if (!overlayStack.length) {
      if (!opts.fromHistory && historyGuard) {
        historyGuard = false;
        suppressPop = true;
        try { history.back(); } catch (e) { suppressPop = false; }
      } else if (opts.fromHistory) {
        historyGuard = false;
      }
    }
    return true;
  }

  function closeAllOverlays() {
    while (overlayStack.length) popOverlayVisual();
    if (historyGuard) {
      historyGuard = false;
      suppressPop = true;
      try { history.back(); } catch (e) { suppressPop = false; }
    }
  }

  window.addEventListener('popstate', function () {
    if (suppressPop) { suppressPop = false; return; }
    if (!overlayStack.length) return;
    closeTopOverlay({ fromHistory: true });
    if (overlayStack.length) {
      try { history.pushState({ dayleafOverlay: true }, ''); historyGuard = true; } catch (e) { /* ignore */ }
    }
  });

  /* ------------------------------------------------------------------ */
  /* Shared markup fragments                                             */
  /* ------------------------------------------------------------------ */

  function topLine() {
    const chip = isPro()
      ? '<span class="pro-chip is-pro">' + icon('crown') + ' Pro</span>'
      : '<button type="button" class="pro-chip" data-action="paywall" aria-label="Unlock Dayleaf Pro">' + icon('sparkle') + ' Pro</button>';
    return '<header class="topline"><div class="brand-lockup"><span class="brand-mark">' + icon('leaf') + '</span><span>Dayleaf</span></div>' + chip + '</header>';
  }

  function hexFor(habit) {
    return (E.COLORS[habit.color] || E.COLORS.forest).hex;
  }

  function habitVars(habit) {
    const hex = hexFor(habit);
    return '--hc:' + hex + ';--hc-soft:' + hex + '1f;';
  }

  function habitRange(habit, today, days) {
    let done = 0, scheduled = 0;
    for (let i = days - 1; i >= 0; i--) {
      const key = E.addDays(today, -i);
      if (key < habit.createdAt || !E.isScheduled(habit, key)) continue;
      scheduled++;
      if (E.isDone(S, habit, key)) done++;
    }
    return { done: done, scheduled: scheduled, rate: scheduled ? done / scheduled : 0 };
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 5) return 'Still up';
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    if (h < 21) return 'Good evening';
    return 'Winding down';
  }

  function displayName() {
    return (S.profile.name || '').trim().split(/\s+/)[0] || '';
  }

  function dateEyebrow() {
    const d = new Date();
    return d.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase() + ' · ' +
      d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase() + ' ' + d.getDate();
  }

  /* ------------------------------------------------------------------ */
  /* Today screen                                                        */
  /* ------------------------------------------------------------------ */

  function emptyArt() {
    return '' +
      '<svg viewBox="0 0 340 200" fill="none" role="img" aria-label="A young plant growing from a small mound of soil">' +
        '<ellipse cx="170" cy="176" rx="132" ry="15" fill="var(--surface-2)"/>' +
        '<circle cx="64" cy="60" r="21" fill="var(--amber-soft)"/>' +
        '<circle cx="64" cy="60" r="9" fill="var(--amber)" opacity=".7"/>' +
        '<circle cx="281" cy="86" r="13" fill="var(--mint)"/>' +
        '<circle cx="292" cy="132" r="5" fill="var(--border-strong)"/>' +
        '<circle cx="36" cy="122" r="4" fill="var(--border-strong)"/>' +
        '<path d="M84 168c14-30 38-46 72-52" stroke="var(--border-strong)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="1 9"/>' +
        '<path d="M178 166c14-22 34-34 58-36" stroke="var(--border-strong)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="1 9"/>' +
        '<ellipse cx="170" cy="164" rx="70" ry="15" fill="var(--surface-3)"/>' +
        '<ellipse cx="170" cy="160" rx="70" ry="13" fill="var(--mint)"/>' +
        '<path d="M170 158V78" stroke="var(--green)" stroke-width="4.5" stroke-linecap="round"/>' +
        '<path d="M170 122c-30 3-52-9-59-34 29-4 51 8 59 34Z" fill="var(--green)"/>' +
        '<path d="M170 104c24-2 42-14 49-38-25-2-43 12-49 38Z" fill="var(--green-bright)"/>' +
        '<path d="M170 80c-7-22 3-42 25-55 9 24 0 45-25 55Z" fill="var(--green)"/>' +
        '<path d="M170 152c-10-5-15-13-15-22M170 142c10-5 16-13 18-23" stroke="var(--mint-ink)" stroke-width="2" stroke-linecap="round" opacity=".55"/>' +
        '<circle cx="218" cy="52" r="4" fill="var(--amber)"/>' +
        '<circle cx="122" cy="86" r="3" fill="var(--coral)"/>' +
        '<circle cx="240" cy="150" r="32" fill="var(--surface)" stroke="var(--border)" stroke-width="1.5"/>' +
        '<path d="M228 150.5l7.5 7.5L252 141" stroke="var(--green)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  }

  function templatesGrid() {
    return '<div class="empty-templates">' + E.STARTERS.map(function (t) {
      return '<button type="button" class="template-btn" data-action="template" data-key="' + t.key + '">' +
        '<span class="t-emoji" aria-hidden="true">' + t.emoji + '</span>' +
        '<span class="t-text">' + esc(t.name) + '</span>' +
        '<span class="t-plus" aria-hidden="true">' + icon('plus') + '</span>' +
      '</button>';
    }).join('') + '</div>';
  }

  function heroWeek(week) {
    return '<div class="hero-week">' + week.map(function (b) {
      const cls = [];
      if (b.isToday) cls.push('is-today');
      if (b.isFuture) cls.push('is-future');
      if (!b.isFuture && b.stats.total > 0 && b.stats.perfect) cls.push('is-done');
      if (!b.isFuture && b.stats.total === 0 && !b.isToday) cls.push('is-rest');
      if (!b.isFuture && b.stats.total === 0 && b.isToday) cls.push('is-rest');
      const label = E.DAY_SHORT[b.day];
      const inner = b.stats.perfect && !b.isFuture
        ? icon('check')
        : esc(String(Number(b.key.slice(8, 10))));
      return '<div class="hero-day ' + cls.join(' ') + '">' +
        '<span class="hero-day-label">' + label + '</span>' +
        '<span class="hero-day-dot" title="' + esc(b.key + (b.stats.total ? ' · ' + b.stats.done + '/' + b.stats.total : ' · rest')) + '">' + inner + '</span>' +
      '</div>';
    }).join('') + '</div>';
  }

  function heroCard(stats, week) {
    const total = stats.total;
    const done = stats.done;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const offset = 100 - pct;
    let note;
    if (done === total) note = 'All done — a perfect day to grow on.';
    else if (done === 0) note = 'A small start is still a start. Pick one.';
    else note = 'You’ve tended ' + done + ' of ' + total + '. ' + plural(total - done, 'habit') + ' to go.';
    return '' +
      '<section class="hero-card" aria-label="Today’s progress">' +
        '<div class="hero-leaf">' + icon('leaf') + '</div>' +
        '<div class="hero-top">' +
          '<div class="hero-copy">' +
            '<div class="hero-eyebrow">Today’s rhythm</div>' +
            '<div class="hero-count"><span class="hero-big">' + done + '</span><span class="hero-of">of ' + total + ' ' + (total === 1 ? 'habit' : 'habits') + '</span></div>' +
            '<p class="hero-note">' + esc(note) + '</p>' +
          '</div>' +
          '<div class="hero-ring" role="img" aria-label="' + pct + '% of today’s habits complete">' +
            '<svg viewBox="0 0 90 90"><circle class="ring-track" cx="45" cy="45" r="37"/><circle class="ring-fill" cx="45" cy="45" r="37" pathLength="100" style="--ring-final:' + offset + '"/></svg>' +
            '<div class="ring-label">' + pct + '<small>%</small></div>' +
          '</div>' +
        '</div>' +
        heroWeek(week) +
      '</section>';
  }

  function habitCard(h, today, resting) {
    const target = E.habitTarget(h);
    const value = E.logValue(S, h.id, today);
    const done = !resting && value >= target;
    const streak = E.currentStreak(S, h.id, today);

    const meta = [];
    if (resting) {
      meta.push('<span>' + esc(E.scheduleLabel(h.days)) + '</span>');
      if (h.reminder) meta.push('<span class="meta-bell">' + icon('bell') + esc(E.formatReminder(h.reminder)) + '</span>');
      if (streak > 0) meta.unshift('<span class="meta-streak">' + icon('flame') + streak + ' ' + (streak === 1 ? 'day' : 'days') + '</span>');
    } else {
      if (streak > 0) meta.push('<span class="meta-streak">' + icon('flame') + streak + ' ' + (streak === 1 ? 'day' : 'days') + '</span>');
      if (target > 1) meta.push('<span>' + value + ' of ' + target + (h.goal.unit ? ' ' + esc(h.goal.unit) : '') + '</span>');
      if (h.reminder) meta.push('<span class="meta-bell">' + icon('bell') + esc(E.formatReminder(h.reminder)) + '</span>');
      if (!meta.length) meta.push('<span>Tap the circle when done</span>');
    }
    const metaHtml = meta.map(function (m, i) {
      return (i ? '<span class="meta-sep" aria-hidden="true"></span>' : '') + m;
    }).join('');

    let action;
    if (resting) {
      action = '<div class="habit-rest-mark" aria-hidden="true" title="Resting today">' + icon('moon') + '</div>';
    } else if (target > 1) {
      const p = done ? 1 : Math.min(1, value / target);
      const aria = done ? 'Reset ' + h.name + ' for today' : 'Add one step to ' + h.name + ' (' + value + ' of ' + target + ')';
      action = '<button type="button" class="habit-action is-count" data-action="check" data-id="' + esc(h.id) + '" aria-label="' + esc(aria) + '">' +
        '<span class="count-outer" style="--p:' + p + '"><span class="count-inner">' + (done ? icon('check') : value + '/' + target) + '</span></span>' +
      '</button>';
    } else {
      const aria = done ? 'Mark ' + h.name + ' as not done' : 'Mark ' + h.name + ' as done';
      action = '<button type="button" class="habit-action" data-action="check" data-id="' + esc(h.id) + '" aria-label="' + esc(aria) + '" aria-pressed="' + (done ? 'true' : 'false') + '">' +
        icon('check') +
      '</button>';
    }

    return '' +
      '<article class="habit-card' + (done ? ' is-done' : '') + (resting ? ' is-resting' : '') + '" style="' + habitVars(h) + '">' +
        '<button type="button" class="habit-main" data-action="edit" data-id="' + esc(h.id) + '" aria-label="Edit ' + esc(h.name) + '">' +
          '<span class="habit-icon" aria-hidden="true">' + esc(h.emoji) + '</span>' +
          '<span class="habit-info">' +
            '<span class="habit-name">' + esc(h.name) + '</span>' +
            '<span class="habit-meta">' + metaHtml + '</span>' +
          '</span>' +
        '</button>' +
        action +
      '</article>';
  }

  function renderToday() {
    const today = currentDay;
    const stats = E.dayStats(S, today);
    const week = E.weekBars(S, today, S.settings.weekStart);
    const active = E.activeHabitsForDay(S, today);
    const resting = S.habits.filter(function (h) { return active.indexOf(h) === -1; });
    const name = displayName();

    let html = topLine();
    html += '<div class="page-head">' +
      '<div class="eyebrow">' + esc(dateEyebrow()) + '</div>' +
      '<h1 class="display">' + esc(greeting()) + ',<br><span class="accent">' + esc(name || 'friend') + '.</span></h1>';

    if (!S.habits.length) {
      html += '<p class="page-lede">A calm, private place to tend the small things that matter. Start with one.</p></div>';
      html += '<div class="empty-state">' +
        '<div class="empty-art">' + emptyArt() + '</div>' +
        '<h2 class="display">Plant your<br><span class="accent">first habit.</span></h2>' +
        '<p class="empty-lead">Pick a gentle starter below, or shape one of your own. Three habits are free, forever.</p>' +
        '<div class="empty-label">Quick start</div>' +
        templatesGrid() +
        '<button type="button" class="btn secondary block" data-action="new-habit">' + icon('plus') + ' Create my own habit</button>' +
      '</div>';
      $('#screen-today').innerHTML = html;
      return;
    }

    let lede;
    if (stats.total === 0) lede = 'Nothing is scheduled today — rest is part of the rhythm.';
    else if (stats.perfect) lede = 'Everything is tended for today. Savour the quiet.';
    else lede = plural(stats.total - stats.done, 'habit') + ' waiting — a few quiet minutes is enough.';
    html += '<p class="page-lede">' + esc(lede) + '</p></div>';

    if (stats.total > 0) {
      html += heroCard(stats, week);
    } else {
      html += '<div class="rest-card">' +
        '<div class="rest-art" aria-hidden="true">🌿</div>' +
        '<div><div class="eyebrow">Rest day</div><div class="rest-title">Nothing due today.</div>' +
        '<p class="rest-copy">Your schedule gives you a pause. Enjoy it — your streaks are safe.</p></div>' +
      '</div>';
    }

    if (active.length) {
      html += '<section class="section" aria-label="Today’s habits">' +
        '<div class="section-head"><h2 class="section-title">Today’s habits</h2>' +
        '<span class="section-count' + (stats.perfect ? ' is-done' : '') + '">' + (stats.perfect ? icon('check') : '') + stats.done + ' / ' + stats.total + '</span></div>' +
        '<div class="habit-list">' + active.map(function (h) { return habitCard(h, today, false); }).join('') + '</div>';
      if (stats.perfect) {
        html += '<div class="done-strip"><span class="done-strip-ico">' + icon('leaf') + '</span><span>Every habit tended today. That’s how deep roots grow — quietly, one day at a time.</span></div>';
      }
      html += '</section>';
    }

    if (resting.length) {
      html += '<section class="section" aria-label="' + (active.length ? 'Resting today' : 'Your habits') + '">' +
        '<div class="section-head"><h2 class="section-title">' + (active.length ? 'Resting today' : 'Your habits') + '</h2>' +
        '<span class="section-count">' + resting.length + '</span></div>' +
        '<div class="habit-list">' + resting.map(function (h) { return habitCard(h, today, true); }).join('') + '</div>' +
      '</section>';
    }

    $('#screen-today').innerHTML = html;
  }

  /* ------------------------------------------------------------------ */
  /* Insights screen                                                     */
  /* ------------------------------------------------------------------ */

  function lockOverlay(title, sub) {
    return '<div class="lock-overlay">' +
      '<span class="lock-pill">' + icon('lock') + ' Pro</span>' +
      '<div class="lock-title">' + esc(title) + '</div>' +
      '<div class="lock-sub">' + esc(sub) + '</div>' +
      '<button type="button" class="btn sm" data-action="paywall">Unlock Dayleaf Pro</button>' +
    '</div>';
  }

  function legendHtml() {
    return '<span class="legend"><span>Less</span>' +
      [0, 1, 2, 3, 4].map(function (l) { return '<i style="background:var(--hm-' + l + ')"></i>'; }).join('') +
      '<span>More</span></span>';
  }

  function heatmapBlock(today, weekStart) {
    const heat = E.heatmapWeeks(S, today, 12, weekStart);
    const rowDays = weekStart === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
    const cells = heat.cells.map(function (c) {
      const cls = ['hm-cell'];
      if (c.future) cls.push('is-future');
      if (c.empty && !c.future) cls.push('is-empty');
      if (c.key === today) cls.push('is-today');
      const tip = c.key + (c.future ? ' · upcoming' : c.total ? ' · ' + c.done + ' of ' + c.total : ' · rest day');
      return '<span class="' + cls.join(' ') + '" data-level="' + c.level + '" title="' + esc(tip) + '"></span>';
    }).join('');
    const grid = '<div class="heatmap-layout">' +
      '<div class="heatmap-days" aria-hidden="true">' + rowDays.map(function (d) { return '<span>' + E.DAY_SHORT[d] + '</span>'; }).join('') + '</div>' +
      '<div class="heatmap-grid" style="--weeks:12" role="img" aria-label="Habit completion heatmap for the last 12 weeks">' + cells + '</div>' +
    '</div>';
    return grid + '<div class="heatmap-foot"><span class="heatmap-month">' + esc(fmtMonth(heat.start)) + ' – ' + esc(fmtMonth(heat.end)) + '</span>' + legendHtml() + '</div>';
  }

  function fmtMonth(key) {
    const d = E.fromKey(key);
    return d.toLocaleDateString('en-US', { month: 'short' });
  }

  function weekBarsBlock(today, weekStart) {
    const bars = E.weekBars(S, today, weekStart);
    const done = bars.reduce(function (a, b) { return a + (b.isFuture ? 0 : b.stats.done); }, 0);
    const scheduled = bars.reduce(function (a, b) { return a + (b.isFuture ? 0 : b.stats.total); }, 0);
    const cols = bars.map(function (b) {
      const cls = ['wbar'];
      if (b.isToday) cls.push('is-today');
      if (b.isFuture) cls.push('is-future');
      if (!b.isFuture && b.stats.total === 0) cls.push('is-empty');
      const pct = !b.isFuture && b.stats.total ? Math.round((b.stats.done / b.stats.total) * 100) : 0;
      const val = b.isFuture ? '·' : b.stats.total ? String(b.stats.done) : '–';
      return '<div class="' + cls.join(' ') + '" title="' + esc(b.key + (b.stats.total ? ' · ' + b.stats.done + '/' + b.stats.total : ' · rest')) + '">' +
        '<span class="wbar-val">' + val + '</span>' +
        '<span class="wbar-track"><span class="wbar-fill" style="--h:' + pct + '%"></span></span>' +
        '<span class="wbar-day">' + E.DAY_SHORT[b.day] + '</span>' +
      '</div>';
    }).join('');
    return '<div class="card">' +
      '<div class="card-head"><div><div class="card-title">This week</div>' +
      '<div class="card-sub">' + (scheduled ? done + ' of ' + scheduled + ' check-ins tended so far' : 'Nothing scheduled yet this week') + '</div></div></div>' +
      '<div class="week-bars">' + cols + '</div>' +
    '</div>';
  }

  function weekdayBlock(today, weekStart) {
    const strength = E.weekdayStrength(S, today, 84);
    const order = weekStart === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
    const rows = order.map(function (d) {
      const b = strength.buckets[d];
      const pct = Math.round(b.rate * 100);
      return '<div class="breakdown-row" style="--hc:var(--green-bright);--hc-soft:var(--surface-2)">' +
        '<span class="b-icon" style="font-size:10.5px;font-weight:800;color:var(--muted);letter-spacing:.02em" aria-hidden="true">' + E.DAY_LONG[d].slice(0, 3) + '</span>' +
        '<div class="b-main">' +
          '<div class="b-top"><span class="b-name">' + E.DAY_LONG[d] + '</span><span class="b-rate">' + (b.scheduled ? pct + '%' : '–') + '</span></div>' +
          '<div class="b-track"><span class="b-fill" style="--w:' + pct + '%"></span></div>' +
          '<div class="b-sub">' + (b.scheduled ? b.done + ' of ' + b.scheduled + ' check-ins kept' : 'No scheduled check-ins yet') + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    let html = '<div class="card">' +
      '<div class="card-head"><div><div class="card-title">Weekday rhythm</div>' +
      '<div class="card-sub">How each weekday goes over the last 12 weeks</div></div></div>';

    if (!isPro()) {
      html += '<div class="locked-wrap"><div class="locked-content" aria-hidden="true">' + rows + '</div>' +
        lockOverlay('Know your strong days', 'See which weekdays you keep best — and where your rhythm dips.') + '</div>';
    } else {
      html += rows;
      if (strength.best) {
        html += '<div class="insight-strip"><span class="ins-ico">' + icon('sparkle') + '</span><div>' +
          '<strong>' + E.DAY_LONG[strength.best.day] + ' is your strongest day</strong>' +
          '<span>' + Math.round(strength.best.rate * 100) + '% of check-ins kept there</span></div></div>';
      }
    }
    return html + '</div>';
  }

  function breakdownBlock(today) {
    const rows = S.habits.map(function (h) {
      const r = habitRange(h, today, 30);
      const pct = Math.round(r.rate * 100);
      const streak = E.currentStreak(S, h.id, today);
      return '<div class="breakdown-row" style="' + habitVars(h) + '">' +
        '<span class="b-icon" aria-hidden="true">' + esc(h.emoji) + '</span>' +
        '<div class="b-main">' +
          '<div class="b-top"><span class="b-name">' + esc(h.name) + '</span><span class="b-rate">' + (r.scheduled ? pct + '%' : '–') + '</span></div>' +
          '<div class="b-track"><span class="b-fill" style="--w:' + pct + '%"></span></div>' +
          '<div class="b-sub">' + (r.scheduled ? r.done + ' of ' + r.scheduled + ' scheduled days · ' + plural(streak, 'day') + ' streak' : 'No scheduled days yet') + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    let html = '<div class="card">' +
      '<div class="card-head"><div><div class="card-title">Habit by habit</div>' +
      '<div class="card-sub">Each habit’s rate over the last 30 days</div></div></div>';
    if (!isPro()) {
      html += '<div class="locked-wrap"><div class="locked-content" aria-hidden="true">' + rows + '</div>' +
        lockOverlay('Every habit, side by side', 'See which habits are thriving and which need a little care.') + '</div>';
    } else {
      html += rows;
    }
    return html + '</div>';
  }

  function renderInsights() {
    const today = currentDay;
    const weekStart = S.settings.weekStart;
    let html = topLine();
    html += '<div class="page-head"><div class="eyebrow">Insights</div>' +
      '<h1 class="display">Your <span class="accent">rhythm.</span></h1>' +
      '<p class="page-lede">Gentle trends from your check-ins — no scores, no guilt.</p></div>';

    if (!S.habits.length) {
      html += '<div class="card insight-empty">' +
        '<div class="insight-empty-art">' + emptyArt() + '</div>' +
        '<h2 class="display">Insights grow with you.</h2>' +
        '<p>Add a habit and check in for a day or two. Your trends will appear here.</p>' +
        '<button type="button" class="btn" data-action="new-habit">' + icon('plus') + ' Add your first habit</button>' +
      '</div>';
      $('#screen-insights').innerHTML = html;
      return;
    }

    const pro = isPro();
    const stats30 = E.rangeStats(S, today, 30);
    const pct30 = Math.round(stats30.rate * 100);
    let bestCurrent = 0, bestHabit = null;
    S.habits.forEach(function (h) {
      const st = E.currentStreak(S, h.id, today);
      if (st > bestCurrent) { bestCurrent = st; bestHabit = h; }
    });
    const total = E.totalCheckIns(S);

    html += '<div class="stat-grid">';
    if (pro) {
      html += '<div class="stat-card featured span-2">' +
        '<div class="stat-label">30-day consistency</div>' +
        '<div class="stat-value">' + pct30 + '<span class="unit">%</span></div>' +
        '<div class="stat-sub">' + stats30.done + ' of ' + stats30.scheduled + ' check-ins tended · ' + plural(stats30.perfectDays, 'perfect day') + '</div>' +
      '</div>';
    } else {
      html += '<button type="button" class="stat-card featured span-2 is-locked" data-action="paywall" aria-label="Unlock 30-day consistency with Dayleaf Pro">' +
        '<span class="stat-lock">' + icon('lock') + '</span>' +
        '<div class="stat-label">30-day consistency</div>' +
        '<div class="stat-value">' + pct30 + '<span class="unit">%</span></div>' +
        '<div class="stat-sub">Unlock to see how your last 30 days went.</div>' +
      '</button>';
    }
    html += '<div class="stat-card">' +
      '<div class="stat-label">Best current streak</div>' +
      '<div class="stat-value">' + bestCurrent + '<span class="unit">' + (bestCurrent === 1 ? 'day' : 'days') + '</span></div>' +
      '<div class="stat-sub">' + (bestHabit && bestCurrent > 0 ? esc(bestHabit.emoji + ' ' + bestHabit.name) : 'Check in today to start one.') + '</div>' +
    '</div>';
    html += '<div class="stat-card">' +
      '<div class="stat-label">Total check-ins</div>' +
      '<div class="stat-value">' + total + '</div>' +
      '<div class="stat-sub">All time, across every habit.</div>' +
    '</div>';
    if (pro) {
      html += '<div class="stat-card">' +
        '<div class="stat-label">Perfect days</div>' +
        '<div class="stat-value">' + stats30.perfectDays + '<span class="unit">/ 30</span></div>' +
        '<div class="stat-sub">Days when every habit was tended.</div>' +
      '</div>';
    } else {
      html += '<button type="button" class="stat-card is-locked" data-action="paywall" aria-label="Unlock perfect days with Dayleaf Pro">' +
        '<span class="stat-lock">' + icon('lock') + '</span>' +
        '<div class="stat-label">Perfect days</div>' +
        '<div class="stat-value">' + stats30.perfectDays + '<span class="unit">/ 30</span></div>' +
        '<div class="stat-sub">Days when every habit was tended.</div>' +
      '</button>';
    }
    html += '<div class="stat-card">' +
      '<div class="stat-label">Habits planted</div>' +
      '<div class="stat-value">' + S.habits.length + '</div>' +
      '<div class="stat-sub">' + (pro ? 'All tended in one quiet garden.' : 'Your free garden holds up to ' + E.FREE_HABIT_LIMIT + '.') + '</div>' +
    '</div>';
    html += '</div>';

    if (pro) {
      html += '<div class="card">' +
        '<div class="card-head"><div><div class="card-title">Twelve weeks of tending</div>' +
        '<div class="card-sub">Each square is a day. Darker means more habits tended.</div></div></div>' +
        heatmapBlock(today, weekStart) +
      '</div>';
    } else {
      html += '<div class="card">' +
        '<div class="card-head"><div><div class="card-title">Twelve weeks of tending</div>' +
        '<div class="card-sub">A living map of your consistency over the last 12 weeks.</div></div></div>' +
        '<div class="locked-wrap"><div class="locked-content" aria-hidden="true">' + heatmapBlock(today, weekStart) + '</div>' +
        lockOverlay('Watch your weeks fill in', 'A 12-week heatmap shows every win at a glance.') + '</div>' +
      '</div>';
    }

    html += weekBarsBlock(today, weekStart);
    html += weekdayBlock(today, weekStart);
    html += breakdownBlock(today);
    $('#screen-insights').innerHTML = html;
  }

  /* ------------------------------------------------------------------ */
  /* Settings screen                                                     */
  /* ------------------------------------------------------------------ */

  function settingsProCard() {
    if (isPro()) {
      return '<div class="pro-card is-active">' +
        '<div class="pro-card-icon">' + icon('crown') + '</div>' +
        '<div class="pro-card-copy">' +
          '<div class="pro-card-title">Dayleaf Pro</div>' +
          '<div class="pro-card-desc">Lifetime unlock active · ' + esc(proSourceLabel()) + '</div>' +
        '</div>' +
      '</div>';
    }
    return '<div class="pro-card">' +
      '<div class="pro-card-icon">' + icon('crown') + '</div>' +
      '<div class="pro-card-copy">' +
        '<div class="pro-card-title">Dayleaf Pro</div>' +
        '<div class="pro-card-desc">Unlimited habits and deeper insights. One payment, yours for life.</div>' +
      '</div>' +
      '<button type="button" class="pro-card-btn" data-action="paywall">Unlock</button>' +
    '</div>';
  }

  function notifSubText() {
    if (!bridge()) return 'Reminders are delivered by the Android app.';
    return hasNotifPermission() ? 'Allowed — reminders can alert you.' : 'Tap to allow reminder alerts.';
  }

  function renderSettings() {
    const b = bridge();
    const theme = S.settings.theme;
    const ws = S.settings.weekStart;
    const notificationsGranted = hasNotifPermission();

    let html = topLine();
    html += '<div class="page-head"><div class="eyebrow">Settings</div>' +
      '<h1 class="display">Make it <span class="accent">yours.</span></h1>' +
      '<p class="page-lede">Private by default. Everything stays on this device unless you choose to share it.</p></div>';

    html += settingsProCard();

    html += '<div class="group"><div class="group-label">Profile</div>' +
      '<div class="list-card"><div class="row">' +
        '<span class="row-icon">' + icon('user') + '</span>' +
        '<input id="name-input" class="name-input" type="text" maxlength="24" placeholder="What should we call you?" autocomplete="given-name" value="' + esc(S.profile.name) + '" aria-label="Your name">' +
      '</div></div>' +
      '<p class="group-foot">Used only for the greeting on your Today screen. Leave blank if you prefer.</p></div>';

    html += '<div class="group"><div class="group-label">Preferences</div><div class="list-card">' +
      '<div class="row">' +
        '<span class="row-icon">' + icon('moon') + '</span>' +
        '<span class="row-grow"><span class="row-title">Appearance</span></span>' +
        '<span class="mini-seg" role="group" aria-label="Appearance">' +
          '<button type="button" class="' + (theme === 'system' ? 'is-active' : '') + '" data-action="set-theme" data-val="system" aria-pressed="' + (theme === 'system') + '">Auto</button>' +
          '<button type="button" class="' + (theme === 'light' ? 'is-active' : '') + '" data-action="set-theme" data-val="light" aria-pressed="' + (theme === 'light') + '">Light</button>' +
          '<button type="button" class="' + (theme === 'dark' ? 'is-active' : '') + '" data-action="set-theme" data-val="dark" aria-pressed="' + (theme === 'dark') + '">Dark</button>' +
        '</span>' +
      '</div><div class="divider"></div>' +
      '<div class="row">' +
        '<span class="row-icon">' + icon('calendar') + '</span>' +
        '<span class="row-grow"><span class="row-title">Week starts on</span></span>' +
        '<span class="mini-seg" role="group" aria-label="Week starts on">' +
          '<button type="button" class="' + (ws === 1 ? 'is-active' : '') + '" data-action="set-week-start" data-val="1" aria-pressed="' + (ws === 1) + '">Mon</button>' +
          '<button type="button" class="' + (ws === 0 ? 'is-active' : '') + '" data-action="set-week-start" data-val="0" aria-pressed="' + (ws === 0) + '">Sun</button>' +
        '</span>' +
      '</div><div class="divider"></div>' +
      '<button type="button" class="row row-btn" data-action="notifications">' +
        '<span class="row-icon">' + icon('bell') + '</span>' +
        '<span class="row-grow"><span class="row-title">Reminder notifications</span><span class="row-sub">' + esc(notifSubText()) + '</span></span>' +
        (b && notificationsGranted ? '<span class="badge-soft">On</span>' : icon('chevron-right', 'row-chevron')) +
      '</button>' +
    '</div>' +
    '<p class="group-foot">' + (b ? 'Each habit with a reminder gets one quiet notification at your chosen time, on its scheduled days.' : 'Set a reminder on any habit. Alerts are delivered by the Dayleaf Android app.') + '</p></div>';

    html += '<div class="group"><div class="group-label">Your data</div><div class="list-card">' +
      '<button type="button" class="row row-btn" data-action="export">' +
        '<span class="row-icon">' + icon('download') + '</span>' +
        '<span class="row-grow"><span class="row-title">Export backup</span><span class="row-sub">Save your habits and history as a file or text.</span></span>' +
        icon('chevron-right', 'row-chevron') +
      '</button><div class="divider"></div>' +
      '<button type="button" class="row row-btn" data-action="import">' +
        '<span class="row-icon">' + icon('upload') + '</span>' +
        '<span class="row-grow"><span class="row-title">Restore from backup</span><span class="row-sub">Bring back habits from an exported backup.</span></span>' +
        icon('chevron-right', 'row-chevron') +
      '</button><div class="divider"></div>' +
      '<button type="button" class="row row-btn" data-action="privacy">' +
        '<span class="row-icon">' + icon('shield') + '</span>' +
        '<span class="row-grow"><span class="row-title">Privacy</span><span class="row-sub">How Dayleaf handles your information.</span></span>' +
        icon('chevron-right', 'row-chevron') +
      '</button><div class="divider"></div>' +
      '<button type="button" class="row row-btn danger" data-action="reset">' +
        '<span class="row-icon">' + icon('trash') + '</span>' +
        '<span class="row-grow"><span class="row-title">Delete all data</span><span class="row-sub">Remove every habit, check-in and setting from this device.</span></span>' +
      '</button>' +
    '</div>' +
    '<p class="group-foot">Backups contain your habit history in plain text. Keep them somewhere safe.</p></div>';

    html += '<div class="card about-card">' +
      '<div class="about-mark">' + icon('leaf') + '</div>' +
      '<div class="about-title">Dayleaf</div>' +
      '<p class="about-copy">Version ' + esc(E.APP_VERSION) + ' · Small habits, deep roots.<br>Offline, ad-free and account-free. Your garden is yours alone.</p>' +
      (CFG.supportEmail ? '<button type="button" class="link-btn" data-action="contact">Contact support</button>' : '') +
    '</div>';

    $('#screen-settings').innerHTML = html;
  }

  function bindSettingsInputs() {
    const input = $('#name-input');
    if (!input) return;
    input.addEventListener('change', function () {
      S.profile.name = input.value.trim().replace(/\s+/g, ' ').slice(0, 24);
      input.value = S.profile.name;
      persist();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Onboarding                                                          */
  /* ------------------------------------------------------------------ */

  let onboardingStep = 1;
  const onboardingSelected = new Set();

  function onboardingFinishLabel() {
    const n = onboardingSelected.size;
    if (n === 0) return 'Explore on my own';
    return 'Start with ' + n + ' habit' + (n === 1 ? '' : 's');
  }

  function paintOnboarding(step) {
    onboardingStep = step;
    const top = step === 1
      ? '<div class="onboard-top"><div class="brand-lockup"><span class="brand-mark">' + icon('leaf') + '</span><span>Dayleaf</span></div><span class="onboard-step">Step 1 of 2</span></div>'
      : '<div class="onboard-top"><button type="button" class="onboard-back" data-action="onboard-back">' + icon('chevron-left') + ' Back</button><span class="onboard-step">Step 2 of 2</span></div>';

    let body = '';
    if (step === 1) {
      body = '<div class="onboard-art">' + emptyArt() + '</div>' +
        '<div class="onboard-copy">' +
          '<div class="eyebrow">Small habits, deep roots</div>' +
          '<h1 class="onboard-title">Grow a little,<span class="accent">every day.</span></h1>' +
          '<p class="onboard-lead">A calm habit tracker for the things that matter. No streak shaming, no ads, no account.</p>' +
        '</div>' +
        '<ul class="onboard-points">' +
          '<li><span class="pt-ico">' + icon('shield') + '</span><span>Private by design<small>Everything stays on your device.</small></span></li>' +
          '<li><span class="pt-ico">' + icon('leaf') + '</span><span>Free to start<small>Three habits, reminders and your weekly rhythm.</small></span></li>' +
          '<li><span class="pt-ico">' + icon('sparkle') + '</span><span>Grows with you<small>Unlock deeper insights once it becomes a ritual.</small></span></li>' +
        '</ul>' +
        '<div class="onboard-actions">' +
          '<button type="button" class="btn lg block" data-action="onboard-next">Plant your first habit ' + icon('arrow-right') + '</button>' +
          '<p class="onboard-note">Free to start · No account · Works offline</p>' +
        '</div>';
    } else {
      body = '<div class="onboard-copy" style="margin-top:6px">' +
          '<h1 class="onboard-title-sm">Pick a few to <span class="accent" style="color:var(--green)">begin.</span></h1>' +
          '<p class="onboard-lead-sm">Choose up to three for free. You can add your own or change these any time.</p>' +
        '</div>' +
        '<div class="starter-grid" role="group" aria-label="Starter habits">' +
          E.STARTERS.map(function (t) {
            const selected = onboardingSelected.has(t.key);
            const meta = t.goal.type === 'count'
              ? t.goal.target + ' ' + t.goal.unit + ' a day'
              : E.scheduleLabel(t.days);
            return '<button type="button" class="starter-card' + (selected ? ' is-selected' : '') + '" data-action="starter-toggle" data-key="' + t.key + '" aria-pressed="' + selected + '">' +
              '<span class="starter-emoji" aria-hidden="true">' + t.emoji + '</span>' +
              '<span class="starter-text"><span class="starter-name">' + esc(t.name) + '</span><span class="starter-meta">' + esc(meta) + '</span></span>' +
              '<span class="starter-check" aria-hidden="true">' + icon('check') + '</span>' +
            '</button>';
          }).join('') +
        '</div>' +
        '<div class="starter-count"><span><strong id="starter-count-n">' + onboardingSelected.size + '</strong> of ' + E.FREE_HABIT_LIMIT + ' free habits chosen</span><span>' + (onboardingSelected.size ? 'Tap to remove' : 'Pick 1–3') + '</span></div>' +
        '<div class="onboard-actions">' +
          '<button type="button" class="btn lg block" data-action="onboard-finish">' + icon('leaf') + '<span id="onboard-finish-label">' + onboardingFinishLabel() + '</span></button>' +
          '<p class="onboard-note">No account. No card. Your data stays on this phone.</p>' +
        '</div>';
    }

    const layer = document.getElementById('onboard-layer');
    if (layer) layer.innerHTML = '<div class="onboard">' + top + body + '</div>';
    else overlayRoot.insertAdjacentHTML('beforeend', '<div id="onboard-layer" class="onboard-layer">' + '<div class="onboard">' + top + body + '</div>' + '</div>');
    onboardingActive = true;
    updateChrome();
    const scroller = document.getElementById('onboard-layer');
    if (scroller) scroller.scrollTop = 0;
  }

  function startOnboarding(step) {
    paintOnboarding(step || 1);
  }

  function updateOnboardingSelectionUI() {
    $$('.starter-card').forEach(function (card) {
      const on = onboardingSelected.has(card.dataset.key);
      card.classList.toggle('is-selected', on);
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const n = $('#starter-count-n');
    if (n) n.textContent = String(onboardingSelected.size);
    const lbl = $('#onboard-finish-label');
    if (lbl) lbl.textContent = onboardingFinishLabel();
  }

  function finishOnboarding() {
    const today = currentDay;
    let added = 0;
    onboardingSelected.forEach(function (key) {
      const h = E.habitFromStarter(key, today);
      const base = S.habits.length;
      if (!isPro() && base >= E.FREE_HABIT_LIMIT) return;
      S.habits.push(h);
      added++;
    });
    S.settings.onboarded = true;
    onboardingSelected.clear();
    persist();
    syncReminders();
    overlayRoot.innerHTML = '';
    onboardingActive = false;
    activeTab = 'today';
    updateChrome();
    render();
    if (added > 0) {
      toast(added === 1 ? 'Your first habit is planted.' : 'Your first ' + added + ' habits are planted.', 'leaf');
      confetti();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Sheets, dialogs                                                     */
  /* ------------------------------------------------------------------ */

  function openSheet(opts) {
    const el = document.createElement('div');
    el.className = 'sheet-layer';
    el.innerHTML = '<div class="sheet-backdrop" data-close="1"></div>' +
      '<section class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || '') + '">' +
        '<div class="sheet-grab"></div>' +
        '<div class="sheet-head"><div>' +
          (opts.eyebrow ? '<div class="eyebrow">' + esc(opts.eyebrow) + '</div>' : '') +
          '<h2 class="sheet-title">' + esc(opts.title || '') + '</h2>' +
        '</div>' +
        '<button type="button" class="icon-btn" data-close="1" aria-label="Close">' + icon('x') + '</button></div>' +
        '<div class="sheet-body' + (opts.bodyNoScroll ? ' no-scroll-body' : '') + '">' + (opts.body || '') + '</div>' +
        (opts.footer ? '<div class="sheet-footer">' + opts.footer + '</div>' : '') +
      '</section>';
    const entry = pushOverlay(el, opts);
    if (opts.onMount) opts.onMount(el, entry);
    const focusTarget = el.querySelector('[data-autofocus]') || el.querySelector('.sheet-head .icon-btn');
    if (focusTarget) setTimeout(function () { try { focusTarget.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 80);
    return entry;
  }

  function openDialog(opts) {
    const el = document.createElement('div');
    el.className = 'modal-layer';
    el.innerHTML = '<div class="modal-backdrop" data-close="1"></div>' +
      '<div class="dialog" role="alertdialog" aria-modal="true" aria-label="' + esc(opts.title) + '">' +
        '<div class="dialog-ico">' + icon(opts.icon || 'trash') + '</div>' +
        '<h3>' + esc(opts.title) + '</h3>' +
        '<p>' + esc(opts.message) + '</p>' +
        '<div class="dialog-actions">' +
          '<button type="button" class="btn secondary" data-dialog-cancel data-autofocus>' + esc(opts.cancelLabel || 'Cancel') + '</button>' +
          '<button type="button" class="btn ' + (opts.danger ? 'danger-solid' : '') + '" data-dialog-confirm>' + esc(opts.confirmLabel || 'Confirm') + '</button>' +
        '</div>' +
      '</div>';
    const entry = pushOverlay(el, { onClose: opts.onClose });
    el.querySelector('[data-dialog-cancel]').addEventListener('click', function () { closeTopOverlay(); });
    el.querySelector('[data-dialog-confirm]').addEventListener('click', function () {
      closeTopOverlay();
      if (opts.onConfirm) opts.onConfirm(entry);
    });
    setTimeout(function () {
      const f = el.querySelector('[data-autofocus]');
      if (f) { try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }, 80);
    return entry;
  }

  function copyText(text) {
    const b = bridge();
    if (b && typeof b.copyText === 'function') {
      try { b.copyText(text); return Promise.resolve(true); } catch (e) { /* fall through */ }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function openExternal(url) {
    if (!url) return;
    const b = bridge();
    if (b && typeof b.openUrl === 'function') {
      try { b.openUrl(url); return; } catch (e) { /* fall through */ }
    }
    try { window.open(url, '_blank', 'noopener'); } catch (e) { /* ignore */ }
  }

  function contactSupport() {
    if (!CFG.supportEmail) return;
    openExternal('mailto:' + CFG.supportEmail + '?subject=' + encodeURIComponent('Dayleaf support'));
  }

  /* ------------------------------------------------------------------ */
  /* Dayleaf Pro paywall & billing                                       */
  /* ------------------------------------------------------------------ */

  let proOffer = null;
  let billingBusy = false;
  let restoreBusy = false;
  let billingMsg = '';

  function paywallCtaHtml() {
    const hasPayUrl = !!(CFG.paymentUrl && /^https?:\/\//i.test(CFG.paymentUrl));
    let html = '';

    if (IS_PLAY) {
      const b = bridge();
      let label = 'Connecting to Google Play…';
      let disabled = true;
      if (!b) {
        label = 'Available in the Google Play build';
      } else if (billingBusy) {
        label = 'Opening Google Play…';
      } else if (proOffer && proOffer.price) {
        label = 'Unlock for ' + proOffer.price;
        disabled = false;
      } else if (proOffer && proOffer.connected === false) {
        label = 'Google Play unavailable';
      } else if (proOffer && proOffer.connected === true) {
        label = 'Dayleaf Pro isn’t available yet';
      }
      html += '<button type="button" class="btn lg block" id="pw-buy" data-action="play-buy"' + (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>' +
        '<div class="deal-note">One-time purchase · Not a subscription</div>' +
        '<button type="button" class="link-btn" data-action="play-restore"' + (restoreBusy ? ' disabled' : '') + '>' + (restoreBusy ? 'Checking your account…' : 'Restore a previous purchase') + '</button>';
    } else if (hasPayUrl) {
      const price = (proOffer && proOffer.price) || CFG.priceLabel || '';
      html += '<button type="button" class="btn lg block" id="pw-buy" data-action="direct-buy">' + esc('Get Dayleaf Pro' + (price ? ' — ' + price : '')) + '</button>' +
        '<div class="deal-note">Secure checkout opens in your browser. After paying, activate the license key you receive.</div>';
    } else {
      html += '<button type="button" class="btn lg block" disabled>Sales opening soon</button>' +
        '<div class="deal-note">Online payments aren’t open yet. If you already have a license key, activate it below.</div>';
    }

    html += '<div class="error-text' + (billingMsg ? ' is-visible' : '') + '" id="pw-error" role="alert">' + esc(billingMsg) + '</div>';
    return html;
  }

  function paywallFootHtml() {
    if (IS_PLAY) {
      return '<p class="paywall-fine">Payment is handled securely by Google Play. The price shown includes applicable taxes. Dayleaf Pro unlocks on this device and can be restored on any device signed in to the same Google account. Your habit data is never uploaded.</p>';
    }
    return '<p class="paywall-fine">One payment, yours for life. License keys are verified offline on this device, so keep your key safe — you’ll need it to restore Pro. No subscription, no ads, no tracking.</p>' +
      (CFG.supportEmail ? '<button type="button" class="link-btn" data-action="contact">Questions? Contact support</button>' : '');
  }

  function refreshPaywall() {
    const cta = document.getElementById('pw-cta');
    const foot = document.getElementById('pw-foot');
    if (!cta) return;
    // Preserve focus on the buy button across refreshes when possible.
    cta.innerHTML = paywallCtaHtml();
    if (foot) foot.innerHTML = paywallFootHtml();
  }

  function openPaywall() {
    if (isPro()) return;
    const features = [
      ['Unlimited habits', 'Plant as many gentle routines as you like.'],
      ['12-week heatmap', 'See your consistency bloom across the season.'],
      ['30-day consistency', 'Your completion rate and perfect days, at a glance.'],
      ['Weekday insights', 'Find the days you keep best — and the ones that slip.'],
      ['Per-habit breakdown', 'Know which habits are thriving and which need care.']
    ].map(function (f) {
      return '<li><span class="pro-check">' + icon('check') + '</span><span><strong>' + f[0] + '</strong><span class="pro-desc">' + f[1] + '</span></span></li>';
    }).join('');

    const keyEntry = IS_PLAY ? '' :
      '<details class="key-entry" id="pw-key-entry">' +
        '<summary>Already have a license key?' + icon('chevron-right') + '</summary>' +
        '<textarea id="pw-key-input" class="key-area" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="DL1.…"></textarea>' +
        '<div class="error-text" id="pw-key-error" role="alert"></div>' +
        '<button type="button" class="btn secondary block" id="pw-key-btn">Activate license</button>' +
      '</details>';

    const el = document.createElement('div');
    el.className = 'sheet-layer';
    el.id = 'paywall-sheet';
    el.innerHTML = '<div class="sheet-backdrop" data-close="1"></div>' +
      '<section class="sheet" role="dialog" aria-modal="true" aria-label="Dayleaf Pro">' +
        '<div class="paywall-scroll">' +
          '<div class="paywall-top">' +
            '<button type="button" class="icon-btn paywall-close" data-close="1" aria-label="Close">' + icon('x') + '</button>' +
            '<div class="pro-emblem">' + icon('crown') + '</div>' +
            '<div class="eyebrow">Dayleaf Pro</div>' +
            '<h2 class="paywall-title">Unlock your<br>full garden.</h2>' +
            '<p class="paywall-sub">One payment. Yours for life. No subscription, no ads, no account.</p>' +
          '</div>' +
          '<ul class="pro-list">' + features + '</ul>' +
          '<div class="paywall-cta" id="pw-cta"></div>' +
          '<div class="paywall-foot" id="pw-foot"></div>' +
          keyEntry +
        '</div>' +
      '</section>';
    pushOverlay(el);
    billingMsg = '';
    refreshPaywall();
    if (IS_PLAY) {
      const b = bridge();
      if (b && typeof b.queryPro === 'function') { try { b.queryPro(); } catch (e) { /* ignore */ } }
    } else {
      bindKeyEntry(el);
    }
  }

  function bindKeyEntry(scope) {
    const btn = scope.querySelector('#pw-key-btn');
    const input = scope.querySelector('#pw-key-input');
    const err = scope.querySelector('#pw-key-error');
    if (!btn || !input) return;
    btn.addEventListener('click', function () {
      const res = LIC.verifyKey(input.value);
      if (!res.valid) {
        if (err) { err.textContent = res.reason || 'That key could not be verified.'; err.classList.add('is-visible'); }
        input.focus();
        return;
      }
      grantPro('license', { key: res.cleaned, license: res.license });
      closeAllOverlays();
      render();
      toast('Dayleaf Pro unlocked. Thank you for supporting Dayleaf!', 'crown');
      confetti('gold');
    });
  }

  function startPlayPurchase() {
    if (billingBusy) return;
    const b = bridge();
    if (!b || typeof b.startPurchase !== 'function') {
      billingMsg = 'Google Play Billing is available in the Play Store build.';
      refreshPaywall();
      return;
    }
    billingBusy = true;
    billingMsg = '';
    refreshPaywall();
    try { b.startPurchase(E.PRO_PRODUCT_ID); } catch (e) {
      billingBusy = false;
      billingMsg = 'Could not start the purchase. Please try again.';
      refreshPaywall();
    }
  }

  function startPlayRestore() {
    if (restoreBusy) return;
    const b = bridge();
    if (!b || typeof b.queryPro !== 'function') {
      billingMsg = 'Google Play Billing is available in the Play Store build.';
      refreshPaywall();
      return;
    }
    restoreBusy = true;
    billingMsg = '';
    refreshPaywall();
    try { b.queryPro(); } catch (e) {
      restoreBusy = false;
      refreshPaywall();
    }
  }

  function completePlayUnlock(purchaseToken, orderId, message) {
    const already = isPro() && pro.source === 'play';
    grantPro('play', { purchaseToken: purchaseToken || '', orderId: orderId || '' });
    billingBusy = false;
    restoreBusy = false;
    closeAllOverlays();
    render();
    if (!already) {
      toast(message || 'Dayleaf Pro unlocked — thank you!', 'crown');
      confetti('gold');
    }
  }

  window.__onProOffer = function (payload) {
    const p = parseMaybeJson(payload);
    if (!p) return;
    const wasRestoring = restoreBusy;
    proOffer = p;
    restoreBusy = false;
    if (p.owned) {
      completePlayUnlock(p.purchaseToken, p.orderId, 'Dayleaf Pro restored. Welcome back!');
      return;
    }
    if (p.authoritative === true && isPro() && pro.source === 'play') {
      pro = { active: false };
      savePro();
      render();
    }
    if (wasRestoring && p.authoritative === true) toast('No previous purchase was found on this account.');
    if (p.price) {
      billingMsg = '';
    } else if (p.connected === false) {
      billingMsg = p.message || 'Google Play Billing isn’t available on this device.';
    } else if (p.connected === true && p.authoritative === true) {
      billingMsg = 'Dayleaf Pro isn’t available in Google Play right now. Please try again shortly.';
    }
    refreshPaywall();
  };

  window.__onPurchaseResult = function (payload) {
    const p = parseMaybeJson(payload);
    billingBusy = false;
    if (!p) {
      billingMsg = 'Purchase could not be completed. Please try again.';
      refreshPaywall();
      return;
    }
    if (p.ok && !p.pending) {
      completePlayUnlock(p.purchaseToken, p.orderId);
      return;
    }
    if (p.ok && p.pending) {
      billingMsg = 'Payment is pending. Dayleaf Pro will unlock automatically once Google Play confirms it.';
    } else if (p.cancelled) {
      toast('Purchase canceled.');
      billingMsg = '';
    } else {
      billingMsg = p.message || 'Purchase could not be completed. Please try again.';
    }
    refreshPaywall();
  };

  window.__onRestoreResult = function (payload) {
    const p = parseMaybeJson(payload);
    restoreBusy = false;
    if (p && p.ok && p.owned) {
      completePlayUnlock(p.purchaseToken, p.orderId, 'Dayleaf Pro restored. Welcome back!');
      return;
    }
    toast((p && p.message) || 'No previous purchase was found on this account.');
    refreshPaywall();
  };

  /* ------------------------------------------------------------------ */
  /* Habit add / edit sheet                                              */
  /* ------------------------------------------------------------------ */

  function requestNotifPermission() {
    const b = bridge();
    if (b && typeof b.requestNotificationPermission === 'function') {
      try { b.requestNotificationPermission(); } catch (e) { /* ignore */ }
    }
  }

  function setsEqual(set, arr) {
    if (set.size !== arr.length) return false;
    for (let i = 0; i < arr.length; i++) if (!set.has(arr[i])) return false;
    return true;
  }

  function openHabitSheet(habitId) {
    const existing = habitId ? E.findHabit(S, habitId) : null;
    if (!existing && !isPro() && S.habits.length >= E.FREE_HABIT_LIMIT) { openPaywall(); return; }
    const editing = !!existing;
    const colorKeys = Object.keys(E.COLORS);
    const draft = {
      emoji: existing ? existing.emoji : '🌱',
      color: existing ? existing.color : colorKeys[S.habits.length % colorKeys.length],
      days: new Set(existing ? existing.days.slice() : E.ALL_DAYS.slice()),
      goalType: existing ? existing.goal.type : 'check',
      target: existing ? E.habitTarget(existing) : 2,
      reminderOn: existing ? !!existing.reminder : false
    };
    const dayOrder = S.settings.weekStart === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
    const initialReminder = existing && existing.reminder ? existing.reminder : '20:00';
    const initialUnit = existing && existing.goal.type === 'count' ? existing.goal.unit : '';
    const isCount = draft.goalType === 'count';
    const nativeNeedsPermission = !!bridge() && !hasNotifPermission();

    const presets = [
      { key: 'every', label: 'Every day', days: E.ALL_DAYS },
      { key: 'weekdays', label: 'Weekdays', days: E.WEEKDAYS },
      { key: 'weekends', label: 'Weekends', days: E.WEEKENDS }
    ];

    const body =
      '<div class="field">' +
        '<label class="field-label" for="hf-name">Habit name</label>' +
        '<input id="hf-name" class="field-input" type="text" maxlength="40" placeholder="e.g. Read 10 pages" autocomplete="off" value="' + esc(existing ? existing.name : '') + '" data-autofocus>' +
        '<div class="field-error" id="hf-name-err">Give your habit a short name.</div>' +
      '</div>' +
      '<div class="field">' +
        '<span class="field-label">Icon</span>' +
        '<div class="emoji-grid" id="hf-emojis">' + E.EMOJIS.map(function (e) {
          const on = e === draft.emoji;
          return '<button type="button" class="emoji-btn' + (on ? ' is-active' : '') + '" data-emoji="' + esc(e) + '" aria-label="Icon ' + esc(e) + '" aria-pressed="' + on + '">' + esc(e) + '</button>';
        }).join('') + '</div>' +
      '</div>' +
      '<div class="field">' +
        '<span class="field-label">Colour</span>' +
        '<div class="color-row" id="hf-colors">' + colorKeys.map(function (k) {
          const on = k === draft.color;
          return '<button type="button" class="color-btn' + (on ? ' is-active' : '') + '" data-color="' + k + '" style="--c:' + E.COLORS[k].hex + '" aria-label="' + esc(E.COLORS[k].name) + '" aria-pressed="' + on + '">' + icon('check') + '</button>';
        }).join('') + '</div>' +
      '</div>' +
      '<div class="field">' +
        '<span class="field-label">How do you complete it?</span>' +
        '<div class="segmented" id="hf-goal" role="group" aria-label="Habit type">' +
          '<button type="button" data-goal="check" class="' + (!isCount ? 'is-active' : '') + '" aria-pressed="' + !isCount + '">Check off</button>' +
          '<button type="button" data-goal="count" class="' + (isCount ? 'is-active' : '') + '" aria-pressed="' + isCount + '">Count up</button>' +
        '</div>' +
        '<div id="hf-count-wrap"' + (isCount ? '' : ' hidden') + '>' +
          '<div class="count-row">' +
            '<div class="stepper">' +
              '<button type="button" data-step="-1" aria-label="Decrease daily goal">' + icon('minus') + '</button>' +
              '<span class="stepper-val" id="hf-target" aria-live="polite">' + draft.target + '</span>' +
              '<button type="button" data-step="1" aria-label="Increase daily goal">' + icon('plus') + '</button>' +
            '</div>' +
            '<div class="unit-wrap"><input id="hf-unit" class="field-input" type="text" maxlength="14" placeholder="unit (pages, glasses…)" autocomplete="off" value="' + esc(initialUnit) + '"></div>' +
          '</div>' +
          '<p class="field-hint">Tap the circle each time you do one, up to your goal.</p>' +
        '</div>' +
      '</div>' +
      '<div class="field">' +
        '<span class="field-label">Repeat on</span>' +
        '<div class="segmented" id="hf-presets" role="group" aria-label="Schedule presets">' + presets.map(function (p) {
          const on = setsEqual(draft.days, p.days);
          return '<button type="button" data-preset="' + p.key + '" class="' + (on ? 'is-active' : '') + '" aria-pressed="' + on + '">' + p.label + '</button>';
        }).join('') + '</div>' +
        '<div class="day-row" id="hf-days" role="group" aria-label="Days of the week">' + dayOrder.map(function (d) {
          const on = draft.days.has(d);
          return '<button type="button" class="day-btn' + (on ? ' is-active' : '') + '" data-day="' + d + '" aria-label="' + E.DAY_LONG[d] + '" aria-pressed="' + on + '">' + E.DAY_SHORT[d] + '</button>';
        }).join('') + '</div>' +
      '</div>' +
      '<div class="reminder-box">' +
        '<div class="row">' +
          '<span class="row-icon">' + icon('bell') + '</span>' +
          '<span class="row-grow"><span class="row-title">Remind me</span><span class="row-sub">One quiet notification on scheduled days.</span></span>' +
          '<button type="button" class="switch" id="hf-remind" role="switch" aria-checked="' + draft.reminderOn + '" aria-label="Remind me"><span></span></button>' +
        '</div>' +
        '<div class="rem-time" id="hf-rem-time"' + (draft.reminderOn ? '' : ' hidden') + '>' +
          '<label for="hf-time">Reminder time</label>' +
          '<input type="time" id="hf-time" class="time-input" value="' + esc(initialReminder) + '">' +
        '</div>' +
      '</div>' +
      (nativeNeedsPermission ? '<p class="field-hint" style="margin:-8px 2px 16px">Android will ask for notification permission when you save.</p>' : '') +
      (editing ? '<button type="button" class="btn ghost danger-ghost block" id="hf-delete" style="margin-bottom:6px">' + icon('trash') + ' Delete habit</button>' : '');

    const entry = openSheet({
      eyebrow: editing ? 'Edit habit' : 'New habit',
      title: editing ? 'Shape your habit' : 'Plant a habit',
      body: body,
      footer: '<button type="button" class="btn lg" id="hf-save">' + icon('check') + ' ' + (editing ? 'Save changes' : 'Plant this habit') + '</button>',
      onMount: function (scope) {
        const nameInput = scope.querySelector('#hf-name');
        const nameErr = scope.querySelector('#hf-name-err');
        const emojiWrap = scope.querySelector('#hf-emojis');
        const colorWrap = scope.querySelector('#hf-colors');
        const goalWrap = scope.querySelector('#hf-goal');
        const countWrap = scope.querySelector('#hf-count-wrap');
        const targetEl = scope.querySelector('#hf-target');
        const unitInput = scope.querySelector('#hf-unit');
        const presetsWrap = scope.querySelector('#hf-presets');
        const daysWrap = scope.querySelector('#hf-days');
        const remindBtn = scope.querySelector('#hf-remind');
        const remTime = scope.querySelector('#hf-rem-time');
        const timeInput = scope.querySelector('#hf-time');

        function refreshPresets() {
          $$('button', presetsWrap).forEach(function (b) {
            const preset = presets.filter(function (p) { return p.key === b.dataset.preset; })[0];
            const on = !!preset && setsEqual(draft.days, preset.days);
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }

        emojiWrap.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-emoji]');
          if (!btn) return;
          // Replace whatever emoji was selected with the clicked one.
          draft.emoji = btn.dataset.emoji;
          $$('button', emojiWrap).forEach(function (b) {
            const on = b === btn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        });

        colorWrap.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-color]');
          if (!btn) return;
          draft.color = btn.dataset.color;
          $$('button', colorWrap).forEach(function (b) {
            const on = b === btn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        });

        goalWrap.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-goal]');
          if (!btn) return;
          draft.goalType = btn.dataset.goal;
          $$('button', goalWrap).forEach(function (b) {
            const on = b === btn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          countWrap.hidden = draft.goalType !== 'count';
        });

        countWrap.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-step]');
          if (!btn) return;
          draft.target = Math.min(50, Math.max(2, draft.target + Number(btn.dataset.step)));
          targetEl.textContent = String(draft.target);
        });

        presetsWrap.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-preset]');
          if (!btn) return;
          const preset = presets.filter(function (p) { return p.key === btn.dataset.preset; })[0];
          if (!preset) return;
          draft.days = new Set(preset.days);
          $$('button', daysWrap).forEach(function (b) {
            const on = draft.days.has(Number(b.dataset.day));
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          refreshPresets();
        });

        daysWrap.addEventListener('click', function (e) {
          const btn = e.target.closest('[data-day]');
          if (!btn) return;
          const d = Number(btn.dataset.day);
          if (draft.days.has(d)) {
            if (draft.days.size === 1) { toast('Keep at least one day selected.', 'calendar'); return; }
            draft.days.delete(d);
          } else {
            draft.days.add(d);
          }
          const on = draft.days.has(d);
          btn.classList.toggle('is-active', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          refreshPresets();
        });

        remindBtn.addEventListener('click', function () {
          draft.reminderOn = !draft.reminderOn;
          remindBtn.setAttribute('aria-checked', draft.reminderOn ? 'true' : 'false');
          remTime.hidden = !draft.reminderOn;
          if (draft.reminderOn && !timeInput.value) timeInput.value = '20:00';
        });

        nameInput.addEventListener('input', function () {
          nameErr.classList.remove('is-visible');
          nameInput.style.borderColor = '';
        });

        scope.querySelector('#hf-save').addEventListener('click', function () {
          const name = nameInput.value.trim().replace(/\s+/g, ' ').slice(0, 40);
          if (!name) {
            nameErr.classList.add('is-visible');
            nameInput.style.borderColor = 'var(--danger)';
            nameInput.focus();
            return;
          }
          if (!draft.days.size) { toast('Pick at least one day.', 'calendar'); return; }
          const goal = draft.goalType === 'count'
            ? { type: 'count', target: Math.min(50, Math.max(2, draft.target)), unit: unitInput.value.trim().slice(0, 14) }
            : { type: 'check', target: 1, unit: '' };
          const reminder = draft.reminderOn ? (E.parseReminder(timeInput.value) || '20:00') : null;
          const days = Array.from(draft.days).sort(function (a, b) { return a - b; });

          if (editing) {
            existing.name = name;
            existing.emoji = draft.emoji;
            existing.color = draft.color;
            existing.days = E.normalizeDays(days);
            existing.goal = goal;
            existing.reminder = reminder;
            const target = E.habitTarget(existing);
            const logs = S.logs[existing.id];
            if (logs) Object.keys(logs).forEach(function (k) { if (logs[k].v > target) logs[k].v = target; });
            persist();
            syncReminders();
            closeTopOverlay();
            render();
            toast('Habit updated.', 'check');
          } else {
            if (!isPro() && S.habits.length >= E.FREE_HABIT_LIMIT) { closeTopOverlay(); openPaywall(); return; }
            const h = E.createHabit({ name: name, emoji: draft.emoji, color: draft.color, days: days, goal: goal, reminder: reminder }, currentDay);
            S.habits.push(h);
            persist();
            syncReminders();
            closeTopOverlay();
            render();
            if (S.habits.length === 1) {
              toast('Your first habit is planted.', 'leaf');
              confetti();
            } else {
              toast('Habit planted.', 'leaf');
            }
          }
          if (reminder) requestNotifPermission();
        });

        const delBtn = scope.querySelector('#hf-delete');
        if (delBtn) {
          delBtn.addEventListener('click', function () {
            openDialog({
              title: 'Delete this habit?',
              message: '“' + existing.name + '” and all of its check-in history will be removed from this device.',
              icon: 'trash',
              confirmLabel: 'Delete habit',
              danger: true,
              onConfirm: function () {
                const idx = S.habits.findIndex(function (h) { return h.id === existing.id; });
                if (idx !== -1) S.habits.splice(idx, 1);
                delete S.logs[existing.id];
                persist();
                syncReminders();
                closeTopOverlay(); // closes the habit sheet beneath the dialog
                render();
                toast('Habit deleted.', 'trash');
              }
            });
          });
        }
      }
    });
    return entry;
  }

  /* ------------------------------------------------------------------ */
  /* Export, import, privacy sheets                                      */
  /* ------------------------------------------------------------------ */

  function exportSheet() {
    const text = JSON.stringify(E.makeBackup(S), null, 2);
    const hasNative = !!bridge();
    const buttons = '<button type="button" class="btn" id="exp-copy">' + icon('copy') + ' Copy</button>' +
      '<button type="button" class="btn secondary" id="exp-share">' + icon('share') + ' Share</button>' +
      (hasNative ? '' : '<button type="button" class="btn secondary" id="exp-download">' + icon('download') + ' Download</button>');
    openSheet({
      eyebrow: 'Your data',
      title: 'Export backup',
      body: '<p class="sheet-copy">This includes every habit, check-in and setting — not your Pro unlock. Keep it somewhere safe: anyone who has it can read your habit history.</p>' +
        '<textarea class="code-area" id="exp-text" readonly aria-label="Backup contents" spellcheck="false">' + esc(text) + '</textarea>' +
        '<div class="sheet-actions">' + buttons + '</div>',
      onMount: function (scope) {
        const ta = scope.querySelector('#exp-text');
        scope.querySelector('#exp-copy').addEventListener('click', function () {
          copyText(text).then(function (ok) { toast(ok ? 'Backup copied to clipboard.' : 'Could not copy — select the text manually.', ok ? 'copy' : 'x'); });
        });
        scope.querySelector('#exp-share').addEventListener('click', function () {
          const b = bridge();
          if (b && typeof b.shareText === 'function') {
            try { b.shareText(text, 'Dayleaf backup'); return; } catch (e) { /* fall through */ }
          }
          if (navigator.share) {
            navigator.share({ title: 'Dayleaf backup', text: text }).catch(function () { /* canceled */ });
            return;
          }
          copyText(text).then(function (ok) { toast(ok ? 'Sharing isn’t available here — backup copied instead.' : 'Sharing isn’t available on this device.', ok ? 'copy' : 'x'); });
        });
        const dl = scope.querySelector('#exp-download');
        if (dl) {
          dl.addEventListener('click', function () {
            try {
              const blob = new Blob([text], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'dayleaf-backup-' + currentDay + '.json';
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
              toast('Backup downloaded.', 'download');
            } catch (e) {
              toast('Download isn’t available here — use Copy or Share.', 'x');
            }
          });
        }
        if (ta) ta.scrollTop = 0;
      }
    });
  }

  function importSheet() {
    openSheet({
      eyebrow: 'Your data',
      title: 'Restore from backup',
      body: '<p class="sheet-copy">Paste the contents of a Dayleaf backup below. Restoring replaces the habits and check-ins currently on this device.</p>' +
        '<textarea class="code-area" id="imp-text" placeholder="Paste your backup here…" spellcheck="false" autocomplete="off" data-autofocus></textarea>' +
        '<div class="error-text" id="imp-error" role="alert"></div>',
      footer: '<button type="button" class="btn lg" id="imp-btn">' + icon('restore') + ' Restore backup</button>',
      onMount: function (scope) {
        const input = scope.querySelector('#imp-text');
        const err = scope.querySelector('#imp-error');
        function showErr(msg) { err.textContent = msg; err.classList.add('is-visible'); }
        scope.querySelector('#imp-btn').addEventListener('click', function () {
          err.classList.remove('is-visible');
          const raw = input.value.trim();
          if (!raw) { showErr('Paste a Dayleaf backup first.'); input.focus(); return; }
          let parsed;
          try { parsed = JSON.parse(raw); }
          catch (e) { showErr('That isn’t valid JSON. Copy the whole backup and try again.'); return; }
          try {
            S = E.sanitizeState(parsed);
            currentDay = E.todayKey();
            persist();
            applyTheme();
            syncReminders();
            closeAllOverlays();
            render();
            toast('Backup restored.', 'restore');
            if (!S.settings.onboarded) startOnboarding(1);
          } catch (e2) {
            showErr(e2.message || 'That backup could not be read.');
          }
        });
      }
    });
  }

  function privacySheet() {
    const body = '<div class="policy">' +
      '<h3>The short version</h3>' +
      '<p>Dayleaf is an offline habit tracker. <strong>We do not collect, transmit, sell or share your personal data.</strong> There are no accounts, no analytics, no advertising and no trackers.</p>' +
      '<h3>What stays on your device</h3>' +
      '<p>Your habits, check-ins, name (if you enter one), appearance and week-start settings are stored only in the app’s private storage on this device. They are never uploaded to us or anyone else.</p>' +
      '<h3>Permissions</h3>' +
      '<ul>' +
        '<li><strong>Notifications:</strong> used only to show the habit reminders you set.</li>' +
        '<li><strong>Start at boot:</strong> used only to keep your reminders working after the device restarts.</li>' +
        '<li><strong>Google Play billing</strong> (Play Store build only): used only if you choose to buy Dayleaf Pro.</li>' +
      '</ul>' +
      '<h3>Backups and sharing</h3>' +
      '<p>Backups are created only when you tap Export, and are shared or saved only to the place you choose. Anyone with your backup file can read the data in it.</p>' +
      '<h3>Purchases</h3>' +
      '<p>On Google Play, the purchase is processed by Google and governed by Google’s privacy policy; we receive only sales reports and the information needed to honour your purchase. In direct builds, the chosen payment provider processes your payment and shares the order details needed to send your license key. We never receive your card details.</p>' +
      '<h3>Deleting your data</h3>' +
      '<p>You can erase everything at any time in Settings → Delete all data, or by uninstalling the app. Exported backup files are under your control and must be deleted by you.</p>' +
      '<h3>Children</h3>' +
      '<p>Dayleaf does not knowingly collect any information from anyone, including children.</p>' +
      '<h3>Contact</h3>' +
      '<p>' + (CFG.supportEmail ? 'Questions about privacy? Email <strong>' + esc(CFG.supportEmail) + '</strong>.' : 'Questions about privacy? Use the support contact listed on the app’s store page.') + '</p>' +
      '<p class="policy-meta">This policy applies to the Dayleaf app (com.dayleaf.app) and the Dayleaf web app. Last updated: December 2026.</p>' +
      '</div>';
    openSheet({
      eyebrow: 'Plain and simple',
      title: 'Privacy',
      body: body,
      footer: (CFG.privacyUrl ? '<button type="button" class="btn secondary" id="priv-link">' + icon('external') + ' Open full policy online</button>' : '') +
        (CFG.supportEmail ? '<button type="button" class="btn secondary" id="priv-contact">' + icon('user') + ' Contact support</button>' : ''),
      onMount: function (scope) {
        const link = scope.querySelector('#priv-link');
        if (link) link.addEventListener('click', function () { openExternal(CFG.privacyUrl); });
        const contact = scope.querySelector('#priv-contact');
        if (contact) contact.addEventListener('click', contactSupport);
      }
    });
  }

  function resetData() {
    openDialog({
      title: 'Delete all data?',
      message: 'Every habit, check-in, setting and your name will be removed from this device. This cannot be undone. A Pro unlock is kept.',
      icon: 'trash',
      confirmLabel: 'Delete everything',
      danger: true,
      onConfirm: function () {
        S = freshState();
        persist();
        syncReminders();
        applyTheme();
        currentDay = E.todayKey();
        render();
        startOnboarding(1);
        toast('All data deleted.');
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Actions                                                             */
  /* ------------------------------------------------------------------ */

  function checkHabit(id) {
    const h = E.findHabit(S, id);
    if (!h) return;
    if (h.createdAt > currentDay || !E.isScheduled(h, currentDay)) return;
    const res = E.recordProgress(S, id, currentDay);
    if (!res.ok) return;
    const stats = E.dayStats(S, currentDay);
    persist();
    render();
    haptic(res.justCompleted ? 12 : 6);
    if (res.justCompleted) {
      if (stats.perfect) {
        toast('Every habit tended — a perfect day.', 'leaf');
        confetti();
      } else {
        toast(h.emoji + ' ' + h.name + ' — done for today.', 'check');
      }
    } else if (res.reset) {
      toast(res.target === 1 ? h.name + ' unchecked.' : 'Progress reset for ' + h.name + '.', 'restore');
    }
  }

  function quickAddTemplate(key) {
    if (!isPro() && S.habits.length >= E.FREE_HABIT_LIMIT) { openPaywall(); return; }
    const h = E.habitFromStarter(key, currentDay);
    S.habits.push(h);
    persist();
    syncReminders();
    render();
    haptic(10);
    if (S.habits.length === 1) {
      toast('Your first habit is planted.', 'leaf');
      confetti();
    } else {
      toast('“' + h.name + '” added.', 'leaf');
    }
  }

  function handleNotificationsClick() {
    const b = bridge();
    if (!b) {
      toast('Reminders are delivered by the Dayleaf Android app.', 'bell');
      return;
    }
    if (hasNotifPermission()) {
      toast('Notifications are already allowed.', 'bell');
      return;
    }
    requestNotifPermission();
  }

  function setTheme(value) {
    if (['system', 'light', 'dark'].indexOf(value) === -1) return;
    S.settings.theme = value;
    persist();
    applyTheme();
    render();
  }

  function setWeekStart(value) {
    S.settings.weekStart = value === 0 ? 0 : 1;
    persist();
    render();
  }

  function toggleStarter(key) {
    if (onboardingSelected.has(key)) {
      onboardingSelected.delete(key);
    } else {
      if (onboardingSelected.size >= E.FREE_HABIT_LIMIT) {
        toast('Free plan includes up to ' + E.FREE_HABIT_LIMIT + ' habits. You can unlock more later.', 'sparkle');
        return;
      }
      onboardingSelected.add(key);
    }
    haptic(6);
    updateOnboardingSelectionUI();
  }

  /* ------------------------------------------------------------------ */
  /* Native bridge callbacks                                             */
  /* ------------------------------------------------------------------ */

  window.__onNotificationPermission = function (granted) {
    const ok = granted === true || granted === 'true';
    toast(ok ? 'Notifications allowed — reminders are ready.' : 'Notifications are off. Enable them in system settings to get reminders.', ok ? 'bell' : 'x');
    syncReminders();
    if (activeTab === 'settings' && !overlayStack.length) render();
  };

  window.__onSystemTheme = function (value) {
    nativeDark = value === 'dark' || value === true || value === 'true';
    applyTheme();
  };

  window.__onInsets = function (payload) {
    const p = parseMaybeJson(payload);
    if (!p) return;
    if (typeof p.top === 'number') document.documentElement.style.setProperty('--safe-top', Math.max(0, p.top) + 'px');
    if (typeof p.bottom === 'number') document.documentElement.style.setProperty('--safe-bottom', Math.max(0, p.bottom) + 'px');
  };

  window.__dayleafBack = function () {
    if (onboardingActive) {
      if (onboardingStep === 2) { paintOnboarding(1); return true; }
      return false;
    }
    if (overlayStack.length) { closeTopOverlay(); return true; }
    if (activeTab !== 'today') { setTab('today'); return true; }
    return false;
  };

  /* ------------------------------------------------------------------ */
  /* Render, navigation, events, init                                    */
  /* ------------------------------------------------------------------ */

  function render() {
    const screens = {
      today: document.getElementById('screen-today'),
      insights: document.getElementById('screen-insights'),
      settings: document.getElementById('screen-settings')
    };
    Object.keys(screens).forEach(function (t) {
      if (screens[t]) screens[t].hidden = t !== activeTab;
    });
    if (activeTab === 'today') renderToday();
    else if (activeTab === 'insights') renderInsights();
    else renderSettings();

    $$('.nav-item', nav).forEach(function (b) {
      const on = b.dataset.tab === activeTab;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    if (activeTab === 'settings') bindSettingsInputs();
    updateChrome();
  }

  function setTab(tab) {
    if (['today', 'insights', 'settings'].indexOf(tab) === -1) return;
    if (tab === activeTab) { window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' }); return; }
    activeTab = tab;
    render();
    window.scrollTo(0, 0);
  }

  nav.addEventListener('click', function (e) {
    const btn = e.target.closest('.nav-item');
    if (btn && btn.dataset.tab) setTab(btn.dataset.tab);
  });

  fab.addEventListener('click', function () {
    if (onboardingActive) return;
    openHabitSheet(null);
  });

  document.addEventListener('click', function (e) {
    const closer = e.target.closest('[data-close]');
    if (closer && overlayStack.length) {
      e.preventDefault();
      closeTopOverlay();
      return;
    }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    switch (action) {
      case 'check': checkHabit(el.dataset.id); break;
      case 'edit': openHabitSheet(el.dataset.id); break;
      case 'new-habit': openHabitSheet(null); break;
      case 'template': quickAddTemplate(el.dataset.key); break;
      case 'paywall': e.preventDefault(); openPaywall(); break;
      case 'export': exportSheet(); break;
      case 'import': importSheet(); break;
      case 'privacy': privacySheet(); break;
      case 'reset': resetData(); break;
      case 'contact': contactSupport(); break;
      case 'notifications': handleNotificationsClick(); break;
      case 'set-theme': setTheme(el.dataset.val); break;
      case 'set-week-start': setWeekStart(Number(el.dataset.val)); break;
      case 'play-buy': startPlayPurchase(); break;
      case 'play-restore': startPlayRestore(); break;
      case 'direct-buy': openExternal(CFG.paymentUrl); break;
      case 'onboard-next': paintOnboarding(2); break;
      case 'onboard-back': paintOnboarding(1); break;
      case 'starter-toggle': toggleStarter(el.dataset.key); break;
      case 'onboard-finish': finishOnboarding(); break;
      default: break;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && overlayStack.length) {
      e.preventDefault();
      closeTopOverlay();
    }
  });

  // Close the keyboard-open chrome state when inputs blur.
  document.addEventListener('focusin', function (e) {
    const t = e.target;
    if (t && t.matches && t.matches('input, textarea, select')) document.body.classList.add('keyboard-open');
  });
  document.addEventListener('focusout', function () {
    setTimeout(function () {
      const active = document.activeElement;
      if (!active || !active.matches || !active.matches('input, textarea, select')) document.body.classList.remove('keyboard-open');
    }, 60);
  });

  function checkDayRollover() {
    const today = E.todayKey();
    if (today !== currentDay) {
      currentDay = today;
      render();
    }
  }

  setInterval(checkDayRollover, 30000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkDayRollover(); });
  window.addEventListener('focus', checkDayRollover);

  function init() {
    applyTheme();
    render();
    if (!S.settings.onboarded) {
      startOnboarding(1);
    } else if (bridge()) {
      syncReminders();
    }
    if (IS_PLAY) {
      const b = bridge();
      if (b && typeof b.queryPro === 'function') {
        try { b.queryPro(); } catch (e) { /* ignore */ }
      }
    }
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !bridge()) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* offline shell is a bonus */ });
      });
    }
  }

  init();
})();
