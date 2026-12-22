/* GymPulse front end. Plain JavaScript, no build step, no outside libraries. */
(function () {
'use strict';

// ---------- helpers ----------
const $ = (s, r) => (r || document).querySelector(s);
const pad = (n) => (n < 10 ? '0' : '') + n;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const shiftDate = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const clock = (sec) => { sec = Math.max(0, Math.round(sec)); return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60); };
const hms = (sec) => { sec = Math.max(0, Math.floor(sec)); return pad(Math.floor(sec / 3600)) + ':' + pad(Math.floor(sec / 60) % 60) + ':' + pad(sec % 60); };
const mmss = (sec) => Math.floor(sec / 60) + ':' + pad(Math.round(sec) % 60);
const fmtDate = (s) => new Date(s + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const r0 = (n) => Math.round(n);
const ftIn = (inches) => inches ? Math.floor(inches / 12) + "'" + Math.round(inches % 12) + '"' : '';
const ago = (t) => { const s = Date.now() / 1000 - t; if (s < 90) return 'just now'; if (s < 3600) return r0(s / 60) + ' min ago'; if (s < 86400) return r0(s / 3600) + ' hours ago'; if (s < 172800) return 'Yesterday'; return r0(s / 86400) + ' days ago'; };

const P = {
  clock: 'M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z',
  food: 'M3 11h18a9 9 0 01-18 0zM8 4v3M12 3v4M16 4v3',
  progress: 'M3 17l6-6 4 4 8-8M14 7h7v7',
  friends: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
  body: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  history: 'M8 7V3m8 4V3M5 11h14M5 5h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z',
  check: 'M5 13l4 4L19 7',
  back: 'M15 19l-7-7 7-7',
  next: 'M9 5l7 7-7 7',
  folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  chat: 'M4 5h16v11H9l-5 4z',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v6h14v-6',
  plus: 'M12 5v14M5 12h14',
  speaker: 'M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z',
  bell: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9',
  gear: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
  barcode: 'M4 5v14M8 5v14M11 5v14M15 5v14M18 5v14M21 5v14',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 118 0v4',
  dots: 'M12 6h.01M12 12h.01M12 18h.01',
  tick: 'M5 13l4 4L19 7',
  chev: 'M15 19l-7-7 7-7',
  dumb: 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11',
  sun: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 100 8 4 4 0 000-8z',
  drop: 'M12 3s6 6.4 6 11a6 6 0 01-12 0c0-4.6 6-11 6-11z',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  play: 'M10 8.5v7l5.5-3.5L10 8.5zM12 3a9 9 0 110 18 9 9 0 010-18z',
  moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
  edit: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z'
};
const I = (n, extra) => '<svg class="ic ' + (extra || '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + P[n] + '"/></svg>';
const IF = (d) => '<svg class="ic fill" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
const PLAY = 'M8 5v14l11-7z', PAUSE = 'M6 4h4v16H6V4zm8 0h4v16h-4V4z';
const HEART = 'M12 21s-7-4.5-9.5-9A5.5 5.5 0 0112 6a5.5 5.5 0 019.5 6C19 16.5 12 21 12 21z';
const FLAME = 'M12 2c1 4-3 5-3 9a3 3 0 006 0c0-1-.3-1.8-1-2.7 3 1.2 5 4 5 7.2a7 7 0 11-14 0c0-5 4-6.5 7-13.5z';

const TAB_NAMES = ['today', 'train', 'food', 'friends', 'me', 'progress', 'body', 'history'];
const S = { me: null, tab: (function () { try { const t = sessionStorage.getItem('gp_tab'); return TAB_NAMES.indexOf(t) >= 0 ? t : 'today'; } catch (e) { return 'today'; } })(), foodDate: todayStr(), friendView: 'board', histMonth: todayStr().slice(0, 7), profile: null, stats: null, session: null, exercises: [], routine: [], focus: null, plans: [], plan: (function () { try { return localStorage.getItem('gp_plan') || null; } catch (e) { return null; } })(), pushOn: false, recipeFilter: 'all', openMeal: null, tr: { level: 0, minutes: 30 }, pageFn: null, doc: null, offline: false, notes: 0 };
const ext = (n, ...a) => ((window.GPX && window.GPX[n]) ? window.GPX[n](...a) : '');
let timer = null;
try { timer = JSON.parse(localStorage.getItem('gp_timer') || 'null'); } catch (e) { timer = null; }
let tickHandle = null;

const CACHE_PFX = 'gp_c:', OUT_KEY = 'gp_out', DOC_KEY = 'gp_doc';
const noCache = (p) => /\/foods\/|\/photos|\/timer|\/session\/active|\/notifications|\/openapi/.test(p);
function cacheGet(p) { try { return JSON.parse(localStorage.getItem(CACHE_PFX + p)); } catch (e) { return null; } }
function clearCache() { try { Object.keys(localStorage).filter((k) => k.indexOf(CACHE_PFX) === 0).forEach((k) => localStorage.removeItem(k)); } catch (e) {} }
function cachePut(p, d) { try { localStorage.setItem(CACHE_PFX + p, JSON.stringify(d)); } catch (e) { clearCache(); } }
const QUEUEABLE = [/^\/api\/weight$/, /^\/api\/water$/, /^\/api\/measurements$/, /^\/api\/diary$/, /^\/api\/session\/\d+$/];
const outbox = () => { try { return JSON.parse(localStorage.getItem(OUT_KEY) || '[]'); } catch (e) { return []; } };
const outSave = (q) => { try { localStorage.setItem(OUT_KEY, JSON.stringify(q)); } catch (e) {} paintBanner(); };
const uid8 = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

async function api(method, path, body, opts) {
  opts = opts || {};
  const opt = { method, headers: { 'X-GymPulse': '1' }, credentials: 'same-origin' };
  if (opts.key) opt.headers['Idempotency-Key'] = opts.key;
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, opt); } catch (e) {
    S.offline = true; paintBanner();
    if (method === 'GET') { const c = cacheGet(path); if (c) return c; }
    else if (!opts.noqueue && QUEUEABLE.some((r) => r.test(path))) {
      const q = outbox(); q.push({ method, path, body, key: uid8() }); outSave(q);
      toast('Saved on this phone. It will sync when you are back online.');
      return { ok: true, queued: true };
    }
    if (!opts.quiet) toast(window.GP_NATIVE ? 'Something went wrong. Try again.' : "Can't reach the server. Check your connection.");
    const err = new Error('offline'); err.offline = true; throw err;
  }
  if (S.offline) { S.offline = false; paintBanner(); flushOutbox(); }
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (res.status === 401 && S.me && !opts.noauth) { S.me = null; boot(); throw new Error('signed out'); }
  if (!res.ok) { const e = new Error(data.error || 'Something went wrong.'); e.userMessage = data.error || 'Something went wrong.'; e.status = res.status; throw e; }
  if (method === 'GET' && !noCache(path)) cachePut(path, data);
  return data;
}
const GET = (p, o) => api('GET', p, undefined, o);
const POST = (p, b, o) => api('POST', p, b || {}, o);
const PUT = (p, b, o) => api('PUT', p, b || {}, o);
const DEL = (p, o) => api('DELETE', p, undefined, o);

let flushing = false;
async function flushOutbox() {
  if (flushing) return; flushing = true;
  try {
    let q = outbox();
    while (q.length) {
      const it = q[0];
      try { await api(it.method, it.path, it.method === 'DELETE' ? undefined : it.body, { key: it.key, noqueue: true, quiet: true }); }
      catch (e) { if (e.offline) break; /* a real error from the server: drop that item */ }
      q = outbox().slice(1); outSave(q);
    }
  } finally { flushing = false; }
  if (!outbox().length && !S.offline && S.tab === 'today' && !S.pageFn) { /* quiet */ }
}
function paintBanner() {
  let b = $('#offbar');
  const n = outbox().length + (S.doc && S.doc.dirty ? 1 : 0);
  document.body.classList.toggle('hasbar', S.offline || n > 0);
  if (!S.offline && !n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'offbar'; b.className = 'offbar'; document.body.appendChild(b); }
  b.textContent = S.offline ? "You're offline. Everything is saved on this phone" + (n ? ' (' + n + ' waiting to sync).' : '.') : 'Syncing your changes...';
}
window.addEventListener('online', () => { S.offline = false; paintBanner(); flushOutbox(); syncNow(); });
setInterval(() => { if (outbox().length || (S.doc && S.doc.dirty)) { flushOutbox(); syncNow(); } }, 20000);

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}
const fail = (e) => { if (e && e.userMessage) toast(e.userMessage); };
const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };

function sheet(html) {
  closeSheet();
  const m = document.createElement('div');
  m.className = 'modal'; m.id = 'sheet';
  const hasForm = /<input|<textarea|<select/.test(html), own = /data-a="scan-close"/.test(html);
  m.innerHTML = '<div class="sheet">' + html + (own ? '' : '<button class="btn alt block" data-a="close-sheet" style="margin-top:12px">' + (hasForm ? 'Cancel' : 'Close') + '</button>') + '</div>';
  m.addEventListener('click', (e) => { if (e.target === m) closeSheet(); });
  document.body.appendChild(m);
}
function closeSheet() { const m = $('#sheet'); if (m) m.remove(); if (window.GPX && window.GPX.sheetClosed) window.GPX.sheetClosed(); }

// full pages that slide over the tab content (the tab bar stays visible)
function openPage(fn, tabHighlight) {
  S.pageFn = fn;
  if (tabHighlight) highlight(tabHighlight);
  return fn();
}
function setPage(html) {
  let p = $('#page');
  if (!p) { p = document.createElement('div'); p.id = 'page'; document.body.appendChild(p); }
  const keep = p.scrollTop;
  p.innerHTML = '<div class="in">' + (S.hubSec ? '<div class="hubtop">' + hubNav(S.hubSec) + '</div>' : '') + html + '</div>';
  p.scrollTop = keep;
}
function closePage() { const p = $('#page'); if (p) p.remove(); S.pageFn = null; highlight(S.tab); }
// leaving a progress section for anything else: drop the progress tabs
document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-a]'); if (b && ['tab', 'close-page'].indexOf(b.dataset.a) >= 0) S.hubSec = null; }, true);
const rerunPage = () => (S.pageFn ? S.pageFn() : go(S.tab));
const backBtn = () => '<button class="sq" data-a="close-page" aria-label="Back">' + I('back') + '</button>';

function isStandalone() { return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches; }
function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
// Circle color shows the role: admins dark purple, everyone else purple.
const avImg = (uid) => { const v = uid && S.avatars && S.avatars[uid]; return v ? '<img src="/api/avatar/' + uid + '?v=' + v + '" alt="" loading="lazy">' : ''; };
const avatar = (name, role, uid) => '<div class="av' + (role === 'admin' ? ' adm' : '') + '">' + (avImg(uid) || esc(((name || '?')[0] || '?').toUpperCase())) + '</div>';
async function loadAvatars() { try { S.avatars = (await GET('/api/avatars', { quiet: true })).avatars || {}; } catch (e) { S.avatars = S.avatars || {}; } }

// ---------- boot / login ----------
async function boot() {
  $('#nav').hidden = true; closePage();
  let me;
  try { me = await GET('/api/me'); } catch (e) { $('#app').innerHTML = '<div class="center login"><p class="muted">' + (window.GP_NATIVE ? 'GymPulse couldn\'t start.' : 'Can\'t reach the server.') + '</p><div class="spacer"></div><button class="btn" data-a="reload">Try again</button></div>'; return; }
  const invite = new URLSearchParams(location.search).get('invite');
  if (!me.needs_setup && !me.user && invite && window.GPX && window.GPX.invite) return window.GPX.invite(invite);
  if (me.needs_setup) return renderAuth(true);
  if (!me.user) return renderAuth(false);
  S.me = me.user; S.food = me.food !== false; document.body.classList.toggle('nofood', !S.food); S.doc = loadDoc(); loadAvatars(); ext('boot');
  buildNav();
  refreshPushState(); flushOutbox(); pollNotes(); paintBanner();
  if (S.doc && S.doc.dirty) syncSoon();
  go(S.tab);
}
// The app name in two colors: "Gym" in purple, "Pulse" in white (black in light mode).
const brand = (name) => (!name || /^gympulse$/i.test(name.trim())) ? '<span class="brand"><span>Gym</span>Pulse</span>' : esc(name);
const LOGO = '<img class="logo" src="/static/icons/icon.svg?v=2" alt="GymPulse">';
const UHINT = '<div class="hint">No spaces. It can be the same as your name, like <b id="u-ex">johndoe</b>.</div>';
function renderAuth(setup) {
  $('#nav').hidden = true;
  $('#app').innerHTML = '<div class="center login">' + LOGO + '<h1 class="title" style="font-size:28px">' + brand() + '</h1>' +
    '<p class="sub" style="font-size:14px;margin-top:6px">' + (setup ? 'Welcome! Create the first account. It will be the admin.' : 'Sign in to start your workout') + '</p>' +
    '<div class="card"><div class="field"><label>Username</label><input id="u" autocapitalize="none" autocomplete="username" autocorrect="off" spellcheck="false">' + (setup ? UHINT : '') + '</div>' +
    '<div class="field"><label>Password' + (setup ? ' (8+ characters)' : '') + '</label><input id="p" type="password" autocomplete="' + (setup ? 'new-password' : 'current-password') + '"></div>' +
    (setup ? '' : '<div class="row between" style="margin-bottom:14px"><label class="check"><input type="checkbox" id="keep" checked> Keep me signed in</label><a href="#" data-a="forgot" style="font-weight:700;font-size:14px;text-decoration:none">Forgot password?</a></div>') +
    '<div class="err" id="e"></div><button class="btn block" data-a="' + (setup ? 'setup' : 'login') + '">' + (setup ? 'Create admin account' : 'Sign in') + '</button></div>' +
    '<div class="foot">' + I('lock') + ' Self-hosted on your server. Your data stays home.</div></div>';
  const enter = (e) => { if (e.key === 'Enter') { const b = $('[data-a=setup],[data-a=login]'); if (b) b.click(); } };
  $('#u').addEventListener('keydown', enter); $('#p').addEventListener('keydown', enter);
}

// ---------- light / dark ----------
function curTheme() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  document.body.classList.toggle('light-strip', t === 'light');
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'light' ? '#FFFFFF' : '#1C1C1E';
  try { localStorage.setItem('gp_theme', t); } catch (e) {}
  document.querySelectorAll('.themebtn').forEach((b) => { b.outerHTML = themeBtn(); });
}
const themeBtn = () => '<button class="sq themebtn" data-a="theme" aria-label="' + (curTheme() === 'light' ? 'Switch to dark mode' : 'Switch to light mode') + '">' + I(curTheme() === 'light' ? 'moon' : 'sun') + '</button>';

// ---------- notifications ----------
const bell = () => '<button class="sq bellbtn" data-a="notes" aria-label="Notifications">' + I('bell') + (S.notes ? '<i class="cnt">' + (S.notes > 9 ? '9+' : S.notes) + '</i>' : '') + '</button>';
const pageHead = (eb, title, right) => '<div class="ph"><div>' + (eb ? '<div class="eb">' + eb + '</div>' : '') + '<h1>' + title + '</h1></div>' + (right ? '<div class="r">' + right + '</div>' : '') + '</div>';
const tools = () => '<div class="hdr-right">' + bell() + '</div>';
function paintBell() { document.querySelectorAll('.bellbtn').forEach((b) => { b.outerHTML = bell(); }); }
async function pollNotes() {
  if (!S.me || document.hidden) return;
  try {
    const r = await GET('/api/notifications', { quiet: true });
    S.notes = r.unread;
    let seen = null; try { seen = localStorage.getItem('gp_seen_note'); } catch (e) {}
    if (seen !== null) r.items.filter((n) => n.id > +seen && (n.kind === 'badge' || n.kind === 'nudge' || n.kind === 'challenge')).reverse().forEach((n) => toast(n.text));
    try { localStorage.setItem('gp_seen_note', String(r.items.length ? r.items[0].id : 0)); } catch (e) {}
    paintBell();
  } catch (e) {}
}
setInterval(pollNotes, 60000);

// ---------- navigation ----------
const TABS = [['today', 'clock', 'Today'], ['train', 'dumb', 'Train'], ['food', 'food', 'Food'], ['friends', 'friends', 'Friends'], ['me', 'body', 'Me']];
const ME_SUB = ['progress', 'body', 'history'];
function buildNav() {
  const n = $('#nav');
  n.innerHTML = '<div class="in">' + TABS.filter((t) => (S.food !== false || t[0] !== 'food')).map((t) => '<button data-a="tab" data-t="' + t[0] + '" id="nav-' + t[0] + '">' + I(t[1]) + t[2] + '</button>').join('') + '</div>';
  n.hidden = false;
}
function highlight(tab) { TABS.forEach((t) => { const b = $('#nav-' + t[0]); if (b) b.classList.toggle('on', t[0] === tab || (t[0] === 'me' && ME_SUB.indexOf(tab) >= 0)); }); }
function go(tab) {
  if (tab === 'food' && S.food === false) tab = 'today';
  const p = $('#page'); if (p) { p.remove(); S.pageFn = null; }
  S.tab = tab; highlight(tab);
  try { sessionStorage.setItem('gp_tab', tab); } catch (e) {}
  window.scrollTo(0, 0);
  const fn = { today: viewToday, train: viewTrain, food: viewFood, progress: viewProgress, friends: friendsView, me: viewMe, body: viewBody, history: viewHistory }[tab];
  fn().then(() => ext('after', tab)).catch((e) => { if (e.message !== 'signed out') { $('#app').innerHTML = '<div class="card">Something went wrong loading this page. <button class="btn sm" data-a="reload">Reload</button></div>'; } });
}
function rerenderTrain() { const y = window.scrollY; viewTrain().then(() => window.scrollTo(0, y)).catch(() => {}); }
const setApp = (h) => { $('#app').innerHTML = h; };

