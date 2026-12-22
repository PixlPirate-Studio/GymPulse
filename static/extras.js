/* GymPulse extras: profile photos, comments on friends' posts, muscles worked this week,
   a share card for finished workouts, "do it again" on the day page and a rest-day check-in.
   Loads after hevy.js and plugs in through window.GP / window.GPX. */
(function () {
'use strict';
const G = window.GP;
if (!G) return;
const { S, actions, GET, POST, PUT, DEL, toast, fail, val, esc, I, sheet, closeSheet, todayStr, ago, $, avatar } = G;
const X = window.GPX = window.GPX || {};
const lbs = (w) => (w % 1 ? (+w).toFixed(1) : String(w));

async function upload(url, fd) {
  const res = await fetch(url, { method: 'POST', headers: { 'X-GymPulse': '1' }, body: fd, credentials: 'same-origin' });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error || 'Upload failed.'), { userMessage: j.error || 'Upload failed.' });
  return j;
}

// ---------------------------------------------------------------- profile photo
actions['avatar-sheet'] = () => {
  const has = S.avatars && S.avatars[S.me.id];
  sheet('<h2 class="title" style="font-size:22px">Profile photo</h2><p class="sub" style="margin-bottom:14px">Friends see it next to your name.</p>' +
    '<button class="btn block" data-a="avatar-pick" data-cam="1">' + I('camera') + ' Take a photo</button>' +
    '<button class="btn alt block" style="margin-top:10px" data-a="avatar-pick">Choose from my photos</button>' +
    (has ? '<button class="btn danger block" style="margin-top:10px" data-a="avatar-del">Remove photo</button>' : '') +
    '<input type="file" id="av-cam" accept="image/*" capture="user" hidden><input type="file" id="av-lib" accept="image/*" hidden>');
};
actions['avatar-pick'] = (el) => { const f = $(el.dataset.cam ? '#av-cam' : '#av-lib'); if (f) { f.value = ''; f.click(); } };
actions['avatar-del'] = async () => {
  if (!confirm('Remove your profile photo?')) return;
  try { await DEL('/api/me/avatar'); await G.loadAvatars(); closeSheet(); toast('Photo removed.'); G.refreshView(); } catch (e) { fail(e); }
};
function shrink(file, max) {
  return new Promise((res) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
      cv.toBlob((b) => res(b || file), 'image/jpeg', 0.9);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(file); };
    img.src = url;
  });
}
document.addEventListener('change', async (ev) => {
  const t = ev.target; if (!t || (t.id !== 'av-cam' && t.id !== 'av-lib') || !t.files[0]) return;
  toast('Saving your photo...');
  try {
    const fd = new FormData(); fd.append('photo', await shrink(t.files[0], 1200), 'me.jpg');
    await upload('/api/me/avatar', fd); await G.loadAvatars(); closeSheet(); toast('Looking good!'); G.refreshView();
  } catch (e) { fail(e); }
});

// ---------------------------------------------------------------- feed: photos + comments
const baseFeedRow = X.feedRow;
X.feedRow = function (e) {
  let h = baseFeedRow ? baseFeedRow(e) : '';
  if (!h) return h;
  h = h.replace('<div class="card tight"><div class="row gap12"><div class="grow">', '<div class="card tight"><div class="row gap12" style="align-items:flex-start">' + avatar(e.username || '?', '', e.user_id) + '<div class="grow" style="min-width:0">');
  const btn = '<button class="rx cbtn" data-a="comments" data-id="' + e.id + '" aria-label="Comments">' + I('chat') + (e.comments ? ' ' + e.comments : '') + '</button>';
  return h.replace('<div class="reacts">', '<div class="reacts">' + btn);
};
let CEV = null;
function commentsBody(r) {
  return (r.comments.length ? r.comments.map((c) => '<div class="cmt">' + avatar(c.name, '', c.user_id) + '<div class="grow" style="min-width:0"><b>' + esc(c.name) + '</b> <span class="small muted">' + ago(c.created_at) + '</span><p>' + esc(c.text) + '</p></div>' +
    (c.user_id === S.me.id || r.owner_id === S.me.id ? '<button class="sq" style="width:32px;height:32px" data-a="cmt-del" data-id="' + c.id + '" aria-label="Delete comment">×</button>' : '') + '</div>').join('')
    : '<p class="muted small" style="margin:4px 0 10px">No comments yet. Say something nice!</p>');
}
async function openComments(id) {
  CEV = id;
  let r; try { r = await GET('/api/feed/' + id + '/comments'); } catch (e) { return fail(e); }
  sheet('<h2 class="title" style="font-size:22px">Comments</h2><div id="cmt-list" style="margin:10px 0 12px;max-height:46vh;overflow:auto">' + commentsBody(r) + '</div>' +
    '<div class="row gap8"><input id="cmt-in" maxlength="300" placeholder="Write a comment" autocomplete="off"><button class="btn" data-a="cmt-send" style="min-height:48px">Send</button></div>');
}
actions.comments = (el) => openComments(+el.dataset.id);
actions['cmt-send'] = async () => {
  const t = val('cmt-in').trim(); if (!t) return;
  try { const r = await POST('/api/feed/' + CEV + '/comments', { text: t }); const l = $('#cmt-list'); if (l) { l.innerHTML = commentsBody(r); l.scrollTop = l.scrollHeight; } const i = $('#cmt-in'); if (i) i.value = ''; } catch (e) { fail(e); }
};
actions['cmt-del'] = async (el) => {
  if (!confirm('Delete this comment?')) return;
  try { const r = await DEL('/api/comments/' + el.dataset.id); const l = $('#cmt-list'); if (l) l.innerHTML = commentsBody(r); } catch (e) { fail(e); }
};
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target && ev.target.id === 'cmt-in') { ev.preventDefault(); actions['cmt-send'](); } });

// ---------------------------------------------------------------- muscles worked this week
const CAT_MUSCLE = [[/chest|pec/i, ['chest']], [/shoulder|delt/i, ['shoulders']], [/bicep|curl/i, ['biceps']], [/tricep/i, ['triceps']],
  [/lower back/i, ['lowerback']], [/back|lat|row/i, ['back']], [/glute|hip/i, ['glutes']], [/hamstring/i, ['hamstrings']],
  [/calf|calves/i, ['calves']], [/quad|leg|squat/i, ['quads']], [/core|abs|ab\b/i, ['abs']], [/arm/i, ['biceps', 'triceps']]];
function musclesFor(name, category) {
  const A = window.GPAnim, slug = G.slugFor && G.slugFor(name), raw = A && slug && A.raw ? A.raw(slug) : null;
  if (raw && (raw.pm.length || raw.sm.length)) return raw;
  for (const [re, m] of CAT_MUSCLE) if (re.test((category || '') + ' ' + name)) return { pm: m, sm: [] };
  return { pm: [], sm: [] };
}
async function muscleCard(slot) {
  let r; try { r = await GET('/api/muscle-week?days=7&today=' + todayStr(), { quiet: true }); } catch (e) { return; }
  const A = window.GPAnim, main = {}, shade = {};
  r.exercises.forEach((x) => {
    const m = musclesFor(x.name, x.category);
    m.pm.forEach((k) => { main[k] = (main[k] || 0) + x.sets; shade[k] = (shade[k] || 0) + x.sets; });
    m.sm.forEach((k) => { shade[k] = (shade[k] || 0) + x.sets / 2; });
  });
  const keys = Object.keys(main).filter((k) => k !== 'heart').sort((a, b) => main[b] - main[a]), top = Math.max(1, ...keys.map((k) => main[k]));
  const all = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'abs', 'quads', 'hamstrings', 'glutes', 'calves'], missed = all.filter((k) => !shade[k]);
  let h = '<div class="card"><div class="row between"><h3 style="margin:0">Muscles this week</h3><span class="small muted">last 7 days</span></div>';
  if (!keys.length) { slot.innerHTML = h + '<p class="muted" style="margin-top:8px">Log some sets and this fills in, showing which muscles you trained and which you skipped.</p></div>'; return; }
  h += (A && A.weekMap ? A.weekMap(shade) : '') + '<div class="mapkey"><span><i class="k1"></i>Darker = more sets</span></div>';
  h += '<div class="mwbars">' + keys.map((k) => '<div class="mwrow"><span>' + esc(A ? A.label(k) : k) + '</span><i><i style="width:' + Math.round(main[k] / top * 100) + '%"></i></i><em>' + Math.round(main[k]) + ' set' + (Math.round(main[k]) === 1 ? '' : 's') + '</em></div>').join('') + '</div>';
  if (missed.length && missed.length < all.length) h += '<p class="small muted" style="margin-top:10px;line-height:1.5">Not trained this week: ' + missed.map((k) => (A ? A.label(k) : k).toLowerCase()).join(', ') + '.</p>';
  slot.innerHTML = h + '<p class="small muted" style="font-size:11px;margin-top:6px">Warm-up sets aren\'t counted.</p></div>';
}
const baseProgress = X.progressExtras;
X.progressExtras = (prog) => {
  setTimeout(() => { const s = $('#mw-slot'); if (s) muscleCard(s); }, 0);
  return '<div id="mw-slot"></div>' + (baseProgress ? baseProgress(prog) : '');
};

