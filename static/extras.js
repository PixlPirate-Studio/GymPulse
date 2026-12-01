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