// ---------- timers ----------
function saveTimer() { try { if (timer) localStorage.setItem('gp_timer', JSON.stringify(timer)); else localStorage.removeItem('gp_timer'); } catch (e) {} }
function restNote(seconds, label, endAt) {
  if (!(S.profile && S.profile.rest_note)) return null;
  let t = ''; try { t = new Date(endAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) {}
  const len = seconds >= 60 ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' min' : seconds + ' sec';
  return { title: 'Back at ' + t, body: (label || 'Rest') + ' · ' + len };
}
function startTimer(seconds, label, opts) {
  opts = opts || {};
  timer = { endAt: Date.now() + seconds * 1000, total: seconds, label: label || 'Rest', exId: opts.exId || null, kind: opts.kind || 'rest', paused: false, alerted: false };
  saveTimer();
  POST('/api/timer', { seconds, title: (label || 'Rest') + ' is over', body: opts.kind === 'timed' ? 'Nice work. Tap to log it.' : opts.kind === 'quick' ? 'Your timer is done.' : 'Time to get going again.', start_note: restNote(seconds, label, timer.endAt) }).catch(() => {});
  ensureTick();
  const slot = $('#rest-slot'); if (slot) slot.innerHTML = timerPanel();
}
function stopTimer(cancelServer) {
  timer = null; saveTimer();
  if (cancelServer !== false) DEL('/api/timer').catch(() => {});
  const slot = $('#rest-slot'); if (slot) slot.innerHTML = '';
}
function adjustTimer(delta) {
  if (!timer) return;
  const left = Math.max(0, (timer.paused ? timer.leftMs : timer.endAt - Date.now()) / 1000) + delta;
  const secs = Math.max(5, left);
  if (timer.paused) { timer.leftMs = secs * 1000; saveTimer(); paintTimer(true); return; }
  startTimer(secs, timer.label, { exId: timer.exId, kind: timer.kind });
}
function pauseResume() {
  if (!timer) return;
  if (timer.paused) { timer.endAt = Date.now() + timer.leftMs; timer.paused = false; saveTimer(); POST('/api/timer', { seconds: Math.ceil(timer.leftMs / 1000), title: timer.label + ' is over', body: 'Time to get going again.' }).catch(() => {}); }
  else { timer.leftMs = Math.max(0, timer.endAt - Date.now()); timer.paused = true; saveTimer(); DEL('/api/timer').catch(() => {}); }
  paintTimer(true);
}
function ensureTick() { if (!tickHandle) tickHandle = setInterval(tick, 250); }
function beep() {
  try {
    const A = window.AudioContext || window.webkitAudioContext; const c = new A();
    [0, 0.25, 0.5].forEach((d) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; o.connect(g); g.connect(c.destination); g.gain.setValueAtTime(0.25, c.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + d + 0.2); o.start(c.currentTime + d); o.stop(c.currentTime + d + 0.22); });
  } catch (e) {}
  try { navigator.vibrate && navigator.vibrate([300, 120, 300]); } catch (e) {}
}
const leftSec = () => (timer.paused ? timer.leftMs : timer.endAt - Date.now()) / 1000;
function timerPanel() {
  if (!timer) return '';
  const left = leftSec(), over = left <= 0 && !timer.paused;
  const label = timer.kind === 'rest' ? 'Rest timer' : esc(timer.label);
  return '<div class="rest' + (over ? ' over' : '') + '" id="rest"><div class="row between"><div><div class="eyebrow">' + label + '</div><div class="time" id="rest-time">' + (over ? 'GO!' : clock(Math.ceil(left))) + '</div></div>' +
    (over ? '' : '<div class="row gap6"><button class="adj" data-a="timer-adj" data-d="-15">-15s</button><button class="adj" data-a="timer-adj" data-d="15">+15s</button><button class="adj" data-a="timer-adj" data-d="60">+1m</button></div>') + '</div>' +
    '<div class="spacer" style="height:10px"></div>' +
    (over ? '<button class="btn block" data-a="timer-reset">Dismiss</button>' :
      '<div class="row gap8"><button class="btn amber" style="flex:1" data-a="timer-pause">' + IF(timer.paused ? PLAY : PAUSE) + (timer.paused ? 'Resume' : 'Pause') + '</button><button class="btn alt" data-a="timer-reset">Reset</button></div>') + '</div>' +
    '<div class="buzz" style="margin-top:12px">' + I('bell') + (S.pushOn ? 'Will buzz your phone and Apple Watch at 0:00' : 'Turn on alerts in Settings to get a buzz at 0:00') + '</div>';
}
function tick() {
  const ct = $('#sess-clock');
  if (ct && S.session) ct.textContent = hms(sessElapsed());
  if (timer) paintTimer(false);
}
function paintTimer(force) {
  const box = $('#rest-slot'); if (!timer || !box) return;
  const left = leftSec(), over = left <= 0 && !timer.paused;
  if (over && !timer.alerted) { timer.alerted = true; saveTimer(); beep(); box.innerHTML = timerPanel(); return; }
  const t = $('#rest-time');
  if (force || !t || over !== !!$('#rest.over')) { box.innerHTML = timerPanel(); return; }
  if (!timer.paused || force) t.textContent = clock(Math.ceil(Math.max(0, left)));
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
if (timer) ensureTick();

// session clock (with pause)
const sessKey = (id) => 'gp_sess_' + id;
function sessState() { try { return JSON.parse(localStorage.getItem(sessKey(S.session.id)) || '{}'); } catch (e) { return {}; } }
function sessSave(st) { try { localStorage.setItem(sessKey(S.session.id), JSON.stringify(st)); } catch (e) {} }
function sessPausedMs() { const st = sessState(); return (st.pausedMs || 0) + (st.pausedAt ? Date.now() - st.pausedAt : 0); }
function sessElapsed() { const st = sessState(); const end = st.pausedAt || Date.now(); return Math.max(0, (end - S.session.started_at * 1000 - (st.pausedMs || 0)) / 1000); }

// ---------- Today ----------
// The workout in progress lives on the phone and is sent to the server in the background.
// That is what lets it keep working with no signal at the gym.
function loadDoc() { try { const d = JSON.parse(localStorage.getItem(DOC_KEY) || 'null'); return d && S.me && d.uid === S.me.id ? d : null; } catch (e) { return null; } }
function persistDoc() { try { if (S.doc) localStorage.setItem(DOC_KEY, JSON.stringify(S.doc)); else localStorage.removeItem(DOC_KEY); } catch (e) {} }
function bindDoc() {
  const d = S.doc;
  if (d && !d.ended_at) { S.session = { id: d.cid, started_at: d.started_at, date: d.date, plan: d.plan }; S.exercises = d.exercises; }
  else { S.session = null; S.exercises = []; }
}
function saveDoc() { if (S.doc) S.doc.dirty = true; persistDoc(); paintBanner(); syncSoon(); }
let syncTimer = null, syncing = false;
function syncSoon() { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 700); }
function docPayload() {
  const d = S.doc;
  return { cid: d.cid, session_id: d.session_id, plan: d.plan, date: d.date, started_at: d.started_at, ended_at: d.ended_at || null, paused_sec: d.paused_sec || 0,
    exercises: d.exercises.map((e) => ({ cid: e.cid, id: e.serverId, routine_id: e.routine_id, name: e.name, kind: e.kind, sets_total: e.sets_total, sets_done: e.sets_done, completed: !!e.completed, category: e.category, note: e.note, reps: e.reps, seconds: e.seconds, sets: (e.logs || []).map((l) => ({ set_no: l.set_no, weight_lb: l.weight_lb, reps: l.reps, kind: l.kind || '', rpe: l.rpe || 0 })) })) };
}
async function syncNow() {
  const d = S.doc;
  if (!d || syncing || !d.dirty) return;
  syncing = true; const mark = d.rev = (d.rev || 0) + 1;
  try {
    const r = await POST('/api/sync/workout', docPayload(), { quiet: true, noqueue: true });
    if (r.session && !d.session_id) d.session_id = r.session.id;
    if (d.rev === mark) d.dirty = false;
    if (d.ended_at && !d.dirty) {
      S.doc = null; persistDoc(); paintBanner();
      const x = r.extras || {};
      if (x.prs) toast('New personal best' + (x.prs > 1 ? 's' : '') + '! ' + x.prs + ' record' + (x.prs > 1 ? 's' : ''));
      pollNotes(true);
      if (S.tab === 'today' && !S.pageFn) go('today');
    } else persistDoc();
  } catch (e) { if (!e.offline && e.status === 400) { /* bad data: keep it, don't loop forever */ d.dirty = false; persistDoc(); } }
  finally { syncing = false; paintBanner(); }
}
// Throw away the workout in progress, on the phone and on the server.
async function discardDoc() {
  const d = S.doc; clearTimeout(syncTimer);
  S.doc = null; persistDoc(); bindDoc(); paintBanner(); stopTimer(); S.focus = null;
  if (!d) return;
  for (let i = 0; i < 40 && syncing; i++) await new Promise((r) => setTimeout(r, 100));     // let a save in flight land first
  try { await DEL('/api/sync/workout/' + encodeURIComponent(d.cid), { quiet: true }); } catch (e) {}
  if (d.session_id) { try { await DEL('/api/session/' + d.session_id, { quiet: true }); } catch (e) {} }
}
function docFromServer(act) {
  const s = act.session, d = { uid: S.me.id, cid: s.cid || 's' + s.id, session_id: s.id, plan: s.plan, date: s.date, started_at: s.started_at, nextId: 1, exercises: [] };
  act.exercises.forEach((e) => { d.nextId = Math.max(d.nextId, e.id + 1); d.exercises.push({ id: e.id, serverId: e.id, cid: e.cid || 's' + e.id, routine_id: e.routine_id, name: e.name, kind: e.kind, sets_total: e.sets_total, sets_done: e.sets_done, completed: e.completed, category: e.category, note: e.note, reps: e.reps, seconds: e.seconds, logs: (e.logs || []).map((l) => ({ set_no: l.set_no, weight_lb: l.weight_lb, reps: l.reps })), last: e.last || null, best: 0 }); });
  return d;
}
async function loadToday() {
  if (!S.doc) S.doc = loadDoc();
  const calls = [GET('/api/profile'), GET('/api/routine'), GET('/api/progress?today=' + todayStr()), GET('/api/schedule', { quiet: true }).catch(() => ({ days: {} }))];
  if (!S.doc) calls.push(GET('/api/session/active', { quiet: true }).catch(() => ({ session: null, exercises: [] })));
  const [prof, rt, prog, sch, act] = await Promise.all(calls);
  S.schedule = sch.days || {};
  S.profile = prof.profile; S.stats = prof.stats; S.routine = rt.routine; S.plans = rt.plans; S.prog = prog;
  if (!S.doc && act && act.session) { S.doc = docFromServer(act); persistDoc(); }
  bindDoc();
  if (S.doc && S.doc.dirty) syncSoon();
  if (S.plans.indexOf(S.plan) < 0) setPlan(S.plans[0]);
  // Weekly schedule picks today's workout, unless you picked a different one yourself today.
  const planned = todayPlan();
  if (planned && planned !== 'rest' && S.plans.indexOf(planned) >= 0 && pickedToday() === null && !S.doc) setPlan(planned);
  await loadGuide();
}
const nrm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
let GUIDE = null;
async function loadGuide() { if (GUIDE) return; try { GUIDE = (await GET('/api/exercise-guide', { quiet: true })).cards; } catch (e) {} }
function slugFor(name) {
  const n = nrm(name); if (!n || !GUIDE || !window.GPAnim) return null;
  let c = GUIDE.find((x) => n === nrm(x.name) || (x.aliases || []).some((a) => nrm(a) === n));
  if (!c) c = GUIDE.find((x) => [x.name].concat(x.aliases || []).some((a) => { a = nrm(a); return a.length > 4 && (n.indexOf(a) >= 0 || a.indexOf(n) >= 0); }));
  return c && window.GPAnim.has(c.slug) ? c.slug : null;
}
const mpKey = (n) => (n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(machine|the|a)\b/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60);
// A photo is filed under the exercise's library name, so "Leg Press" finds the "Seated Leg Press" photo too.
function gymPhotoKey(name) {
  if (!S.mph) return '';
  let k = mpKey(name); if (S.mph[k]) return k;
  const n = nrm(name); if (!n || !GUIDE) return '';
  const c = GUIDE.find((x) => n === nrm(x.name) || (x.aliases || []).some((a) => nrm(a) === n)) ||
    GUIDE.find((x) => [x.name].concat(x.aliases || []).some((a) => { a = nrm(a); return a.length > 4 && (n.indexOf(a) >= 0 || a.indexOf(n) >= 0); }));
  k = c ? mpKey(c.name) : ''; return k && S.mph[k] ? k : '';
}
const gymPhoto = (name) => { const k = gymPhotoKey(name); return k ? '/api/machine-photo/' + k + '?v=' + S.mph[k] : ''; };
const photoTile = (gp) => '<div class="athumb gphoto"><img src="' + gp + '" alt="" loading="lazy"></div>';
// the machine at your gym on top, the little how-to cartoon under it
const thumbFor = (name, anim) => { const gp = gymPhoto(name), sl = slugFor(name);
  if (gp) return sl ? '<div class="tstack">' + photoTile(gp) + window.GPAnim.thumb(sl, { name, animate: !!anim }) + '</div>' : photoTile(gp); return sl ? window.GPAnim.thumb(sl, { name, animate: false }) : '<div class="athumb"><span class="muted" style="font-size:22px">' + I('dumb') + '</span></div>'; };
const planMin = (list) => Math.round(list.reduce((a, r) => a + (r.kind === 'timed' ? (r.seconds || 300) : (r.sets_total || 3) * (45 + (r.seconds || 75))), 0) / 60);
const docEx = (id) => (S.doc ? S.doc.exercises.find((x) => x.id === +id) : null);
const partnerOf = (e) => (e && e.ss && S.doc ? S.doc.exercises.find((o) => o.ss === e.ss && o.id !== e.id) : null);
const e1rm = (w, r) => (w > 0 && r > 0 ? w * (1 + r / 30) : 0);
async function fetchLast() {
  const d = S.doc; if (!d) return;
  await Promise.all(d.exercises.filter((e) => e.kind === 'sets' && !e.last).map(async (e) => {
    try { const r = await GET('/api/exercise-history?name=' + encodeURIComponent(e.name), { quiet: true }); e.last = r.last; e.best = r.best_e1rm || 0; e.suggest = r.suggest || null; } catch (x) {}
  }));
  persistDoc(); if (S.tab === 'train' && !S.pageFn && S.doc === d && !d.ended_at && !(document.activeElement && document.activeElement.tagName === 'INPUT')) goWork();
}
const exSecs = (e) => ({ secs: e.seconds || (e.kind === 'timed' ? 300 : 75), note: e.note || '', cat: e.category || '' });
const exSub = (e) => e.kind === 'timed' ? mmss(e.seconds) + ' timer' : e.sets_total + ' sets' + (e.reps ? ' of ' + esc(e.reps) + ' reps' : '') + ' · rest ' + mmss(e.seconds);
const exPencil = (mode, id) => '<button class="sq" style="width:40px;height:40px" data-a="ex-edit" data-m="' + mode + '" data-id="' + id + '" aria-label="Edit exercise">' + I('edit') + '</button>';
const addButtons = (mode) => (mode === 'session' ? '<div class="snaprow"><button class="btn snapbig" data-a="snap">' + I('camera') + ' Snap next machine</button><button class="btn snapbig alt2" data-a="snap-pick-start">' + I('dumb') + ' Pick a machine</button></div><div style="height:10px"></div>' : '') + '<button class="btn dashed block" data-a="ex-add" data-m="' + mode + '">' + I('plus') + ' Add custom machine / timer</button><div style="height:8px"></div><button class="btn dashed block" data-a="quick-timer" style="min-height:48px">' + I('clock') + ' Quick countdown timer</button>';
const planChips = () => '<div class="chips" style="flex-wrap:wrap;overflow:visible">' + S.plans.map((p) => '<button data-a="plan-pick" data-p="' + esc(p) + '" class="' + (p === S.plan ? 'on' : '') + '">' + esc(p) + '</button>').join('') + '<button data-a="plan-new">+ New workout</button></div>';
const dow = (d) => ((d || new Date()).getDay() + 6) % 7;   // Monday = 0
const todayPlan = () => (S.schedule || {})[String(dow())] || null;
const pickedToday = () => { try { const v = JSON.parse(localStorage.getItem('gp_pick') || 'null'); return v && v.d === todayStr() ? v.p : null; } catch (e) { return null; } };
function setPlan(p) { S.plan = p; try { localStorage.setItem('gp_plan', p); } catch (e) {} }
const streakPill = (n) => n > 0 ? '<span class="pill">' + IF(FLAME) + n + '-day streak</span>' : '<span></span>';
const startLink = () => '<a href="#" data-a="guide" style="display:flex;align-items:center;gap:6px;min-height:44px;font-size:13px;color:var(--cyan);font-weight:700;text-decoration:none">New here? Start here ' + I('next').replace('class="ic ', 'style="width:14px;height:14px;stroke-width:2.6" class="ic ') + '</a>';

const lbs = (w) => (w % 1 ? w.toFixed(1) : String(w));
function lastLine(e) {
  const l = e.last; if (!l || !l.sets || !l.sets.length) return '';
  return '<div class="lastt">Last time' + (l.date ? ' (' + fmtDate(l.date) + ')' : '') + ': ' + l.sets.map((x) => (x.weight_lb ? lbs(x.weight_lb) + ' lb' : 'body') + ' × ' + x.reps).join(' · ') + '</div>';
}
const SET_KINDS = [['', 'Normal'], ['w', 'Warm-up'], ['d', 'Drop'], ['f', 'Failure']];
const KIND_TAG = { w: 'W', d: 'D', f: 'F' };
const KIND_HELP = {
  '': 'Normal: a regular set. Most of your sets are this.',
  w: 'Warm-up: a light set to get your muscles ready before the real ones. It never counts toward your records.',
  d: 'Drop: right after a set, lower the weight and keep going with no rest. An extra push at the end, not needed when starting out.',
  f: 'Failure: you kept going until you could not do even one more rep with good form.'
};
// What to prefill for set n: this workout's earlier set, the "add weight" suggestion, or last time.
function setDefaults(e, n) {
  const logs = e.logs || [], mine = logs.find((l) => l.set_no === n);
  if (mine) return { w: mine.weight_lb, r: mine.reps, k: mine.kind || '', rpe: mine.rpe || '' };
  const prev = logs.filter((l) => l.set_no < n && l.kind !== 'w').sort((a, b) => b.set_no - a.set_no)[0];
  const ls = (e.last && e.last.sets) || [], lastSet = ls.filter((l) => l.kind !== 'w').find((l) => l.set_no === n) || ls[ls.length - 1] || {};
  const sug = e.suggest && !logs.some((l) => l.kind !== 'w') ? e.suggest : null;
  const w = prev ? prev.weight_lb : sug ? sug.weight_lb : (lastSet.weight_lb || '');
  const r = prev ? prev.reps : (lastSet.reps || (String(e.reps || '').match(/\d+/) || [''])[0]);
  return { w, r, k: '', rpe: '' };
}
function setLogBlock(e) {
  const logs = e.logs || [], sug = !logs.length && e.suggest ? e.suggest : null;
  let h = '<div class="logbox">' + (e.sets_done < e.sets_total ? '<div class="small muted" style="line-height:1.45">Tap <b class="soft">Set ' + (e.sets_done + 1) + '</b> above when you finish it, then enter your weight and reps.</div>' : '') + lastLine(e) +
    (sug ? '<div class="goup">' + IF(FLAME) + '<span>You hit every rep the last 2 times at ' + lbs(sug.from) + ' lb. <b>Try ' + lbs(sug.weight_lb) + ' lb today.</b> If you can\'t get ' + (sug.reps || 'all your') + ' reps, go back down.</span></div>' : '');
  if (logs.length) h += '<div class="loglist">' + logs.slice().sort((a, b) => a.set_no - b.set_no).map((l) => '<span class="logchip' + (l.pr ? ' pr' : '') + '">' + (l.pr ? '★ ' : '') + (KIND_TAG[l.kind] ? '<em>' + KIND_TAG[l.kind] + '</em> ' : '') + 'Set ' + l.set_no + ': ' + (l.weight_lb ? lbs(l.weight_lb) + ' lb × ' : '') + l.reps + (l.rpe ? ' @' + l.rpe : '') + '</span>').join('') + '</div>';
  return h + (slugFor(e.name) ? '' : '<button class="howto" data-a="howto" data-name="' + esc(e.name) + '">How to do this</button>') + '</div>';
}
// The pop-up for one set: weight, reps, type and effort, then Save.
function setSheet(el) {
  const e = docEx(el.dataset.id); if (!e) return;
  const n = +el.dataset.n, done = n <= e.sets_done, dv = setDefaults(e, n);
  S.setKind = dv.k;
  const step = (id, d, lab) => '<button class="stp" data-a="set-step" data-f="' + id + '" data-d="' + d + '" aria-label="' + lab + '">' + (d > 0 ? '+' : '−') + '</button>';
  sheet('<div class="eyebrow" style="font-size:11px">' + esc(e.name) + '</div><h2 class="title" style="font-size:26px;margin:4px 0 14px">Set ' + n + ' of ' + e.sets_total + (done ? ' <span class="small muted" style="font-family:inherit;font-size:13px">done</span>' : '') + '</h2>' +
    '<div class="field"><label>Weight (lb)</label><div class="stepper">' + step('lw', -5, 'Less weight') + '<input id="lw" class="inputmono" type="number" inputmode="decimal" step="0.5" min="0" placeholder="0" value="' + esc(dv.w === 0 ? '' : dv.w) + '">' + step('lw', 5, 'More weight') + '</div><div id="plate-line" class="small muted adv" style="margin-top:6px;min-height:1em"></div></div>' +
    '<div class="field"><label>Reps</label><div class="stepper">' + step('lr', -1, 'One less rep') + '<input id="lr" class="inputmono" type="number" inputmode="numeric" min="0" placeholder="0" value="' + esc(dv.r === 0 ? '' : dv.r) + '">' + step('lr', 1, 'One more rep') + '</div></div>' +
    '<div class="setkind adv"><div class="seg sm">' + SET_KINDS.map((k) => '<button data-a="set-kind" data-k="' + k[0] + '" class="' + (dv.k === k[0] ? 'on' : '') + '">' + k[1] + '</button>').join('') + '</div><div id="kind-help" class="small muted" style="flex:1 1 100%;line-height:1.45">' + KIND_HELP[dv.k || ''] + '</div>' +
    '<select id="lrpe" aria-label="How hard was it (RPE)"><option value="">How hard was it? (optional)</option>' + [6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => '<option value="' + v + '"' + (+dv.rpe === v ? ' selected' : '') + '>' + v + (v === 10 ? ' · all-out' : v === 6 ? ' · easy' : v === 8 ? ' · 2 reps left' : '') + '</option>').join('') + '</select></div>' +
    lastLine(e) +
    '<button class="btn block" style="margin-top:14px" data-a="set-save" data-id="' + e.id + '" data-n="' + n + '" data-secs="' + el.dataset.secs + '" data-name="' + esc(e.name) + '">' + (done ? 'Save changes' : 'Save set ' + n) + '</button>' +
    (done ? '<button class="btn danger block" style="margin-top:10px" data-a="set-undo" data-id="' + e.id + '" data-n="' + n + '">Mark set ' + n + ' as not done</button>' : ''));
  paintPlateLine(); const lw = $('#lw'); if (lw) lw.addEventListener('input', paintPlateLine);
}
function paintPlateLine() { const p = $('#plate-line'); if (p) p.textContent = ext('plateLine', val('lw')) || ''; }