// ---------------------------------------------------------------- share card
function wrapText(cx, t, maxW) {
  if (cx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && cx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}
async function drawCard(w) {
  try { await document.fonts.load('64px "Archivo Black"'); await document.fonts.load('700 32px Barlow'); } catch (e) {}
  const W = 1080, H = Math.max(1080, 780 + Math.min(8, w.exercises.length) * 70 + (w.exercises.length > 8 ? 64 : 0) + 140), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#1C1C1E'; cx.fillRect(0, 0, W, H);
  cx.fillStyle = '#401063'; cx.fillRect(0, 0, W, 330);
  cx.fillStyle = '#5C327B'; cx.fillRect(0, 330, W, 10);
  cx.textBaseline = 'alphabetic';
  cx.font = '56px "Archivo Black"'; cx.fillStyle = '#7A4BA0';
  cx.fillText('GYM', 70, 110); const gw = cx.measureText('GYM').width; cx.fillStyle = '#FFFFFF'; cx.fillText('PULSE', 70 + gw, 110);
  cx.font = '600 34px Barlow'; cx.fillStyle = '#D9C9E8';
  cx.fillText(new Date(w.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), 70, 170);
  cx.font = '76px "Archivo Black"'; cx.fillStyle = '#FFFFFF';
  cx.fillText(wrapText(cx, (w.plan || 'Workout').toUpperCase(), W - 140), 70, 270);
  // stats
  const sets = w.exercises.reduce((a, e) => a + (e.sets.filter((x) => x.kind !== 'w').length || (e.kind === 'sets' ? e.sets_done : 0)), 0);
  const vol = w.exercises.reduce((a, e) => a + e.sets.filter((x) => x.kind !== 'w').reduce((b, x) => b + (x.weight_lb || 0) * (x.reps || 0), 0), 0);
  const prs = w.exercises.reduce((a, e) => a + e.sets.filter((x) => x.pr || x.is_pr).length, 0);
  const stats = [[String(w.minutes || 0), 'minutes'], [String(sets), 'sets'], [vol >= 1000 ? (vol / 1000).toFixed(1) + 'k' : String(Math.round(vol)), 'lb lifted']];
  if (prs) stats.push([String(prs), prs === 1 ? 'record' : 'records']);
  const colW = (W - 140) / stats.length;
  stats.forEach((s, i) => {
    const x = 70 + i * colW;
    cx.fillStyle = '#2C2C2E'; cx.beginPath(); cx.roundRect(x, 390, colW - 20, 170, 28); cx.fill();
    cx.font = '64px "Archivo Black"'; cx.fillStyle = '#F9E14C'; cx.fillText(s[0], x + 28, 480);
    cx.font = '600 30px Barlow'; cx.fillStyle = '#FFFFFF'; cx.fillText(s[1], x + 28, 530);
  });
  // exercises
  let y = 640;
  cx.font = '700 28px Barlow'; cx.fillStyle = '#8E8E93'; cx.fillText('EXERCISES', 70, y); y += 30;
  const list = w.exercises.slice(0, 8);
  list.forEach((e) => {
    y += 70;
    const work = e.sets.filter((x) => x.kind !== 'w'), best = work.slice().sort((a, b) => (b.weight_lb || 0) * (1 + (b.reps || 0) / 30) - (a.weight_lb || 0) * (1 + (a.reps || 0) / 30))[0];
    const right = e.kind !== 'sets' ? Math.round((e.seconds || 0) / 60) + ' min' : best ? (best.weight_lb ? lbs(best.weight_lb) + ' lb × ' : '') + best.reps : (e.sets_done || 0) + ' sets';
    cx.font = '700 36px Barlow'; cx.fillStyle = '#FFFFFF'; cx.fillText(wrapText(cx, e.name, W - 140 - 300), 70, y);
    cx.font = '700 34px Barlow'; cx.fillStyle = '#F9E14C'; const rw = cx.measureText(right).width; cx.fillText(right, W - 70 - rw, y);
    cx.fillStyle = '#3A3A3C'; cx.fillRect(70, y + 24, W - 140, 2);
  });
  if (w.exercises.length > list.length) { y += 64; cx.font = '600 30px Barlow'; cx.fillStyle = '#8E8E93'; cx.fillText('+ ' + (w.exercises.length - list.length) + ' more', 70, y); }
  cx.font = '600 28px Barlow'; cx.fillStyle = '#8E8E93'; cx.fillText((S.me.display_name || S.me.name || S.me.username), 70, H - 60);
  return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
}
async function shareWorkout(w) {
  toast('Making your share card...');
  const blob = await drawCard(w); if (!blob) return toast('Could not make the image.');
  const file = new File([blob], 'gympulse-workout.png', { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'My workout' }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  sheet('<h2 class="title" style="font-size:22px">Your workout card</h2><p class="sub" style="margin-bottom:12px">Press and hold the picture to save or share it.</p><img src="' + url + '" alt="Workout card" style="width:100%;border-radius:16px;display:block">' +
    '<a class="btn alt block" style="margin-top:12px;text-decoration:none" href="' + url + '" download="gympulse-workout.png">Download</a>');
}
const docToWorkout = (d) => ({
  plan: d.plan, date: d.date, minutes: Math.max(1, Math.round(((d.ended_at || Date.now() / 1000) - d.started_at - (d.paused_sec || 0)) / 60)),
  exercises: d.exercises.filter((e) => e.sets_done || e.completed).map((e) => ({ name: e.name, kind: e.kind, seconds: e.seconds, sets_done: e.sets_done, sets: (e.logs || []).slice().sort((a, b) => a.set_no - b.set_no) }))
});
let LASTW = null;
X.afterFinish = (d) => {
  LASTW = docToWorkout(d);
  const w = LASTW, sets = w.exercises.reduce((a, e) => a + (e.sets.filter((x) => x.kind !== 'w').length || e.sets_done || 0), 0);
  setTimeout(() => sheet('<h2 class="title" style="font-size:24px">Nice work!</h2><p class="sub" style="margin-bottom:14px">' + esc(w.plan) + ' · ' + w.minutes + ' min · ' + w.exercises.length + ' exercise' + (w.exercises.length === 1 ? '' : 's') + ' · ' + sets + ' sets</p>' +
    '<button class="btn block" data-a="share-last">' + I('share') + ' Share this workout</button><button class="btn alt block" style="margin-top:10px" data-a="close-sheet">Done</button>'), 400);
};
actions['share-last'] = () => { if (LASTW) shareWorkout(LASTW); };
actions['share-session'] = async (el) => {
  try {
    const d = await GET('/api/day?date=' + el.dataset.date), s = d.sessions.find((x) => x.id === +el.dataset.id);
    if (s) shareWorkout({ plan: s.plan, date: d.date, minutes: s.minutes, exercises: s.exercises });
  } catch (e) { fail(e); }
};

// ---------------------------------------------------------------- rest day check-in
const FEELS = [[1, '😩', 'Wiped out'], [2, '😕', 'Sore'], [3, '😐', 'Okay'], [4, '🙂', 'Good'], [5, '💪', 'Great']];
X.restCheckin = () => {
  setTimeout(async () => {
    const slot = $('#ci-slot'); if (!slot) return;
    let c = null; try { c = (await GET('/api/checkin?date=' + todayStr(), { quiet: true })).checkin; } catch (e) {}
    paintCheckin(slot, c);
  }, 0);
  return '<div id="ci-slot"></div>';
};
function paintCheckin(slot, c) {
  slot.innerHTML = '<div class="card"><b>How do you feel today?</b><div class="small muted" style="margin-top:2px">' + (c ? 'Thanks! ' + FEELS[c.feel - 1][2] + ' it is. Tap to change.' : 'A quick check helps you spot when you need more rest.') + '</div>' +
    '<div class="feel">' + FEELS.map((f) => '<button data-a="checkin" data-v="' + f[0] + '" class="' + (c && c.feel === f[0] ? 'on' : '') + '" aria-label="' + f[2] + '">' + f[1] + '</button>').join('') + '</div></div>';
}
actions.checkin = async (el) => {
  try { const r = await PUT('/api/checkin', { date: todayStr(), feel: +el.dataset.v }); const s = $('#ci-slot'); if (s) paintCheckin(s, r.checkin); } catch (e) { fail(e); }
};
})();

// ---------------------------------------------------------------- quick workout (something done on your own)
(function () {
const G = window.GP; if (!G) return;
const { S, actions, POST, toast, fail, val, esc, sheet, closeSheet, todayStr, $ } = G;
// name, emoji, uses distance?, MET (how hard, for the calorie guess)
const ACTS = [['walk', 'Walk', '🚶', 1], ['run', 'Run', '🏃', 1], ['bike', 'Bike', '🚴', 1], ['elliptical', 'Elliptical', '⛷️', 0],
  ['stairs', 'Stairs', '🪜', 0], ['row', 'Rowing', '🚣', 1], ['swim', 'Swim', '🏊', 0], ['weights', 'Weights', '🏋️', 0],
  ['class', 'Class', '🧘', 0], ['sport', 'Sport', '🏀', 0], ['other', 'Other', '⭐', 0]];
let Q = { act: 'walk', where: 'treadmill' };
function met(act, mph) {
  if (act === 'walk') return mph >= 4 ? 5 : mph >= 3.5 ? 4.3 : mph >= 3 ? 3.5 : mph >= 2.5 ? 3 : 2.8;
  if (act === 'run') return mph >= 7 ? 11 : mph >= 6 ? 9.8 : mph >= 5 ? 8.3 : 6.5;
  return { bike: 7, elliptical: 5, stairs: 9, row: 7, swim: 6, weights: 3.5, class: 5, sport: 6.5, other: 4 }[act] || 4;
}
const weightLb = () => (S.stats && +S.stats.weight_lb) || 170;
function nameFor() {
  const a = ACTS.find((x) => x[0] === Q.act);
  if (Q.act === 'other' || Q.act === 'sport' || Q.act === 'class') return (val('qw-name') || '').trim() || a[1];
  if (Q.act === 'walk' || Q.act === 'run') return (Q.where === 'treadmill' ? 'Treadmill ' : '') + a[1];
  if (Q.act === 'bike') return Q.where === 'treadmill' ? 'Exercise Bike' : 'Bike Ride';
  return { elliptical: 'Elliptical', stairs: 'Stair Climber', row: 'Rowing Machine', swim: 'Swim', weights: 'Weights' }[Q.act] || a[1];
}
function readNums() {
  let d = parseFloat(val('qw-dist')) || 0, sp = parseFloat(val('qw-speed')) || 0, m = parseFloat(val('qw-min')) || 0;
  const hasD = (ACTS.find((x) => x[0] === Q.act) || [])[3];
  if (!hasD) return { d: 0, sp: 0, m };
  // any two fill in the third
  if (d && sp && !m) m = d / sp * 60;
  else if (d && m && !sp) sp = d / (m / 60);
  else if (sp && m && !d) d = sp * m / 60;
  return { d, sp, m };
}
function paint() {
  const a = ACTS.find((x) => x[0] === Q.act), hasD = a[3], named = ['other', 'sport', 'class'].indexOf(Q.act) >= 0, place = ['walk', 'run', 'bike'].indexOf(Q.act) >= 0;
  const box = $('#qw-body'); if (!box) return;
  box.innerHTML = (place ? '<div class="seg" style="margin-bottom:12px">' + [['treadmill', Q.act === 'bike' ? 'Exercise bike' : 'Treadmill'], ['outside', 'Outside']].map((w) => '<button data-a="qw-where" data-w="' + w[0] + '" class="' + (Q.where === w[0] ? 'on' : '') + '">' + w[1] + '</button>').join('') + '</div>' : '') +
    (named ? '<div class="field"><label>What did you do?</label><input id="qw-name" maxlength="40" placeholder="' + (Q.act === 'class' ? 'e.g. Yoga, Zumba' : Q.act === 'sport' ? 'e.g. Basketball' : 'e.g. Hiking') + '"></div>' : '') +
    (hasD ? '<div class="three"><div class="field"><label>Miles</label><input id="qw-dist" class="inputmono" type="number" inputmode="decimal" step="0.1" placeholder="1"></div>' +
      '<div class="field"><label>Speed (mph)</label><input id="qw-speed" class="inputmono" type="number" inputmode="decimal" step="0.1" placeholder="3"></div>' +
      '<div class="field"><label>Minutes</label><input id="qw-min" class="inputmono" type="number" inputmode="numeric" placeholder="20"></div></div>' +
      '<p class="small muted" style="margin:-4px 0 10px;line-height:1.45">Fill in any two and GymPulse works out the third. The treadmill screen shows miles, speed and time.</p>'
      : '<div class="field"><label>Minutes</label><input id="qw-min" class="inputmono" type="number" inputmode="numeric" placeholder="30"></div>') +
    '<div id="qw-sum"></div>';
  box.querySelectorAll('input').forEach((i) => i.addEventListener('input', sum));
  sum();
}
function sum() {
  const n = readNums(), el = $('#qw-sum'); if (!el) return;
  if (!n.m) { el.innerHTML = ''; return; }
  const cal = Math.round(met(Q.act, n.sp) * weightLb() * 0.4536 * (n.m / 60));
  el.innerHTML = '<div class="qwsum"><b>' + esc(nameFor()) + '</b><br>' + (n.d ? (Math.round(n.d * 100) / 100) + ' mi · ' : '') + (n.sp ? (Math.round(n.sp * 10) / 10) + ' mph · ' : '') + Math.round(n.m) + ' min · about ' + cal + ' cal burned</div>';
}
actions['quick-workout'] = () => {
  Q = { act: 'walk', where: 'treadmill' };
  sheet('<h2 class="title" style="font-size:24px">Quick workout</h2><p class="sub" style="margin-bottom:14px">Log something you did, and it counts toward your streak and goals.</p>' +
    '<div class="qwacts">' + ACTS.map((a) => '<button data-a="qw-act" data-v="' + a[0] + '" class="' + (a[0] === Q.act ? 'on' : '') + '"><span>' + a[2] + '</span>' + a[1] + '</button>').join('') + '</div>' +
    '<div id="qw-body"></div>' +
    '<div class="field"><label>When</label><input id="qw-date" type="date" value="' + todayStr() + '" max="' + todayStr() + '"></div>' +
    '<button class="btn block" data-a="qw-save">Save workout</button>');
  paint();
};
actions['qw-act'] = (el) => { Q.act = el.dataset.v; document.querySelectorAll('[data-a=qw-act]').forEach((b) => b.classList.toggle('on', b === el)); paint(); };
actions['qw-where'] = (el) => { Q.where = el.dataset.w; document.querySelectorAll('[data-a=qw-where]').forEach((b) => b.classList.toggle('on', b === el)); sum(); };
actions['qw-save'] = async () => {
  const n = readNums();
  if (!n.m || n.m <= 0) return toast((ACTS.find((x) => x[0] === Q.act) || [])[3] ? 'Fill in two of miles, speed and minutes.' : 'How many minutes?');
  if (n.m > 600) return toast('That\'s more than 10 hours. Check the minutes.');
  const date = val('qw-date') || todayStr(), name = nameFor(), secs = Math.round(n.m * 60);
  const cal = Math.round(met(Q.act, n.sp) * weightLb() * 0.4536 * (n.m / 60));
  const note = [n.d ? (Math.round(n.d * 100) / 100) + ' mi' : '', n.sp ? (Math.round(n.sp * 10) / 10) + ' mph' : '', Math.round(n.m) + ' min', 'about ' + cal + ' cal'].filter(Boolean).join(' · ');
  const end = date === todayStr() ? Math.floor(Date.now() / 1000) : Math.floor(new Date(date + 'T12:00:00').getTime() / 1000) + secs;
  const cid = 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    await POST('/api/sync/workout', { cid, plan: 'Quick workout', date, started_at: end - secs, ended_at: end, paused_sec: 0,
      exercises: [{ cid: cid + 'e', name, kind: 'timed', sets_total: 0, sets_done: 0, completed: true, category: ['weights'].indexOf(Q.act) >= 0 ? 'Strength' : 'Cardio', note, reps: '', seconds: secs, sets: [] }] });
    closeSheet(); toast('Saved: ' + name + '. Nice!'); G.go('today');
  } catch (e) { fail(e); }
};
})();

// ---------------------------------------------------------------- easy for new people:
// simple mode, welcome walkthrough, gym machine photos, "next up", today's next step,
// food reminder, family weekly goal and first-time tips.
(function () {
const G = window.GP; if (!G) return;
const { S, actions, GET, POST, PUT, DEL, toast, fail, val, esc, I, sheet, closeSheet, todayStr, $ } = G;
const X = window.GPX;
const DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } };
S.ui = S.ui || { simple: true, tips: null, welcomed: true };
S.mph = S.mph || {};

async function loadUi() {
  try { S.ui = await GET('/api/ui-prefs', { quiet: true }); } catch (e) { return; }
  document.body.classList.toggle('simple', !!S.ui.simple);
  try { S.mph = (await GET('/api/machine-photos', { quiet: true })).photos || {}; } catch (e) {}
  await G.loadGuide();
  if (!S.ui.welcomed) maybeWelcome();
  else if (!$('#sheet') && !$('#page') && G.refreshView) G.refreshView();     // show any first-time tip
}
X.boot = () => { loadUi(); return ''; };
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !S.me) return;
  try { const p = (await GET('/api/machine-photos', { quiet: true })).photos || {}; if (JSON.stringify(p) !== JSON.stringify(S.mph)) { S.mph = p; if (!$('#sheet')) G.refreshView(); } } catch (e) {}
});
const savePrefs = async (b) => { try { S.ui = await PUT('/api/ui-prefs', b, { quiet: true }); document.body.classList.toggle('simple', !!S.ui.simple); } catch (e) {} };

// ---------- first-time tips (each shows once) ----------
const TIPS = {
  get today() { return ['This is your home page', 'Your rings show today\'s workout' + (S.food === false ? ' and water' : ', food and water') + '. The card below tells you the next thing to do.']; },
  train: ['Your workouts live here', 'Pick a workout and tap Start. While you\'re working out, this tab becomes your live workout.'],
  workout: ['How a workout works', 'Do the exercise, then tap Set 1, type your weight and reps, and Save. Your rest timer starts by itself.'],
  food: ['Log what you eat', 'Tap a meal\'s + and search for the food, scan a barcode, or snap the nutrition label.'],
  friends: ['Cheer each other on', 'See what your family did this week and react or comment on their workouts.'],
  me: ['All about you', 'Progress has your charts, calendar and photos. ' + (window.GP_NATIVE ? 'Settings has the look and Simple mode.' : 'Settings has reminders and Simple mode.')]
};
X.tip = (k) => {
  if (!S.ui || !S.ui.tips || S.ui.tips.indexOf(k) >= 0 || !TIPS[k] || !S.ui.welcomed) return '';
  return '<div class="tipcard" id="tip-' + k + '"><div class="grow"><b>' + TIPS[k][0] + '</b><p>' + TIPS[k][1] + '</p></div><button class="btn sm" data-a="tip-ok" data-k="' + k + '">Got it</button></div>';
};
actions['tip-ok'] = (el) => { const k = el.dataset.k, c = $('#tip-' + k); if (c) c.remove(); S.ui.tips = (S.ui.tips || []).concat([k]); savePrefs({ tip: k }); };

// ---------- welcome walkthrough ----------
let W = null;
async function maybeWelcome() {
  if (W || $('#sheet')) return;
  try {
    const p = await GET('/api/progress?today=' + todayStr(), { quiet: true });
    if (p.total_sessions > 0 || (p.weights && p.weights.length)) { savePrefs({ welcomed: true }); return; }     // already using the app
  } catch (e) { return; }
  W = { step: 0, goal: 'move', level: 0, days: [0, 2, 4], minutes: 30, remind: true, at: '17:00', food: true };
  paintWelcome();
}
X.welcomeCheck = () => '';
function paintWelcome() {
  const opt = (k, v, label, sub) => '<button class="wopt' + (W[k] === v ? ' on' : '') + '" data-a="w-set" data-k="' + k + '" data-v="' + v + '"><b>' + label + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</button>';
  const first = esc(((S.me && (S.me.display_name || S.me.name)) || '').split(' ')[0]);
  const steps = [
    () => '<h2 class="title" style="font-size:26px">Welcome' + (first ? ', ' + first : '') + '!</h2><p class="sub" style="margin:6px 0 16px">A few quick questions and GymPulse builds your workout and daily goals. About a minute.</p>' +
      '<div class="flabel">What\'s your main goal?</div>' + opt('goal', 'lose', 'Lose weight', 'Eat a little less and move more') + opt('goal', 'strong', 'Get stronger', 'Build muscle with the machines') + opt('goal', 'move', 'Feel better and move more', 'Build a habit you can keep'),
    () => '<h2 class="title" style="font-size:24px">How much gym experience?</h2><div style="height:12px"></div>' + opt('level', 0, 'I\'m brand new', 'Seated machines, light weight, lots of rest') + opt('level', 1, 'I\'ve done a little', 'You know the basics') + opt('level', 2, 'I\'m comfortable', 'A few months of steady workouts'),
    () => '<h2 class="title" style="font-size:24px">When can you go?</h2><p class="sub" style="margin:6px 0 12px">Pick your gym days. Two or three is a great start.</p>' +
      '<div class="wdays">' + DAYN.map((d, i) => '<button data-a="w-day" data-i="' + i + '" class="' + (W.days.indexOf(i) >= 0 ? 'on' : '') + '">' + d + '</button>').join('') + '</div>' +
      '<div class="flabel" style="margin-top:16px">How long each time?</div><div class="seg">' + [20, 30, 45, 60].map((m) => '<button data-a="w-set" data-k="minutes" data-v="' + m + '" class="' + (W.minutes === m ? 'on' : '') + '">' + m + ' min</button>').join('') + '</div>',
    () => '<h2 class="title" style="font-size:24px">About you</h2><p class="sub" style="margin:6px 0 12px">Optional, but it makes ' + (S.food === false ? 'your estimates' : 'your calorie goal') + ' fit you. Only you can see this.</p>' +
      '<div class="two"><div class="field"><label>Height</label><div class="row gap6"><input id="w-ft" class="inputmono" type="number" inputmode="numeric" placeholder="ft" value="' + (W.ft || '') + '"><input id="w-in" class="inputmono" type="number" inputmode="numeric" placeholder="in" value="' + (W.inch || '') + '"></div></div>' +
      '<div class="field"><label>Weight (lb)</label><input id="w-wt" class="inputmono" type="number" inputmode="decimal" value="' + (W.wt || '') + '"></div></div>' +
      '<div class="two"><div class="field"><label>Age</label><input id="w-age" class="inputmono" type="number" inputmode="numeric" value="' + (W.age || '') + '"></div>' +
      '<div class="field"><label>Sex (for the math)</label><select id="w-sex"><option value="">Skip</option><option value="female"' + (W.sex === 'female' ? ' selected' : '') + '>Female</option><option value="male"' + (W.sex === 'male' ? ' selected' : '') + '>Male</option></select></div></div>' +
      (W.goal === 'lose' ? '<div class="field"><label>Goal weight (lb)</label><input id="w-goal" class="inputmono" type="number" inputmode="decimal" value="' + (W.gw || '') + '"></div>' : ''),
    () => '<h2 class="title" style="font-size:24px">Reminders</h2><p class="sub" style="margin:6px 0 14px">A gentle buzz so it becomes a habit. You can change these in Settings.</p>' +
      '<label class="wrem"><input type="checkbox" id="w-rem"' + (W.remind ? ' checked' : '') + '><span class="grow"><b>On my gym days</b><span>"Your workout is ready"</span></span><input id="w-at" type="time" value="' + W.at + '"></label>' +
      (S.food === false ? '' : '<label class="wrem"><input type="checkbox" id="w-food"' + (W.food ? ' checked' : '') + '><span class="grow"><b>If I forget to log food</b><span>Only on days with nothing logged</span></span><input id="w-fat" type="time" value="19:30"></label>') +
      '<p class="small muted" style="margin-top:8px;line-height:1.5">On iPhone, reminders need GymPulse added to your Home Screen and alerts allowed (Settings).</p>'
  ];
  if (window.GP_NATIVE) steps.pop();     // the iPhone app doesn't send reminders yet
  const last = W.step === steps.length - 1;
  sheet('<div class="wsteps">' + steps.map((x, i) => '<i class="' + (i <= W.step ? 'on' : '') + '"></i>').join('') + '</div>' + steps[W.step]() +
    '<div class="row gap8" style="margin-top:16px">' + (W.step ? '<button class="btn alt" style="flex:1" data-a="w-back">Back</button>' : '') +
    '<button class="btn" style="flex:2" data-a="' + (last ? 'w-done' : 'w-next') + '">' + (last ? 'Build my plan' : 'Next') + '</button></div>' +
    '<button class="linkbtn" data-a="w-skip" style="margin:12px auto 0;display:block">Skip for now</button><span data-a="scan-close" hidden></span>');
}
function readStep() {
  if (W.step === 3) { W.ft = val('w-ft'); W.inch = val('w-in'); W.wt = val('w-wt'); W.age = val('w-age'); W.sex = val('w-sex'); W.gw = $('#w-goal') ? val('w-goal') : ''; }
  if (W.step === 4 && $('#w-rem')) { W.remind = $('#w-rem').checked; W.at = val('w-at') || '17:00'; W.food = $('#w-food') ? $('#w-food').checked : false; W.fat = val('w-fat') || '19:30'; }
}
actions['w-set'] = (el) => { const v = el.dataset.v; W[el.dataset.k] = isNaN(+v) ? v : +v; paintWelcome(); };
actions['w-day'] = (el) => { const i = +el.dataset.i, k = W.days.indexOf(i); if (k >= 0) W.days.splice(k, 1); else W.days.push(i); W.days.sort(); paintWelcome(); };
actions['w-next'] = () => { readStep(); if (W.step === 2 && !W.days.length) return toast('Pick at least one day.'); W.step++; paintWelcome(); };
actions['w-back'] = () => { readStep(); W.step--; paintWelcome(); };
actions['w-skip'] = () => { closeSheet(); W = null; savePrefs({ welcomed: true }); };
actions['w-done'] = async () => {
  readStep();
  const btn = document.querySelector('[data-a=w-done]'); if (btn) { btn.disabled = true; btn.textContent = 'Building…'; }
  try {
    const r = await POST('/api/programs/build', { level: W.level, minutes: W.minutes });
    const days = {}; for (let i = 0; i < 7; i++) days[i] = W.days.indexOf(i) >= 0 ? r.plan : 'rest';
    await PUT('/api/schedule', { days });
    const prof = { workouts_per_week: Math.max(1, W.days.length), activity: W.days.length >= 4 ? 'moderate' : 'light' };
    const ht = (parseFloat(W.ft) || 0) * 12 + (parseFloat(W.inch) || 0);
    if (ht >= 36) prof.height_in = ht;
    if (+W.age) prof.age = +W.age;
    if (W.sex) prof.sex = W.sex;
    if (+W.gw) prof.goal_weight_lb = +W.gw;
    await PUT('/api/profile', prof);
    if (+W.wt) await POST('/api/weight', { weight_lb: +W.wt, date: todayStr() });
    if (W.remind && !window.GP_NATIVE) await POST('/api/reminders', { days: W.days, at: W.at, tz: tz(), label: 'Workout' }).catch(() => {});
    await savePrefs({ welcomed: true, remind_food: W.food, food_time: W.fat || '19:30' });
    PUT('/api/prefs/planner', { tz: tz() }).catch(() => {});
    G.setPlan(r.plan);
    closeSheet(); W = null;
    toast('Your plan is ready: ' + W_name(r.plan));
    G.go('today');
  } catch (e) { if (btn) { btn.disabled = false; btn.textContent = 'Build my plan'; } fail(e); }
};
const W_name = (p) => p;
actions['welcome-again'] = () => { W = null; savePrefs({ welcomed: false }).then(() => { W = { step: 0, goal: 'move', level: 0, days: [0, 2, 4], minutes: 30, remind: true, at: '17:00', food: true }; paintWelcome(); }); };