// Today is always the home dashboard. A workout in progress lives on the Train tab.
const viewToday = () => renderToday('home');
const viewWorkout = () => renderToday('work');
function goWork() { go(S.session ? 'train' : 'today'); }
async function renderToday(mode, loaded) {
  if (!loaded) await loadToday();
  const s = S.session, p = S.prog;
  let h = '';
  if (!s || mode !== 'work') {
    const list = S.routine.filter((r) => r.plan === S.plan);
    const [dy, wt] = await Promise.all([S.food === false ? null : GET('/api/diary?date=' + todayStr(), { quiet: true }).catch(() => null), GET('/api/water?date=' + todayStr(), { quiet: true }).catch(() => null)]);
    const first = (S.me.display_name || S.me.name || S.me.username || '').split(' ')[0];
    const now = new Date(), hr = now.getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const dateEb = now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    if (s) h += '<button class="resumebar" data-a="tab" data-t="train"><span class="dot"></span><span class="grow"><b>Workout in progress</b><small>' + esc(s.plan || 'Workout') + ' · <span id="sess-clock">' + hms(sessElapsed()) + '</span></small></span><span class="rb">Resume' + I('next') + '</span></button>';
    h += ext('welcomeCheck');
    h += pageHead(esc(dateEb), greet + ',<br>' + esc(first), bell() + themeBtn() + '<button class="me-av" data-a="tab" data-t="me" aria-label="Me">' + (avImg(S.me.id) || esc((first[0] || '?').toUpperCase())) + '</button>');
    if (S.doc && S.doc.ended_at) h += '<div class="card hi tight small">Your last workout is saved on this phone and will upload as soon as you are online.</div>';
    if (isIOS() && !isStandalone() && !window.GP_NATIVE) h += '<div class="card hi tight"><b>Install ' + brand() + ' on your iPhone</b><div class="small muted" style="margin-top:4px">Tap the Share button in Safari, then "Add to Home Screen". It opens full screen and can buzz you when a rest is over.</div></div>';
    const restDay = todayPlan() === 'rest' && pickedToday() === null;
    h += ext('tip', 'today') + ext('todayCard', { restDay, list, dy, s }) + ext('coachEntry');
    // week strip
    const names = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    h += '<div class="strip">' + p.week.days.map((d, i) => '<button class="sday ' + (d.date === todayStr() ? 'today' : '') + (d.worked ? ' worked' : '') + '" data-a="day-open" data-d="' + d.date + '" aria-label="See ' + d.date + '">' + names[i] + '<i>' + (+d.date.slice(8)) + '</i></button>').join('') + '</div>';
    // today's rings
    const todayDone = (p.week.days.find((x) => x.date === todayStr()) || {}).worked ? 1 : 0;
    const eaten = dy ? dy.totals.calories : 0, goalCal = dy ? dy.goals.calories : 0, left = goalCal - eaten;
    const oz = wt ? wt.oz : 0, ozGoal = wt ? wt.goal_oz : 64;
    const ring = (r, frac, col) => { const C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac || 0)); return '<circle cx="64" cy="64" r="' + r + '" fill="none" style="stroke:var(--ringtrack)" stroke-width="11"/><circle cx="64" cy="64" r="' + r + '" fill="none" style="stroke:' + col + '" stroke-width="11" stroke-linecap="round" stroke-dasharray="' + Math.max(0.01, C * f).toFixed(2) + ' ' + C.toFixed(2) + '"/>'; };
    h += '<div class="rings"><svg viewBox="0 0 128 128" aria-hidden="true">' + ring(56, todayDone, 'var(--ring1)') + (S.food === false ? ring(40, ozGoal ? oz / ozGoal : 0, 'var(--ring3)') : ring(42, goalCal ? eaten / goalCal : 0, 'var(--ring2)') + ring(28, ozGoal ? oz / ozGoal : 0, 'var(--ring3)')) + '</svg>' +
      '<div><h3>Today\'s rings</h3><div class="rl"><span style="background:var(--ring1)"></span>Workout · ' + todayDone + ' of 1<br>' + (S.food === false ? '' : '<span style="background:var(--ring2)"></span>Food · ' + (dy ? r0(Math.abs(left)).toLocaleString() + ' cal ' + (left < 0 ? 'over' : 'left') : 'not set') + '<br>') + '<span style="background:var(--ring3)"></span>Water · ' + r0(oz) + ' of ' + ozGoal + ' oz</div></div></div>';
    h += '<div id="rest-slot">' + (timer ? timerPanel() : '') + '</div>';
    if (restDay) {
      h += '<div class="wk rest"><div class="eyebrow">Today</div><h2>Rest day</h2><div class="s">Muscles grow while you rest. A walk or some stretching is a great bonus.</div><button class="btn alt sm" data-a="rest-anyway" style="margin-top:14px">Work out anyway</button></div>' + ext('restCheckin');
    } else if (list.length) {
      const gs = []; list.forEach((r) => { const sl = slugFor(r.name); if (sl) window.GPAnim.groups(sl).forEach((g) => { if (gs.indexOf(g) < 0) gs.push(g); }); });
      const gsorted = (window.GPAnim ? window.GPAnim.order : gs).filter((g) => gs.indexOf(g) >= 0);
      h += '<button class="wk" data-a="plan-open"><div class="eyebrow">Today\'s workout</div><h2>' + esc(S.plan) + '</h2><div class="s">' + list.length + ' exercises · about ' + planMin(list) + ' min</div>' +
        (gsorted.length ? '<div class="tg">' + gsorted.slice(0, 5).map((g) => '<span>' + esc(g) + '</span>').join('') + '</div>' : '') + '<div class="more">See the exercises or change workout ' + I('next') + '</div></button>';
    } else {
      h += '<button class="wk" data-a="tab" data-t="train"><div class="eyebrow">Today\'s workout</div><h2>Pick a workout</h2><div class="s">Tell us how long you have and we will plan it for you.</div></button>';
    }
    h += '<div class="qt"><button class="c2" data-a="water-quick">' + I('drop') + '<span><b>+ 8 oz</b><small>Add water</small></span></button>' +
      (S.food === false ? '' : '<button class="c1" data-a="add-food" data-meal="' + defaultMeal() + '">' + I('food') + '<span><b>Log food</b><small>' + (dy ? r0(Math.abs(left)).toLocaleString() + (left < 0 ? ' over' : ' left') : 'Food diary') + '</small></span></button>') +
      '<button class="c3" data-a="quick-timer">' + I('clock') + '<span><b>Timer</b><small>Countdown</small></span></button></div>';
    if (s) h += '<button class="btn block big" data-a="tab" data-t="train">' + IF(PLAY) + 'Back to my workout</button>';
    else if (!restDay) h += list.length ? '<button class="btn block big" data-a="start-workout">' + IF(PLAY) + 'Start workout</button>' : '<button class="btn block big" data-a="tab" data-t="train">Plan my workout</button>';
    h += '<div class="qwrow"><button class="btn qwbtn" data-a="snap">' + I('camera') + 'Snap a machine</button><button class="btn qwbtn" data-a="quick-workout">' + I('bolt') + 'Quick workout</button></div><p class="small muted" style="text-align:center;margin:6px 0 14px">Take a photo of a machine and answer a couple of questions, or log a walk or class you did on your own.</p>';
    h += ext('recapCard');
    setApp(h); ensureTick(); return;
  }

  const done = S.exercises.filter((e) => e.completed).length, total = S.exercises.length;
  const paused = !!sessState().pausedAt;
  const quick = !!(timer && timer.kind === 'quick');
  h += ext('tip', 'workout');
  h += '<div class="sessbar"><div class="row between"><div><div class="eyebrow">Session time</div><div class="row gap8"><span class="clock" id="sess-clock">' + hms(sessElapsed()) + '</span>' +
    '<button class="btn alt sm" style="color:var(--lime);min-height:32px;padding:0 12px;font-size:12px" data-a="sess-pause">' + (paused ? 'Resume' : 'Pause') + '</button></div></div>' +
    '<div class="row gap8">' + themeBtn() + '<button class="sq" data-a="test-sound" aria-label="Test sound" style="color:var(--cyan)">' + I('speaker') + '</button><button class="btn alt" style="min-height:44px;padding:0 14px;font-size:13px" data-a="finish-workout">Finish</button></div></div>' +
    '<div style="margin-top:10px"><div class="row between small" style="margin-bottom:5px"><span class="muted" style="font-weight:500">Workout progress</span><span class="mono lime" style="font-weight:700">' + done + ' / ' + total + ' Completed</span></div><div class="bar8"><i style="width:' + (total ? done / total * 100 : 0) + '%"></i></div></div></div>';
  h += '<div class="row between">' + startLink() + streakPill(p.streak) + '</div><div class="spacer" style="height:6px"></div>';
  if (quick) h += '<div id="rest-slot" class="card hi" style="padding:12px">' + timerPanel() + '</div>';

  const cur = S.exercises.find((e) => e.id === S.focus && !e.completed) || S.exercises.find((e) => !e.completed);
  if (!total) {
    h += '<div class="exc cur"><div style="font-size:18px;font-weight:800">Empty workout</div><div class="small muted" style="margin:4px 0 14px;line-height:1.45">Add exercises as you go. Pick from the library for the animated how-to, or add your own machine or timer.</div><button class="btn block" data-a="lib">' + I('plus') + ' Add from the exercise library</button></div>';
  } else if (!cur) {
    h += '<div class="exc cur"><div style="font-size:18px;font-weight:800">That\'s everything. Great work!</div><div class="small muted">Tap Finish to save your workout, or add one more exercise below.</div>' + (quick ? '' : '<div id="rest-slot">' + (timer ? timerPanel() : '') + '</div>') + '<button class="btn block" data-a="finish-workout">Finish workout</button></div>';
  }
  S.exercises.forEach((e, i) => {
    const x = exSecs(e), isCur = cur && e.id === cur.id;
    if (isCur) {
      const running = !!timer && !quick;
      h += '<div class="exc cur"><div class="row gap12" style="align-items:flex-start"><button class="cbox' + (e.completed ? ' on' : '') + '" style="margin-top:2px" data-a="toggle-ex" data-id="' + e.id + '" aria-label="Mark done">' + (e.completed ? I('check') : '') + '</button><div class="grow" style="min-width:0">' +
        '<div class="row gap6 wrap"><span class="badge">#' + (i + 1) + (x.cat ? ' · ' + esc(x.cat) : '') + '</span>' + (running ? '<span class="badge cyan">Running</span>' : '') + (partnerOf(e) ? '<span class="badge ssb">' + I('link') + ' Superset with ' + esc(partnerOf(e).name) + '</span>' : '') + '</div>' +
        '<h3 style="margin:5px 0 0;font-size:18px;font-weight:800;line-height:1.2">' + esc(e.name) + '</h3><p class="small soft" style="margin-top:3px;font-size:13px">' + exSub(e) + '</p>' + (x.note ? '<p class="small muted" style="margin-top:2px;font-size:12px">' + esc(x.note) + '</p>' : '') + '</div>' + exPencil('session', e.id) + '</div>';
      const csl = slugFor(e.name);
      h += ext('machinePhoto', e.name);
      if (csl) h += '<div class="cursfig">' + window.GPAnim.stage(csl, { name: e.name }) + '</div><div class="row gap12" style="margin:2px 0 8px"><button class="howlink" data-a="howto" data-name="' + esc(e.name) + '">How to do this ' + I('next').replace('class="ic ', 'style="width:14px;height:14px" class="ic ') + '</button>';
      h += '<button class="howlink" data-a="swap" data-m="session" data-id="' + e.id + '">' + I('edit').replace('class="ic ', 'style="width:14px;height:14px" class="ic ') + ' Swap</button>' + (e.kind === 'sets' ? '<button class="howlink" data-a="ex-stats" data-name="' + esc(e.name) + '">' + I('progress').replace('class="ic ', 'style="width:14px;height:14px" class="ic ') + ' Stats</button>' : '') + (csl ? '</div>' : '');
      if (e.kind === 'sets') {
        h += '<div class="setrow">';
        for (let n = 1; n <= e.sets_total; n++) h += '<button class="setbtn' + (n <= e.sets_done ? ' on' : '') + '" data-a="set" data-id="' + e.id + '" data-n="' + n + '" data-done="' + e.sets_done + '" data-secs="' + x.secs + '" data-name="' + esc(e.name) + '">' + (n <= e.sets_done ? I('check') : '<span class="o"></span>') + 'Set ' + n + '</button>';
        h += '</div>' + setLogBlock(e);
        h += (quick ? '' : '<div id="rest-slot">' + (timer ? timerPanel() : '') + '</div>');
        if (!timer || quick) h += '<div class="buzz" style="color:var(--muted)">' + I('bell') + 'After you save a set, your ' + mmss(x.secs) + ' rest starts automatically.</div>';
      } else {
        h += (quick ? '' : '<div id="rest-slot">' + (timer && timer.exId === e.id ? timerPanel() : '') + '</div>');
        if (!(timer && timer.exId === e.id)) h += '<div class="row gap8"><button class="btn" style="flex:1;min-height:48px" data-a="timed-start" data-id="' + e.id + '" data-secs="' + x.secs + '" data-name="' + esc(e.name) + '">' + IF(PLAY) + 'Start ' + mmss(x.secs) + '</button></div>';
        else h += '<button class="btn alt block" data-a="timed-done" data-id="' + e.id + '" data-v="1">Mark done</button>';
      }
      h += '</div>';
    } else {
      h += '<div class="exc' + (e.completed ? ' done' : '') + '" data-a="focus" data-id="' + e.id + '" style="cursor:pointer"><div class="row gap12" style="min-width:0"><button class="cbox' + (e.completed ? ' on' : '') + '" data-a="toggle-ex" data-id="' + e.id + '" aria-label="Toggle done">' + (e.completed ? I('check') : '') + '</button>' + thumbFor(e.name) + '<div style="min-width:0"><div class="eyebrow" style="font-size:10px">#' + (i + 1) + (x.cat ? ' · ' + esc(x.cat) : '') + '</div>' +
        '<div style="font-size:16px;font-weight:800">' + esc(e.name) + '</div><div class="small muted">' + (e.completed ? 'done · ' : '') + exSub(e) + '</div>' + (partnerOf(e) ? '<div class="small ssl">' + I('link') + ' Superset</div>' : '') + '</div></div>' +
        '<div class="row gap6">' + (e.kind === 'timed' && !e.completed ? '<button class="btn sm" data-a="timed-start" data-id="' + e.id + '" data-secs="' + x.secs + '" data-name="' + esc(e.name) + '">' + IF(PLAY) + 'Start</button>' : '') + exPencil('session', e.id) + '</div></div>';
    }
  });
  h += addButtons('session') + '<div class="spacer"></div><button class="btn danger block" data-a="discard-workout" style="min-height:44px;font-size:14px">Discard this workout</button>';
  setApp(h); ensureTick();
}