// ---------- photos of the machines at your gym ----------
const mpKey = (n) => (n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(machine|the|a)\b/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60);
const mpImg = (name) => G.gymPhoto(name);
X.machinePhoto = (name) => {
  const src = mpImg(name);
  return src ? '<div class="mphoto"><img src="' + src + '" alt="' + esc(name) + ' at your gym" loading="lazy"><span class="mptag">At your gym</span><button class="mpchg" data-a="mp-add" data-name="' + esc(name) + '">Change photo</button></div>'
    : '<button class="mpadd" data-a="mp-add" data-name="' + esc(name) + '">' + I('camera') + ' Add a photo of this machine at your gym</button>';
};
actions['mp-add'] = (el) => {
  let f = $('#mp-file');
  if (!f) { f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.id = 'mp-file'; f.hidden = true; document.body.appendChild(f); }
  f.dataset.name = el.dataset.name; f.value = ''; f.click();
};
document.addEventListener('change', async (ev) => {
  const t = ev.target; if (!t || t.id !== 'mp-file' || !t.files[0]) return;
  toast('Saving the photo…');
  try {
    const small = await new Promise((res) => {
      const img = new Image(), url = URL.createObjectURL(t.files[0]);
      img.onload = () => { const sc = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        cv.toBlob((b) => { URL.revokeObjectURL(url); res(b || t.files[0]); }, 'image/jpeg', 0.85); };
      img.onerror = () => res(t.files[0]); img.src = url;
    });
    const fd = new FormData(); fd.append('name', t.dataset.name); fd.append('photo', small, 'machine.jpg');
    const res = await fetch('/api/machine-photo', { method: 'POST', headers: { 'X-GymPulse': '1' }, body: fd, credentials: 'same-origin' });
    const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'Could not save it.');
    S.mph[j.key] = j.v; toast('Saved. Everyone will see it on this exercise.');
    const sh = document.querySelector('#sheet .mphoto, #sheet .mpadd');
    if (sh) sh.outerHTML = X.machinePhoto(t.dataset.name);
    const pg = document.getElementById('page'), y = pg ? pg.scrollTop : 0;
    await G.refreshView(); if (pg) pg.scrollTop = y;
  } catch (e) { toast(e.message || 'Could not save it.'); }
});
const baseHowto = actions.howto;
actions.howto = async (el) => { await baseHowto(el); const sh = $('#sheet .sheet'); if (sh) { const d = document.createElement('div'); d.innerHTML = X.machinePhoto(el.dataset.name); const h2 = sh.querySelector('h2'); if (h2) h2.after(d); } };

// ---------- next up ----------
X.nextUp = (done) => {
  const d = S.doc; if (!d) return '';
  const left = d.exercises.filter((e) => !e.completed);
  setTimeout(async () => {
    if ($('#sheet')) return;
    if (!left.length) {
      sheet('<div style="text-align:center"><div style="font-size:44px">🎉</div><h2 class="title" style="font-size:24px">That\'s everything!</h2><p class="sub" style="margin:6px 0 16px">Tap Finish to save your workout.</p></div><button class="btn block" data-a="finish-workout">Finish and save</button>');
      return;
    }
    const after = d.exercises.slice(d.exercises.indexOf(done) + 1).find((e) => !e.completed) || left[0];
    let card = null; try { card = (await GET('/api/exercise-guide?name=' + encodeURIComponent(after.name), { quiet: true })).card; } catch (e) {}
    const where = card && card.setup && card.setup[0] ? card.setup[0] : '';
    sheet('<div class="eyebrow" style="font-size:11px">Nice! ' + (d.exercises.length - left.length) + ' of ' + d.exercises.length + ' done</div><h2 class="title" style="font-size:24px;margin:4px 0 10px">Next up: ' + esc(after.name) + '</h2>' +
      (mpImg(after.name) ? '<div class="mphoto"><img src="' + mpImg(after.name) + '" alt=""><span class="mptag">At your gym</span></div>' : '') +
      (where ? '<p style="line-height:1.5;margin-bottom:6px"><b>Find it:</b> ' + esc(where) + '</p>' : '') +
      '<p class="small muted" style="margin-bottom:14px">' + (after.kind === 'sets' ? after.sets_total + ' sets of ' + esc(after.reps || '10') + ' reps' : Math.round((after.seconds || 60) / 60) + ' minute timer') + '</p>' +
      '<button class="btn block" data-a="nextup-go" data-id="' + after.id + '">Let\'s go</button><button class="btn alt block" style="margin-top:10px" data-a="howto" data-name="' + esc(after.name) + '">How to do it</button>');
  }, 450);
  return '';
};
actions['nextup-go'] = (el) => { closeSheet(); S.focus = +el.dataset.id; G.goWork(); };

// ---------- today's next step ----------
X.todayCard = (c) => {
  const p = S.prog, hr = new Date().getHours();
  if (c.s) return '';
  const worked = p && (p.week.days.find((x) => x.date === todayStr()) || {}).worked;
  const meals = {}; ((c.dy && c.dy.entries) || []).forEach((e) => { meals[e.meal] = 1; });
  const steps = [];
  // only things still left to do; once done, they drop off (the card disappears when nothing is left)
  if (!worked && !c.restDay && c.list.length) steps.push(['💪', 'Do today\'s workout', esc(S.plan), '<button class="btn sm" data-a="start-workout">Start</button>']);
  const mealDue = hr >= 19 ? 'dinner' : hr >= 13 ? 'lunch' : hr >= 9 ? 'breakfast' : null;
  if (S.food !== false && mealDue && !meals[mealDue]) steps.push(['🍽️', 'Log your ' + mealDue, 'Takes about a minute', '<button class="btn sm alt" data-a="add-food" data-meal="' + mealDue + '">Log</button>']);
  const fix = worked ? '<button class="linkbtn" data-a="day-pop" data-d="' + todayStr() + '" style="display:block;margin:-4px 4px 14px">' + 'Wrong weight or reps? Edit today\'s workout' + '</button>' : '';
  if (!steps.length) return fix;
  return fix + '<div class="card nextstep"><div class="eyebrow" style="font-size:10px;margin-bottom:8px">Your next step' + (steps.length > 1 ? 's' : '') + '</div>' +
    steps.map((s) => '<div class="nsrow"><span class="nse">' + s[0] + '</span><span class="grow"><b>' + s[1] + '</b><small>' + s[2] + '</small></span>' + s[3] + '</div>').join('') + '</div>';
};

// ---------- family weekly goal (Friends tab) ----------
X.familyGoal = () => {
  const famFill = async (tries) => {
    const slot = $('#fam-slot'); if (!slot) { if (tries < 40) setTimeout(() => famFill(tries + 1), 50); return; }
    let r; try { r = await GET('/api/family-week?today=' + todayStr(), { quiet: true }); } catch (e) { return; }
    if (r.members.length < 2) { slot.innerHTML = '<div class="card"><b>Family goal</b><p class="small muted" style="margin-top:4px;line-height:1.5">Add your family as friends and you\'ll share a weekly goal here, cheering each other on.</p></div>'; return; }
    const pct = r.goal ? Math.round(r.done / r.goal * 100) : 0;
    slot.innerHTML = '<div class="card famcard"><div class="row between"><div><div class="eyebrow" style="font-size:10px">Family goal this week</div><b style="font-size:18px">' + r.done + ' of ' + r.goal + ' workouts</b></div><span class="mono" style="font-weight:800;font-size:20px;color:var(--Y)">' + pct + '%</span></div>' +
      '<div class="bar8" style="margin:10px 0 12px"><i style="width:' + Math.min(100, pct) + '%"></i></div>' +
      r.members.map((m) => '<div class="famrow"><span class="grow"><b>' + esc(m.me ? 'You' : m.name) + '</b></span><span class="famdots">' + Array.from({ length: m.goal }, (_, i) => '<i class="' + (i < m.done ? 'on' : '') + '"></i>').join('') + '</span><small>' + m.done + '/' + m.goal + '</small></div>').join('') +
      '<p class="small muted" style="margin-top:8px">' + (r.done >= r.goal ? 'Goal reached. Amazing team! 🎉' : r.days_left + ' day' + (r.days_left === 1 ? '' : 's') + ' left. Every workout counts for everyone.') + '</p></div>';
  };
  setTimeout(() => famFill(0), 0);
  return '<div id="fam-slot"></div>';
};

// ---------- settings: simple mode, tips, welcome, food reminder ----------
const baseAfterPage = X.afterPage;
X.afterPage = function (name) {
  if (baseAfterPage) baseAfterPage(name);
  if (name !== 'settings') return;
  const host = $('#page .in'); if (!host || $('#ez-set')) return;
  const d = document.createElement('div'); d.id = 'ez-set';
  d.innerHTML = '<div class="card"><div class="eyebrow" style="font-size:10px;margin-bottom:12px">Make it simple</div>' +
    '<div class="row between" style="gap:14px;margin-bottom:14px"><div><b>Simple mode</b><div class="small muted" style="font-size:12px;margin-top:2px">Hides extras like set types, effort, supersets, folders and the plate hint</div></div><label class="sw"><input type="checkbox" id="ez-simple"' + (S.ui.simple ? ' checked' : '') + '><i></i></label></div>' +
    (S.food === false ? '' : '<div class="row between" style="gap:14px;margin-bottom:14px"><div><b>Remind me to log food</b><div class="small muted" style="font-size:12px;margin-top:2px">Only on days with nothing logged</div></div><div class="row gap8"><input id="ez-ftime" type="time" value="' + esc(S.ui.food_time || '19:30') + '" style="width:110px;min-height:40px"><label class="sw"><input type="checkbox" id="ez-food"' + (S.ui.remind_food ? ' checked' : '') + '><i></i></label></div></div>') +
    '<div class="row gap8"><button class="btn alt sm" data-a="welcome-again">Set up my plan again</button><button class="btn alt sm" data-a="tips-again">Show tips again</button></div></div>';
  const anchor = host.querySelector('.card:nth-of-type(2)') || host.lastChild;
  host.insertBefore(d, anchor);
};
document.addEventListener('change', (ev) => {
  const t = ev.target; if (!t) return;
  if (t.id === 'ez-simple') { savePrefs({ simple: t.checked }); toast(t.checked ? 'Simple mode on.' : 'All features shown.'); }
  if (t.id === 'ez-food' || t.id === 'ez-ftime') { savePrefs({ remind_food: $('#ez-food').checked, food_time: val('ez-ftime') || '19:30' }); toast('Saved.'); }
});
actions['tips-again'] = () => { savePrefs({ reset_tips: true }).then(() => toast('Tips will show again on each tab.')); };
})();

// ---------------------------------------------------------------- ready-made workouts (Train tab)
(function () {
const G = window.GP; if (!G) return;
const { S, actions, GET, POST, toast, fail, esc, I, sheet, closeSheet, $ } = G;
const X = window.GPX;
let TPL = null;
X.templates = () => {
  const fill = async (tries) => {
    const slot = $('#tpl-slot'); if (!slot) { if (tries < 40) setTimeout(() => fill(tries + 1), 50); return; }     // the page may still be building
    if (!TPL) { try { TPL = (await GET('/api/programs/templates', { quiet: true })).templates; } catch (e) { return; } }
    slot.innerHTML = '<div class="lbl" style="margin:26px 0 10px">Ready-made workouts</div><div class="tplgrid">' +
      TPL.map((t) => '<button class="tplcard" data-a="tpl-open" data-k="' + t.key + '"><b>' + esc(t.name) + '</b><span>About ' + t.minutes + ' min · ' + t.exercises.length + ' moves</span></button>').join('') + '</div>';
  };
  setTimeout(() => fill(0), 0);
  return '<div id="tpl-slot"></div>';
};
actions['tpl-open'] = (el) => {
  const t = (TPL || []).find((x) => x.key === el.dataset.k); if (!t) return;
  const meta = (e) => e.kind === 'timed' ? Math.round(e.seconds / 60 * 10) / 10 + ' min' : e.sets_total + (e.sets_total === 1 ? ' set of ' : ' sets of ') + esc(e.reps);
  sheet('<h2 class="title" style="font-size:24px">' + esc(t.name) + '</h2><p class="sub" style="margin:6px 0 12px;line-height:1.5">' + esc(t.desc) + '</p>' +
    '<div class="tpllist">' + t.exercises.map((e, i) => '<div class="tplrow"><span class="num">' + (i + 1) + '</span><span class="grow"><b>' + esc(e.name) + '</b><small>' + meta(e) + (e.muscles ? ' · ' + esc(e.muscles) : '') + '</small></span></div>').join('') + '</div>' +
    '<button class="btn block" style="margin-top:14px" data-a="tpl-go" data-k="' + t.key + '" data-start="1">' + I('play') + ' Start it now</button>' +
    '<button class="btn alt block" style="margin-top:10px" data-a="tpl-go" data-k="' + t.key + '">Save to my workouts</button>');
};
actions['tpl-go'] = async (el) => {
  if (el.dataset.start && S.session) return toast('Finish the workout you\'re doing first.');
  try {
    const r = await POST('/api/programs/template', { key: el.dataset.k });
    const rt = await GET('/api/routine'); S.routine = rt.routine; S.plans = rt.plans; G.setPlan(r.plan); closeSheet();
    if (el.dataset.start) actions['start-workout'](); else { toast('Saved as "' + r.plan + '". You can change it any time.'); G.refreshView(); }
  } catch (e) { fail(e); }
};
})();

// ---------------------------------------------------------------- AI coach ("Max") running on your own server via Ollama
(function () {
const G = window.GP; if (!G) return;
const { S, actions, GET, PUT, POST, DEL, toast, fail, esc, I, sheet, closeSheet, todayStr, $, val } = G;
const X = window.GPX;
S.coach = S.coach || { name: 'Max', on: true };
const SUGGEST = ['Put together a 30 minute leg day using just the machines', 'What should I eat for dinner to hit my protein?',
  'I ate 2 eggs and toast for breakfast, log it', 'How do I use the Gravitron?', 'Make me a 3 day beginner plan'];
let busy = false;

async function loadCoach() { try { const r = await GET('/api/coach', { quiet: true }); S.coach = r; return r; } catch (e) { return null; } }
X.coachEntryOld = () => (S.coach && S.coach.on === false) ? '' :
  '<button class="coachbar" data-a="coach"><span class="cav">' + esc(((S.coach && S.coach.name) || 'Max')[0]) + '</span><span class="grow"><b>Ask ' + esc((S.coach && S.coach.name) || 'Max') + '</b><small>Your coach: build a workout' + (S.food === false ? '' : ', plan a meal') + ', answer a question</small></span>' + I('next') + '</button>';

const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^\s*[-*] (.+)$/gm, '• $1').replace(/\n/g, '<br>');
function actionCard(m) {
  const a = m.action; if (!a) return '';
  const st = m.action_state;
  let body = '';
  if (a.type === 'create_workout') {
    body = '<div class="cacttitle">' + I('dumb') + ' ' + esc(a.name) + '</div>' + a.exercises.map((e) => '<div class="cactrow"><span>' + esc(e.name) + '</span><small>' + (e.kind === 'timed' ? Math.round(e.seconds / 60) + ' min' : e.sets_total + ' × ' + esc(e.reps)) + '</small></div>').join('');
  } else {
    const tot = a.items.reduce((x, i) => x + (i.calories || 0), 0);
    body = '<div class="cacttitle">' + I('food') + ' Add to ' + esc(a.meal) + ' (' + Math.round(tot) + ' cal)</div>' + a.items.map((i) => '<div class="cactrow"><span>' + esc(i.name) + '</span><small>' + Math.round(i.calories) + ' cal' + (i.protein ? ' · ' + Math.round(i.protein) + 'g protein' : '') + '</small></div>').join('');
  }
  const btns = st === 'pending' ? '<div class="row gap8" style="margin-top:10px"><button class="btn sm" style="flex:2" data-a="coach-do" data-id="' + m.id + '">' + (a.type === 'create_workout' ? 'Save workout' : 'Log it') + '</button><button class="btn alt sm" style="flex:1" data-a="coach-skip" data-id="' + m.id + '">No thanks</button></div>'
    : st === 'done' ? '<div class="small" style="margin-top:8px;font-weight:700">✓ ' + (a.type === 'create_workout' ? 'Saved to your workouts' : 'Logged') + '</div>' : '<div class="small muted" style="margin-top:8px">Skipped</div>';
  return '<div class="cact">' + body + btns + '</div>';
}
const bubble = (m) => '<div class="cmsg ' + (m.role === 'user' ? 'me' : 'bot') + '" id="cm-' + (m.id || 'x') + '"><div class="cb">' + fmt(m.content || '') + '</div>' + (m.role === 'assistant' ? actionCard(m) : '') + '</div>';

function paint(r) {
  const nm = esc(r.name || 'Max');
  G.setPage('<div class="head back"><button class="sq" data-a="close-page" aria-label="Back">' + I('back') + '</button><div class="grow"><h1 class="title" style="font-size:24px">Ask ' + nm + '</h1><p class="sub ctitle">' + (r.chat ? esc(r.chat.title) : 'New conversation') + '</p></div>' +
    '<button class="sq" data-a="coach-history" aria-label="Past conversations">' + I('chat') + '</button>' +
    (r.messages.length ? '<button class="sq" data-a="coach-new" aria-label="New conversation">' + I('plus') + '</button>' : '') + '</div>' +
    (r.on === false ? '<div class="card muted" style="line-height:1.5">' + esc(r.why || 'The coach is turned off. An admin can turn it on in Settings.') + '</div>' :
    '<div id="clog" class="clog">' + (r.messages.length ? r.messages.map(bubble).join('') :
      '<img class="maxhero" src="/static/max.png" alt="">' + '<div class="cmsg bot"><div class="cb">Hi! I\'m ' + nm + '. I can build workouts from your gym\'s machines' + (S.food === false ? ' and answer your questions' : ', answer questions, and log food you tell me about') + '. Try one of these:</div></div>' +
      '<div class="csug">' + SUGGEST.filter((t) => S.food !== false || !/eat|log it/i.test(t)).map((t) => '<button data-a="coach-sug">' + esc(t) + '</button>').join('') + '</div>') + '</div>' +
    '<div class="cinput"><textarea id="cin" rows="1" placeholder="Ask ' + nm + ' anything…"></textarea><button class="btn" data-a="coach-send" aria-label="Send">' + I('next') + '</button></div>' +
    '<p class="small muted" style="text-align:center;margin-top:6px;font-size:11px">' + nm + ' can make mistakes. Check numbers, and ask a doctor about pain or health conditions.</p>'));
  const l = $('#clog'); if (l) l.scrollTop = l.scrollHeight;
  const i = $('#cin'); if (i) i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); actions['coach-send'](); } });
}
actions.coach = async () => {
  closeSheet();
  const r = await loadCoach(); if (!r) return toast('Could not open the coach.');
  G.openPage(() => paint(S.coach), 'me');
};
actions['coach-sug'] = (el) => { const i = $('#cin'); if (i) { i.value = el.textContent; actions['coach-send'](); } };
actions['coach-new'] = () => { if (busy) return; S.coach.chat = null; S.coach.messages = []; paint(S.coach); const i = $('#cin'); if (i) i.focus(); };
// past conversations: open one, or delete it
const ago = (t) => { const d = Math.floor((Date.now() / 1000 - t) / 86400); if (d < 1) return 'Today'; if (d < 2) return 'Yesterday'; if (d < 7) return d + ' days ago';
  return new Date(t * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
function historySheet() {
  const cs = S.coach.chats || [];
  sheet('<h2 class="title" style="font-size:24px">Conversations</h2><p class="sub" style="margin-bottom:14px">Your chats with ' + esc(S.coach.name || 'Max') + '. Only you can see these.</p>' +
    '<button class="btn block" data-a="coach-new-close" style="margin-bottom:14px">' + I('plus') + ' New conversation</button>' +
    (cs.length ? cs.map((c) => '<div class="chrow' + (S.coach.chat && S.coach.chat.id === c.id ? ' on' : '') + '"><button class="chopen" data-a="coach-open" data-id="' + c.id + '"><b>' + esc(c.title) + '</b><small>' + ago(c.updated_at) + ' · ' + c.count + ' message' + (c.count === 1 ? '' : 's') + '</small></button>' +
      '<button class="chdel" data-a="coach-del" data-id="' + c.id + '" aria-label="Delete this conversation">' + I('plus') + '</button></div>').join('') : '<p class="small muted">No conversations yet.</p>'));
}
actions['coach-history'] = async () => { try { const r = await GET('/api/coach' + (S.coach.chat ? '?chat=' + S.coach.chat.id : '?chat=new')); S.coach.chats = r.chats; } catch (e) {} historySheet(); };
actions['coach-new-close'] = () => { closeSheet(); actions['coach-new'](); };
actions['coach-open'] = async (el) => {
  try { const r = await GET('/api/coach?chat=' + el.dataset.id); S.coach = r; closeSheet(); paint(S.coach); } catch (e) { fail(e); }
};
actions['coach-del'] = async (el) => {
  if (!confirm('Delete this conversation?')) return;
  try {
    const r = await DEL('/api/coach/chats/' + el.dataset.id); S.coach.chats = r.chats;
    if (S.coach.chat && S.coach.chat.id === +el.dataset.id) { S.coach.chat = null; S.coach.messages = []; paint(S.coach); }
    historySheet();
  } catch (e) { fail(e); }
};
actions['coach-send'] = async () => {
  const i = $('#cin'), msg = i ? i.value.trim() : ''; if (!msg || busy) return;
  busy = true; i.value = '';
  const l = $('#clog'); const sug = l && l.querySelector('.csug'); if (sug) sug.remove();
  l.insertAdjacentHTML('beforeend', bubble({ role: 'user', content: msg }) + '<div class="cmsg bot" id="cm-live"><div class="cb"><span class="typing"><i></i><i></i><i></i></span></div></div>');
  l.scrollTop = l.scrollHeight;
  let text = '', done = null, error = null;
  try {
    const res = await fetch('/api/coach/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-GymPulse': '1' }, credentials: 'same-origin', body: JSON.stringify({ message: msg, chat: S.coach.chat ? S.coach.chat.id : null }) });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'The coach is not available.'); }
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done: end } = await rd.read(); if (end) break;
      buf += dec.decode(value, { stream: true });
      let k; while ((k = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1); if (!line) continue;
        const p = JSON.parse(line);
        if (p.chat) { S.coach.chat = p.chat; const t = $('.ctitle'); if (t) t.textContent = p.chat.title;
          if (!$('[data-a=coach-new]')) { const hb = $('[data-a=coach-history]'); if (hb) hb.insertAdjacentHTML('afterend', '<button class="sq" data-a="coach-new" aria-label="New conversation">' + I('plus') + '</button>'); } }
        if (p.t) { text += p.t; const b = $('#cm-live .cb'); if (b) b.innerHTML = fmt(text); }
        if (p.done) done = p.done;
        if (p.error) error = p.error;
      }
      const lg = $('#clog'); if (lg) lg.scrollTop = lg.scrollHeight;
    }
  } catch (e) { error = e.message; }
  busy = false;
  const live = $('#cm-live');
  if (error) { if (live) live.outerHTML = '<div class="cmsg bot"><div class="cb err">' + esc(error) + '</div></div>'; return; }
  if (done) { S.coach.messages = (S.coach.messages || []).concat([{ role: 'user', content: msg }, done]); if (live) live.outerHTML = bubble(done); }
  const lg = $('#clog'); if (lg) lg.scrollTop = lg.scrollHeight;
};
actions['coach-do'] = async (el) => {
  try {
    const r = await POST('/api/coach/action/' + el.dataset.id, { date: todayStr() });
    const m = (S.coach.messages || []).find((x) => x.id === +el.dataset.id); if (m) m.action_state = 'done';
    const node = $('#cm-' + el.dataset.id); if (node && m) node.outerHTML = bubble(m);
    if (r.plan) { const rt = await GET('/api/routine'); S.routine = rt.routine; S.plans = rt.plans; toast('Saved "' + r.plan + '". It\'s on your Train tab.'); }
    else toast('Logged to ' + r.meal + '.');
  } catch (e) { fail(e); }
};
actions['coach-skip'] = async (el) => {
  try { await POST('/api/coach/action/' + el.dataset.id, { dismiss: true }); const m = (S.coach.messages || []).find((x) => x.id === +el.dataset.id); if (m) { m.action_state = 'dismissed'; const node = $('#cm-' + el.dataset.id); if (node) node.outerHTML = bubble(m); } } catch (e) { fail(e); }
};