// ---------- custom exercises (add / edit) ----------
let exCtx = null;
function openExForm(mode, id) {
  let ex = null;
  if (id) ex = (mode === 'plan' ? S.routine : S.exercises).find((x) => x.id === +id);
  exCtx = { mode, id: ex ? ex.id : null, routineId: ex ? ex.routine_id : null,
    d: ex ? { name: ex.name, category: ex.category || '', kind: ex.kind, sets: ex.sets_total || 3, reps: ex.reps || '', secs: ex.seconds, note: ex.note || '' }
      : { name: '', category: '', kind: 'sets', sets: 3, reps: '10-12', secs: 75, note: '' } };
  renderExForm();
}
function readExDraft() {
  if (!$('#ex-name')) return;
  const d = exCtx.d;
  d.name = val('ex-name'); d.category = val('ex-cat'); d.note = val('ex-note');
  if (d.kind === 'sets') { d.sets = parseInt(val('ex-sets'), 10) || 1; d.reps = val('ex-reps'); }
  d.secs = (parseInt(val('ex-m'), 10) || 0) * 60 + (parseInt(val('ex-s'), 10) || 0);
}
function renderExForm() {
  const d = exCtx.d, timed = d.kind === 'timed', edit = !!exCtx.id;
  const chips = timed ? [[60, '1 min'], [300, '5 min'], [600, '10 min'], [900, '15 min'], [1200, '20 min'], [1800, '30 min'], [2700, '45 min'], [3600, '60 min']] : [[30, '0:30'], [45, '0:45'], [60, '1:00'], [75, '1:15'], [90, '1:30'], [120, '2:00'], [180, '3:00']];
  const title = edit ? 'Edit exercise' : exCtx.mode === 'plan' ? 'Add to ' + esc(S.plan) : 'Add to this workout';
  sheet('<h2 class="title" style="font-size:22px">' + title + '</h2><p class="sub" style="margin-bottom:14px">Any machine, exercise or timer you like.</p>' +
    (edit ? '<button class="btn alt block" data-a="swap" data-m="' + exCtx.mode + '" data-id="' + exCtx.id + '" style="margin-bottom:14px">Swap for a different exercise</button>' : '') +
    '<div class="field"><label>Name</label><input id="ex-name" placeholder="e.g. Leg Curl Machine, Treadmill, Plank" value="' + esc(d.name) + '"></div>' +
    '<div class="field"><label>Type</label><div class="seg"><button data-a="ex-kind" data-k="sets" class="' + (timed ? '' : 'on') + '">Sets &amp; reps</button><button data-a="ex-kind" data-k="timed" class="' + (timed ? 'on' : '') + '">Timed</button></div></div>' +
    (timed ? '' : '<div class="two"><div class="field"><label>Sets</label><input id="ex-sets" class="inputmono" type="number" inputmode="numeric" min="1" max="20" value="' + esc(d.sets) + '"></div><div class="field"><label>Reps (optional)</label><input id="ex-reps" class="inputmono" placeholder="10-12" value="' + esc(d.reps) + '"></div></div>') +
    '<div class="field"><label>' + (timed ? 'Timer length' : 'Rest between sets') + '</label><div class="row gap8"><input id="ex-m" class="inputmono" type="number" inputmode="numeric" min="0" max="180" value="' + Math.floor(d.secs / 60) + '"><span class="muted small">min</span><input id="ex-s" class="inputmono" type="number" inputmode="numeric" min="0" max="59" value="' + (d.secs % 60) + '"><span class="muted small">sec</span></div>' +
    '<div class="chips" style="margin:10px 0 0;flex-wrap:wrap;overflow:visible">' + chips.map((c) => '<button data-a="ex-chip" data-t="' + c[0] + '" style="min-height:36px;padding:0 14px;font-size:13px" class="' + (d.secs === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('') + '</div>' +
    '<div class="small muted" style="margin-top:6px;font-size:12px">' + (timed ? 'Counts down when you tap Start. Buzzes your phone when it\'s done.' : 'Your rest countdown starts when you finish each set.') + '</div></div>' +
    '<div class="field"><label>Category (optional)</label><input id="ex-cat" placeholder="e.g. Legs, Cardio, Core" value="' + esc(d.category) + '"></div>' +
    '<div class="field"><label>Note (optional)</label><input id="ex-note" placeholder="A reminder to yourself" value="' + esc(d.note) + '"></div>' +
    (exCtx.mode === 'session' && (!edit || exCtx.routineId) ? '<label class="check" style="margin-bottom:14px"><input type="checkbox" id="ex-save"> ' + (edit ? 'Also update it in my saved workout' : 'Also save it to my ' + esc(S.plan) + ' workout') + '</label>' : '') +
    '<button class="btn block" data-a="ex-save">' + (edit ? 'Save changes' : 'Add exercise') + '</button>' +
    (edit ? '<div class="spacer" style="height:8px"></div><button class="btn danger block" data-a="ex-delete">' + (exCtx.mode === 'plan' ? 'Delete exercise' : 'Remove from this workout') + '</button>' : ''));
}
let swapCtx = null;
function swapSheet() {
  const c = swapCtx, ex = (c.mode === 'plan' ? S.routine : S.exercises).find((x) => x.id === +c.id); if (!ex) return;
  const cur = slugFor(ex.name), me = (GUIDE || []).find((x) => x.slug === cur);
  const have = (c.mode === 'plan' ? S.routine.filter((r) => r.plan === ex.plan) : S.exercises).map((r) => nrm(r.name));
  const list = (GUIDE || []).filter((x) => x.slug !== cur && have.indexOf(nrm(x.name)) < 0).sort((a, b) => a.name.localeCompare(b.name));
  // similar = same body area, same muscles, same kind (weights vs cardio); best matches first
  const grpOf = (sl) => (window.GPAnim && window.GPAnim.has(sl) ? window.GPAnim.muscles(sl).main : []);
  const helpOf = (sl) => (window.GPAnim && window.GPAnim.has(sl) ? window.GPAnim.muscles(sl).help : []);
  const words = (t) => (t || '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && ['with', 'your'].indexOf(w) < 0);
  const myG = cur ? grpOf(cur) : [], myW = words(me && me.muscles), myCat = (me && me.category) || ex.category || '', myKind = (me && me.kind) || ex.kind;
  const score = (x) => {
    if ((x.kind === 'timed') !== (myKind === 'timed')) return 0;
    let n = 0;
    const g = grpOf(x.slug);
    if (myG[0] && g[0] === myG[0]) n += 5;                       // works the same main muscle
    n += g.filter((y) => myG.indexOf(y) >= 0).length * 2;
    n += helpOf(x.slug).filter((y) => myG.indexOf(y) >= 0).length;
    if (me && me.muscles && x.muscles === me.muscles) n += 2;
    if (myCat && x.category === myCat) n += 1;
    if (!myG.length) n += words(x.muscles).filter((w) => myW.indexOf(w) >= 0).length * 2;
    return n;
  };
  const same = list.map((x) => [score(x), x]).filter((p) => p[0] >= 5).sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).slice(0, 10).map((p) => p[1]);
  const shown = c.all || !same.length ? list : same;
  sheet('<h2 class="title" style="font-size:22px">Swap ' + esc(ex.name) + '</h2><p class="sub" style="margin-bottom:12px">' + (shown === same ? 'Exercises that work the same muscles. Tap one to use it instead.' : 'Every exercise, A to Z. Tap one to use it instead.') + '</p>' +
    (shown.length ? shown.map((x) => '<div class="xrow" data-a="swap-pick" data-slug="' + x.slug + '">' + (window.GPAnim && window.GPAnim.has(x.slug) ? window.GPAnim.thumb(x.slug, { name: x.name, animate: false }) : '<div class="athumb"></div>') + '<div class="grow" style="min-width:0"><b>' + esc(x.name) + '</b><div class="xm">' + (x.kind === 'timed' ? mmss(x.seconds) + ' timer' : x.sets_total + ' sets of ' + esc(x.reps)) + '</div><div class="xf">' + esc(x.muscles) + '</div></div>' + I('next', 'go') + '</div>').join('') : '<p class="muted">Nothing else to pick from.</p>') +
    (shown === same ? '<button class="btn alt block" data-a="swap-all" style="margin-bottom:4px">Show every exercise</button>' : '') +
    (c.mode === 'session' && ex.routine_id ? '<label class="check" style="margin:10px 0 4px"><input type="checkbox" id="swap-save" checked> Also change it in my saved workout</label>' : ''));
}
function refreshAfterEx() { if (S.pageFn) S.pageFn(); else goWork(); }
function quickTimerSheet() {
  sheet('<h2 class="title" style="font-size:22px">Quick countdown</h2><p class="sub" style="margin-bottom:14px">A timer for anything: a plank, a stretch, an extra rest.</p>' +
    '<div class="chips" style="flex-wrap:wrap;overflow:visible">' + [[30, '0:30'], [60, '1:00'], [90, '1:30'], [120, '2:00'], [180, '3:00'], [300, '5:00'], [600, '10:00'], [900, '15:00']].map((c) => '<button data-a="qt-go" data-s="' + c[0] + '">' + c[1] + '</button>').join('') + '</div>' +
    '<div class="flabel">Or set your own</div><div class="row gap8" style="margin-bottom:14px"><input id="qt-m" class="inputmono" type="number" inputmode="numeric" placeholder="0" value="1"><span class="muted small">min</span><input id="qt-s" class="inputmono" type="number" inputmode="numeric" placeholder="0" value="0"><span class="muted small">sec</span></div>' +
    '<button class="btn block" data-a="qt-custom">Start timer</button>');
}
function newPlanSheet(copy) {
  sheet('<h2 class="title" style="font-size:22px">New workout</h2><p class="sub" style="margin-bottom:14px">Like Leg Day, Cardio, or Quick 20.</p><div class="field"><label>Name</label><input id="pn-name" placeholder="e.g. Leg Day"></div>' +
    '<label class="check" style="margin-bottom:14px"><input type="checkbox" id="pn-copy"' + (copy ? ' checked' : '') + '> Start with a copy of "' + esc(S.plan) + '"</label><button class="btn block" data-a="plan-create">Create workout</button>');
}

function motivation(p) {
  const w = p.week.workouts, goal = p.workouts_per_week || 3;
  if (p.streak >= 3) return p.streak + ' days in a row. Look at you go!';
  if (w >= goal) return 'You hit your weekly goal. Awesome work!';
  if (w > 0) return w + ' of ' + goal + ' workouts done this week. ' + (goal - w) + ' to go.';
  return 'A short workout still counts. Let\'s get your first one in this week.';
}

// ---------- Train (pick level + length) ----------
const LVL_TXT = [['Just starting', 'Your very first weeks. Seated machines only, light weight and plenty of rest.'], ['Getting comfortable', 'Machines and free weights. 3 sets, a little less rest.'], ['Ready for more', 'More free weights and bodyweight moves. Shorter rests.']];
const exMeta = (e) => e.kind === 'timed' ? mmss(e.seconds) + ' timer' : e.sets_total + ' sets of ' + esc(e.reps);
async function viewTrain() {
  await loadToday();
  if (S.session) return renderToday('work', true);
  const t = S.tr;
  const pv = await GET('/api/programs/preview?level=' + t.level + '&minutes=' + t.minutes);
  let h = pageHead('Plan your session', 'Train', themeBtn());
  h += ext('tip', 'train');
  if (S.session) h += '<div class="card hi tight"><div class="row between"><div><b>Workout in progress</b><div class="small muted">' + esc(S.session.plan || '') + '</div></div><button class="btn sm" data-a="tab" data-t="today">Resume</button></div></div>';
  h += '<div class="lbl">Your level</div><div class="seg3">' + ['Starting', 'Comfortable', 'Ready'].map((l, i) => '<button class="' + (t.level === i ? 'on' : '') + '" data-a="train-level" data-v="' + i + '">' + l + '</button>').join('') + '</div><p class="lvld">' + esc(LVL_TXT[t.level][1]) + '</p>';
  h += '<div class="lbl">Time at the gym</div><div class="lens4">' + [30, 45, 60].map((m) => '<button class="' + (t.minutes === m ? 'on' : '') + '" data-a="train-len" data-v="' + m + '">' + m + ' min</button>').join('') + '</div>';
  h += '<div class="qt stat"><div class="c1"><span class="n">' + pv.count + '</span><small>exercises</small></div><div class="c2"><span class="n">' + pv.est_min + '</span><small>minutes</small></div><div class="c3"><span class="n">' + pv.sets + '</span><small>sets each</small></div></div>';
  h += '<div class="plist">' + pv.exercises.map((e, i) => {
    const mus = e.muscles ? e.muscles : (e.slug && window.GPAnim && window.GPAnim.has(e.slug) ? window.GPAnim.groups(e.slug).join(', ') : (e.category || ''));
    return '<button class="prow" data-a="lib-open" data-slug="' + e.slug + '"><span class="num">' + (i + 1) + '</span><span class="grow"><b>' + esc(e.name) + '</b><span class="m">' + exMeta(e) + (mus ? ' · ' + esc(mus) : '') + '</span></span>' + I('next', 'go') + '</button>';
  }).join('') + '</div>';
  h += '<p class="small muted" style="font-size:12px;line-height:1.5;margin:0 4px 14px">Tap any move to see an animated how-to. Times are estimates, and sets and rests are simple beginner picks, not medical advice. Start light and stop if anything hurts.</p>';
  h += '<button class="btn block big" data-a="train-go"' + (S.session ? ' disabled' : '') + '>' + IF(PLAY) + 'Start ' + t.minutes + ' min workout</button>';
  h += '<button class="btn alt block" data-a="train-build" style="margin-top:10px;min-height:48px;font-size:15px">Just save it as my workout</button>';
  h += '<div class="lbl" style="margin:26px 0 10px">Quick start</div><button class="qs snapqs" data-a="snap">' + I('camera') + ' Snap a machine as you go</button><div style="height:10px"></div><button class="qs snapqs" data-a="snap-pick-start">' + I('dumb') + ' Pick a machine as you go</button><div style="height:10px"></div><button class="qs" data-a="start-empty"' + (S.session ? ' disabled' : '') + '>' + I('plus') + ' Start an empty workout</button>';
  h += ext('templates');
  h += '<div class="row between" style="margin:22px 0 10px"><div class="lbl" style="margin:0">My routines (' + S.plans.length + ')</div><button class="btn alt sm" data-a="plan-new">' + I('plus') + ' New routine</button></div>';
  try { S.folders = (await GET('/api/plan-folders', { quiet: true })).folders || {}; } catch (e) { S.folders = S.folders || {}; }
  const fnames = []; S.plans.forEach((n) => { const f = S.folders[n]; if (f && fnames.indexOf(f) < 0) fnames.push(f); });
  let closed = {}; try { closed = JSON.parse(localStorage.getItem('gp_folders_closed') || '{}'); } catch (e) {}
  const rtcard = (n) => { const list = S.routine.filter((r) => r.plan === n);
    return '<div class="rtcard"><div class="row between gap8"><b>' + esc(n) + '</b><button class="sq" style="width:40px;height:40px" data-a="plan-edit" data-p="' + esc(n) + '" aria-label="Edit routine">' + I('dots') + '</button></div>' +
      '<p class="rtx">' + (list.length ? esc(list.map((r) => r.name).join(', ')) : 'No exercises yet') + '</p><div class="small muted" style="margin-bottom:12px">' + list.length + ' exercises · about ' + planMin(list) + ' min' + (list.some((r) => r.superset) ? ' · has supersets' : '') + '</div>' +
      '<button class="btn block" data-a="plan-start" data-p="' + esc(n) + '"' + (list.length && !S.session ? '' : ' disabled') + '>' + IF(PLAY) + 'Start routine</button></div>'; };
  h += S.plans.filter((n) => !S.folders[n]).map(rtcard).join('');
  h += fnames.map((f) => { const inside = S.plans.filter((n) => S.folders[n] === f), shut = !!closed[f];
    return '<button class="fldr' + (shut ? ' shut' : '') + '" data-a="folder-toggle" data-f="' + esc(f) + '">' + I('folder') + '<b>' + esc(f) + '</b><span>' + inside.length + '</span>' + I('next', 'chev') + '</button>' +
      (shut ? '' : '<div class="fldin">' + inside.map(rtcard).join('') + '</div>'); }).join('');
  h += ext('scheduleCard');
  h += '<div class="row gap8" style="margin-top:6px"><button class="btn alt" data-a="lib" style="flex:1;min-height:48px;font-size:15px">All exercises</button><button class="btn alt" data-a="plates" style="flex:1;min-height:48px;font-size:15px">Plate calculator</button></div>';
  setApp(h);
}

async function viewMe() {
  const [prof, prog] = await Promise.all([GET('/api/profile'), GET('/api/progress?today=' + todayStr())]);
  S.profile = prof.profile; S.stats = prof.stats;
  const row = (ic, k, t, sub, a) => '<button class="grow2" data-a="' + a + '"><span class="ci ' + k + '">' + I(ic) + '</span><span class="grow" style="min-width:0"><b>' + t + '</b><span class="m">' + sub + '</span></span>' + I('next', 'go') + '</button>';
  let h = '<div class="prof"><button class="me-av" data-a="avatar-sheet" aria-label="Change profile photo">' + (avImg(S.me.id) || esc(S.me.name[0].toUpperCase())) + '<span class="avcam">' + I('camera') + '</span></button><div style="min-width:0"><h1>' + esc(S.me.name) + '</h1><p>' + (window.GP_NATIVE ? 'On this iPhone' : (S.me.role === 'admin' ? 'Admin' : 'Member') + ' · login ' + esc(S.me.username)) + '</p></div></div>';
  h += ext('tip', 'me');
  h += '<div class="qt stat ctr"><div class="c1"><span class="n">' + prog.streak + '</span><small>day streak</small></div><div class="c2"><span class="n">' + prog.week.workouts + '/' + (prog.workouts_per_week || 3) + '</span><small>this week</small></div><div class="c3"><span class="n">' + prog.total_sessions + '</span><small>sessions</small></div></div>';
  h += '<div class="grp">' + row('chat', 'k3', 'Ask ' + esc((S.coach && S.coach.name) || 'Max'), S.food === false ? 'Your AI coach for workouts and questions' : 'Your AI coach for workouts and food questions', 'coach') +
    row('progress', 'k3', 'Progress', 'Charts, calendar, photos, measurements and records', 'tab" data-t="progress') +
    row('body', 'k3', 'Body &amp; goals', S.food === false ? 'Height, weight and goal weight' : 'Height, weight goal and daily calories', 'tab" data-t="body') + '</div>';
  h += '<div class="grp">' + row('dumb', 'k3', 'My workouts', 'Rename, reorder, edit', 'routine') +
    row('play', 'k3', 'Gym guide', 'Gym words, how-to for every machine, plate calculator', 'guide') +
    row('gear', 'k3', 'Settings', (window.GP_NATIVE ? 'Look, units, your data' : 'Alerts, reminders' + (S.me.role === 'admin' ? ', users' : '')), 'settings') + '</div>';
  setApp(h);
}

// ---------- Progress (one place for charts, calendar, photos, measurements and records) ----------
const HUB = [['overview', 'Overview'], ['calendar', 'Calendar'], ['photos', 'Photos'], ['body', 'Body'], ['records', 'Records']];
const hubNav = (cur) => '<div class="hubnav">' + HUB.map((x) => '<button data-a="hub" data-s="' + x[0] + '" class="' + (cur === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('') + '</div>';
const hubHead = (cur, sub) => '<button class="howlink" data-a="tab" data-t="me">' + I('back') + ' Me</button><div class="head"><div><h1 class="title">Progress</h1><p class="sub">' + sub + '</p></div></div>' + hubNav(cur);
function weightChart(ws, healthyMax, goal) {
  if (ws.length < 2) return '<p class="muted small" style="margin-top:10px">Log your weight a few times on the Body tab and your chart will show up here.</p>';
  const W = 328, H = 150, L = 34, R = 8, T = 10, B = 14;
  let vals = ws.map((x) => x.weight_lb); if (healthyMax) vals.push(healthyMax); if (goal) vals.push(goal);
  const lo = Math.floor((Math.min.apply(null, vals) - 4) / 10) * 10, hi = Math.ceil((Math.max.apply(null, vals) + 4) / 10) * 10;
  const x = (i) => L + (W - L - R) * (i / (ws.length - 1)); const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const pts = ws.map((p, i) => x(i).toFixed(1) + ',' + y(p.weight_lb).toFixed(1)).join(' ');
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Weight over time" style="margin-top:10px">';
  for (let v = lo; v <= hi; v += 10) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" style="stroke:var(--border)"/><text x="2" y="' + (y(v) + 4) + '" style="fill:var(--muted)" font-size="11" >' + v + '</text>';
  if (healthyMax) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(healthyMax) + '" y2="' + y(healthyMax) + '" style="stroke:var(--amber)" stroke-dasharray="5 4"/><text x="' + (W - R) + '" y="' + (y(healthyMax) - 6) + '" style="fill:var(--amber)" font-size="11" font-weight="600" text-anchor="end">Healthy range tops out at ' + r0(healthyMax) + '</text>';
  s += '<polyline fill="none" style="stroke:var(--acc)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="' + pts + '"/>';
  s += '<circle cx="' + x(ws.length - 1) + '" cy="' + y(ws[ws.length - 1].weight_lb) + '" r="5" style="fill:var(--acc)"/></svg>';
  return s;
}
function journeyMessage(prog) {
  const ws = prog.weights, st = prog.stats;
  if (!ws.length) return ['Let\'s get started.', 'Log your weight on the Body tab and we\'ll track your progress toward a healthy range.'];
  const target = prog.goal_weight_lb || st.healthy_max;
  if (!target) return ['Add your height.', 'Put your height and goal on the Body tab and we\'ll show how far along you are.'];
  const start = ws[0].weight_lb, cur = ws[ws.length - 1].weight_lb, dir = target < start ? 1 : -1;
  const total = Math.abs(start - target), moved = Math.max(0, (start - cur) * dir), remaining = Math.max(0, (cur - target) * dir);
  const label = prog.goal_weight_lb ? 'your goal' : 'the top of your healthy range';
  if (remaining <= 0) return ['You\'re there!', 'You\'ve reached ' + label + '. Keep it steady and keep showing up.'];
  const days = (new Date(ws[ws.length - 1].date) - new Date(ws[0].date)) / 86400000;
  const pace = days >= 14 && moved > 0 ? moved / (days / 7) : 1;
  const weeks = Math.max(1, Math.ceil(remaining / Math.max(0.25, pace)));
  const pct = total ? Math.round(moved / total * 100) : 0;
  return [pct > 0 ? 'You\'re ' + pct + '% of the way there.' : 'Every journey starts somewhere.', (moved > 0 ? r0(moved * 10) / 10 + ' lb ' + (dir === 1 ? 'down' : 'up') + ', ' : '') + (r0(remaining * 10) / 10) + ' to go to reach ' + label + '. ' + (moved > 0 && days >= 14 ? 'At your current pace' : 'At a safe pace of about 1 lb a week') + ' that\'s about ' + weeks + ' weeks. Steady wins.'];
}
async function viewProgress() {
  const prog = await GET('/api/progress?today=' + todayStr());
  const w = prog.week, goal = prog.workouts_per_week || 3, td = todayStr(), st = prog.stats;
  const names = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const ws = prog.weights, last = ws.length ? ws[ws.length - 1].weight_lb : null, delta = ws.length > 1 ? last - ws[0].weight_lb : 0;
  S.hubSec = null;
  let h = hubHead('overview', 'Last 12 weeks');
  h += '<div class="tiles"><div class="tile"><div class="n amber">' + prog.streak + '</div><div class="t">day streak</div></div><div class="tile"><div class="n lime">' + w.workouts + '/' + goal + '</div><div class="t">this week</div></div><div class="tile"><div class="n cyan">' + prog.total_sessions + '</div><div class="t">sessions</div></div></div>';
  h += '<div class="card"><div class="row between"><h3 style="margin:0;font-size:16px">This week</h3><div class="days">' + w.days.map((d, i) => '<b class="' + (d.worked ? 'on ' : '') + (d.date === td ? 'today' : '') + '">' + names[i] + '</b>').join('') + '</div></div><div class="spacer"></div>' +
    '<div class="row between small" style="margin-bottom:6px"><span class="soft">Active minutes</span><span class="mono lime" style="font-weight:700">' + w.minutes + ' / 150</span></div><div class="bar8"><i style="width:' + Math.min(100, w.minutes / 150 * 100) + '%"></i></div><div class="spacer"></div>' +
    '<div class="row between small" style="margin-bottom:6px"><span class="soft">Strength days</span><span class="mono cyan" style="font-weight:700">' + w.strength_days + ' / 2</span></div><div class="bar8 cyan"><i style="width:' + Math.min(100, w.strength_days / 2 * 100) + '%"></i></div>' +
    '<p class="small muted" style="margin-top:12px;font-size:12px">Targets from CDC adult guidelines: 150 min moderate activity and 2 strength days per week.</p></div>';
  h += '<div class="card"><div class="row between"><h3 style="margin:0;font-size:16px">Weight</h3>' + (last ? '<span class="mono lime" style="font-weight:700;font-size:14px">' + last.toFixed(1) + ' lb' + (ws.length > 1 ? ' · ' + (delta > 0 ? '+' : delta < 0 ? '−' : '') + Math.abs(delta).toFixed(1) + ' lb' : '') + '</span>' : '') + '</div>' + weightChart(ws, st.healthy_max, prog.goal_weight_lb && prog.goal_weight_lb < (st.healthy_max || 9999) ? prog.goal_weight_lb : null) + '</div>';
  const jm = journeyMessage(prog);
  h += ext('progressExtras', prog);
  h += '<div class="card good"><div style="font-weight:800;color:var(--lime);margin-bottom:6px">' + esc(jm[0]) + '</div><div style="line-height:1.5;font-size:15px">' + esc(jm[1]) + '</div></div>' +
    '<button class="btn alt block" data-a="recap" style="margin-bottom:12px">' + I('clock') + ' Your last 7 days at a glance</button><div id="x-bot"></div>';
  setApp(h);
}

// ---------- Body ----------
const ACT = [['sedentary', 'Mostly sitting'], ['light', 'Lightly active'], ['moderate', 'Moderately active'], ['very', 'Very active']];
function bmiGauge(b) {
  let pos;
  if (b < 18.5) pos = Math.max(0, (b - 15) / 3.5) * 17; else if (b < 25) pos = 17 + (b - 18.5) / 6.5 * 33; else if (b < 30) pos = 50 + (b - 25) / 5 * 25; else pos = 75 + Math.min(1, (b - 30) / 10) * 25;
  return '<div class="bmi"><i style="flex:17;background:var(--line);border-radius:6px 0 0 6px"></i><i style="flex:33;background:var(--Y)"></i><i style="flex:25;background:var(--P2)"></i><i style="flex:25;background:var(--P1);border-radius:0 6px 6px 0"></i><span class="mk" style="left:' + pos.toFixed(1) + '%"></span></div>' +
    '<div class="bmilab"><span style="flex:17">Under</span><span style="flex:33">Healthy</span><span style="flex:25">Over</span><span style="flex:25">Obese</span></div>';
}
async function viewBody() {
  const [prof, ws] = await Promise.all([GET('/api/profile'), GET('/api/weights')]);
  S.profile = prof.profile; S.stats = prof.stats;
  const p = prof.profile, st = prof.stats, last = ws.weights.length ? ws.weights[ws.weights.length - 1].weight_lb : '';
  const ft = p.height_in ? Math.floor(p.height_in / 12) : '', inch = p.height_in ? Math.round(p.height_in % 12) : '';
  let h = '<button class="howlink" data-a="tab" data-t="me">' + I('back') + ' Me</button><div class="head"><div><h1 class="title">Body &amp; goals</h1><p class="sub">Your numbers power every estimate in the app</p></div><button class="sq" data-a="settings" aria-label="Settings">' + I('gear') + '</button></div>';
  h += '<div class="two"><div class="field"><label>Age</label><input id="b-age" class="inputmono" type="number" inputmode="numeric" value="' + esc(p.age || '') + '"></div><div class="field"><label>Sex (for formulas)</label><select id="b-sex" style="font-weight:700"><option value="">Choose</option><option value="female"' + (p.sex === 'female' ? ' selected' : '') + '>Female</option><option value="male"' + (p.sex === 'male' ? ' selected' : '') + '>Male</option></select></div></div>';
  h += '<div class="two"><div class="field"><label>Height</label><div class="row gap6"><input id="b-ft" class="inputmono" type="number" inputmode="numeric" placeholder="ft" value="' + esc(ft) + '"><input id="b-in" class="inputmono" type="number" inputmode="numeric" placeholder="in" value="' + esc(inch) + '"></div></div><div class="field"><label>Weight today</label><input id="b-wt" class="inputmono" type="number" inputmode="decimal" step="0.1" placeholder="lb" value="' + esc(last) + '"></div></div>';
  h += '<div class="two"><div class="field"><label>Goal weight</label><input id="b-goal" class="inputmono" type="number" inputmode="decimal" placeholder="lb" value="' + esc(p.goal_weight_lb || '') + '"></div><div class="field"><label>Activity level</label><select id="b-act" style="font-weight:700">' + ACT.map((a) => '<option value="' + a[0] + '"' + (p.activity === a[0] ? ' selected' : '') + '>' + a[1] + '</option>').join('') + '</select></div></div>' +
    (S.food === false ? '' : '<label class="check" style="margin:4px 0 14px"><input type="checkbox" id="b-stepcal"' + (p.step_cal === 0 ? '' : ' checked') + '> <span><b>Add calories I burn moving</b><br><span class="small muted">From your Apple Watch, steps or logged workouts, only what\'s beyond your activity level, and never counted twice</span></span></label>');
  h += '<div class="field"><label>Workouts per week I\'m aiming for</label><select id="b-wpw" style="font-weight:700">' + [1, 2, 3, 4, 5, 6, 7].map((n) => '<option' + (p.workouts_per_week === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></div>';
  h += '<button class="btn block" data-a="body-save" style="min-height:56px;font-size:16px">Log today\'s weight</button><div class="spacer"></div>';
  h += '<div class="card"><div class="row between"><h3 style="margin:0;font-size:16px">Your BMI</h3><span class="mono amber" style="font-size:22px;font-weight:800">' + (st.bmi ? st.bmi.toFixed(1) : '--') + '</span></div>' + (st.bmi ? bmiGauge(st.bmi) : '<p class="muted small" style="margin-top:10px">Add your height and weight to see your BMI.</p>') + '<p class="small muted" style="margin-top:12px;font-size:12px">BMI compares your weight to your height. It\'s a rough guide, not a diagnosis.</p></div>';
  h += '<div class="tiles"><div class="tile"><div class="eyebrow">Healthy range</div><div class="n lime" style="font-size:18px">' + (st.healthy_min ? r0(st.healthy_min) + '-' + r0(st.healthy_max) : '--') + '</div><div class="t">lb' + (p.height_in ? ' at ' + ftIn(p.height_in) : '') + '</div></div>' +
    '<div class="tile"><div class="eyebrow">Stay the same</div><div class="n cyan" style="font-size:18px">' + (st.stay_cal ? '~' + st.stay_cal.toLocaleString() : '--') + '</div><div class="t">cal a day</div></div>' +
    '<div class="tile"><div class="eyebrow">To goal</div><div class="n amber" style="font-size:18px">' + (st.lbs_to_goal != null ? r0(st.lbs_to_goal) + ' lb' : '--') + '</div><div class="t">' + (st.weeks_to_goal ? '~' + st.weeks_to_goal + ' wks at 1 lb/wk' : '&nbsp;') + '</div></div></div>';
  h += '<p class="small muted" style="font-size:12px;line-height:1.5">Estimates only, not medical advice. Calories to stay the same weight are a standard estimate (Mifflin-St Jeor). A safe pace is 1-2 lb a week (CDC).</p><div id="x-bot"></div>';
  setApp(h);
}

// ---------- Food ----------
function foodTitle(d) { return (d === todayStr() ? 'Today · ' : '') + new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); }
const NUT = [['calories', 'Calories', '', 'cal'], ['protein', 'Protein', 'g', 'g'], ['carbs', 'Carbs', 'g', 'g'], ['fat', 'Fat', 'g', 'g'], ['fiber', 'Fiber', 'g', 'g'], ['sugar', 'Sugar', 'g', 'g'], ['sodium', 'Sodium', 'mg', 'mg']];
const MEAL_NAMES = ['breakfast', 'lunch', 'dinner', 'snacks'];
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const nfmt = (v) => r0(v || 0).toLocaleString();
// One tile per nutrient with a small progress bar. cls = c1/c2/c3 color.
const nutTile = (label, have, goal, unit, cls) => '<div class="' + cls + ' nt"><b>' + label + '</b><span class="n">' + nfmt(have) + '<small>/' + nfmt(goal) + unit + '</small></span><i class="tb"><i style="width:' + Math.min(100, goal ? (have || 0) / goal * 100 : 0).toFixed(1) + '%"></i></i></div>';
// How the exercise calories were worked out, in plain words.
function burnNote(g) {
  const b = g.burn; if (!b || !b.on) return '';
  if (b.source === 'active') return 'Your Apple Watch counted ' + nfmt(b.active) + ' active calories. Your activity level already expects ' + nfmt(b.assumed) + ', so ' + (b.bonus ? nfmt(b.bonus) + ' extra were added. ' : 'nothing extra yet. ');
  if (b.source === 'steps') return nfmt(b.steps) + ' steps (your activity level expects ' + nfmt(b.assumed) + ')' + (b.bonus ? ' earned ' + nfmt(b.bonus) + ' extra calories' : '') + (b.workouts ? ', counting workouts steps can\'t see' : '') + '. ';
  if (b.source === 'workouts') return 'Your logged workouts burned about ' + nfmt(b.bonus) + ' calories, added to today. ';
  return '';
}
function syncLine(g) {
  const b = g.burn; if (!b || !b.uses_health || S.foodDate !== todayStr()) return '';
  const age = b.synced_at ? Math.round((Date.now() / 1000 - b.synced_at) / 60) : null;
  return '<div class="syncline">' + (age === null ? 'No steps or activity from today yet.' : 'Apple Health updated ' + (age < 2 ? 'just now' : age < 60 ? age + ' min ago' : Math.round(age / 60) + ' hr ago') + '.') +
    ' <a href="shortcuts://run-shortcut?name=GymPulse">Update now</a></div>';
}
function goalNote(g) {
  if (!g.personalized || !g.stay_cal) return 'Add your height, weight and goal on Body &amp; goals and we\'ll work out a daily goal just for you.';
  const diff = g.stay_cal - g.calories;
  if (diff > 0) return 'Your body burns about ' + nfmt(g.stay_cal) + ' cal a day. Eating ' + nfmt(diff) + ' less than that each day helps you lose about 1 lb a week.';
  if (diff < 0) return 'Your body burns about ' + nfmt(g.stay_cal) + ' cal a day. Eating ' + nfmt(-diff) + ' more than that helps you gain slowly.';
  return 'This is about what your body burns in a day, so your weight should stay the same.';
}
// Keep the scroll position when a page redraws (no jump to the top).
function refreshView() {
  if (S.pageFn) return S.pageFn();
  const y = window.scrollY;
  const fn = { today: viewToday, train: viewTrain, food: viewFood, progress: viewProgress, friends: friendsView, me: viewMe, body: viewBody, history: viewHistory }[S.tab];
  return fn().then(() => { window.scrollTo(0, y); ext('after', S.tab); }).catch(() => {});
}
async function viewFood() {
  const [d, prof, prog, act, w, ml] = await Promise.all([GET('/api/diary?date=' + S.foodDate), GET('/api/profile'), GET('/api/progress?today=' + todayStr()), GET('/api/session/active'),
    GET('/api/water?date=' + S.foodDate).catch(() => ({ oz: 0, goal_oz: 64 })), GET('/api/meals').catch(() => ({ meals: [] }))]);
  S.profile = prof.profile; S.stats = prof.stats; S.water = w;
  const t = d.totals, g = d.goals, left = g.calories - t.calories, pct = Math.min(1, t.calories / g.calories);
  const fdate = new Date(S.foodDate + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  let h = pageHead((S.foodDate === todayStr() ? 'Today · ' : '') + esc(fdate), 'Food', themeBtn() + '<div class="daynav"><button class="sq" data-a="food-day" data-d="-1" aria-label="Previous day">' + I('back') + '</button><button class="sq" data-a="food-day" data-d="1" aria-label="Next day">' + I('next') + '</button></div>');
  h += ext('tip', 'food');
  h += '<button class="kcal" data-a="nutrition" aria-label="See all nutrition for this day"><div class="row between"><div class="l">Calories ' + (left < 0 ? 'over' : 'left') + (S.foodDate === todayStr() ? ' today' : '') + '</div><span class="more">Details ' + I('next') + '</span></div><div class="big">' + nfmt(Math.abs(left)) + '</div><div class="bar"><i style="width:' + (pct * 100).toFixed(1) + '%"></i></div>' +
    '<div class="eq"><div><b>' + nfmt(g.base_calories || g.calories) + '</b><span>Goal</span></div>' + (g.steps_bonus ? '<em>+</em><div><b>' + nfmt(g.steps_bonus) + '</b><span>Exercise</span></div>' : '') + '<em>−</em><div><b>' + nfmt(t.calories) + '</b><span>Food</span></div><em>=</em><div><b>' + (left < 0 ? '−' : '') + nfmt(Math.abs(left)) + '</b><span>' + (left < 0 ? 'Over' : 'Left') + '</span></div></div>' +
    '<div class="nt">' + burnNote(g) + goalNote(g) + '</div></button>' + syncLine(g);
  h += '<div class="qt stat mac">' + nutTile('Protein', t.protein, g.protein, 'g', 'c2') + nutTile('Carbs', t.carbs, g.carbs, 'g', 'c1') + nutTile('Fat', t.fat, g.fat, 'g', 'c3') + '</div>';
  h += '<div class="qt stat mac sm3">' + nutTile('Fiber', t.fiber, g.fiber, 'g', 'c3') + nutTile('Sugar', t.sugar, g.sugar, 'g', 'c3') + nutTile('Sodium', t.sodium, g.sodium, 'mg', 'c3') + '</div>';
  const wp = Math.min(100, w.oz / w.goal_oz * 100);
  h += '<div class="card wcard"><div class="row between"><div><div class="eyebrow" style="font-size:11px">Water</div><div><b class="wnum">' + r0(w.oz) + '</b> <span class="muted small">of ' + w.goal_oz + ' oz</span></div></div>' +
    '<div class="row gap6"><button class="btn alt sm" data-a="water" data-oz="8">+8 oz</button><button class="btn alt sm" data-a="water" data-oz="16">+16 oz</button><button class="sq" style="width:40px;height:40px" data-a="water-edit" aria-label="Edit water">' + I('edit') + '</button></div></div><div class="bar8" style="margin-top:12px"><i style="width:' + wp + '%"></i></div></div>';
  MEAL_NAMES.forEach((m) => {
    const es = d.entries.filter((e) => e.meal === m), cals = es.reduce((a, e) => a + e.calories, 0);
    h += '<div class="meal"><div class="hd"><button class="grow mopen" data-a="meal-page" data-m="' + m + '"><b>' + m + '</b>' + (es.length ? '<span class="c">' + nfmt(cals) + ' cal</span>' : '') + '<div class="s">' + (es.length ? es.length + ' item' + (es.length === 1 ? '' : 's') + ' · ' + esc(es.map((e) => e.name).join(', ')) : 'Nothing logged yet') + '</div></button>' +
      '<button class="sq add" data-a="add-food" data-meal="' + m + '" aria-label="Add to ' + m + '">' + I('plus') + '</button></div></div>';
  });
  h += '<button class="btn outline block" data-a="recipes" style="margin-bottom:12px">Recipes from you and your friends</button>';
  h += '<div class="card"><div class="eyebrow" style="font-size:11px;margin-bottom:10px">Shortcuts</div><div class="sc3"><button class="btn alt sm" data-a="copy-day">Copy yesterday</button><button class="btn alt sm" data-a="meal-save-sheet">Save Meal</button><button class="btn alt sm" data-a="grocery">Grocery list</button></div>' +
    (ml.meals.length ? '<div class="hr"></div><div class="eyebrow" style="font-size:11px;margin-bottom:4px">My saved meals</div>' + ml.meals.map((m) => '<div class="entry" style="border:0;padding:6px 0"><div class="grow"><b>' + esc(m.name) + '</b><div class="small muted">' + m.items.length + ' item' + (m.items.length === 1 ? '' : 's') + ' · ' + m.calories + ' cal</div></div><button class="btn sm" data-a="meal-go" data-id="' + m.id + '" data-name="' + esc(m.name) + '">Add</button><button class="sq" style="width:36px;height:36px" data-a="meal-del" data-id="' + m.id + '" aria-label="Delete saved meal">×</button></div>').join('') : '') + '</div>';
  setApp(h);
}
function defaultMeal() { const h = new Date().getHours(); return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snacks'; }

let addCtx = { meal: 'breakfast', scope: 'all', q: '' };
async function pageAddFood(meal, opts) {
  if (meal) addCtx = Object.assign({ meal, scope: 'all', q: '', mode: null, ret: null }, opts || {});
  setPage('<div class="head back">' + backBtn() + '<div><h1 class="title" style="font-size:22px">Add food</h1><p class="sub">' + (addCtx.mode === 'recipe' ? 'To your recipe' : 'To ' + esc(addCtx.meal) + ' · ' + new Date(S.foodDate + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' })) + '</p></div></div>' +
    '<div class="row gap8" style="margin-bottom:12px"><input id="fq" placeholder="Search foods, brands or restaurants" autocomplete="off" value="' + esc(addCtx.q) + '"><button class="sq cyan" data-a="barcode-toggle" aria-label="Barcode" style="width:56px;height:48px">' + I('barcode') + '</button></div>' +
    '<div class="seg" style="margin-bottom:12px">' + [['all', 'All'], ['verified', 'Verified'], ['fav', 'Favs'], ['recent', 'Recent'], ['mine', 'Mine']].map((s) => '<button data-a="fscope" data-s="' + s[0] + '" class="' + (addCtx.scope === s[0] ? 'on' : '') + '">' + s[1] + '</button>').join('') + '</div>' +
    '<div id="fres"></div>' +
    '<div class="card hi" id="barcard"><div class="row gap12"><div class="sq cyan dark" style="width:48px;height:48px;background:var(--cyanbg2);color:var(--cyan);border-color:var(--cyan)">' + I('barcode') + '</div><div><b>Look up a barcode</b><div class="small muted" style="font-size:12px">Type the number printed under the barcode to fill in the label from Open Food Facts.</div></div></div>' +
    '<div class="row gap8" style="margin-top:12px"><input id="fbar" inputmode="numeric" placeholder="Barcode number"><button class="btn cyan" data-a="barcode">Look up</button></div>' + ext('scanBtn') + '</div>' +
    '<button class="btn alt block" data-a="custom-food" style="min-height:52px">Can\'t find it? Create your own food</button>' +
    (addCtx.mode === 'recipe' ? '' : '<button class="btn outline block" data-a="quick-cal" data-meal="' + esc(addCtx.meal) + '" style="min-height:52px;margin-top:10px">Just log calories (quick add)</button>'));
  $('#fq').addEventListener('input', debounce(() => { addCtx.q = val('fq'); runFoodSearch(); }, 250));
  runFoodSearch();
}
function debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }
let searchSeq = 0;
async function runFoodSearch() {
  const seq = ++searchSeq;
  const q = val('fq').trim().toLowerCase();
  if (addCtx.scope === 'verified' && !q) {
    const rv = await GET('/api/foods/search?scope=verified&q='), bx = $('#fres'); if (!bx || seq !== searchSeq) return;
    bx.innerHTML = rv.foods.length ? rv.foods.map(foodRow).join('') : '<p class="muted small" style="margin:6px 0 14px">No verified foods yet. When someone adds or fixes a food with a photo of its label, it shows up here with a purple check.</p>';
    return;
  }
  if (addCtx.scope === 'all' && !q) {     // nothing until you type; Recent, Favorites and Mine still list foods
    const box = $('#fres'); if (box) box.innerHTML = '<p class="muted small" style="margin:6px 0 14px">Type a food, a brand or a restaurant meal, like "banana", "chobani" or "big mac".</p>';
    return;
  }
  const r = addCtx.scope === 'fav' ? await GET('/api/foods/favs') : await GET('/api/foods/search?scope=' + addCtx.scope + '&q=' + encodeURIComponent(val('fq')));
  if (addCtx.scope === 'fav' && q) r.foods = r.foods.filter((f) => f.name.toLowerCase().indexOf(q) >= 0);
  await ext('loadFavs');
  const box = $('#fres'); if (!box || seq !== searchSeq) return;
  const online = addCtx.scope === 'all' && q.length >= 3;
  box.innerHTML = (r.foods.length ? r.foods.map(foodRow).join('') : online ? '' : '<p class="muted small" style="margin:6px 0 14px">' + (addCtx.scope === 'fav' ? 'No favorites yet. Open any food and tap the star to keep it here.' : addCtx.scope === 'all' && q.length < 3 ? 'Type a food, a brand or a restaurant meal, like "big mac" or "chobani".' : 'Nothing found. Try another word, or create your own food below.') + '</p>') +
    (online ? '<div id="fnet"><div class="eyebrow" style="font-size:11px;margin:16px 0 10px">Stores and restaurants</div><p class="muted small netwait">Searching online food databases…</p></div>' : '');
  if (online) { const qq = val('fq'); setTimeout(() => { if (seq === searchSeq) searchOnline(qq, seq); }, 450); }
}
const NET = {};
async function searchOnline(q, seq) {
  let r;
  try { r = await GET('/api/foods/online?q=' + encodeURIComponent(q)); } catch (e) { r = { foods: [], failed: true }; }
  const box = $('#fnet'); if (!box || seq !== searchSeq) return;
  const used = Object.keys(r.sources || {}).filter((k) => r.sources[k] === 'ok');
  const credit = { off: 'Open Food Facts', fdc: 'USDA FoodData Central', fs: 'fatsecret' };
  box.innerHTML = '<div class="eyebrow" style="font-size:11px;margin:16px 0 10px">Stores and restaurants</div>' +
    (r.foods.length ? r.foods.map((f) => { NET[f.key] = f; return foodRow(Object.assign({}, f, { id: '', net: f.key })); }).join('') :
      '<p class="muted small" style="margin:0 0 14px">' + (r.failed ? 'Could not reach the online food databases right now.' : 'No online matches. Try fewer or different words.') + '</p>') +
    (used.length ? '<p class="small muted" style="font-size:11px;margin:4px 0 14px">' + (used.indexOf('fs') >= 0 ? 'Powered by fatsecret · ' : '') + 'Data from ' + used.filter((k) => k !== 'fs').map((k) => credit[k]).join(' and ') + '</p>' : '');
}
const SRC = { usda: ['Everyday', 'cyan'], off: ['Packaged', 'amber'], fdc: ['Grocery', 'amber'], fs: ['Restaurant & brands', 'cyan'], custom: ['Mine', 'lime'] };
const FOODS = {};
const VCHK = '<span class="vchk" title="Verified from a package photo" aria-label="Verified"><svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg></span>';
const foodRow = (f) => { if (f.id) FOODS[f.id] = f; const b = null; /* source badges hidden on purpose */ return '<div class="res" data-a="' + (f.net ? 'pick-net" data-k="' + esc(f.net) : 'pick-food') + '" data-id="' + f.id + '" data-name="' + esc(f.name) + '" data-serving="' + esc(f.serving) + '" data-cal="' + f.calories + '" data-own="' + (S.me && (f.owner_id === S.me.id || (!f.owner_id && f.verified_by === S.me.id && f.source === 'custom')) ? 1 : '') + '" style="cursor:pointer"><div class="grow"><div class="nm">' + esc(f.name) + (+f.verified ? VCHK : '') + '</div><div class="meta">' + esc(f.serving) + ' · <b>' + r0(f.calories) + ' cal</b> · ' + r0(f.protein) + 'g protein</div>' + (b || f.brand ? '<div style="margin-top:6px">' + (b ? '<span class="badge ' + b[1] + '">' + b[0] + '</span> ' : '') + (f.brand && f.brand !== 'USDA' ? '<span class="small muted">' + esc(f.brand) + '</span>' : '') + '</div>' : '') + '</div><div class="sq lime" style="width:48px;height:48px;border-radius:14px">' + I('plus') + '</div></div>'; };
// Grams in one serving, read from labels like "4 oz", "1 cup (240 g)", "2/3 cup (55g)", "1 lb".
function gramsOf(label) {
  const t = String(label || '').toLowerCase(), num = (x) => { if (x.indexOf('/') > 0) { const p = x.split('/'); return (+p[0]) / (+p[1] || 1); } return parseFloat(x); };
  let m = t.match(/([\d.\/]+)\s*g(?:rams?)?\b(?!al)/); if (m) return num(m[1]) || 0;
  m = t.match(/([\d.\/]+)\s*oz\b/); if (m && !/fl\.?\s*oz/.test(t)) return num(m[1]) * 28.3495 || 0;
  m = t.match(/([\d.\/]+)\s*(?:lb|lbs|pound)s?\b/); if (m) return num(m[1]) * 453.592 || 0;
  m = t.match(/([\d.\/]+)\s*kg\b/); if (m) return num(m[1]) * 1000 || 0;
  return 0;
}
const fmtWeight = (g) => g >= 453.592 * 0.95 ? (Math.round(g / 453.592 * 100) / 100) + ' lb' : (Math.round(g / 28.3495 * 10) / 10) + ' oz';
function pickFood(el) {
  const d = el.dataset;
  const f = FOODS[d.id] || {};
  let por = f.portions || [];
  if (typeof por === 'string') { try { por = JSON.parse(por || '[]'); } catch (e) { por = []; } }
  por = [[d.serving, 1]].concat((por || []).filter((p) => p && p[0] && +p[1] > 0));
  const gs = gramsOf(d.serving), rec = addCtx.mode === 'recipe';
  // servings in one package: saved on the food, or worked out from the package weight
  const pkg = +f.package_servings || (gs > 0 && +f.package_g > 0 ? +f.package_g / gs : 0);
  if (gs > 0) {     // let people enter a weight straight from the package
    por = por.filter((p) => !/^(100 g|1 oz \(28 g\))$/.test(p[0]));
    por.push(['ounces (oz)', 28.3495 / gs], ['pounds (lb)', 453.592 / gs], ['grams (g)', 1 / gs]);
  }
  por.splice(1, 0, ['whole package', pkg || 'ask']);
  const sel = rec ? 1 : 0;     // recipes usually use the whole bag
  const facts = () => { const k = (parseFloat(val('srv')) || 0) * portionRatio(); return '<div class="facts">' + NUT.map((n) => '<div><span>' + n[1] + '</span><b>' + nfmt((f[n[0]] || 0) * k) + (n[3] === 'cal' ? '' : ' ' + n[3]) + '</b></div>').join('') + '</div>'; };
  sheet('<div class="row between gap8" style="align-items:flex-start"><h2 class="title" style="font-size:22px">' + esc(d.name) + (+f.verified ? VCHK : '') + '</h2>' + ext('favBtn', d.id) + '</div><p class="sub" style="margin-bottom:14px">' + (+f.verified ? '<b class="vtxt">Verified from a package photo.</b> ' : '') + '1 serving = ' + esc(d.serving) + (f.brand && f.brand !== 'USDA' ? ' · ' + esc(f.brand) : '') + '</p>' +
    '<div class="two"><div class="field"><label>' + (rec ? 'How much did you use?' : 'How many?') + '</label><input id="srv" class="inputmono" type="number" step="0.25" inputmode="decimal" value="1"></div><div class="field"><label>Measured in</label><select id="srv-por" style="font-weight:700">' + por.map((p, i) => '<option value="' + (p[1] === 'ask' ? 'ask' : +p[1]) + '"' + (i === sel ? ' selected' : '') + '>' + esc(p[0]) + '</option>').join('') + '</select></div></div>' +
    '<div class="field" id="pkg-ask" hidden><label>Servings in one package</label><input id="srv-pkgn" class="inputmono" type="number" step="0.5" inputmode="decimal" placeholder="e.g. 4.5"><div class="small muted" style="margin-top:6px;line-height:1.45">It\'s at the top of the label: "about 4.5 servings per container". GymPulse remembers it for next time.</div></div>' +
    (pkg ? '<p class="small muted" style="margin:-4px 0 10px;line-height:1.45">Whole package = ' + (Math.round(pkg * 10) / 10) + ' servings' + (+f.package_servings ? '' : ' (' + fmtWeight(+f.package_g) + ' bag ÷ ' + (Math.round(gs)) + ' g per serving)') + '.</p>' : '') +
    '<div id="srv-facts"></div>' +
    '<button class="linkbtn" data-a="food-fix" data-id="' + d.id + '" style="margin:-4px 0 10px;padding:0">Numbers don\'t match your package? Fix them</button>' +
    '<button class="btn block" data-a="confirm-food" data-id="' + d.id + '">' + (addCtx.mode === 'recipe' ? 'Add to recipe' : 'Add to ' + esc(addCtx.meal)) + '</button>' +
    (d.own ? '<button class="btn danger block" style="margin-top:10px" data-a="food-del" data-id="' + d.id + '">Delete this food</button>' : ''));
  const upd = () => {
    const ask = $('#srv-por') && $('#srv-por').value === 'ask', box = $('#pkg-ask');
    if (box) box.hidden = !ask;
    const b = $('#srv-facts'); if (b) b.innerHTML = facts();
  };
  upd();
  ['srv', 'srv-pkgn'].forEach((id) => { const x = $('#' + id); if (x) x.addEventListener('input', upd); });
  const sp = $('#srv-por'); if (sp) sp.addEventListener('change', () => { upd(); if (sp.value === 'ask') { const n = $('#srv-pkgn'); if (n) n.focus(); } });
}
function portionRatio() {
  const p = $('#srv-por'); if (!p) return 1;
  if (p.value === 'ask') return parseFloat(val('srv-pkgn')) || 0;
  return parseFloat(p.value) || 1;
}
// Correct a food from its package. Same field ids as "Create your own food", so the label photo reader fills it too.
function fixFoodSheet(f) {
  S.labelRead = false;
  const v = (x) => (x === null || x === undefined ? '' : esc(String(Math.round(x * 10) / 10)));
  const pkg = +f.package_servings || (gramsOf(f.serving) > 0 && +f.package_g > 0 ? Math.round(+f.package_g / gramsOf(f.serving) * 10) / 10 : '');
  sheet('<h2 class="title" style="font-size:22px">Fix this food</h2><p class="sub" style="margin-bottom:14px">Copy the numbers from your package' + (f.owner_id ? '' : '. This fixes it for everyone on your GymPulse') + '.</p>' + ext('labelBtn') +
    '<div class="field"><label>Name</label><input id="cf-name" value="' + esc(f.name) + '"></div><div class="field"><label>Serving size (like "1 cup (85 g)")</label><input id="cf-serv" value="' + esc(f.serving) + '"></div>' +
    '<div class="two"><div class="field"><label>Calories</label><input id="cf-cal" class="inputmono" type="number" inputmode="decimal" value="' + v(f.calories) + '"></div><div class="field"><label>Protein (g)</label><input id="cf-pro" class="inputmono" type="number" inputmode="decimal" value="' + v(f.protein) + '"></div></div>' +
    '<div class="two"><div class="field"><label>Carbs (g)</label><input id="cf-carb" class="inputmono" type="number" inputmode="decimal" value="' + v(f.carbs) + '"></div><div class="field"><label>Fat (g)</label><input id="cf-fat" class="inputmono" type="number" inputmode="decimal" value="' + v(f.fat) + '"></div></div>' +
    '<div class="two"><div class="field"><label>Fiber (g)</label><input id="cf-fib" class="inputmono" type="number" inputmode="decimal" value="' + v(f.fiber) + '"></div><div class="field"><label>Sugar (g)</label><input id="cf-sug" class="inputmono" type="number" inputmode="decimal" value="' + v(f.sugar) + '"></div></div>' +
    '<div class="two"><div class="field"><label>Sodium (mg)</label><input id="cf-sod" class="inputmono" type="number" inputmode="decimal" value="' + v(f.sodium) + '"></div><div class="field"><label>Servings per package</label><input id="cf-pkg" class="inputmono" type="number" step="0.5" inputmode="decimal" value="' + pkg + '"></div></div>' +
    '<button class="btn block" data-a="fix-save" data-id="' + f.id + '">Save the fix</button>');
}
function afterFoodAdded() {
  if (addCtx.ret) { const r = addCtx.ret; S.pageFn = r; return r(); }
  closePage(); go('food');
}
function customFoodSheet() {
  S.labelRead = false;
  sheet('<h2 class="title" style="font-size:22px">Create your own food</h2><p class="sub" style="margin-bottom:14px">Copy these numbers from the nutrition label.</p>' + ext('labelBtn') +
    '<div class="field"><label>Name</label><input id="cf-name"></div><div class="field"><label>Serving size (like "1 cup")</label><input id="cf-serv" value="1 serving"></div>' +
    '<div class="two"><div class="field"><label>Calories</label><input id="cf-cal" class="inputmono" type="number" inputmode="decimal"></div><div class="field"><label>Protein (g)</label><input id="cf-pro" class="inputmono" type="number" inputmode="decimal"></div></div>' +
    '<div class="two"><div class="field"><label>Carbs (g)</label><input id="cf-carb" class="inputmono" type="number" inputmode="decimal"></div><div class="field"><label>Fat (g)</label><input id="cf-fat" class="inputmono" type="number" inputmode="decimal"></div></div>' +
    '<div class="two"><div class="field"><label>Fiber (g)</label><input id="cf-fib" class="inputmono" type="number" inputmode="decimal"></div><div class="field"><label>Sugar (g)</label><input id="cf-sug" class="inputmono" type="number" inputmode="decimal"></div></div>' +
    '<div class="two"><div class="field"><label>Sodium (mg)</label><input id="cf-sod" class="inputmono" type="number" inputmode="decimal"></div><div class="field"><label>Servings per package</label><input id="cf-pkg" class="inputmono" type="number" step="0.5" inputmode="decimal" placeholder="optional"></div></div>' +
    '<button class="btn block" data-a="save-custom">' + (addCtx.mode === 'recipe' ? 'Save and add to recipe' : 'Save and add') + '</button>');
}

// recipes
async function pageRecipes() {
  const r = (await GET('/api/recipes')).recipes, f = S.recipeFilter;
  const list = r.filter((x) => f === 'all' || (f === 'quick' && x.minutes > 0 && x.minutes <= 15) || (f === 'protein' && x.protein >= 30) || (f === 'saved' && x.cheered));
  let h = '<div class="head"><div class="row gap12">' + backBtn() + '<div><h1 class="title" style="font-size:24px">Recipes</h1><p class="sub" style="font-size:12px">Shared by you and your friends</p></div></div><button class="btn" style="min-height:44px;padding:0 14px" data-a="recipe-new">' + I('plus') + ' Share one</button></div>';
  h += '<div class="chips">' + [['all', 'All'], ['quick', 'Quick'], ['protein', 'High protein'], ['saved', 'Saved']].map((c) => '<button data-a="rfilter" data-f="' + c[0] + '" class="' + (f === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('') + '</div>';
  if (!list.length) h += '<div class="card muted">' + (r.length ? 'Nothing matches that filter.' : 'No recipes yet. Share your favorite healthy meal and your friends will see it.') + '</div>';
  list.forEach((x, i) => {
    const tag = x.mine ? '<span class="badge">Yours</span>' : x.protein >= 30 ? '<span class="badge cyan">High protein</span>' : x.minutes > 0 && x.minutes <= 15 ? '<span class="badge amber">Quick</span>' : '';
    h += '<div class="card"><div class="row between" style="align-items:flex-start;gap:10px"><div><h3 style="font-size:17px;margin:0;line-height:1.25">' + esc(x.title) + '</h3><div class="small muted" style="margin-top:3px">by ' + (x.mine ? esc(x.owner) + ' (you)' : esc(x.owner)) + (x.minutes ? ' · ' + x.minutes + ' min' : '') + '</div></div>' + tag + '</div>' +
      '<div class="small" style="margin:10px 0"><b class="mono lime">' + r0(x.calories) + '</b> cal &nbsp; <b class="mono cyan">' + r0(x.protein) + 'g</b> protein <span class="muted"> per serving</span></div>' +
      '<div class="row gap8"><button class="btn' + (i === 0 && !x.mine ? '' : ' alt') + '" style="flex:1" data-a="recipe-open" data-id="' + x.id + '">View recipe</button>' + (x.mine ? '<button class="btn alt" data-a="recipe-edit" data-id="' + x.id + '">Edit</button>' : '<button class="btn alt" data-a="recipe-heart" data-id="' + x.id + '" style="' + (x.cheered ? 'color:var(--lime);border-color:var(--limeline);background:var(--limebg)' : '') + '">' + IF(HEART) + x.cheers + '</button>') + '</div></div>';
  });
  setPage(h);
}
async function recipeForm(id) {
  let r = { title: '', servings: 2, minutes: 20, ingredients: '', steps: '', calories: '', protein: '', carbs: '', fat: '', shared: 1 };
  if (id) r = (await GET('/api/recipes/' + id)).recipe;
  sheet('<h2 class="title" style="font-size:22px">' + (r.id ? 'Edit recipe' : 'Share a recipe') + '</h2><div class="spacer"></div>' +
    '<div class="field"><label>Title</label><input id="r-title" value="' + esc(r.title) + '"></div>' +
    '<div class="two"><div class="field"><label>Servings</label><input id="r-serv" class="inputmono" type="number" value="' + esc(r.servings) + '"></div><div class="field"><label>Minutes</label><input id="r-min" class="inputmono" type="number" value="' + esc(r.minutes) + '"></div></div>' +
    '<div class="field"><label>Ingredients (one per line)</label><textarea id="r-ing">' + esc(r.ingredients) + '</textarea></div>' +
    '<div class="field"><label>Steps (one per line)</label><textarea id="r-steps">' + esc(r.steps) + '</textarea></div>' +
    '<div class="flabel">Nutrition per serving (optional)</div><div class="two"><div class="field"><label>Calories</label><input id="r-cal" class="inputmono" type="number" value="' + esc(r.calories) + '"></div><div class="field"><label>Protein (g)</label><input id="r-pro" class="inputmono" type="number" value="' + esc(r.protein) + '"></div></div>' +
    '<div class="two"><div class="field"><label>Carbs (g)</label><input id="r-carb" class="inputmono" type="number" value="' + esc(r.carbs) + '"></div><div class="field"><label>Fat (g)</label><input id="r-fat" class="inputmono" type="number" value="' + esc(r.fat) + '"></div></div>' +
    '<label class="check" style="margin-bottom:14px"><input type="checkbox" id="r-share"' + (r.shared ? ' checked' : '') + '> Share with my friends</label>' +
    '<button class="btn block" data-a="recipe-save" data-id="' + (r.id || '') + '">Save recipe</button>');
}
async function pageRecipe(id) {
  const d = await GET('/api/recipes/' + id), r = d.recipe;
  const lines = (t) => esc(t).split('\n').filter((x) => x.trim());
  let h = '<div class="head back">' + backBtn() + '<div style="min-width:0"><h1 class="title" style="font-size:20px">' + esc(r.title) + '</h1><p class="sub">by ' + (r.mine ? 'you' : esc(r.owner)) + ' · Makes ' + r.servings + (r.minutes ? ' · ' + r.minutes + ' min' : '') + '</p></div></div>';
  if (r.calories) h += '<div class="card"><div class="eyebrow" style="font-size:10px;margin-bottom:8px">Per serving</div><div class="row between" style="text-align:center"><div style="flex:1"><div class="mono lime" style="font-size:24px;font-weight:800">' + r0(r.calories) + '</div><div class="small muted">cal</div></div><div style="flex:1"><div class="mono cyan" style="font-size:24px;font-weight:800">' + r0(r.protein) + 'g</div><div class="small muted">protein</div></div><div style="flex:1"><div class="mono lime" style="font-size:24px;font-weight:800">' + r0(r.carbs) + 'g</div><div class="small muted">carbs</div></div><div style="flex:1"><div class="mono amber" style="font-size:24px;font-weight:800">' + r0(r.fat) + 'g</div><div class="small muted">fat</div></div></div></div>';
  if (r.ingredients) h += '<div class="card"><h3>What you need</h3><div style="line-height:1.7">' + lines(r.ingredients).map((x) => '<div>' + x + '</div>').join('') + '</div></div>';
  if (r.steps) h += '<div class="card"><h3>How to make it</h3><ol class="plain">' + lines(r.steps).map((x) => '<li>' + x + '</li>').join('') + '</ol></div>';
  d.tips.forEach((t) => { h += '<div class="card good tight"><b class="lime">' + esc(t.username) + ':</b> ' + esc(t.text) + ' <span class="muted">· ' + ago(t.created_at) + '</span>' + (r.mine || t.user_id === S.me.id ? ' <button class="linkbtn" data-a="tip-del" data-id="' + t.id + '" data-rid="' + r.id + '">Delete</button>' : '') + '</div>'; });
  h += '<div class="row gap8" style="margin-bottom:12px"><input id="tip" placeholder="Share a tip (a swap or a shortcut)"><button class="btn alt" data-a="tip-send" data-id="' + r.id + '">Send</button></div>';
  const meal = defaultMeal();
  h += ext('recipeExtra', r) + '<div class="row gap8">' + (r.calories ? '<button class="btn" style="flex:1;min-height:56px" data-a="recipe-log-go" data-id="' + r.id + '" data-meal="' + meal + '">Add 1 serving to ' + meal + '</button>' : '<div style="flex:1"></div>') +
    '<button class="sq" data-a="recipe-cheer" data-id="' + r.id + '" style="width:56px;height:56px;' + (r.cheered ? 'color:var(--lime);border-color:var(--limeline);background:var(--limebg)' : '') + '" aria-label="Save">' + IF(HEART) + '</button></div>';
  if (r.mine) h += '<div class="row gap8" style="margin-top:12px"><button class="btn alt" style="flex:1" data-a="recipe-edit" data-id="' + r.id + '">Edit</button><button class="btn danger" style="flex:1" data-a="recipe-del" data-id="' + r.id + '">Delete</button></div>';
  setPage(h);
}

// ---------- Friends ----------
// The iPhone app swaps in Friends over iCloud (mobile/src/friends.js).
const friendsView = () => (window.GPX && window.GPX.friendsView ? window.GPX.friendsView() : viewFriends());
async function viewFriends() {
  const [lb, fr, ev] = await Promise.all([GET('/api/leaderboard?today=' + todayStr()), GET('/api/friends'), GET('/api/feed'), loadAvatars()]);
  let h = '<div class="head"><div><h1 class="title">Friends</h1><p class="sub">Show up for each other</p></div>' + tools() + '</div><div id="x-top"></div>';
  h += ext('tip', 'friends') + ext('familyGoal');
  h += '<div class="row gap8" style="margin-bottom:12px"><input id="fr-name" autocapitalize="none" autocorrect="off" placeholder="Add a friend by their name"><button class="btn" data-a="friend-add" style="min-height:48px">Add</button></div>';
  fr.incoming.forEach((x) => { h += '<div class="card hi tight"><div class="row gap12">' + avatar(x.username, x.role, x.user_id) + '<div class="grow"><b>' + esc(x.username) + '</b> wants to connect</div><button class="btn sm" data-a="friend-accept" data-id="' + x.id + '">Accept</button><button class="btn alt sm" data-a="friend-ignore" data-id="' + x.id + '">Ignore</button></div></div>'; });
  fr.outgoing.forEach((x) => { h += '<div class="card tight"><div class="row gap12">' + avatar(x.username, x.role, x.user_id) + '<div class="grow small muted">Waiting for <b class="soft">' + esc(x.username) + '</b> to accept</div><button class="btn alt sm" data-a="friend-ignore" data-id="' + x.id + '">Cancel</button></div></div>'; });
  h += '<div class="card"><div class="row between" style="margin-bottom:6px"><h3 style="margin:0;font-size:16px">This week</h3><span class="small muted" style="font-size:12px">Workouts · streak</span></div>' + lb.leaders.map((u, i) => '<div class="lbrow' + (u.me ? ' me' : '') + '"><span class="rank' + (i === 0 ? ' first' : '') + '">' + (i + 1) + '</span>' + avatar(u.username, u.role, u.id) + '<div class="grow"><button class="namebtn" data-a="friend-profile" data-id="' + u.id + '">' + esc(u.username) + '</button>' + (u.me ? ' <span class="muted small">(you)</span>' : '') + '</div><span class="mono lime" style="font-weight:700;font-size:13px">' + u.workouts + ' · ' + u.streak + 'd</span></div>').join('') + (lb.leaders.length < 2 ? '<p class="small muted" style="margin-top:8px">Add a friend to see how you stack up.</p>' : '') + '</div>';
  h += '<div class="eyebrow" style="margin:18px 0 10px">Activity</div>';
  const evs = ev.events.filter((e) => S.food !== false || e.type !== 'recipe');
  h += evs.length ? evs.map((e) => ext('feedRow', e) || '<div class="card tight"><div class="row gap12"><div class="grow"><b>' + esc(e.username) + '</b> ' + esc(e.text) + '<div class="small muted" style="margin-top:3px">' + ago(e.created_at) + (e.cheers ? ' · ' + e.cheers + ' cheer' + (e.cheers === 1 ? '' : 's') : '') + '</div></div>' +
    (e.type === 'recipe' ? '<button class="btn outline sm" data-a="recipe-open" data-id="' + e.ref_id + '">View</button>' : e.user_id !== S.me.id ? '<button class="btn sm" data-a="cheer" data-id="' + e.id + '" style="' + (e.cheered ? '' : 'background:var(--limebg);color:var(--lime);border:1px solid var(--limeline)') + '">' + IF(HEART) + 'Cheer</button>' : '') + '</div></div>').join('') : '<div class="card muted">Nothing yet. Finish a workout to be the first post!</div>';
  if (fr.friends.length) h += '<div class="eyebrow" style="margin:18px 0 10px">Your friends</div><div class="card tight">' + fr.friends.map((x) => '<div class="row gap12" style="padding:6px 0">' + avatar(x.username, x.role, x.id) + '<div class="grow"><button class="namebtn" data-a="friend-profile" data-id="' + x.id + '">' + esc(x.username) + '</button></div>' + ext('nudge', x) + '<button class="btn alt sm" data-a="friend-remove" data-id="' + x.id + '">Remove</button></div>').join('') + '</div>';
  h += '<p class="small muted" style="font-size:12px;line-height:1.5;margin-top:12px">Friends see your workouts and streaks. Your weight, food and body stats stay private.</p>';
  setApp(h);
}

// ---------- History ----------
async function viewHistory() {
  const d = await GET('/api/history?month=' + S.histMonth);
  const [Y, M] = S.histMonth.split('-').map(Number), td = todayStr();
  const first = new Date(Y, M - 1, 1), days = new Date(Y, M, 0).getDate(), lead = first.getDay();
  let cal = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x) => '<span>' + x + '</span>').join('');
  for (let i = 0; i < lead; i++) cal += '<b class="none"></b>';
  for (let n = 1; n <= days; n++) { const ds = Y + '-' + pad(M) + '-' + pad(n); cal += '<button class="' + (d.days.indexOf(ds) >= 0 ? 'on ' : '') + (ds === td ? 'today' : '') + '" data-a="day-pop" data-d="' + ds + '"' + (ds > td ? ' disabled' : '') + '>' + n + '</button>'; }
  const monthName = first.toLocaleDateString(undefined, { month: 'long' });
  S.hubSec = null;
  let h = hubHead('calendar', d.month_sessions + ' workout' + (d.month_sessions === 1 ? '' : 's') + ' in ' + monthName) + '<div class="row between" style="margin-bottom:10px"><button class="sq" data-a="hist-month" data-d="-1" aria-label="Previous month">' + I('back') + '</button><b>' + monthName + ' ' + Y + '</b><button class="sq" data-a="hist-month" data-d="1" aria-label="Next month">' + I('next') + '</button></div>';
  h += '<div class="card"><div class="cal">' + cal + '</div><div class="legend"><span><i></i>Worked out</span><span><i class="t"></i>Today</span></div><p class="small muted" style="margin-top:10px">Tap any day to see what you did.</p></div>';
  h += '<div class="eyebrow" style="margin:18px 0 10px">Recent sessions</div>';
  h += d.recent.length ? d.recent.map((s) => {
    const live = !s.ended_at, full = s.total && s.done >= s.total;
    const when = s.date === td ? 'Today' : fmtDate(s.date);
    const time = live ? new Date(s.started_at * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : r0((s.duration_sec || 0) / 60) + ' min';
    return '<div class="card tight" style="' + (live ? 'border-color:var(--cyan)' : '') + '"><div class="row between"><div><b>' + when + ' · ' + time + '</b><div class="small muted" style="margin-top:2px">' + (live ? 'Your routine · ' + s.done + ' of ' + s.total + ' done' : s.done + ' of ' + s.total + ' exercises · ' + s.sets + ' sets') + '</div></div><span class="badge ' + (live ? 'cyan' : full ? 'lime' : 'amber') + '">' + (live ? 'Live' : full ? 'Complete' : 'Partial') + '</span></div>' + (live ? '' : '<div class="row gap8" style="margin-top:10px"><button class="btn alt sm" style="flex:1" data-a="day-pop" data-d="' + s.date + '">Edit</button><button class="btn alt sm" style="flex:1" data-a="repeat-workout" data-id="' + s.id + '">Repeat</button><button class="sq" style="width:40px;height:40px" data-a="hist-del" data-id="' + s.id + '" aria-label="Delete this workout">\u00d7</button></div>') + '</div>';
  }).join('') : '<div class="card muted">Finish your first workout and it will show up here.</div>';
  setApp(h);
}

// ---------- Settings, admin, guide, routine ----------
async function pageSettings() {
  const prof = await GET('/api/profile'); S.profile = prof.profile; const p = prof.profile;
  await refreshPushState();
  setPage('<div class="head back">' + backBtn() + '<h1 class="title" style="font-size:24px">Settings</h1></div>' +
    '<div class="card"><div class="row gap12">' + avatar(S.me.name, S.me.role, S.me.id) + '<div class="grow"><b>' + esc(S.me.name) + '</b><div class="small muted">Login: ' + esc(S.me.username) + '</div></div>' + (S.me.role === 'admin' ? '<span class="badge amber">Admin</span>' : '') + '</div><div class="hr"></div>' +
    '<div class="field" style="margin-bottom:10px"><label>Display name</label><input id="dn" maxlength="30" placeholder="' + esc(S.me.username) + '" value="' + esc(S.me.display_name || '') + '" autocomplete="off"></div>' +
    '<div class="row between gap12"><div class="small muted" style="font-size:12px;line-height:1.4">This is the name your friends see. You still sign in as <b class="soft">' + esc(S.me.username) + '</b>.</div><button class="btn sm" data-a="save-name">Save</button></div></div>' +
    '<div class="card"><div class="eyebrow" style="font-size:10px;margin-bottom:12px">Rest alerts</div>' +
    '<div class="row between" style="gap:14px;margin-bottom:14px"><div><b>Alert when rest ends</b><div class="small muted" style="font-size:12px;margin-top:2px">Works with the screen locked. Mirrors to your Apple Watch.</div></div><label class="sw"><input type="checkbox" data-c="alert"' + (S.pushOn ? ' checked' : '') + '><i></i></label></div>' +
    '<div class="row between" style="gap:14px;margin-bottom:12px"><div><b>Nudge again after 30 sec</b><div class="small muted" style="font-size:12px;margin-top:2px">Repeats until you open the app</div></div><label class="sw"><input type="checkbox" data-c="nudge"' + (p.nudge ? ' checked' : '') + '><i></i></label></div>' +
    '<div class="row between" style="gap:14px;margin-bottom:12px"><div><b>Start next rest automatically</b><div class="small muted" style="font-size:12px;margin-top:2px">Rest begins when you tap a set</div></div><label class="sw"><input type="checkbox" data-c="auto"' + (p.auto_rest ? ' checked' : '') + '><i></i></label></div>' +
    '<div class="small cyan" id="push-note" style="font-weight:600">' + (S.pushOn ? '✓ Notifications allowed on this device' : 'Turn this on to get a buzz when your rest is over.' + (isIOS() && !isStandalone() ? ' On iPhone, add GymPulse to your Home Screen first.' : '')) + '</div>' +
    '<div class="row gap8" style="margin-top:12px"><button class="btn alt sm" data-a="test-push">Send a test alert</button></div></div>' +
    '<div class="card"><div class="row between" style="gap:14px"><div><b>Show a note when rest starts</b><div class="small muted" style="font-size:12px;margin-top:2px;line-height:1.4">A lock screen note like &quot;Back at 1:32 PM&quot; that also shows on your Apple Watch. It does not count down live, and it clears when the rest ends. Needs alerts turned on above.</div></div><label class="sw"><input type="checkbox" data-c="restnote"' + (p.rest_note ? ' checked' : '') + '><i></i></label></div></div>' +
    ext('settingsExtras', p) +
    '<div class="card"><div class="row between" style="gap:14px"><div><b>Sunday recap</b><div class="small muted" style="font-size:12px;margin-top:2px;line-height:1.4">A note on Sunday evening with your workouts, food, water and weight for the week</div></div><label class="sw"><input type="checkbox" id="recap-sw"' + (p.recap === 0 ? '' : ' checked') + '><i></i></label></div></div>' +
    '<div class="card tight"><div class="row between gap12"><div><b>Download my data</b><div class="small muted" style="font-size:12px;margin-top:2px">Workouts, food, weight, measurements and water as spreadsheets (.zip)</div></div><a class="btn alt sm" href="/api/export" download>Download</a></div></div>' +
    '<div class="card"><div class="row between"><div><b>Units</b><div class="small muted" style="font-size:12px">Pounds and feet / inches</div></div><span class="badge lime">lb</span></div></div>' +
    '<div id="x-set"></div><div class="card tight" data-a="routine" style="cursor:pointer"><div class="row between"><div><b>My workouts</b><div class="small muted" style="font-size:12px">Create workouts, add custom exercises and timers</div></div><span class="muted">' + I('next') + '</span></div></div>' +
    (S.me.role === 'admin' ? '<div class="card tight" data-a="food-sources" style="cursor:pointer"><div class="row between"><div><b>Food search sources</b><div class="small muted" style="font-size:12px">Admin only · USDA and fatsecret keys for everyone\'s food search</div></div><span class="muted">' + I('next') + '</span></div></div>' : '') +
    (S.me.role === 'admin' ? '<div class="card warn tight" data-a="admin" style="cursor:pointer"><div class="row between"><div><b>Manage users</b><div class="small muted" style="font-size:12px">Admin only · add users, reset passwords, backups</div></div><span class="amber">' + I('next') + '</span></div></div>' : '') +
    '<div class="card tight" data-a="reset-sheet" style="cursor:pointer"><div class="row between"><div><b>Start fresh</b><div class="small muted" style="font-size:12px">Clear test workouts, badges, food or weigh-ins</div></div><span class="muted">' + I('next') + '</span></div></div>' +
    '<div class="row gap8"><button class="btn alt" style="flex:1" data-a="pw-sheet">Change password</button><button class="btn alt" style="flex:1;color:var(--rose)" data-a="logout">Sign out</button></div>' +
    '<p class="small muted" style="text-align:center;margin-top:16px;font-size:12px">' + brand() + ' is for general fitness and is not medical advice. Check with your doctor before starting a new exercise or eating plan.</p>');
  ext('afterPage', 'settings');
}
function pageGuide() {
  const C = (t, body) => '<div class="card"><h3 style="font-size:16px;margin-bottom:10px">' + t + '</h3>' + body + '</div>';
  const w = (a, b) => '<p style="margin-bottom:10px;line-height:1.5"><b class="lime">' + a + '</b> ' + b + '</p>';
  setPage('<div class="head back">' + backBtn() + '<div><h1 class="title" style="font-size:24px">Gym guide</h1><p class="sub">New to the gym? You\'re in the right place.</p></div></div>' +
    '<div class="two" style="margin-bottom:12px"><button class="btn alt" data-a="lib">' + I('play') + ' How-to library</button><button class="btn alt" data-a="plates">Plate calculator</button></div>' +
    C('The words you\'ll see', w('Rep', 'is one lift or push, like pressing the weight once.') + w('Set', 'is a group of reps. "3 sets of 10" means do 10 reps, rest, and repeat 3 times.') + w('Rest', 'is your break between sets. GymPulse counts it down for you.') + w('Machine', 'equipment is adjustable. Staff will happily show you the seat and weight settings.')) +
    C('How hard should it feel?', '<p style="line-height:1.5">For walking or cardio, you should be able to talk but not sing. For lifting, pick a weight where the last 2 reps feel tough but never painful.</p>') +
    C('Your first weeks', '<p style="line-height:1.5">Aim for 2-3 workouts a week and go light. Adults are encouraged to work up to 150 minutes of moderate activity a week, and it\'s fine to build up slowly.</p>') +
    '<div class="card warn"><p style="line-height:1.5;font-size:14px"><b class="amber">Stay safe.</b> Stop if you feel sharp pain, dizziness or chest pain. If you have health concerns, check with your doctor before starting a new exercise program.</p></div>' +
    '<div id="x-set"></div><button class="btn block" data-a="close-page" style="min-height:56px">Got it, let\'s go</button>');
  ext('afterPage', 'guide');
}
async function pageRoutine() {
  const d = await GET('/api/routine'); S.routine = d.routine; S.plans = d.plans;
  if (S.plans.indexOf(S.plan) < 0) setPlan(S.plans[0]);
  const rt = S.routine.filter((r) => r.plan === S.plan);
  setPage('<div class="head back">' + backBtn() + '<div><h1 class="title" style="font-size:24px">My workouts</h1><p class="sub">Build as many as you like and pick one on the Today screen</p></div></div>' + planChips() +
    '<div class="card">' + (rt.length ? rt.map((r, i) => '<div class="entry" style="gap:10px;' + (i === 0 ? 'border-top:0;padding-top:0' : '') + '">' + thumbFor(r.name) + '<div class="grow" style="min-width:0"><b>' + esc(r.name) + '</b><div class="small muted">' + exSub(r) + (r.category ? ' · ' + esc(r.category) : '') + '</div><div class="row gap12"><button class="howlink" data-a="swap" data-m="plan" data-id="' + r.id + '" style="min-height:32px">Swap</button>' + (r.kind === 'sets' && (r.superset || (rt[i + 1] && rt[i + 1].kind === 'sets')) && !(r.superset && r.superset !== r.id) ? '<button class="howlink adv" data-a="rt-ss" data-id="' + r.id + '" style="min-height:32px">' + (r.superset ? 'Unpair' : 'Superset') + '</button>' : '') + '</div>' + (r.superset ? '<div class="small ssl">' + I('link') + ' Superset ' + (r.superset === r.id ? '(with next)' : '(with above)') + '</div>' : '') + '</div>' +
      '<button class="sq" style="width:38px;height:38px" data-a="rt-move" data-id="' + r.id + '" data-dir="up"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move up">↑</button><button class="sq" style="width:38px;height:38px" data-a="rt-move" data-id="' + r.id + '" data-dir="down"' + (i === rt.length - 1 ? ' disabled' : '') + ' aria-label="Move down">↓</button>' + exPencil('plan', r.id).replace('width:40px;height:40px', 'width:38px;height:38px') + '</div>').join('') : '<p class="muted">No exercises yet.</p>') + '</div>' +
    addButtons('plan') + '<div class="spacer"></div>' +
    (rt.length && !S.session ? '<button class="btn block" data-a="start-workout" style="min-height:52px;margin-bottom:12px">Start this workout</button>' : '') +
    '<div class="card tight"><div class="eyebrow" style="font-size:10px;margin-bottom:10px">This workout: ' + esc(S.plan) + '</div><div class="row gap8 wrap"><button class="btn alt sm" data-a="plan-rename">Rename</button><button class="btn alt sm" data-a="plan-copy">Copy</button><button class="btn alt sm adv" data-a="plan-folder">Folder</button><button class="btn danger sm" data-a="plan-delete">Delete</button></div></div>' +
    (S.plan === 'Beginner routine' ? '<button class="btn alt block" data-a="rt-template">Reset Beginner routine to the original</button>' : ''));
}
async function pageAdmin() {
  const us = (await GET('/api/admin/users')).users;
  setPage('<div class="head"><div class="row gap12">' + backBtn() + '<h1 class="title" style="font-size:24px">Users</h1></div><span class="badge amber">Admin</span></div>' +
    us.map((u) => '<div class="card tight"><div class="row gap12">' + avatar(u.display_name || u.username, u.role, u.id) + '<div class="grow"><b>' + esc(u.display_name || u.username) + '</b>' + (u.id === S.me.id ? ' <span class="muted small">(you)</span>' : '') + (u.disabled ? ' <span class="badge rose">Off</span>' : '') + '<div class="small muted" style="font-size:12px">' + (u.display_name ? 'Login: ' + esc(u.username) + ' · ' : '') + (u.last_workout ? 'Last workout ' + (u.last_workout === todayStr() ? 'today' : fmtDate(u.last_workout)) : 'No workouts yet') + '</div></div><span class="badge ' + (u.role === 'admin' ? 'amber' : '') + '">' + (u.role === 'admin' ? 'Admin' : 'Standard') + '</span><button class="sq" data-a="adm-menu" data-id="' + u.id + '" data-name="' + esc(u.display_name || u.username) + '" data-role="' + u.role + '" data-off="' + u.disabled + '" aria-label="Options">' + I('dots') + '</button></div></div>').join('') +
    '<div class="card"><div class="eyebrow" style="font-size:10px;margin-bottom:12px">Add a user</div><div class="two"><div class="field"><label>Username</label><input id="nu-name" autocapitalize="none" placeholder="e.g. taylor"></div><div class="field"><label>Temp password</label><input id="nu-pw" placeholder="they change it"></div></div>' +
    '<div class="row gap8"><div class="seg" style="flex:1" id="nu-role"><button class="on" data-a="nu-role" data-r="user">Standard</button><button data-a="nu-role" data-r="admin">Admin</button></div><button class="btn" style="flex:1" data-a="adm-add">Create user</button></div></div>' +
    '<div class="card good"><p style="font-size:13px;line-height:1.6"><b class="lime">Standard</b> users see only their own workouts, stats and food.<br><b class="amber">Admins</b> can also add, disable and reset users, and download backups. Admins can\'t read other people\'s weight or food.</p></div>' +
    '<div id="x-set"></div><div class="card tight"><div class="row between"><div><b>Database backup</b><div class="small muted" style="font-size:12px">Nightly copies are kept in your appdata folder</div></div><a class="btn outline sm" href="/api/admin/backup" style="text-decoration:none">Download</a></div></div>');
  ext('afterPage', 'admin');
}
function pageFoodSources() {
  setPage('<div class="head back">' + backBtn() + '<div><h1 class="title" style="font-size:24px">Food search</h1><p class="sub">Where food search looks things up</p></div></div><div id="food-src"></div>');
  foodSourcesCard();
}
async function foodSourcesCard() {
  let s; try { s = await GET('/api/admin/food-sources'); } catch (e) { return; }
  const box = $('#food-src'); if (!box) return;
  const ok = (on) => '<span class="badge ' + (on ? 'cyan' : '') + '">' + (on ? 'On' : 'Off') + '</span>';
  box.innerHTML = '<div class="card"><div class="eyebrow" style="font-size:10px;margin-bottom:10px">Food search sources</div>' +
    '<p class="small muted" style="line-height:1.55;margin-bottom:12px">Everyone\'s food search uses these. Built-in everyday foods: <b>' + nfmt(s.builtin) + '</b>. Open Food Facts (packaged groceries) is always on.</p>' +
    '<div class="row between" style="margin-bottom:6px"><b>USDA grocery foods</b>' + ok(true) + '</div>' +
    '<p class="small muted" style="font-size:12px;line-height:1.5;margin-bottom:8px">' + (s.usda_key ? 'Using your key (1,000 searches an hour).' : 'Using the shared demo key, which only allows a few searches an hour. Get a free key in a minute at <a href="https://fdc.nal.usda.gov/api-key-signup" target="_blank" rel="noopener">fdc.nal.usda.gov/api-key-signup</a>.') + '</p>' +
    '<div class="field"><input id="fs-usda" autocapitalize="none" autocomplete="off" placeholder="' + (s.usda_key ? 'Key saved. Paste a new one to replace it' : 'Paste your USDA key') + '"></div>' +
    '<div class="row between" style="margin:14px 0 6px"><b>Restaurants (fatsecret)</b>' + ok(s.fatsecret) + '</div>' +
    '<p class="small muted" style="font-size:12px;line-height:1.5;margin-bottom:8px">Adds chain restaurants and more brands. Free developer account at <a href="https://platform.fatsecret.com/platform-api" target="_blank" rel="noopener">platform.fatsecret.com</a>, then copy the Client ID and Client Secret here.</p>' +
    '<div class="two"><div class="field"><input id="fs-id" autocapitalize="none" autocomplete="off" placeholder="Client ID"></div><div class="field"><input id="fs-sec" autocapitalize="none" autocomplete="off" type="password" placeholder="Client Secret"></div></div>' +
    '<div class="row gap8"><button class="btn" style="flex:1" data-a="fsrc-save">Save keys</button><button class="btn alt" style="flex:1" data-a="fsrc-test">Test search</button></div><div id="fsrc-out" class="small muted" style="margin-top:10px;line-height:1.6"></div></div>';
}
function pwSheet() {
  sheet('<h2 class="title" style="font-size:22px">Change password</h2><div class="spacer"></div><div class="field"><input id="pw-old" type="password" placeholder="Current password" autocomplete="current-password"></div><div class="field"><input id="pw-new" type="password" placeholder="New password (8+ characters)" autocomplete="new-password"></div><button class="btn block" data-a="change-pw">Change password</button>');
}

// ---------- push ----------
function b64ToBytes(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const r = atob(s), a = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
async function refreshPushState() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') { S.pushOn = false; return; }
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    S.pushOn = !!sub && Notification.permission === 'granted';
  } catch (e) { S.pushOn = false; }
}
async function enablePush() {
  const note = $('#push-note');
  const say = (t) => { if (note) note.textContent = t; };
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) { say(isIOS() ? 'Add GymPulse to your Home Screen first (Share → Add to Home Screen), open it from there, then try again. Needs iOS 16.4 or newer.' : 'This browser does not support alerts.'); return false; }
  try {
    const key = (await GET('/api/push/key')).key;
    if (!key) { say('Alerts are not available on this server.'); return false; }
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { say('Alerts were not allowed. You can change this in Settings → Notifications → GymPulse.'); return false; }
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    await POST('/api/push/subscribe', { subscription: sub.toJSON() });
    S.pushOn = true; say('✓ Notifications allowed on this device. Tap "Send a test alert", then lock your phone.');
    return true;
  } catch (e) { say('Could not turn on alerts: ' + (e.message || e)); return false; }
}
async function disablePush() {
  try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); await POST('/api/push/unsubscribe'); } catch (e) {}
  S.pushOn = false; const n = $('#push-note'); if (n) n.textContent = 'Alerts are off.';
}

// ---------- events ----------
let nuRole = 'user';
// Every set of a finished exercise as a tappable chip: logged numbers, or "add numbers" for sets done without them.
function setChips(x, e, ds) {
  const n = Math.max(e.sets_done || 0, ...e.sets.map((y) => y.set_no), 0); if (!n) return '';
  let h = '';
  for (let k = 1; k <= n; k++) {
    const y = e.sets.find((z) => z.set_no === k);
    h += '<button class="setchip' + (y ? '' : ' empty') + '" data-a="pset-edit" data-sid="' + x.id + '" data-seid="' + e.id + '" data-n="' + k + '" data-w="' + (y && y.weight_lb ? y.weight_lb : '') + '" data-r="' + (y && y.reps ? y.reps : '') + '" data-d="' + ds + '" data-name="' + esc(e.name) + '">' +
      (y ? (y.weight_lb ? lbs(y.weight_lb) + ' × ' : '') + y.reps + (y.is_pr ? ' ★' : '') : 'Set ' + k + ': add') + '</button>';
  }
  if (n < 30) h += '<button class="setchip empty" data-a="pset-edit" data-sid="' + x.id + '" data-seid="' + e.id + '" data-n="' + (n + 1) + '" data-w="" data-r="" data-d="' + ds + '" data-name="' + esc(e.name) + '">+ Set</button>';
  return '<span class="setchips">' + h + '</span>';
}
const actions = {
  reload() { location.reload(); },
  forgot() { toast('Ask your admin to reset your password.'); },
  async setup() { try { await POST('/api/setup', { username: val('u'), password: val('p') }); boot(); } catch (e) { $('#e').textContent = e.userMessage || 'Could not create the account.'; } },
  async login() { try { await POST('/api/login', { username: val('u'), password: val('p'), remember: $('#keep') ? $('#keep').checked : true }); boot(); } catch (e) { $('#e').textContent = e.userMessage || 'Could not sign in.'; } },
  tab(el) { go(el.dataset.t); },
  theme() { try { localStorage.removeItem('gp_auto'); } catch (e) {} applyTheme(curTheme() === 'light' ? 'dark' : 'light'); },
  'plan-open'() { openPage(pageRoutine, 'today'); },
  'plan-edit'(el) { setPlan(el.dataset.p); openPage(pageRoutine, 'train'); },
  'plan-start'(el) { setPlan(el.dataset.p); actions['start-workout'](); },
  'train-level'(el) { S.tr.level = +el.dataset.v; rerenderTrain(); },
  'train-len'(el) { S.tr.minutes = +el.dataset.v; rerenderTrain(); },
  async 'train-build'() {
    try { const r = await POST('/api/programs/build', { level: S.tr.level, minutes: S.tr.minutes }); setPlan(r.plan); toast('Workout ready: ' + r.plan); goWork(); } catch (e) { fail(e); }
  },
  async 'train-go'() {
    if (S.session) return goWork();
    try { const r = await POST('/api/programs/build', { level: S.tr.level, minutes: S.tr.minutes }); setPlan(r.plan); const rt = await GET('/api/routine'); S.routine = rt.routine; S.plans = rt.plans; actions['start-workout'](); } catch (e) { fail(e); }
  },
  async 'water-quick'(el) {
    if (el) el.classList.add('pop');
    try { const w = await POST('/api/water', { date: todayStr(), add_oz: 8 }); toast('💧 Added 8 oz of water · ' + r0(w.oz) + ' of ' + w.goal_oz + ' oz today'); refreshView(); } catch (e) { fail(e); }
  },
  'close-page'() { closePage(); go(S.tab); },
  hub(el) {
    const sct = el.dataset.s;
    if (sct === 'overview' || sct === 'calendar') { S.hubSec = null; closePage(); return go(sct === 'overview' ? 'progress' : 'history'); }
    S.hubSec = sct; closePage(); highlight('me');
    const a = { photos: 'photos', body: 'measure', records: 'exercises' }[sct];
    if (actions[a]) actions[a]();
  },
  'pset-edit'(el) {
    const d = el.dataset;
    sheet('<div class="eyebrow" style="font-size:11px">' + esc(d.name) + '</div><h2 class="title" style="font-size:24px;margin:4px 0 14px">' + (d.w || d.r ? 'Edit' : 'Add numbers for') + ' set ' + d.n + '</h2>' +
      '<div class="two"><div class="field"><label>Weight (lb)</label><input id="pe-w" class="inputmono" type="number" inputmode="decimal" value="' + esc(d.w) + '"></div><div class="field"><label>Reps</label><input id="pe-r" class="inputmono" type="number" inputmode="numeric" value="' + esc(d.r) + '"></div></div>' +
      '<button class="btn block" data-a="pset-save" data-sid="' + d.sid + '" data-seid="' + d.seid + '" data-n="' + d.n + '" data-d="' + d.d + '">Save</button>' +
      '<button class="btn danger block" style="margin-top:10px" data-a="pset-del" data-sid="' + d.sid + '" data-seid="' + d.seid + '" data-n="' + d.n + '" data-d="' + d.d + '">Delete this set</button>');
  },
  async 'pset-save'(el) {
    const d = el.dataset;
    try { await PUT('/api/session/' + d.sid + '/exercise/' + d.seid + '/set/' + d.n, { weight_lb: parseFloat(val('pe-w')) || 0, reps: parseInt(val('pe-r'), 10) || 0 }); toast('Fixed.'); actions['day-pop']({ dataset: { d: d.d } }); } catch (e) { fail(e); }
  },
  async 'pset-del'(el) {
    const d = el.dataset; if (!confirm('Delete this set?')) return;
    try { await DEL('/api/session/' + d.sid + '/exercise/' + d.seid + '/set/' + d.n); toast('Set deleted.'); actions['day-pop']({ dataset: { d: d.d } }); } catch (e) { fail(e); }
  },
  async 'day-pop'(el) {
    const ds = el.dataset.d; let d;
    try { d = await GET('/api/day?date=' + ds); } catch (e) { return fail(e); }
    const nice = new Date(ds + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    let h = '<h2 class="title" style="font-size:22px">' + esc(nice) + '</h2><div style="height:10px"></div>';
    if (d.sessions.length) h += d.sessions.map((x) => '<div class="card tight"><div class="row between"><b>' + esc(x.plan || 'Workout') + '</b><span class="small muted">' + x.minutes + ' min</span></div>' +
      x.exercises.map((e) => '<div class="small" style="margin-top:8px;line-height:1.45"><b class="soft">' + esc(e.name) + '</b><br><span class="muted">' +
        (e.kind === 'sets' ? (setChips(x, e, ds) || 'No sets done') : (e.note ? esc(e.note) : Math.round(e.seconds / 60) + ' min')) + '</span></div>').join('') + '</div>').join('') +
      (d.sessions.some((x) => x.exercises.some((e) => e.kind === 'sets' && e.sets_done)) ? '<p class="small muted" style="margin:-4px 2px 10px">Wrong weight or reps? Tap any set to change it.</p>' : '');
    else h += '<div class="card tight muted">No workout this day.</div>';
    const meals = Object.keys(d.meals || {});
    h += '<div class="card tight"><div class="row between"><b>Food</b><span class="small muted">' + r0(d.totals.calories) + ' of ' + r0(d.calorie_goal) + ' cal</span></div>' +
      (meals.length ? meals.map((m) => '<div class="small" style="margin-top:6px"><b class="soft">' + esc(m[0].toUpperCase() + m.slice(1)) + '</b> <span class="muted">' + r0(d.meals[m].calories) + ' cal · ' + esc(d.meals[m].items.slice(0, 4).join(', ')) + (d.meals[m].items.length > 4 ? '…' : '') + '</span></div>').join('') : '<div class="small muted" style="margin-top:6px">Nothing logged.</div>') + '</div>';
    const bits = ['Water ' + (d.water_oz || 0) + ' of ' + d.water_goal_oz + ' oz'];
    if (d.weight_lb) bits.push('Weighed ' + lbs(d.weight_lb) + ' lb');
    if (d.steps) bits.push(d.steps.toLocaleString() + ' steps');
    if (d.photos) bits.push(d.photos + ' progress photo' + (d.photos === 1 ? '' : 's'));
    h += '<div class="card tight small">' + bits.join(' · ') + '</div>';
    sheet(h + '<button class="btn alt block" data-a="day-open" data-d="' + ds + '">Open the full day</button>');
  },
  'start-workout'() {
    const list = S.routine.filter((r) => r.plan === S.plan); if (!list.length) return;
    const d = { uid: S.me.id, cid: 'w' + uid8(), plan: S.plan, date: todayStr(), started_at: Math.floor(Date.now() / 1000), nextId: 1, exercises: [] };
    list.forEach((r) => { const id = d.nextId++; d.exercises.push({ id, cid: 'e' + id, routine_id: r.id, name: r.name, kind: r.kind, sets_total: r.sets_total, sets_done: 0, completed: 0, category: r.category, note: r.note, reps: r.reps, seconds: r.seconds, ss: r.superset || 0, logs: [], last: null, best: 0 }); });
    S.doc = d; bindDoc(); saveDoc(); S.focus = null; goWork(); fetchLast();
  },
  async 'repeat-workout'(el) {
    if (S.doc && !S.doc.ended_at) return toast('Finish or discard the workout you\'re doing first.');
    let r; try { r = await GET('/api/session/' + el.dataset.id + '/repeat'); } catch (e) { return fail(e); }
    if (!r.exercises.length) return toast('That workout had no exercises.');
    const d = { uid: S.me.id, cid: 'w' + uid8(), plan: r.plan, date: todayStr(), started_at: Math.floor(Date.now() / 1000), nextId: 1, exercises: [] };
    r.exercises.forEach((x) => { const id = d.nextId++; d.exercises.push({ id, cid: 'e' + id, routine_id: null, name: x.name, kind: x.kind, sets_total: x.sets_total, sets_done: 0, completed: 0, category: x.category, note: x.note, reps: x.reps, seconds: x.seconds, ss: 0, logs: [], last: null, best: 0 }); });
    S.doc = d; bindDoc(); saveDoc(); S.focus = null; closePage(); toast('Started ' + r.plan + ' again. Last time\'s weights are shown on each exercise.'); goWork(); fetchLast();
  },
  'folder-toggle'(el) { let c = {}; try { c = JSON.parse(localStorage.getItem('gp_folders_closed') || '{}'); } catch (e) {} if (c[el.dataset.f]) delete c[el.dataset.f]; else c[el.dataset.f] = 1; try { localStorage.setItem('gp_folders_closed', JSON.stringify(c)); } catch (e) {} refreshView(); },
  async 'plan-folder'() {
    if (!S.folders) { try { S.folders = (await GET('/api/plan-folders', { quiet: true })).folders || {}; } catch (e) { S.folders = {}; } }
    const cur = (S.folders || {})[S.plan] || '', all = [];
    Object.keys(S.folders || {}).forEach((k) => { const f = S.folders[k]; if (all.indexOf(f) < 0) all.push(f); });
    sheet('<h2 class="title" style="font-size:22px">Folder</h2><p class="sub" style="margin-bottom:14px">Group "' + esc(S.plan) + '" with similar workouts, like Push / Pull / Legs.</p>' +
      (all.length ? '<div class="chips" style="flex-wrap:wrap;overflow:visible;margin-bottom:12px">' + all.map((f) => '<button data-a="folder-pick" data-f="' + esc(f) + '" class="' + (f === cur ? 'on' : '') + '">' + esc(f) + '</button>').join('') + '</div>' : '') +
      '<div class="field"><label>' + (all.length ? 'Or a new folder' : 'Folder name') + '</label><input id="fo-name" maxlength="30" placeholder="e.g. Push Pull Legs"></div>' +
      '<button class="btn block" data-a="folder-pick">Save</button>' + (cur ? '<button class="btn alt block" style="margin-top:10px" data-a="folder-pick" data-f="">Take it out of "' + esc(cur) + '"</button>' : ''));
  },
  async 'folder-pick'(el) {
    const f = el.dataset.f !== undefined ? el.dataset.f : val('fo-name').trim();
    if (el.dataset.f === undefined && !f) return toast('Type a folder name or pick one.');
    try { S.folders = (await PUT('/api/plan-folders', { plan: S.plan, folder: f })).folders; closeSheet(); toast(f ? 'Moved to ' + f + '.' : 'Taken out of the folder.'); } catch (e) { fail(e); }
  },
  'start-empty'() {
    if (S.doc && !S.doc.ended_at) return goWork();
    S.doc = { uid: S.me.id, cid: 'w' + uid8(), plan: 'Quick workout', date: todayStr(), started_at: Math.floor(Date.now() / 1000), nextId: 1, exercises: [] };
    bindDoc(); saveDoc(); S.focus = null; goWork();
  },
  focus(el) { S.focus = +el.dataset.id; goWork(); },
  'toggle-ex'(el) {
    const e = docEx(el.dataset.id); if (!e) return;
    if (e.kind === 'timed' && !e.completed && ext('cardioAsk', e) === true) return;     // Max asks how far, how long, what level
    if (e.kind === 'sets') { e.sets_done = e.completed ? 0 : e.sets_total; e.completed = e.sets_done >= e.sets_total ? 1 : 0; } else e.completed = e.completed ? 0 : 1;
    saveDoc(); S.focus = null; goWork();
  },
  set(el) { setSheet(el); },
  'set-step'(el) {
    const i = $('#' + el.dataset.f); if (!i) return;
    const v = Math.max(0, (parseFloat(i.value) || 0) + (+el.dataset.d));
    i.value = el.dataset.f === 'lr' ? Math.round(v) : Math.round(v * 2) / 2;
    paintPlateLine();
  },
  'set-undo'(el) {
    const e = docEx(el.dataset.id); if (!e) return;
    const n = +el.dataset.n;
    e.sets_done = n - 1; e.logs = (e.logs || []).filter((l) => l.set_no < n); e.completed = 0;
    saveDoc(); closeSheet(); goWork();
  },
  'set-save'(el) {
    const e = docEx(el.dataset.id); if (!e) return;
    const n = +el.dataset.n, done = e.sets_done, w = parseFloat(val('lw')) || 0, r = parseInt(val('lr'), 10) || 0;
    e.logs = (e.logs || []).filter((l) => l.set_no !== n);
    if (w > 0 || r > 0) {
      const lg = { set_no: n, weight_lb: Math.round(w * 10) / 10, reps: r, kind: S.setKind || '', rpe: parseFloat(val('lrpe')) || 0 };
      if (lg.kind !== 'w' && e.best > 0 && e1rm(w, r) > e.best + 0.05) { lg.pr = true; toast('New personal best! ' + (w ? lbs(w) + ' lb × ' : '') + r + ' 🎉'); }
      e.logs.push(lg);
    }
    S.setKind = '';
    closeSheet();
    if (n <= done) { saveDoc(); return goWork(); }     // just fixing an earlier set
    const sets = n;
    e.sets_done = sets; e.completed = sets >= e.sets_total ? 1 : 0;
    saveDoc();
    // Superset: go straight to the partner exercise; rest only after both are done for this round.
    const pt = partnerOf(e);
    if (pt && !pt.completed && pt.sets_done < Math.min(sets, pt.sets_total)) {
      if (timer && !(timer.kind === 'quick')) stopTimer();
      S.focus = pt.id; toast('Superset: now ' + pt.name + ', no rest'); return goWork();
    }
    if (pt && pt.id === S.focusFrom && !e.completed) { S.focus = pt.id; }
    if (S.profile.auto_rest && !e.completed) startTimer(+el.dataset.secs, 'Rest · ' + el.dataset.name, { exId: e.id });
    else if (e.completed) { if (timer) stopTimer(); S.focus = null; toast(el.dataset.name + ' done. Nice!'); }
    goWork();
    if (e.completed) ext('nextUp', e);
  },
  'set-kind'(el) { S.setKind = el.dataset.k; document.querySelectorAll('[data-a=set-kind]').forEach((b) => b.classList.toggle('on', b === el)); const hp = $('#kind-help'); if (hp) hp.textContent = KIND_HELP[el.dataset.k] || ''; },
  'timed-start'(el) { S.focus = +el.dataset.id; startTimer(+el.dataset.secs, el.dataset.name, { exId: +el.dataset.id, kind: 'timed' }); goWork(); },
  'timed-done'(el) { const e = docEx(el.dataset.id); if (e && !e.completed && ext('cardioAsk', e) === true) { stopTimer(); S.focus = null; goWork(); return; } if (e) { e.completed = 1; saveDoc(); } stopTimer(); S.focus = null; goWork(); if (e) ext('nextUp', e); },
  'sess-pause'() { const st = sessState(); if (st.pausedAt) { st.pausedMs = (st.pausedMs || 0) + Date.now() - st.pausedAt; delete st.pausedAt; } else st.pausedAt = Date.now(); sessSave(st); goWork(); },
  'test-sound'() { beep(); toast('That\'s your timer sound.'); },
  async 'finish-workout'() {
    const d = S.doc, id = S.session.id; if (!d) return;
    if (!d.exercises.some((e) => e.sets_done > 0 || e.completed)) {
      if (!confirm('Nothing has been done yet, so there\'s nothing to save. End this workout?')) return;
      await discardDoc(); toast('Workout ended.'); return goWork();
    }
    d.paused_sec = Math.round(sessPausedMs() / 1000); d.ended_at = Math.floor(Date.now() / 1000);
    try { localStorage.removeItem(sessKey(id)); } catch (e) {}
    stopTimer(); S.focus = null; saveDoc(); bindDoc();
    toast('Workout saved. Great job!'); go('progress'); syncNow(); ext('afterFinish', d);
  },
  async 'discard-workout'() {
    if (!confirm('Discard this workout? It will not be saved.')) return;
    await discardDoc(); toast('Workout discarded.'); goWork();
  },
  'timer-reset'() { stopTimer(); },
  'timer-adj'(el) { adjustTimer(+el.dataset.d); },
  'timer-pause'() { pauseResume(); },
  async 'body-save'() {
    const ft = parseFloat(val('b-ft')) || 0, inch = parseFloat(val('b-in')) || 0;
    try {
      await PUT('/api/profile', { age: val('b-age') || null, sex: val('b-sex'), height_in: ft || inch ? ft * 12 + inch : null, goal_weight_lb: val('b-goal') || null, activity: val('b-act'), workouts_per_week: +val('b-wpw'), step_cal: $('#b-stepcal') ? $('#b-stepcal').checked : true });
      const w = parseFloat(val('b-wt')); if (w) await POST('/api/weight', { weight_lb: w, date: todayStr() });
      toast('Saved.'); go('body');
    } catch (e) { fail(e); }
  },
  settings() { openPage(pageSettings, 'body'); },
  'food-sources'() { openPage(pageFoodSources, 'body'); },
  guide() { openPage(async () => pageGuide(), 'today'); },
  routine() { openPage(pageRoutine); },
  admin() { openPage(pageAdmin); },
  'pw-sheet'() { pwSheet(); },
  'reset-sheet'() {
    sheet('<h2 class="title" style="font-size:22px">Start fresh</h2><p class="sub" style="margin-bottom:14px">Pick what to clear. This only affects your account and cannot be undone. Your settings and friends always stay.</p>' +
      '<label class="check" style="margin-bottom:12px"><input type="checkbox" id="rs-w" checked> <span><b>Workout history and badges</b><br><span class="small muted">Past workouts, personal bests, streak, badges and your activity posts</span></span></label>' +
      '<label class="check" style="margin-bottom:12px"><input type="checkbox" id="rs-p"> <span><b>Saved workouts</b><br><span class="small muted">Every workout you built and its exercises. You get one blank workout to start over with.</span></span></label>' +
      '<label class="check" style="margin-bottom:12px"><input type="checkbox" id="rs-f"> <span><b>Food and water</b><br><span class="small muted">Everything in your food diary</span></span></label>' +
      '<label class="check" style="margin-bottom:14px"><input type="checkbox" id="rs-b"> <span><b>Weight and measurements</b><br><span class="small muted">Weigh-ins and body measurements</span></span></label>' +
      '<button class="btn danger block" data-a="reset-go">Clear selected</button>');
  },
  async 'reset-go'() {
    const what = [['rs-w', 'workouts'], ['rs-p', 'plans'], ['rs-f', 'food'], ['rs-b', 'body']].filter((x) => $('#' + x[0]) && $('#' + x[0]).checked).map((x) => x[1]);
    if (!what.length) return toast('Tick at least one thing to clear.');
    if (!confirm('Clear the selected data? This cannot be undone.')) return;
    try {
      await POST('/api/reset', { what });
      if (what.indexOf('workouts') >= 0) { S.doc = null; persistDoc(); bindDoc(); stopTimer(); }
      if (what.indexOf('plans') >= 0) { const rt = await GET('/api/routine'); S.routine = rt.routine; S.plans = rt.plans; setPlan(rt.plans[0]); }
      clearCache(); closeSheet(); toast('All clear. Fresh start!'); goWork();
    } catch (e) { fail(e); }
  },
  async 'save-name'() {
    try {
      const r = await PUT('/api/account', { display_name: val('dn') });
      S.me = r.user; toast(window.GP_NATIVE && GP_NATIVE.mode === 'local' ? 'Saved.' : S.me.display_name ? 'Friends will now see "' + S.me.display_name + '".' : 'Friends will see your username.');
      pageSettings();
    } catch (e) { fail(e); }
  },
  recipes() { openPage(pageRecipes, 'food'); },
  'food-day'(el) { S.foodDate = shiftDate(S.foodDate, +el.dataset.d); refreshView(); },
  'add-food'(el) { const ret = S.pageFn || null, m = el.dataset.meal; openPage(() => pageAddFood(m, { ret }), 'food'); },
  fscope(el) { addCtx.scope = el.dataset.s; document.querySelectorAll('[data-a=fscope]').forEach((b) => b.classList.toggle('on', b === el)); runFoodSearch(); },
  'barcode-toggle'() { const c = $('#barcard'); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); const i = $('#fbar'); if (i) i.focus(); } },
  'pick-food'(el) { pickFood(el); },
  'food-fix'(el) { const f = FOODS[el.dataset.id]; if (f) fixFoodSheet(f); },
  async 'fix-save'(el) {
    try {
      const r = await PUT('/api/foods/' + el.dataset.id, { name: val('cf-name'), serving: val('cf-serv'), calories: val('cf-cal'), protein: val('cf-pro'), carbs: val('cf-carb'), fat: val('cf-fat'), fiber: val('cf-fib'), sugar: val('cf-sug'), sodium: val('cf-sod'), package_servings: val('cf-pkg') || null, verified: !!S.labelRead });
      FOODS[r.food.id] = r.food; toast(S.labelRead ? 'Fixed and verified. Thanks!' : 'Fixed. Thanks!');
      pickFood({ dataset: { id: r.food.id, name: r.food.name, serving: r.food.serving, own: r.food.owner_id && S.me && r.food.owner_id === S.me.id ? 1 : '' } });
    } catch (e) { fail(e); }
  },
  async 'pick-net'(el) {
    if (el.dataset.busy) return; el.dataset.busy = 1; el.style.opacity = .6;
    try {
      const r = await POST('/api/foods/online/save', { key: el.dataset.k });
      FOODS[r.food.id] = r.food;
      pickFood({ dataset: { id: r.food.id, name: r.food.name, serving: r.food.serving } });
    } catch (e) { fail(e); } finally { delete el.dataset.busy; el.style.opacity = ''; }
  },
  async 'confirm-food'(el) {
    const asking = $('#srv-por') && $('#srv-por').value === 'ask';
    if (asking && !(parseFloat(val('srv-pkgn')) > 0)) return toast('Type how many servings are in one package.');
    const s = Math.round((parseFloat(val('srv')) || 0) * portionRatio() * 1000) / 1000; if (!s) return toast('Type how many servings.');
    if (asking) { try { const r = await PUT('/api/foods/' + el.dataset.id + '/package', { servings: parseFloat(val('srv-pkgn')) }); FOODS[r.food.id] = r.food; } catch (e) {} }
    if (addCtx.mode === 'recipe') { closeSheet(); return ext('recipeAddItem', FOODS[el.dataset.id], s); }
    try { await POST('/api/diary', { food_id: +el.dataset.id, meal: addCtx.meal, servings: s, date: S.foodDate }); } catch (e) { return fail(e); }
    closeSheet(); toast('Added to ' + addCtx.meal + '.'); afterFoodAdded();
  },
  async barcode() { const c = val('fbar').replace(/\s/g, ''); try { const r = await GET('/api/foods/barcode/' + c); $('#fres').innerHTML = foodRow(r.food); $('#fres').scrollIntoView({ behavior: 'smooth' }); } catch (e) { fail(e); } },
  'custom-food'() { customFoodSheet(); },
  'close-sheet'() { closeSheet(); },
  async 'tip-del'(el) { if (confirm('Delete this tip?')) { await DEL('/api/recipes/' + el.dataset.rid + '/tips/' + el.dataset.id); pageRecipe(el.dataset.rid); } },
  async 'food-del'(el) { if (confirm('Delete this food? Past diary entries keep their numbers.')) { await DEL('/api/foods/' + el.dataset.id); closeSheet(); toast('Food deleted.'); if (typeof runFoodSearch === 'function') runFoodSearch(); } },
  async 'hist-del'(el) { if (confirm('Delete this workout from your history?')) { await DEL('/api/session/' + el.dataset.id); toast('Workout deleted.'); go('history'); } },
  async 'save-custom'() {
    try {
      const r = await POST('/api/foods', { name: val('cf-name'), serving: val('cf-serv'), calories: val('cf-cal'), protein: val('cf-pro'), carbs: val('cf-carb'), fat: val('cf-fat'), fiber: val('cf-fib'), sugar: val('cf-sug'), sodium: val('cf-sod'), package_servings: val('cf-pkg') || null, verified: !!S.labelRead });
      FOODS[r.food.id] = r.food;
      if (addCtx.mode === 'recipe') { closeSheet(); return ext('recipeAddItem', r.food, 1); }
      await POST('/api/diary', { food_id: r.food.id, meal: addCtx.meal, servings: 1, date: S.foodDate }); closeSheet(); toast('Added to ' + addCtx.meal + '.'); afterFoodAdded();
    } catch (e) { fail(e); }
  },
  rfilter(el) { S.recipeFilter = el.dataset.f; pageRecipes(); },
  'recipe-new'() { recipeForm(); },
  'recipe-open'(el) { openPage(() => pageRecipe(el.dataset.id), 'food'); },
  'recipe-edit'(el) { recipeForm(el.dataset.id); },
  async 'recipe-save'(el) {
    const b = { title: val('r-title'), servings: val('r-serv'), minutes: val('r-min'), ingredients: val('r-ing'), steps: val('r-steps'), calories: val('r-cal'), protein: val('r-pro'), carbs: val('r-carb'), fat: val('r-fat'), shared: $('#r-share').checked };
    try { if (el.dataset.id) await PUT('/api/recipes/' + el.dataset.id, b); else await POST('/api/recipes', b); closeSheet(); toast('Recipe saved.'); if (S.tab === 'friends') go('friends'); else if (S.pageFn) S.pageFn(); else openPage(pageRecipes, 'food'); } catch (e) { fail(e); }
  },
  async 'recipe-del'(el) { if (confirm('Delete this recipe?')) { await DEL('/api/recipes/' + el.dataset.id); openPage(pageRecipes, 'food'); } },
  async 'recipe-heart'(el) { await POST('/api/recipes/' + el.dataset.id + '/cheer'); pageRecipes(); },
  async 'recipe-cheer'(el) { await POST('/api/recipes/' + el.dataset.id + '/cheer'); pageRecipe(el.dataset.id); },
  async 'tip-send'(el) { try { await POST('/api/recipes/' + el.dataset.id + '/tips', { text: val('tip') }); pageRecipe(el.dataset.id); } catch (e) { fail(e); } },
  async 'recipe-log-go'(el) { try { await POST('/api/recipes/' + el.dataset.id + '/log', { meal: el.dataset.meal, servings: 1, date: S.foodDate }); toast('Added to ' + el.dataset.meal + '.'); } catch (e) { fail(e); } },
  async 'friend-add'() { try { await POST('/api/friends/request', { username: val('fr-name') }); toast('Request sent.'); go('friends'); } catch (e) { fail(e); } },
  async 'friend-accept'(el) { await POST('/api/friends/' + el.dataset.id + '/accept'); go('friends'); },
  async 'friend-ignore'(el) { await POST('/api/friends/' + el.dataset.id + '/ignore'); go('friends'); },
  async 'friend-remove'(el) { if (confirm('Remove this friend?')) { await DEL('/api/friends/' + el.dataset.id); go('friends'); } },
  async cheer(el) { try { await POST('/api/feed/' + el.dataset.id + '/cheer'); go('friends'); } catch (e) { fail(e); } },
  'hist-month'(el) { const [Y, M] = S.histMonth.split('-').map(Number); const d = new Date(Y, M - 1 + +el.dataset.d, 1); S.histMonth = d.getFullYear() + '-' + pad(d.getMonth() + 1); go('history'); },
  async 'rt-move'(el) { await POST('/api/routine/' + el.dataset.id + '/move', { direction: el.dataset.dir }); pageRoutine(); },
  async 'rt-template'() { if (confirm('Replace the Beginner routine with the original 8 exercises?')) { await POST('/api/routine/template'); pageRoutine(); } },
  'ex-add'(el) { openExForm(el.dataset.m, null); },
  'ex-edit'(el) { openExForm(el.dataset.m, el.dataset.id); },
  'ex-kind'(el) { readExDraft(); const d = exCtx.d; if (d.kind !== el.dataset.k) { d.kind = el.dataset.k; if (d.kind === 'timed' && d.secs <= 180) d.secs = 600; if (d.kind === 'sets' && d.secs > 300) d.secs = 75; } renderExForm(); },
  'ex-chip'(el) { readExDraft(); exCtx.d.secs = +el.dataset.t; renderExForm(); },
  async 'ex-save'() {
    readExDraft(); const d = exCtx.d, timed = d.kind === 'timed';
    const body = { name: d.name, category: d.category, kind: d.kind, sets_total: timed ? 0 : d.sets, reps: timed ? '' : d.reps, seconds: d.secs, note: d.note };
    try {
      if (exCtx.mode === 'plan') { if (exCtx.id) await PUT('/api/routine/' + exCtx.id, body); else await POST('/api/routine', Object.assign({ plan: S.plan }, body)); }
      else {
        const toPlan = !!($('#ex-save') && $('#ex-save').checked), d = S.doc;
        if (exCtx.id) {
          const e = docEx(exCtx.id); const kindChanged = e.kind !== body.kind;
          Object.assign(e, { name: body.name, category: body.category, kind: body.kind, sets_total: body.sets_total, reps: body.reps, seconds: body.seconds, note: body.note });
          if (kindChanged) { e.sets_done = 0; e.completed = 0; e.logs = []; } else if (e.kind === 'sets') { e.sets_done = Math.min(e.sets_done, e.sets_total); e.completed = e.sets_done >= e.sets_total ? 1 : 0; }
          if (toPlan && e.routine_id) { try { await PUT('/api/routine/' + e.routine_id, body, { quiet: true, noqueue: true }); } catch (x) {} }
        } else {
          const id = d.nextId++, ne = { id, cid: 'e' + id, routine_id: null, name: body.name, kind: body.kind, sets_total: body.sets_total, sets_done: 0, completed: 0, category: body.category || 'Custom', note: body.note, reps: body.reps, seconds: body.seconds, logs: [], last: null, best: 0 };
          if (toPlan) { try { const r = await POST('/api/routine', Object.assign({ plan: S.plan }, body), { quiet: true, noqueue: true }); const nr = (r.routine || []).filter((x) => x.plan === S.plan).pop(); if (nr) ne.routine_id = nr.id; } catch (x) {} }
          d.exercises.push(ne);
        }
        saveDoc();
      }
      closeSheet(); toast(exCtx.id ? 'Saved.' : 'Added.'); refreshAfterEx();
    } catch (e) { fail(e); }
  },
  async 'ex-delete'() {
    if (!confirm(exCtx.mode === 'plan' ? 'Delete this exercise from the workout?' : 'Remove this exercise from today\'s workout?')) return;
    try { if (exCtx.mode === 'plan') await DEL('/api/routine/' + exCtx.id); else { S.doc.exercises = S.doc.exercises.filter((x) => x.id !== exCtx.id); bindDoc(); saveDoc(); } closeSheet(); refreshAfterEx(); } catch (e) { fail(e); }
  },
  async swap(el) { await loadGuide(); swapCtx = { mode: el.dataset.m, id: el.dataset.id, all: false }; swapSheet(); },
  'swap-all'() { swapCtx.all = true; swapSheet(); },
  async 'swap-pick'(el) {
    const c = (await GET('/api/exercise-guide/' + el.dataset.slug)).card, x = swapCtx;
    const timed = c.kind === 'timed', body = { name: c.name, category: c.category, kind: c.kind, sets_total: timed ? 0 : c.sets_total, reps: timed ? '' : c.reps, seconds: c.seconds, note: c.tip };
    try {
      if (x.mode === 'plan') await PUT('/api/routine/' + x.id, body);
      else {
        const e = docEx(x.id); if (!e) return;
        const save = !!($('#swap-save') && $('#swap-save').checked);
        Object.assign(e, { name: body.name, category: body.category, kind: body.kind, sets_total: body.sets_total, reps: body.reps, seconds: body.seconds, note: body.note, sets_done: 0, completed: 0, logs: [], last: null, best: 0 });
        saveDoc(); if (save && e.routine_id) { try { await PUT('/api/routine/' + e.routine_id, body, { quiet: true, noqueue: true }); } catch (err) {} }
        fetchLast();
      }
      closeSheet(); toast('Swapped to ' + c.name + '.');
      if (S.pageFn) S.pageFn(); else goWork();
    } catch (e) { fail(e); }
  },
  'quick-timer'() { quickTimerSheet(); },
  'qt-go'(el) { closeSheet(); startTimer(+el.dataset.s, 'Quick timer', { kind: 'quick' }); refreshAfterEx(); },
  'qt-custom'() { const secs = (parseInt(val('qt-m'), 10) || 0) * 60 + (parseInt(val('qt-s'), 10) || 0); if (secs < 5) return toast('Pick at least 5 seconds.'); closeSheet(); startTimer(secs, 'Quick timer', { kind: 'quick' }); refreshAfterEx(); },
  'plan-pick'(el) { setPlan(el.dataset.p); try { localStorage.setItem('gp_pick', JSON.stringify({ d: todayStr(), p: el.dataset.p })); } catch (e) {} refreshAfterEx(); },
  'plan-new'() { newPlanSheet(false); },
  async 'rt-ss'(el) { try { await POST('/api/routine/' + el.dataset.id + '/superset'); pageRoutine(); } catch (e) { fail(e); } },
  'plan-copy'() { newPlanSheet(true); },
  async 'plan-create'() { try { const name = val('pn-name').trim(); await POST('/api/plans', { name, copy_from: $('#pn-copy').checked ? S.plan : '' }); setPlan(name); closeSheet(); toast('Workout created. Add your exercises.'); refreshAfterEx(); } catch (e) { fail(e); } },
  async 'plan-rename'() { const n = prompt('New name for this workout:', S.plan); if (n && n.trim() && n.trim() !== S.plan) { try { await PUT('/api/plans', { old: S.plan, new: n.trim() }); setPlan(n.trim()); refreshAfterEx(); } catch (e) { fail(e); } } },
  async 'plan-delete'() { const last = S.plans.length <= 1; if (!confirm('Delete the workout "' + S.plan + '" and all its exercises?' + (last ? ' It\'s your only one, so you\'ll get a blank workout to build from.' : ''))) return; try { const r = await DEL('/api/plans?name=' + encodeURIComponent(S.plan)); S.plans = r.plans; S.routine = r.routine; setPlan(r.plans[0]); toast(last ? 'Deleted. Here\'s a blank workout to start fresh.' : 'Workout deleted.'); refreshAfterEx(); } catch (e) { fail(e); } },
  'nu-role'(el) { nuRole = el.dataset.r; document.querySelectorAll('#nu-role button').forEach((b) => b.classList.toggle('on', b === el)); },
  async 'fsrc-save'() {
    const b = {}; const u = val('fs-usda').trim(), i = val('fs-id').trim(), c = val('fs-sec').trim();
    if (u) b.usda_key = u; if (i) b.fatsecret_id = i; if (c) b.fatsecret_secret = c;
    if (!Object.keys(b).length) return toast('Paste a key first.');
    try { await PUT('/api/admin/food-sources', b); toast('Saved.'); foodSourcesCard(); } catch (e) { fail(e); }
  },
  async 'fsrc-test'() {
    const o = $('#fsrc-out'); if (o) o.textContent = 'Testing…';
    try { const r = await POST('/api/admin/food-sources/test', {}); const n = { off: 'Open Food Facts', fdc: 'USDA', fs: 'fatsecret' };
      if ($('#fsrc-out')) $('#fsrc-out').innerHTML = Object.keys(r).map((k) => '<b>' + n[k] + ':</b> ' + esc(r[k])).join('<br>'); } catch (e) { fail(e); }
  },
  async 'adm-add'() { try { await POST('/api/admin/users', { username: val('nu-name'), password: val('nu-pw'), role: nuRole }); toast('User created.'); pageAdmin(); } catch (e) { fail(e); } },
  'adm-menu'(el) {
    const d = el.dataset;
    sheet('<h2 class="title" style="font-size:20px">' + esc(d.name) + '</h2><div class="spacer"></div><div class="col gap8">' +
      '<button class="btn alt block" data-a="adm-role" data-id="' + d.id + '" data-role="' + (d.role === 'admin' ? 'user' : 'admin') + '">' + (d.role === 'admin' ? 'Make standard user' : 'Make admin') + '</button>' +
      '<button class="btn alt block" data-a="adm-pw" data-id="' + d.id + '">Reset password</button>' +
      '<button class="btn alt block" data-a="adm-off" data-id="' + d.id + '" data-off="' + (d.off === '1' ? 0 : 1) + '">' + (d.off === '1' ? 'Turn account back on' : 'Turn account off (keeps their data)') + '</button>' +
      (+d.id === S.me.id ? '' : '<button class="btn danger block" data-a="adm-del" data-id="' + d.id + '" data-name="' + esc(d.name) + '" style="color:var(--rose)">Delete user</button>') + '</div>');
  },
  'adm-del'(el) {
    const n = el.dataset.name;
    sheet('<h2 class="title" style="font-size:20px">Delete ' + esc(n) + '?</h2><p class="sub" style="margin:8px 0 16px;line-height:1.5">This removes their account and everything in it: workouts, food, weigh-ins, photos and recipes. It can\'t be undone.<br><br>To keep their data, turn the account off instead.</p>' +
      '<div class="field"><label>Type DELETE to confirm</label><input id="del-ok" autocapitalize="characters" autocomplete="off" spellcheck="false"></div>' +
      '<button class="btn danger block" data-a="adm-del-go" data-id="' + el.dataset.id + '" style="color:var(--rose)">Delete ' + esc(n) + ' for good</button>');
  },
  async 'adm-del-go'(el) {
    if (val('del-ok').trim().toUpperCase() !== 'DELETE') return toast('Type DELETE to confirm.');
    try { await DEL('/api/admin/users/' + el.dataset.id); closeSheet(); toast('User deleted.'); pageAdmin(); } catch (e) { fail(e); }
  },
  async 'adm-role'(el) { try { await PUT('/api/admin/users/' + el.dataset.id, { role: el.dataset.role }); closeSheet(); pageAdmin(); } catch (e) { fail(e); } },
  async 'adm-off'(el) { try { await PUT('/api/admin/users/' + el.dataset.id, { disabled: el.dataset.off === '1' }); closeSheet(); pageAdmin(); } catch (e) { fail(e); } },
  async 'adm-pw'(el) { const p = prompt('New password for this person (8+ characters):'); if (p) { try { await PUT('/api/admin/users/' + el.dataset.id, { password: p }); closeSheet(); toast('Password changed.'); } catch (e) { fail(e); } } },
  async 'test-push'() { if (!S.pushOn) { toast('Turn on "Alert when rest ends" first.'); return; } try { await POST('/api/push/test'); toast('Sending in a few seconds. Lock your phone!'); } catch (e) { fail(e); } },
  async 'change-pw'() { try { await POST('/api/password', { current: val('pw-old'), new: val('pw-new') }); closeSheet(); toast('Password changed.'); } catch (e) { fail(e); } },
  async logout() { await POST('/api/logout'); S.me = null; S.doc = null; clearCache(); stopTimer(false); boot(); }
};
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (el.tagName === 'A') ev.preventDefault();
  // a button inside a clickable row should not also trigger the row
  const inner = ev.target.closest('button[data-a]');
  const target = inner && inner !== el ? inner : el;
  const fn = actions[target.dataset.a];
  if (fn) { Promise.resolve(fn(target)).catch((e) => { if (e && e.userMessage) toast(e.userMessage); }); }
});
document.addEventListener('change', async (ev) => {
  const c = ev.target.getAttribute && ev.target.getAttribute('data-c'); if (!c) return;
  try {
    if (c === 'alert') { if (ev.target.checked) { const ok = await enablePush(); if (!ok) ev.target.checked = false; } else await disablePush(); }
    else if (c === 'nudge') await PUT('/api/profile', { nudge: ev.target.checked });
    else if (c === 'auto') { await PUT('/api/profile', { auto_rest: ev.target.checked }); }
    else if (c === 'restnote') { await PUT('/api/profile', { rest_note: ev.target.checked }); }
    const pr = await GET('/api/profile'); S.profile = pr.profile;
  } catch (e) { fail(e); }
});

window.GP = { gymPhoto, gymPhotoKey, mpKey, buildNav, highlight, goWork, bindDoc, uid8, nrm, setPlan, gramsOf, fmtWeight, avImg, loadAvatars, customFoodSheet, applyTheme, curTheme, saveDoc, fetchLast, viewToday, viewTrain, pageRoutine, runFoodSearch, partnerOf, brand, LOGO, UHINT, refreshView, pageAddFood, NUT, nfmt, nutTile, cap, MEAL_NAMES, foodRow, FOODS, pageHead, themeBtn, goalNote, slugFor, loadGuide, thumbFor, tools, S, actions, api, GET, POST, PUT, DEL, toast, fail, val, esc, I, IF, P, sheet, closeSheet, openPage, setPage, closePage, backBtn, go, todayStr, shiftDate, fmtDate, ago, r0, avatar, defaultMeal, debounce, ftIn, $, pad, clearCache, pollNotes, bell, rerunPage, lbs, mmss, outbox, flushOutbox };
if ('serviceWorker' in navigator && !window.GP_NATIVE) navigator.serviceWorker.register('/sw.js').catch(() => {});
// ---------- pull down to refresh (home-screen app only; Safari already has its own) ----------
(function () {
  if (!isStandalone() || !('ontouchstart' in window)) return;
  const ARM = 80, MAX = 120;
  const ind = document.createElement('div'); ind.id = 'ptr'; ind.setAttribute('aria-hidden', 'true');
  ind.innerHTML = '<svg class="ic" viewBox="0 0 24 24"><path d="M20 12a8 8 0 11-2.34-5.66M20 4v5h-5"/></svg>';
  document.body.appendChild(ind);
  let y0 = null, dy = 0, busy = false;
  const atTop = () => { const pg = $('#page'); return pg ? pg.scrollTop <= 0 : (window.scrollY || document.documentElement.scrollTop) <= 0; };
  const paint = () => {
    const d = Math.min(MAX, dy);
    ind.style.transform = 'translate(-50%,' + (d - 50) + 'px) rotate(' + (d * 3) + 'deg)';
    ind.style.opacity = Math.min(1, d / 40);
    ind.classList.toggle('armed', dy >= ARM);
  };
  const reset = () => { y0 = null; dy = 0; ind.classList.remove('armed'); ind.style.transition = 'transform .2s, opacity .2s'; ind.style.transform = 'translate(-50%,-50px)'; ind.style.opacity = 0; };
  document.addEventListener('touchstart', (e) => {
    if (busy || e.touches.length !== 1 || $('#sheet') || !atTop()) { y0 = null; return; }
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0; ind.style.transition = 'none';
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    const d = e.touches[0].clientY - y0;
    if (d <= 0 || !atTop()) { if (dy) reset(); else y0 = null; return; }
    dy = d * 0.55; paint();
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchend', () => {
    if (y0 === null) return;
    if (dy >= ARM) {
      busy = true; ind.classList.add('spin'); ind.style.transition = 'transform .2s'; ind.style.transform = 'translate(-50%,' + (ARM - 50) + 'px)';
      setTimeout(() => location.reload(), 250);
    } else reset();
  });
  document.addEventListener('touchcancel', reset);
})();

// it's a web page, but it should feel like an app: no pinch or double-tap zoom while you're tapping through sets
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
boot();
})();