// ask Max from the Train tab's ready-made section
const baseTpl = X.templates;
X.templates = () => (baseTpl ? baseTpl() : '') + '<button class="btn alt block" data-a="coach" style="margin:10px 0 4px">' + I('chat') + ' Ask ' + esc((S.coach && S.coach.name) || 'Max') + ' to build one for you</button>';

// admin: where the AI runs
const basePage = X.afterPage;
X.afterPage = function (name) {
  if (basePage) basePage(name);
  if (name !== 'settings' || !S.me || S.me.role !== 'admin') return;
  const host = $('#page .in'); if (!host || $('#coach-set')) return;
  const d = document.createElement('div'); d.id = 'coach-set'; host.appendChild(d); paintCoachSet();
};
async function paintCoachSet() {
  const box = $('#coach-set'); if (!box) return;
  let c; try { c = await GET('/api/admin/coach'); } catch (e) { return; }
  box.innerHTML = '<div class="card"><div class="eyebrow" style="font-size:10px;margin-bottom:10px">AI coach (admin)</div>' +
    '<p class="small muted" style="line-height:1.5;margin-bottom:12px">Runs on Ollama on your server. ' + (c.error ? '<b style="color:var(--red)">Can\'t reach Ollama: ' + esc(c.error) + '</b>' : 'Connected. ' + c.models.length + ' model' + (c.models.length === 1 ? '' : 's') + ' installed.') + '</p>' +
    '<div class="field"><label>Ollama address</label><input id="co-url" autocapitalize="none" value="' + esc(c.url) + '" placeholder="http://192.168.1.10:11434"></div>' +
    '<div class="two"><div class="field"><label>Model</label>' + (c.models.length ? '<select id="co-model">' + c.models.map((m) => '<option' + (m === c.model ? ' selected' : '') + '>' + esc(m) + '</option>').join('') + '</select>' : '<input id="co-model" autocapitalize="none" value="' + esc(c.model) + '">') + '</div>' +
    '<div class="field"><label>Coach name</label><input id="co-name" value="' + esc(c.name) + '"></div></div>' +
    '<div class="field"><label>Photo model (for Snap a machine)</label>' + (c.models.length ? '<select id="co-vision">' + (c.models.indexOf(c.vision) < 0 ? '<option selected>' + esc(c.vision) + ' (not installed)</option>' : '') + c.models.map((m) => '<option' + (m === c.vision ? ' selected' : '') + '>' + esc(m) + '</option>').join('') + '</select>' : '<input id="co-vision" autocapitalize="none" value="' + esc(c.vision) + '">') + '</div>' +
    '<label class="check" style="margin-bottom:12px"><input type="checkbox" id="co-on"' + (c.on ? ' checked' : '') + '> <span>Coach is on for everyone</span></label>' +
    '<button class="btn block" data-a="coach-save">Save</button></div>';
}
actions['coach-save'] = async () => {
  try { await PUT('/api/admin/coach', { url: val('co-url'), model: val('co-model'), vision: val('co-vision').replace(/ \(not installed\)$/, ''), name: val('co-name'), on: $('#co-on').checked }); toast('Saved.'); await loadCoach(); paintBubble(); paintCoachSet(); } catch (e) { fail(e); }
};
const baseBoot = X.boot;
X.boot = () => { loadCoach().then(paintBubble); return baseBoot ? baseBoot() : ''; };
// the floating Max bubble, bottom right on every screen
function paintBubble() {
  let b = document.getElementById('maxbtn');
  if (!S.me || (S.coach && S.coach.on === false)) { if (b) b.remove(); return; }
  if (!b) {
    b = document.createElement('button'); b.id = 'maxbtn'; b.setAttribute('data-a', 'coach');
    document.body.appendChild(b);
  }
  b.setAttribute('aria-label', 'Ask ' + ((S.coach && S.coach.name) || 'Max'));
  b.innerHTML = '<img src="/static/max.png" alt="">';
}
})();

// ---------------------------------------------------------------- snap a machine: photo -> which machine -> a few questions -> logged
(function () {
const G = window.GP; if (!G) return;
const { S, actions, GET, toast, fail, esc, I, sheet, closeSheet, todayStr, $ } = G;
const X = window.GPX;
const who = () => esc((S.coach && S.coach.name) || 'Max');
const kg = () => ((S.stats && +S.stats.weight_lb) || 170) * 0.4536;
const r1 = (x) => Math.round(x * 10) / 10;
let F = null, MACH = null;

function shrinkPhoto(file, max) {
  return new Promise((res) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      cv.toBlob((b) => res({ blob: b || file, url }), 'image/jpeg', 0.85);
    };
    img.onerror = () => res({ blob: file, url });
    img.src = url;
  });
}
const say = (html) => '<div class="snapq"><span class="cav">' + who()[0] + '</span><div class="cb">' + html + '</div></div>';
const photoTop = () => F && F.url ? '<div class="snapimg" style="background-image:url(' + F.url + ')"></div>' : '';

actions.snap = () => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
  inp.onchange = () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) look(f); };
  document.body.appendChild(inp); inp.click();
};
async function look(file) {
  const p = await shrinkPhoto(file, 1024);
  F = { url: p.url, blob: p.blob };
  sheet(photoTop() + say(who() + ' is looking at your photo <span class="typing"><i></i><i></i><i></i></span>') + '<p class="small muted" style="text-align:center;margin-top:10px">The first photo can take a little while.</p>');
  try {
    const fd = new FormData(); fd.append('photo', p.blob, 'machine.jpg');
    const res = await fetch('/api/coach/identify', { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-GymPulse': '1' } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Something went wrong.');
    F.cands = j.candidates || []; F.guess = j.guess; F.seen = j.seen;
    paintConfirm();
  } catch (e) {
    sheet(photoTop() + say(esc(e.message)) + '<button class="btn block" data-a="snap-list" style="margin-top:14px">Pick the machine from the list</button><button class="btn alt block" data-a="snap" style="margin-top:10px">Try another photo</button>');
  }
}
function paintConfirm() {
  const c = F.cands;
  if (!c.length) {
    return sheet(photoTop() + say('I couldn\'t match that one' + (F.guess ? ' (it looks like ' + esc(F.guess) + ')' : '') + '. Which machine is it?') +
      '<button class="btn block" data-a="snap-list" style="margin-top:14px">Pick from the list</button><button class="btn alt block" data-a="snap" style="margin-top:10px">Try another photo</button>');
  }
  sheet(photoTop() + say('Looks like the <b>' + esc(c[0].name) + '</b>. Is that right?') + (c[0].photo ? '<div class="snapcmp"><img src="/api/machine-photo/' + c[0].photo + '" alt=""><span>Your gym\'s ' + esc(c[0].name) + '</span></div>' : '') +
    '<div class="row gap8" style="margin-top:14px"><button class="btn" style="flex:2" data-a="snap-pick" data-i="0">Yes, that\'s it</button><button class="btn alt" style="flex:1" data-a="snap-list">No</button></div>' +
    (c.length > 1 ? '<div class="lbl" style="margin:18px 0 8px">Or is it…</div>' + c.slice(1).map((m, i) => '<button class="snapalt row2" data-a="snap-pick" data-i="' + (i + 1) + '">' + mthumb(m) + '<span><b>' + esc(m.name) + '</b><small>' + esc(m.muscles || m.category) + '</small></span></button>').join('') : ''));
}
const mthumb = (m) => m.photo ? '<span class="mth"><img src="/api/machine-photo/' + m.photo + '" alt="" loading="lazy"></span>' : '<span class="mth">' + G.thumbFor(m.name) + '</span>';
async function machines(fresh) {
  if (!MACH || fresh) { const r = await GET('/api/coach/machines'); MACH = r.machines; }
  return MACH;
}
actions['snap-list'] = async () => {
  try { await machines(); } catch (e) { return fail(e); }
  sheet('<h2 class="title" style="font-size:24px;margin-bottom:12px">Which machine?</h2><div class="field"><input id="snap-q" placeholder="Search, like leg press or bike" autocomplete="off"></div><div id="snap-ml"></div>' +
    '<button class="btn alt block" data-a="gym-machines" style="margin-top:14px">' + I('camera') + ' Add photos of your gym\'s machines</button>');
  const draw = () => {
    const q = G.nrm($('#snap-q').value), hit = (m) => !q || G.nrm(m.name + ' ' + m.muscles + ' ' + m.category).indexOf(q) >= 0;
    const mine = MACH.filter((m) => m.photo && hit(m)), rest = MACH.filter((m) => !m.photo && hit(m));
    $('#snap-ml').innerHTML = (mine.length ? '<div class="lbl" style="margin:4px 0 8px">At your gym</div><div class="mgrid">' + mine.map((m) => '<button class="mtile" data-a="snap-pick" data-slug="' + m.slug + '">' + mthumb(m) + '<b>' + esc(m.name) + '</b></button>').join('') + '</div>' : '') +
      (rest.length ? '<div class="lbl" style="margin:14px 0 8px">' + (mine.length ? 'Everything else' : 'All machines and exercises') + '</div>' + rest.map((m) => '<button class="snapalt row2" data-a="snap-pick" data-slug="' + m.slug + '">' + mthumb(m) + '<span><b>' + esc(m.name) + '</b><small>' + esc(m.muscles || m.category) + '</small></span></button>').join('') : '') ||
      '<p class="small muted">Nothing matches. Try another word.</p>';
  };
  $('#snap-q').addEventListener('input', draw); draw();
};
actions['snap-pick-start'] = () => { F = null; actions['snap-list'](); };
actions['snap-pick'] = (el) => {
  const m = el.dataset.slug ? MACH.find((x) => x.slug === el.dataset.slug) : F.cands[+el.dataset.i];
  if (!m) return;
  if (F && F.blob && !m.photo) savePhoto(m, F.blob);     // first photo of this machine: keep it for everyone
  F = Object.assign(F || {}, { m, a: {}, step: 0, steps: stepsFor(m) });
  F.a = defaults(m);
  if (m.flow === 'strength' || m.flow === 'bodyweight') loadLast(m);
  ask();
};

// ---- the questions ----
const CARDIO = ['treadmill', 'bike', 'elliptical', 'stairs', 'rower', 'recovery', 'hold', 'cardio'];
function stepsFor(m) {
  return ({ strength: ['weight', 'reps', 'sets'], bodyweight: ['reps', 'sets'], hold: ['secs', 'times'],
    treadmill: ['min', 'miles', 'speed', 'incline'], bike: ['min', 'level', 'miles'], elliptical: ['min', 'level'],
    stairs: ['min', 'level'], rower: ['meters', 'min', 'level'], recovery: ['min'], cardio: ['min', 'level'] }[m.flow] || ['weight', 'reps', 'sets']).concat(['review']);
}
function defaults(m) {
  const reps = parseInt(String(m.reps).split('-').pop(), 10) || 10;
  return { reps: m.flow === 'strength' || m.flow === 'bodyweight' ? Math.min(reps, 12) : 0, sets: +m.sets || 3, incline: 0 };
}
async function loadLast(m) {
  try { const r = await GET('/api/exercise-history?name=' + encodeURIComponent(m.name), { quiet: true }); if (F && F.m === m && r.last) { F.last = r.last; if (F.steps[F.step] === 'weight' && !F.typed) ask(); } } catch (e) {}
}
function Q(k) {
  const m = F.m, last = F.last && F.last.sets && F.last.sets.length ? F.last.sets[F.last.sets.length - 1] : null;
  const jog = m.slug === 'treadmill-jog';
  const did = { treadmill: jog ? 'go' : 'walk', bike: 'ride', elliptical: 'go', stairs: 'climb', rower: 'row', recovery: 'do it' }[m.flow] || 'go';
  return ({
    weight: { q: 'What weight did you use?', unit: 'lb', step: 5, mode: 'decimal', chips: last && last.weight_lb ? [last.weight_lb, last.weight_lb + 5, last.weight_lb + 10] : [10, 20, 30, 40, 50, 60],
      hint: (last && last.weight_lb ? 'Last time you did ' + last.weight_lb + ' lb. ' : '') + (/assist/i.test(m.name) ? 'On this machine, more weight means more help.' : 'It\'s the number where the pin is in the weight stack.') },
    reps: { q: 'How many reps did you do each set?', unit: 'reps', step: 1, mode: 'numeric', chips: [8, 10, 12, 15], hint: 'One rep is one full push or pull and back.' },
    sets: { q: 'How many sets did you do?', unit: 'sets', step: 1, mode: 'numeric', chips: [1, 2, 3, 4], hint: 'A set is one round of reps before you rest. You can change each set on the next screen.' },
    secs: { q: 'How many seconds did you hold it?', unit: 'sec', step: 5, mode: 'numeric', chips: [20, 30, 45, 60] },
    times: { q: 'How many times did you do it?', unit: 'times', step: 1, mode: 'numeric', chips: [1, 2, 3] },
    min: { q: 'How long did you ' + did + '?', unit: 'min', step: 1, mode: 'decimal', chips: m.flow === 'recovery' ? [5, 10, 15] : [10, 15, 20, 30, 45], hint: m.flow === 'recovery' ? '' : 'The screen shows Time.' },
    miles: { q: 'How far did you go?', unit: 'mi', step: 0.1, mode: 'decimal', chips: [0.5, 1, 1.5, 2, 3], skip: true, hint: 'The screen shows Distance. Skip if you\'re not sure.' },
    speed: { q: 'What speed were you going?', unit: 'mph', step: 0.1, mode: 'decimal', chips: jog ? [4.5, 5, 5.5, 6] : [2.5, 3, 3.5, 4], skip: true, hint: 'The screen shows Speed in mph.' },
    incline: { q: 'What incline was it on?', unit: '%', step: 0.5, mode: 'decimal', chips: [0, 3, 5, 8, 12, 15], hint: 'Flat is 0. Doing the 12-3-30? That\'s incline 12 at 3 mph for 30 minutes.' },
    level: m.flow === 'rower' ? { q: 'What resistance was it on?', unit: 'level', step: 1, mode: 'numeric', chips: [1, 3, 5, 7, 9], skip: true, hint: 'The number on the dial by the fan, 0 to 9. Skip if you\'re not sure.' }
      : { q: 'What level was it on?', unit: 'level', step: 1, mode: 'numeric', chips: [2, 4, 6, 8, 10], skip: true, hint: 'The resistance number on the screen. Skip if you\'re not sure.' },
    meters: { q: 'How far did you row?', unit: 'meters', step: 50, mode: 'numeric', chips: [500, 1000, 1500, 2000], skip: true, hint: 'The screen shows meters. Skip if you only went by time.' },
  })[k];
}
function ask() {
  const k = F.steps[F.step];
  if (k === 'speed' && F.a.miles > 0 && F.a.min > 0) { F.step++; return ask(); }   // worked out from distance and time
  if (k === 'review') return review();
  const q = Q(k), v = F.a[k];
  const n = F.steps.filter((x) => x !== 'review').length, at = F.steps.indexOf(k) + 1;
  sheet('<div class="snaphead">' + mthumb(F.m) + '<div><div class="eyebrow" style="font-size:10px">' + esc(F.m.name) + '</div><div class="small muted">Question ' + at + ' of ' + n + '</div></div></div>' +
    say(q.q) +
    '<div class="snapin"><button class="stp" data-a="snap-step" data-d="-' + q.step + '" aria-label="Less">−</button><input id="snap-v" class="inputmono" type="number" inputmode="' + q.mode + '" step="' + q.step + '" min="0" value="' + (v === undefined || v === null || (v === 0 && q.skip) ? '' : v) + '" placeholder="0"><span class="u">' + q.unit + '</span><button class="stp" data-a="snap-step" data-d="' + q.step + '" aria-label="More">+</button></div>' +
    '<div class="snapchips">' + q.chips.map((c) => '<button data-a="snap-chip" data-v="' + c + '">' + c + (q.unit === '%' ? '%' : '') + '</button>').join('') + (k === 'weight' ? '<button data-a="snap-chip" data-v="0">No weight</button>' : '') + '</div>' +
    (q.hint ? '<p class="small muted" style="line-height:1.45;margin:10px 2px 0">' + esc(q.hint) + '</p>' : '') +
    '<div class="row gap8" style="margin-top:16px">' + (F.step > 0 ? '<button class="btn alt" style="flex:1" data-a="snap-back">Back</button>' : '') +
    (q.skip ? '<button class="btn alt" style="flex:1" data-a="snap-skip">Skip</button>' : '') + '<button class="btn" style="flex:2" data-a="snap-next">Next</button></div>');
  const i = $('#snap-v'); if (i) { i.addEventListener('input', () => { F.typed = true; }); i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); actions['snap-next'](); } }); }
}
actions['snap-step'] = (el) => { const i = $('#snap-v'); const v = Math.max(0, (parseFloat(i.value) || 0) + parseFloat(el.dataset.d)); i.value = r1(v); F.typed = true; };
actions['snap-chip'] = (el) => { $('#snap-v').value = el.dataset.v; F.typed = true; actions['snap-next'](); };
actions['snap-back'] = () => { do { F.step = Math.max(0, F.step - 1); } while (F.step > 0 && F.steps[F.step] === 'speed' && F.a.miles > 0 && F.a.min > 0); F.typed = false; ask(); };
actions['snap-skip'] = () => { F.a[F.steps[F.step]] = 0; F.step++; F.typed = false; ask(); };
actions['snap-next'] = () => {
  const k = F.steps[F.step], q = Q(k), raw = $('#snap-v').value.trim(), v = parseFloat(raw);
  if (raw === '' || isNaN(v)) { if (q.skip) return actions['snap-skip'](); if (k === 'incline') F.a[k] = 0; else return toast('Type a number, or tap one of the buttons.'); }
  else {
    if (v < 0) return toast('That number can\'t be below zero.');
    const max = { weight: 1000, reps: 100, sets: 15, secs: 600, times: 20, min: 300, miles: 30, speed: 15, incline: 20, level: 30, meters: 20000 }[k];
    if (v > max) return toast('That looks too high. Check the number.');
    if ((k === 'reps' || k === 'sets' || k === 'min' || k === 'secs' || k === 'times') && v === 0) return toast('It has to be more than 0.');
    F.a[k] = v;
  }
  if (k === 'sets' || k === 'reps' || k === 'weight') F.rows = null;
  F.step++; F.typed = false; ask();
};

// ---- the math ----
function cardio() {
  const a = F.a, m = F.m, min = a.min || (a.secs ? a.secs * (a.times || 1) / 60 : 0);
  let miles = a.miles || 0, mph = a.speed || 0;
  if (m.flow === 'treadmill') {
    if (miles && min && !mph) mph = miles / (min / 60);
    else if (mph && min && !miles) miles = mph * min / 60;
  }
  let met;
  if (m.flow === 'treadmill') {
    const s = (mph || (m.slug === 'treadmill-jog' ? 5 : 3)) * 26.82, gr = (a.incline || 0) / 100;      // ACSM walking / running equations
    met = ((mph || 0) >= 4.5 || (!mph && m.slug === 'treadmill-jog') ? 0.2 * s + 0.9 * s * gr + 3.5 : 0.1 * s + 1.8 * s * gr + 3.5) / 3.5;
  } else if (m.flow === 'bike') met = a.level ? Math.min(10, 3 + a.level * 0.4) : (m.slug === 'recumbent-bike' ? 5 : 6);
  else if (m.flow === 'elliptical') met = a.level ? Math.min(9, 4 + a.level * 0.3) : 5;
  else if (m.flow === 'stairs') met = a.level ? Math.min(12, 6 + a.level * 0.35) : 9;
  else if (m.flow === 'rower') { const pace = a.meters && min ? a.meters / min : 0; met = !pace ? 7 : pace < 100 ? 4.8 : pace < 150 ? 7 : 8.5; }
  else if (m.flow === 'hold') met = 3.8;
  else if (m.flow === 'cardio') met = a.level ? Math.min(10, 4 + a.level * 0.35) : 5.5;
  else met = m.slug === 'hydromassage' ? 1.2 : 2.3;
  return { min, miles, mph, cal: Math.round(met * kg() * min / 60) };
}
function setRows() {
  if (!F.rows) F.rows = Array.from({ length: Math.max(1, Math.round(F.a.sets || 1)) }, () => ({ w: F.a.weight || 0, r: Math.round(F.a.reps || 0) }));
  return F.rows;
}
function review() {
  const m = F.m;
  let body;
  if (CARDIO.indexOf(m.flow) < 0) {
    const rows = setRows(), bw = m.flow === 'bodyweight';
    body = say('Got it! Here\'s what I\'ll add. Change any set that was different.') +
      '<div class="snapsets">' + rows.map((r, i) => '<div class="snapset"><span class="n">Set ' + (i + 1) + '</span>' +
        (bw ? '' : '<input class="inputmono" type="number" inputmode="decimal" data-i="' + i + '" data-f="w" value="' + r.w + '"><span class="u">lb</span><span class="x">×</span>') +
        '<input class="inputmono" type="number" inputmode="numeric" data-i="' + i + '" data-f="r" value="' + r.r + '"><span class="u">reps</span>' +
        (rows.length > 1 ? '<button class="sq" data-a="snap-rmset" data-i="' + i + '" aria-label="Remove set">×</button>' : '') + '</div>').join('') + '</div>' +
      '<button class="btn alt sm" data-a="snap-addset" style="margin-top:8px">' + I('plus') + ' Add a set</button>';
  } else {
    const c = cardio(), a = F.a;
    const lines = [['Time', r1(c.min) + ' min'], c.miles ? ['Distance', r1(c.miles * 10) / 10 + ' mi'] : null, c.mph ? ['Speed', r1(c.mph) + ' mph'] : null,
      m.flow === 'treadmill' ? ['Incline', (a.incline || 0) + '%'] : null, a.level ? ['Level', a.level] : null, a.meters ? ['Distance', a.meters + ' m'] : null,
      a.secs ? ['Holds', (a.times || 1) + ' × ' + a.secs + ' sec'] : null, ['Calories burned', 'about ' + c.cal]].filter(Boolean);
    body = say('Nice work! Here\'s what I\'ll add.') + '<div class="cact" style="margin-top:12px">' + lines.map((l) => '<div class="cactrow"><span>' + l[0] + '</span><b>' + esc(String(l[1])) + '</b></div>').join('') + '</div>' +
      '<p class="small muted" style="margin:8px 2px 0;line-height:1.45">Calories are an estimate from your weight' + (m.flow === 'treadmill' ? ', speed and incline' : '') + '.</p>';
  }
  sheet('<div class="snaphead">' + mthumb(m) + '<div><div class="eyebrow" style="font-size:10px">' + esc(m.name) + '</div><div class="small muted">All done</div></div></div>' + body +
    '<div class="row gap8" style="margin-top:16px"><button class="btn alt" style="flex:1" data-a="snap-back">Back</button><button class="btn" style="flex:2" data-a="snap-save">Add to my workout</button></div>');
  document.querySelectorAll('.snapset input').forEach((i) => i.addEventListener('input', () => { const r = F.rows[+i.dataset.i]; r[i.dataset.f] = Math.max(0, parseFloat(i.value) || 0); }));
}
actions['snap-addset'] = () => { const r = setRows(); r.push(Object.assign({}, r[r.length - 1])); review(); };
actions['snap-rmset'] = (el) => { F.rows.splice(+el.dataset.i, 1); review(); };
actions['snap-save'] = () => {
  const m = F.m, cardioish = CARDIO.indexOf(m.flow) >= 0;
  const now = Math.floor(Date.now() / 1000);
  let ex;
  if (cardioish) {
    const c = cardio(), a = F.a, secs = Math.round(c.min * 60);
    const note = [c.miles ? r1(c.miles * 10) / 10 + ' mi' : '', c.mph ? r1(c.mph) + ' mph' : '', m.flow === 'treadmill' && a.incline ? 'incline ' + a.incline + '%' : '',
      a.level ? 'level ' + a.level : '', a.meters ? a.meters + ' m' : '', a.secs ? (a.times || 1) + ' × ' + a.secs + ' sec' : '', Math.round(c.min) + ' min', 'about ' + c.cal + ' cal'].filter(Boolean).join(' · ');
    ex = { kind: 'timed', sets_total: 0, sets_done: 0, completed: 1, reps: '', seconds: secs, note, logs: [] };
  } else {
    const rows = setRows().filter((r) => r.r > 0);
    if (!rows.length) return toast('Add the reps for at least one set.');
    ex = { kind: 'sets', sets_total: rows.length, sets_done: rows.length, completed: 1, reps: String(rows[0].r), seconds: m.rest || 75,
      logs: rows.map((r, i) => ({ set_no: i + 1, weight_lb: r.w, reps: Math.round(r.r) })) };
  }
  if (!S.doc || S.doc.ended_at) {
    S.doc = { uid: S.me.id, cid: 'w' + G.uid8(), plan: 'Quick workout', date: todayStr(), started_at: now - (ex.kind === 'timed' ? ex.seconds : 0), nextId: 1, exercises: [] };
  }
  const d = S.doc, same = (F.exId && d.exercises.find((x) => x.id === F.exId)) || d.exercises.find((x) => G.nrm(x.name) === G.nrm(m.name) && !x.completed && !(x.sets_done > 0));
  if (same) Object.assign(same, ex);
  else { const id = d.nextId++; d.exercises.push(Object.assign({ id, cid: 'e' + id, routine_id: null, name: m.name, category: m.category, note: '', last: null, best: 0 }, ex)); }
  G.bindDoc(); G.saveDoc(); S.focus = null;
  const nm = m.name; F = null;
  closeSheet(); G.goWork();
  toast('Added ' + nm + '. Snap the next machine when you\'re ready.');
};
// ---- finishing a cardio machine in a workout: Max asks how far, how long and what level ----
X.cardioAsk = (e) => {
  (async () => {
    try { await machines(); } catch (err) {}
    const n = G.nrm(e.name);
    let m = (MACH || []).find((x) => G.nrm(x.name) === n) || (MACH || []).find((x) => { const a = G.nrm(x.name); return a.length > 4 && (n.indexOf(a) >= 0 || a.indexOf(n) >= 0); });
    if (!m || CARDIO.indexOf(m.flow) < 0) m = { name: e.name, category: e.category || 'Cardio', flow: /row/i.test(e.name) ? 'rower' : /stretch|roll|massage/i.test(e.name) ? 'recovery' : 'cardio', rest: 0 };
    F = { m, step: 0, steps: stepsFor(m), exId: e.id, a: { incline: 0 } };
    if (e.seconds) F.a.min = Math.round(e.seconds / 60);
    ask();
  })();
  return true;
};

// ---- photos of your gym's machines ----
async function savePhoto(m, blob, extra) {
  try {
    const fd = new FormData(); fd.append('name', m.name); fd.append('photo', blob, 'machine.jpg');
    Object.keys(extra || {}).forEach((k) => fd.append(k, extra[k]));
    const res = await fetch('/api/machine-photo', { method: 'POST', headers: { 'X-GymPulse': '1' }, body: fd, credentials: 'same-origin' });
    const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'Could not save the photo.');
    m.photo = j.key + '?v=' + j.v; if (S.mph) S.mph[j.key] = j.v;
    return j;
  } catch (e) { toast(e.message); return null; }
}
function camera(cb) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
  inp.onchange = async () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) cb((await shrinkPhoto(f, 1200)).blob); };
  document.body.appendChild(inp); inp.click();
}
function gymList() { return MACH.filter((m) => m.custom || (['bodyweight', 'hold'].indexOf(m.flow) < 0 && m.gear !== 'free weights' && m.gear !== 'bodyweight/mat' && ['stretch', 'foam-roll'].indexOf(m.slug) < 0)); }
function paintGym() {
  const list = gymList(), done = list.filter((m) => m.photo), todo = list.filter((m) => !m.photo);
  G.setPage('<div class="head back">' + G.backBtn() + '<div class="grow"><h1 class="title" style="font-size:24px">Your gym\'s machines</h1><p class="sub">' + done.length + ' of ' + list.length + ' have a photo</p></div></div>' +
    '<p class="small muted" style="line-height:1.5;margin:0 2px 4px">Walk around and take a photo of each machine. Everyone in your family will see your gym\'s machines when they pick one, and ' + who() + ' gets better at recognizing them.</p>' +
    '<button class="btn block" data-a="gym-add" style="margin:12px 0 18px">' + I('plus') + ' Add a machine that\'s not listed</button>' +
    (done.length ? '<div class="lbl" style="margin-bottom:8px">Done</div><div class="mgrid">' + done.map((m) => '<button class="mtile" data-a="gym-one" data-slug="' + m.slug + '">' + mthumb(m) + '<b>' + esc(m.name) + '</b></button>').join('') + '</div>' : '') +
    (todo.length ? '<div class="lbl" style="margin:18px 0 8px">Still need a photo</div>' + todo.map((m) => '<button class="snapalt row2" data-a="gym-one" data-slug="' + m.slug + '">' + mthumb(m) + '<span><b>' + esc(m.name) + '</b><small>' + esc(m.muscles || m.category) + '</small></span><span class="gcam">' + I('camera') + '</span></button>').join('') : ''));
}
actions['gym-machines'] = async () => {
  closeSheet();
  try { await machines(true); } catch (e) { return fail(e); }
  G.openPage(paintGym, 'me');
};
actions['gym-one'] = (el) => {
  const m = MACH.find((x) => x.slug === el.dataset.slug); if (!m) return;
  if (!m.photo) return camera(async (blob) => { toast('Saving…'); if (await savePhoto(m, blob)) { toast('Saved ' + m.name + '.'); paintGym(); } });
  sheet('<div class="snapimg big" style="background-image:url(/api/machine-photo/' + m.photo + ')"></div><h2 class="title" style="font-size:22px;margin-bottom:14px">' + esc(m.name) + '</h2>' +
    '<button class="btn block" data-a="gym-retake" data-slug="' + m.slug + '">' + I('camera') + ' Take a new photo</button>' +
    '<button class="btn block" data-a="gym-del" data-slug="' + m.slug + '" style="margin-top:10px;background:#E5484D;color:#fff;border:0">' + (m.custom ? 'Remove this machine' : 'Remove the photo') + '</button>');
};
actions['gym-retake'] = (el) => { const m = MACH.find((x) => x.slug === el.dataset.slug); closeSheet(); camera(async (blob) => { if (await savePhoto(m, blob)) { toast('Updated.'); paintGym(); } }); };
actions['gym-del'] = async (el) => {
  const m = MACH.find((x) => x.slug === el.dataset.slug); if (!m || !confirm(m.custom ? 'Remove ' + m.name + '?' : 'Remove this photo?')) return;
  try { await G.DEL('/api/machine-photo/' + m.photo.split('?')[0]); closeSheet(); await machines(true); paintGym(); toast('Removed.'); } catch (e) { fail(e); }
};
let NEW = { kind: 'sets' };
const CATS = ['Lower Body', 'Chest & Arms', 'Upper Back', 'Mid Back', 'Shoulders', 'Arms', 'Core', 'Cardio', 'Other'];
actions['gym-add'] = () => {
  NEW = { kind: 'sets' };
  sheet('<h2 class="title" style="font-size:24px">Add a machine</h2><p class="sub" style="margin-bottom:14px">Use the name on the machine, so everyone knows which one it is.</p>' +
    '<div class="field"><label>Name</label><input id="gm-name" maxlength="60" placeholder="e.g. Hip Thrust Machine"></div>' +
    '<div class="field"><label>How do you use it?</label><div class="seg"><button class="on" data-a="gm-kind" data-k="sets">Weights (sets &amp; reps)</button><button data-a="gm-kind" data-k="timed">Cardio (time)</button></div></div>' +
    '<div class="field"><label>Body area</label><select id="gm-cat">' + CATS.map((c) => '<option>' + c + '</option>').join('') + '</select></div>' +
    '<button class="btn block" data-a="gm-save">' + I('camera') + ' Take its photo</button>');
};
actions['gm-kind'] = (el) => { NEW.kind = el.dataset.k; document.querySelectorAll('[data-a=gm-kind]').forEach((b) => b.classList.toggle('on', b === el)); if (NEW.kind === 'timed') $('#gm-cat').value = 'Cardio'; };
actions['gm-save'] = () => {
  const name = ($('#gm-name').value || '').trim(); if (name.length < 3) return toast('Type the machine\'s name first.');
  const cat = $('#gm-cat').value;
  camera(async (blob) => {
    toast('Saving…');
    if (await savePhoto({ name }, blob, { kind: NEW.kind, category: cat })) { closeSheet(); await machines(true); paintGym(); toast('Added ' + name + '.'); }
  });
};
// a way in from Settings
const basePage2 = X.afterPage;
X.afterPage = function (name) {
  if (basePage2) basePage2(name);
  if (name !== 'settings') return;
  const host = $('#page .in'); if (!host || $('#gym-set')) return;
  const d = document.createElement('div'); d.id = 'gym-set';
  d.innerHTML = '<button class="snapalt row2" data-a="gym-machines" style="margin-bottom:12px"><span class="mth" style="display:grid;place-items:center">' + I('camera') + '</span><span><b>Your gym\'s machines</b><small>Take a photo of each machine so everyone can pick it</small></span></button>';
  const ref = $('#coach-set'); if (ref) host.insertBefore(d, ref); else host.appendChild(d);
};
})();

// ---------------------------------------------------------------- admin: food features on or off for everyone
(function () {
const G = window.GP; if (!G) return;
const { S, PUT, toast, fail, $ } = G;
const X = window.GPX;
const base = X.afterPage;
X.afterPage = function (name) {
  if (base) base(name);
  if (name !== 'settings' || !S.me || S.me.role !== 'admin') return;
  const host = $('#page .in'); if (!host || $('#food-set')) return;
  const d = document.createElement('div'); d.id = 'food-set';
  d.innerHTML = '<div class="card"><div class="eyebrow" style="font-size:10px;margin-bottom:12px">Food tracking (admin)</div>' +
    '<div class="row between" style="gap:14px"><div><b>Food tracking</b><div class="small muted" style="font-size:12px;margin-top:2px;line-height:1.45">Turn off to hide the Food tab, calorie counting and food reminders for everyone. Food that was logged is kept and comes back if you turn it on.</div></div>' +
    '<label class="sw"><input type="checkbox" id="food-on"' + (S.food !== false ? ' checked' : '') + '><i></i></label></div></div>';
  const ref = $('#coach-set'); if (ref) host.insertBefore(d, ref); else host.appendChild(d);
  $('#food-on').addEventListener('change', async (ev) => {
    const on = ev.target.checked;
    try {
      await PUT('/api/admin/app', { food: on });
      S.food = on; document.body.classList.toggle('nofood', !on); G.buildNav(); G.highlight('me');
      toast(on ? 'Food tracking is back on for everyone.' : 'Food tracking is now hidden for everyone.');
    } catch (e) { ev.target.checked = !on; fail(e); }
  });
};
})();
