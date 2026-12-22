/* GymPulse: strength charts for each exercise, measurements with charts and a goal date,
   friend profiles and lift comparisons, favorite foods, water reminders and the
   Automatic light/dark setting. Loads after more.js and plugs in through window.GP. */
(function () {
'use strict';
const G = window.GP;
if (!G) return;
const { S, actions, GET, POST, PUT, DEL, toast, fail, val, esc, I, IF, sheet, closeSheet, openPage, setPage, todayStr, shiftDate, fmtDate, r0, $, avatar } = G;
const X = window.GPX = window.GPX || {};
const lbs = (w) => (w % 1 ? (+w).toFixed(1) : String(w));
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const head = (back, eb, title, right) => '<div class="ph pg"><button class="sq" data-a="' + back + '" aria-label="Back">' + I('back') + '</button><div class="grow" style="min-width:0">' + (eb ? '<div class="eb">' + eb + '</div>' : '') + '<h1>' + title + '</h1></div>' + (right ? '<div class="r">' + right + '</div>' : '') + '</div>';
const chips = (list, cur, act, extra) => '<div class="chips">' + list.map((c) => '<button data-a="' + act + '" data-v="' + c[0] + '"' + (extra || '') + ' class="' + (cur === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('') + '</div>';

// ------------------------------------------------------------------ line chart
// pts: [{date, v}]. opts: unit, goal (dashed line), proj ({date, v} dashed continuation)
function lineChart(pts, opts) {
  opts = opts || {};
  if (!pts.length) return '<div class="chart-empty">Nothing to chart yet.</div>';
  const W = 340, H = 170, L = 40, R = 10, T = 12, B = 26;
  const all = pts.map((p) => p.v).concat(opts.goal != null ? [opts.goal] : []).concat(opts.proj ? [opts.proj.v] : []);
  let lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
  if (hi - lo < 1) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const t0 = new Date(pts[0].date + 'T12:00:00').getTime();
  const tEnd = new Date((opts.proj ? opts.proj.date : pts[pts.length - 1].date) + 'T12:00:00').getTime();
  const span = Math.max(1, tEnd - t0);
  const x = (d) => pts.length === 1 && !opts.proj ? L + (W - L - R) / 2 : L + (new Date(d + 'T12:00:00').getTime() - t0) / span * (W - L - R);
  const y = (v) => T + (hi - v) / (hi - lo) * (H - T - B);
  let s = '<svg class="lchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Chart">';
  [hi - pad, (hi + lo) / 2, lo + pad].forEach((v) => { s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="ax" x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + r0(v) + '</text>'; });
  if (opts.goal != null) s += '<line class="goal" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(opts.goal) + '" y2="' + y(opts.goal) + '"/><text class="gt" x="' + (W - R) + '" y="' + (y(opts.goal) - 5) + '" text-anchor="end">Goal ' + r0(opts.goal) + '</text>';
  const path = pts.map((p, i) => (i ? 'L' : 'M') + x(p.date).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
  s += '<path class="ln" d="' + path + '"/>';
  if (opts.proj) { const lp = pts[pts.length - 1]; s += '<path class="pj" d="M' + x(lp.date) + ' ' + y(lp.v) + ' L' + x(opts.proj.date) + ' ' + y(opts.proj.v) + '"/><circle class="pjd" cx="' + x(opts.proj.date) + '" cy="' + y(opts.proj.v) + '" r="5"/>'; }
  if (pts.length <= 40) pts.forEach((p) => { s += '<circle class="dt" cx="' + x(p.date) + '" cy="' + y(p.v) + '" r="3.5"/>'; });
  const labs = pts.length === 1 ? [pts[0].date] : [pts[0].date, pts[Math.floor((pts.length - 1) / 2)].date, pts[pts.length - 1].date];
  if (opts.proj) labs.push(opts.proj.date);
  labs.forEach((d, i) => { s += '<text class="ax" x="' + Math.min(W - R - 2, Math.max(L + 2, x(d))) + '" y="' + (H - 6) + '" text-anchor="' + (i === 0 ? 'start' : i === labs.length - 1 ? 'end' : 'middle') + '">' + day(d) + '</text>'; });
  return s + '</svg>';
}

// Weight trend: straight-line fit over the last 8 weeks. Returns {perWeek, date} when heading toward the goal.
function projection(weights, goal) {
  const recent = weights.filter((w) => w.date >= shiftDate(todayStr(), -56));
  if (recent.length < 3 || !goal) return null;
  const t = (d) => new Date(d + 'T12:00:00').getTime() / 86400000;
  const xs = recent.map((w) => t(w.date)), ys = recent.map((w) => w.weight_lb);
  if (xs[xs.length - 1] - xs[0] < 14) return null;
  const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  let num = 0, den = 0; xs.forEach((xv, i) => { num += (xv - mx) * (ys[i] - my); den += (xv - mx) * (xv - mx); });
  const slope = den ? num / den : 0, last = ys[ys.length - 1], need = goal - last;
  if (Math.abs(need) < 0.5) return { done: true };
  if (!slope || Math.sign(slope) !== Math.sign(need)) return { perWeek: slope * 7, wrongWay: true };
  const days = need / slope;
  if (days > 3 * 365) return { perWeek: slope * 7, far: true };
  const d = new Date(Date.now() + days * 86400000);
  return { perWeek: slope * 7, date: d.toISOString().slice(0, 10), goal };
}
function projText(p, goal) {
  if (!goal) return 'Set a goal weight on Body &amp; goals to see when you\'ll get there.';
  if (!p) return 'Log your weight a few times over 2+ weeks and you\'ll see when you should reach ' + r0(goal) + ' lb.';
  if (p.done) return 'You\'re at your goal weight. Nice work!';
  const pace = Math.abs(p.perWeek).toFixed(1) + ' lb a week';
  if (p.wrongWay) return 'Lately your weight is moving away from your ' + r0(goal) + ' lb goal (about ' + pace + ').';
  if (p.far) return 'At ' + pace + ', your goal is more than 3 years out. Small changes add up.';
  return 'At your pace (' + pace + '), you\'re on track to reach <b>' + r0(goal) + ' lb around ' + new Date(p.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) + '</b>.';
}

// ------------------------------------------------------------------ exercise detail
const MET = [['heaviest', 'Heaviest weight', 'lb'], ['e1rm', 'Est. 1-rep max', 'lb'], ['best_set', 'Best set (lb × reps)', 'lb'], ['volume', 'Session volume', 'lb'], ['reps', 'Total reps', 'reps']];
const EX = { name: '', tab: 'summary', metric: 'heaviest', range: 'all', friend: null };
async function pageExercise() {
  const name = EX.name;
  const [st, gd] = await Promise.all([GET('/api/exercise-stats?name=' + encodeURIComponent(name) + '&range=' + EX.range), GET('/api/exercise-guide?name=' + encodeURIComponent(name), { quiet: true }).catch(() => ({ card: null }))]);
  const card = gd.card, slug = card ? card.slug : G.slugFor(name);
  let h = head('close-page', card && card.muscles ? 'Works ' + esc(card.muscles.toLowerCase()) : 'Exercise', esc(name), '');
  h += '<div class="tabs">' + [['summary', 'Summary'], ['history', 'History'], ['howto', 'How to'], ['compare', 'Compare']].map((t) => '<button data-a="ex-tab" data-v="' + t[0] + '" class="' + (EX.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div>';
  if (EX.tab === 'summary') {
    if (slug && window.GPAnim && window.GPAnim.has(slug)) h += '<div class="exfig">' + window.GPAnim.stage(slug, { name }) + '</div>';
    const m = MET.find((x) => x[0] === EX.metric), pts = st.points.map((p) => ({ date: p.date, v: p[EX.metric] }));
    const lastP = pts[pts.length - 1];
    h += '<div class="card"><div class="row between" style="align-items:flex-end"><div><div class="bignum">' + (lastP ? r0(lastP.v).toLocaleString() + '<small> ' + m[2] + '</small>' : '—') + '</div><div class="small muted">' + (lastP ? m[1] + ' · ' + day(lastP.date) : 'No logged sets yet') + '</div></div>' +
      '<select id="ex-range" class="rangesel">' + [['30', 'Last month'], ['90', '3 months'], ['365', 'Year'], ['all', 'All time']].map((r) => '<option value="' + r[0] + '"' + (EX.range === r[0] ? ' selected' : '') + '>' + r[1] + '</option>').join('') + '</select></div>' +
      lineChart(pts) + chips(MET.map((x) => [x[0], x[1]]), EX.metric, 'ex-metric') + '</div>';
    const R = st.records, rec = (lab, r, fmt) => '<div class="prrow"><span>' + lab + '</span><b>' + (r ? fmt(r) : '—') + '</b><em>' + (r ? day(r.date) : '') + '</em></div>';
    h += '<div class="card"><h3>' + IF('M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4 7.2 16.9l.9-5.4L4.2 7.7l5.4-.8z') + ' Personal records</h3>' +
      rec('Heaviest weight', R.heaviest, (r) => lbs(r.weight_lb) + ' lb × ' + r.reps) +
      rec('Est. 1-rep max', R.e1rm, (r) => r0(r.value) + ' lb') +
      rec('Best set', R.best_set, (r) => lbs(r.weight_lb) + ' lb × ' + r.reps) +
      rec('Most reps in a set', R.most_reps, (r) => r.reps + (r.weight_lb ? ' at ' + lbs(r.weight_lb) + ' lb' : '')) +
      rec('Best session volume', R.best_session, (r) => r0(r.value).toLocaleString() + ' lb') +
      '<p class="small muted" style="margin-top:8px;font-size:12px;line-height:1.45">Est. 1-rep max is a guess at the most you could lift once, worked out from your sets (Epley formula). Please don\'t test it for real without a spotter.</p></div>';
  } else if (EX.tab === 'history') {
    h += st.history.length ? st.history.map((s) => '<div class="card tight"><div class="row between"><b>' + fmtDate(s.date) + '</b><span class="small muted">' + r0(s.volume).toLocaleString() + ' lb total</span></div>' +
      s.sets.map((x) => '<div class="hset"><span>Set ' + x.set_no + '</span><b>' + (x.weight_lb ? lbs(x.weight_lb) + ' lb × ' : '') + x.reps + '</b>' + (x.pr ? '<em>★ record</em>' : '<em></em>') + '</div>').join('') + '</div>').join('')
      : '<div class="card muted">No logged sets for this exercise yet. Type your weight and reps during a workout and they show up here.</div>';
  } else if (EX.tab === 'howto') {
    h += slug && window.GPAnim && window.GPAnim.has(slug) ? '<div class="exfig">' + window.GPAnim.stage(slug, { name }) + '</div>' : '';
    const sec = (t, v) => (v ? '<div class="card"><h3>' + t + '</h3><p style="line-height:1.55">' + esc(v) + '</p></div>' : '');
    h += card ? sec('Set up', card.setup) + sec('How to do it', card.how) + sec('Common mistakes', card.mistakes) + sec('Tip', card.tip) : '<div class="card muted">No how-to for this one yet.</div>';
  } else {
    h += await compareBody(name);
  }
  setPage(h);
  const rs = $('#ex-range'); if (rs) rs.addEventListener('change', () => { EX.range = rs.value; pageExercise(); });
}
async function compareBody(name) {
  const fr = (await GET('/api/friends')).friends;
  if (!fr.length) return '<div class="card muted">Add friends on the Friends tab to compare lifts.</div>';
  if (!EX.friend || !fr.some((f) => f.id === EX.friend)) EX.friend = fr[0].id;
  let h = '<div class="lbl" style="margin:4px 4px 10px">Compare with</div>' + chips(fr.map((f) => [String(f.id), esc(f.username)]), String(EX.friend), 'ex-friend');
  let c;
  try { c = await GET('/api/compare?friend=' + EX.friend + '&name=' + encodeURIComponent(name), { quiet: true }); }
  catch (e) { return h + '<div class="card muted">' + esc(e.userMessage || 'Can\'t compare right now.') + '</div>'; }
  return h + compareCard(c);
}
function compareCard(c) {
  const me = c.me, fr = c.friend;
  if (!me.sessions && !fr.sessions) return '<div class="card muted">Neither of you has logged ' + esc(c.name) + ' yet.</div>';
  const score = (o) => o.e1rm || 0, lead = score(me) === score(fr) ? null : score(me) > score(fr) ? 'me' : 'friend';
  const bar = (lab, a, b, unit) => {
    const mx = Math.max(a, b, 1), diff = b ? Math.round((a - b) / b * 100) : null;
    return '<div class="cmp"><div class="row between"><b>' + lab + '</b>' + (diff != null && a ? '<span class="' + (diff >= 0 ? 'up' : 'down') + '">' + (diff >= 0 ? '↑ ' : '↓ ') + Math.abs(diff) + '%</span>' : '') + '</div>' +
      '<div class="cbar"><span>You</span><i><i class="me" style="width:' + (a / mx * 100) + '%"></i></i><em>' + (a ? r0(a).toLocaleString() + ' ' + unit : '—') + '</em></div>' +
      '<div class="cbar"><span>' + esc(fr.name.split(' ')[0]) + '</span><i><i style="width:' + (b / mx * 100) + '%"></i></i><em>' + (b ? r0(b).toLocaleString() + ' ' + unit : '—') + '</em></div></div>';
  };
  return '<div class="vs"><div class="' + (lead === 'me' ? 'win' : '') + '">' + avatar(me.name, S.me.role, S.me.id) + '<b>You</b>' + (lead === 'me' ? '<span class="strong">Stronger</span>' : '') + '</div><span class="vsb">VS</span><div class="' + (lead === 'friend' ? 'win' : '') + '">' + avatar(fr.name, '', EX.friend) + '<b>' + esc(fr.name) + '</b>' + (lead === 'friend' ? '<span class="strong">Stronger</span>' : '') + '</div></div>' +
    '<div class="card">' + bar('Est. 1-rep max', me.e1rm, fr.e1rm, 'lb') + bar('Heaviest weight', me.heaviest, fr.heaviest, 'lb') + bar('Best set (lb × reps)', me.best_set, fr.best_set, 'lb') + bar('Most reps in a set', me.most_reps, fr.most_reps, 'reps') + '</div>' +
    (c.shared.length > 1 ? '<div class="lbl" style="margin:14px 4px 10px">You both do</div>' + chips(c.shared.map((n) => [n, esc(n)]), c.name, 'ex-cmp-name') : '');
}
actions['ex-stats'] = (el) => { closeSheet(); EX.name = el.dataset.name; EX.tab = 'summary'; EX.metric = 'heaviest'; EX.range = 'all'; openPage(pageExercise, 'me'); };
actions['ex-tab'] = (el) => { EX.tab = el.dataset.v; pageExercise(); };
actions['ex-metric'] = (el) => { EX.metric = el.dataset.v; pageExercise(); };
actions['ex-friend'] = (el) => { EX.friend = +el.dataset.v; pageExercise(); };
actions['ex-cmp-name'] = (el) => { EX.name = el.dataset.v; pageExercise(); };

async function pageExercises() {
  const ex = (await GET('/api/my-exercises')).exercises;
  let h = head('close-page', 'Tap one to see its chart', 'Exercises &amp; records', '');
  h += ex.length ? '<div class="plist">' + ex.map((e) => '<button class="prow" data-a="ex-stats" data-name="' + esc(e.name) + '">' + G.thumbFor(e.name) + '<span class="grow" style="min-width:0"><b>' + esc(e.name) + '</b><span class="m">' + e.times + ' workout' + (e.times === 1 ? '' : 's') + ' · last ' + fmtDate(e.last) + (e.heaviest ? ' · best ' + lbs(e.heaviest) + ' lb' : '') + '</span></span>' + I('next', 'go') + '</button>').join('') + '</div>'
    : '<div class="card muted">Finish a workout with your weights filled in and your exercises show up here.</div>';
  setPage(h);
}
actions.exercises = () => openPage(pageExercises, 'me');

// ------------------------------------------------------------------ Progress page extras
X.progressExtras = (prog) => {
  setTimeout(async () => {
    const slot = $('#px-slot'); if (!slot) return;
    try {
      const [ex, prof] = await Promise.all([GET('/api/my-exercises', { quiet: true }), GET('/api/profile', { quiet: true })]);
      const goal = prof.profile.goal_weight_lb, p = projection(prog.weights, goal);
      let h = '<div class="card"><h3>Goal date</h3><p style="line-height:1.5">' + projText(p, goal) + '</p><button class="btn alt sm" data-a="measure" style="margin-top:12px">Weight &amp; measurements</button></div>';
      if (ex.exercises.length) h += '<div class="card"><div class="row between"><h3 style="margin:0">Your lifts</h3><button class="linkbtn" data-a="exercises">See all</button></div>' + ex.exercises.slice(0, 5).map((e) => '<button class="mrow" data-a="ex-stats" data-name="' + esc(e.name) + '"><span class="grow"><b>' + esc(e.name) + '</b><span class="m">' + (e.heaviest ? 'Best ' + lbs(e.heaviest) + ' lb · ' : '') + 'last ' + fmtDate(e.last) + '</span></span>' + I('next', 'go') + '</button>').join('') + '</div>';
      slot.innerHTML = h;
    } catch (e) {}
  }, 0);
  return '<div id="px-slot"></div>';
};

// ------------------------------------------------------------------ measurements
const MS = [['weight', 'Weight', 'lb'], ['bodyfat_pct', 'Body fat', '%'], ['waist_in', 'Waist', 'in'], ['hips_in', 'Hips', 'in'], ['chest_in', 'Chest', 'in'], ['arm_in', 'Arms', 'in'], ['thigh_in', 'Thighs', 'in']];
let MSel = 'weight';
async function pageMeasure() {
  const [ws, ms, ph, prof] = await Promise.all([GET('/api/weights'), GET('/api/measurements'), GET('/api/photos').catch(() => ({ photos: [] })), GET('/api/profile')]);
  const m = MS.find((x) => x[0] === MSel), goal = prof.profile.goal_weight_lb;
  const photoDays = new Set(ph.photos.map((p) => p.date));
  const series = MSel === 'weight' ? ws.weights.map((w) => ({ date: w.date, v: w.weight_lb })) : ms.measurements.filter((x) => x[MSel] != null).map((x) => ({ date: x.date, v: x[MSel] })).sort((a, b) => (a.date < b.date ? -1 : 1));
  let h = head('close-page', 'Your body over time', 'Measurements', '<button class="sq" data-a="ms-add" aria-label="Log measurements">' + I('plus') + '</button>');
  if (ph.photos.length) h += '<div class="row between" style="margin:0 4px 8px"><span class="lbl" style="margin:0">Progress photos</span><button class="linkbtn" data-a="photos">See all</button></div><div class="pstrip2">' + ph.photos.slice(0, 4).map((p) => '<button data-a="ph-open" data-id="' + p.id + '"><img src="/api/photos/' + p.id + '/image?size=thumb" alt=""><span>' + day(p.date) + '</span></button>').join('') + '</div>';
  const last = series[series.length - 1], first = series[0];
  const p = MSel === 'weight' ? projection(ws.weights, goal) : null;
  h += '<div class="card"><div class="row between" style="align-items:flex-end"><div><div class="bignum">' + (last ? r0(last.v * 10) / 10 + '<small> ' + m[2] + '</small>' : '—') + '</div><div class="small muted">' + m[1] + (last ? ' · ' + day(last.date) : '') + (last && first && series.length > 1 ? ' · ' + (last.v - first.v > 0 ? '+' : '') + (r0((last.v - first.v) * 10) / 10) + ' ' + m[2] + ' since ' + day(first.date) : '') + '</div></div></div>' +
    lineChart(series, { goal: MSel === 'weight' ? goal : null, proj: p && p.date ? { date: p.date, v: goal } : null }) + chips(MS.map((x) => [x[0], x[1]]), MSel, 'ms-sel') +
    (MSel === 'weight' ? '<p class="small" style="margin-top:12px;line-height:1.5">' + projText(p, goal) + '</p>' : '') + '</div>';
  h += '<div class="lbl" style="margin:16px 4px 10px">History</div>';
  h += series.length ? '<div class="card tight">' + series.slice().reverse().slice(0, 40).map((x) => '<div class="entry"><div class="grow">' + fmtDate(x.date) + '</div>' + (photoDays.has(x.date) ? '<span class="muted" style="margin-right:8px">' + I('camera') + '</span>' : '') + '<b>' + (r0(x.v * 10) / 10) + ' ' + m[2] + '</b></div>').join('') + '</div>'
    : '<div class="card muted">Nothing logged for ' + m[1].toLowerCase() + ' yet. Tap + to add it.</div>';
  setPage(h);
}
actions.measure = () => openPage(pageMeasure, 'me');
actions['ms-sel'] = (el) => { MSel = el.dataset.v; pageMeasure(); };
actions['ms-add'] = () => sheet('<h2 class="title" style="font-size:22px">Log measurements</h2><p class="sub" style="margin-bottom:14px">Fill in only what you measured. Measure in the morning for the steadiest numbers.</p>' +
  '<div class="two"><div class="field"><label>Date</label><input id="ms-date" type="date" value="' + todayStr() + '"></div><div class="field"><label>Weight (lb)</label><input id="ms-weight" class="inputmono" type="number" step="0.1" inputmode="decimal"></div></div>' +
  '<div class="two"><div class="field"><label>Body fat (%)</label><input id="ms-bodyfat_pct" class="inputmono" type="number" step="0.1" inputmode="decimal"></div><div class="field"><label>Waist (in)</label><input id="ms-waist_in" class="inputmono" type="number" step="0.1" inputmode="decimal"></div></div>' +
  '<div class="two"><div class="field"><label>Hips (in)</label><input id="ms-hips_in" class="inputmono" type="number" step="0.1" inputmode="decimal"></div><div class="field"><label>Chest (in)</label><input id="ms-chest_in" class="inputmono" type="number" step="0.1" inputmode="decimal"></div></div>' +
  '<div class="two"><div class="field"><label>Arms (in)</label><input id="ms-arm_in" class="inputmono" type="number" step="0.1" inputmode="decimal"></div><div class="field"><label>Thighs (in)</label><input id="ms-thigh_in" class="inputmono" type="number" step="0.1" inputmode="decimal"></div></div>' +
  '<button class="btn block" data-a="ms-save">Save</button>');
actions['ms-save'] = async () => {
  const d = val('ms-date') || todayStr(), w = parseFloat(val('ms-weight')), b = { date: d }; let any = false;
  MS.slice(1).forEach((x) => { const v = parseFloat(val('ms-' + x[0])); if (v) { b[x[0]] = v; any = true; } });
  if (!w && !any) return toast('Fill in at least one number.');
  try { if (w) await POST('/api/weight', { weight_lb: w, date: d }); if (any) await POST('/api/measurements', b); closeSheet(); toast('Saved.'); pageMeasure(); } catch (e) { fail(e); }
};

// ------------------------------------------------------------------ friend profile
let FP = null;
async function pageFriend() {
  const p = await GET('/api/friends/' + FP + '/profile');
  let h = head('close-page', p.me ? 'Your profile' : 'Friend', esc(p.name), '');
  const hrs = p.weeks[p.weeks.length - 1].minutes / 60;
  h += '<div class="prof">' + avatar(p.name, p.role, FP).replace('class="av', 'class="av big') + '<div class="pstats"><div><b>' + p.workouts + '</b><span>workouts</span></div><div><b>' + p.streak + '</b><span>day streak</span></div><div><b>' + p.weeks[p.weeks.length - 1].workouts + '</b><span>this week</span></div></div></div>';
  const mx = Math.max(60, ...p.weeks.map((w) => w.minutes));
  h += '<div class="card"><div class="bignum">' + (hrs >= 1 ? hrs.toFixed(1) + '<small> hours</small>' : p.weeks[p.weeks.length - 1].minutes + '<small> min</small>') + '</div><div class="small muted">in the gym this week</div>' +
    '<div class="wkbars">' + p.weeks.map((w, i) => '<div><i style="height:' + Math.max(3, w.minutes / mx * 90) + 'px"' + (w.minutes ? '' : ' class="z"') + '></i>' + (i % 3 === 0 || i === p.weeks.length - 1 ? '<span>' + day(w.week) + '</span>' : '<span></span>') + '</div>').join('') + '</div><p class="small muted" style="font-size:12px">Hours per week, last 12 weeks</p></div>';
  if (p.plans.length) h += '<div class="lbl" style="margin:16px 4px 10px">Routines</div><div class="rgrid">' + p.plans.map((r, i) => '<div class="rbox"><b>' + (i + 1) + '. ' + esc(r.name) + '</b><span>' + r.exercises.length + ' exercises</span></div>').join('') + '</div>';
  if (!p.me && p.lifts.length) h += '<div class="lbl" style="margin:16px 4px 10px">Compare your strength</div><div class="card tight">' + p.lifts.slice(0, 8).map((n) => '<button class="mrow" data-a="cmp-open" data-name="' + esc(n) + '"><span class="grow"><b>' + esc(n) + '</b></span>' + I('next', 'go') + '</button>').join('') + '</div>';
  else if (!p.me && !p.shares_lifts) h += '<p class="small muted" style="margin:12px 4px">Lift comparing is turned off for one of you (Settings).</p>';
  if (p.recent.length) h += '<div class="lbl" style="margin:16px 4px 10px">Recent workouts</div><div class="card tight">' + p.recent.map((r) => '<div class="entry"><div class="grow"><b>' + esc(r.plan || 'Workout') + '</b><div class="small muted">' + fmtDate(r.date) + '</div></div><span class="small muted">' + (r.minutes || 0) + ' min</span></div>').join('') + '</div>';
  setPage(h);
}
actions['friend-profile'] = (el) => {
  FP = +el.dataset.id;
  if (FP === S.me.id) return G.go('me');
  openPage(pageFriend, 'friends');
};
actions['cmp-open'] = (el) => { EX.name = el.dataset.name; EX.tab = 'compare'; EX.friend = FP; openPage(pageExercise, 'friends'); };

// ------------------------------------------------------------------ favorite foods
let FAVS = new Set();
X.loadFavs = async () => { try { FAVS = new Set((await GET('/api/foods/favs', { quiet: true })).foods.map((f) => f.id)); } catch (e) {} };
X.loadFavs();
X.favBtn = (id) => '<button class="sq favbtn' + (FAVS.has(+id) ? ' on' : '') + '" data-a="fav" data-id="' + id + '" aria-label="' + (FAVS.has(+id) ? 'Remove from favorites' : 'Add to favorites') + '">' + IF('M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z') + '</button>';
actions.fav = async (el) => {
  const id = +el.dataset.id, on = FAVS.has(id);
  try {
    if (on) { await DEL('/api/foods/' + id + '/fav'); FAVS.delete(id); } else { await POST('/api/foods/' + id + '/fav'); FAVS.add(id); }
    el.classList.toggle('on', !on); toast(on ? 'Removed from favorites.' : '★ Added to favorites.');
  } catch (e) { fail(e); }
};

// ------------------------------------------------------------------ settings: appearance, lift sharing, water reminders
const isAuto = () => { try { return !!localStorage.getItem('gp_auto'); } catch (e) { return false; } };
const sysTheme = () => (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
function setMode(m) {
  try { if (m === 'auto') { localStorage.setItem('gp_auto', '1'); } else localStorage.removeItem('gp_auto'); } catch (e) {}
  G.applyTheme(m === 'auto' ? sysTheme() : m);
  if (m === 'auto') { try { localStorage.setItem('gp_auto', '1'); } catch (e) {} }
}
if (window.matchMedia) {
  const mq = matchMedia('(prefers-color-scheme: light)');
  const onChange = () => { if (isAuto()) { G.applyTheme(sysTheme()); try { localStorage.setItem('gp_auto', '1'); } catch (e) {} } };
  if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
}
X.settingsExtras = (p) => {
  const mode = isAuto() ? 'auto' : G.curTheme();
  const hours = []; for (let i = 5; i <= 23; i++) hours.push(('0' + i).slice(-2) + ':00');
  const hsel = (id, v) => '<select id="' + id + '" class="wsel">' + hours.map((x) => '<option' + (x === v ? ' selected' : '') + ' value="' + x + '">' + new Date(2000, 0, 1, +x.slice(0, 2)).toLocaleTimeString(undefined, { hour: 'numeric' }) + '</option>').join('') + '</select>';
  return '<div class="card"><b>Appearance</b><div class="seg3" style="margin-top:10px">' + [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map((m) => '<button data-a="set-mode" data-v="' + m[0] + '" class="' + (mode === m[0] ? 'on' : '') + '">' + m[1] + '</button>').join('') + '</div><div class="small muted" style="font-size:12px">Automatic follows your phone\'s light or dark setting.</div></div>' +
    (window.GP_NATIVE ? '' : '<div class="card"><div class="row between" style="gap:14px"><div><b>Water reminders</b><div class="small muted" style="font-size:12px;margin-top:2px;line-height:1.4">A nudge every 2 hours, only when you\'re behind on water</div></div><label class="sw"><input type="checkbox" id="wr-on"' + (p.water_remind ? ' checked' : '') + '><i></i></label></div>' +
    '<div class="row gap8" style="margin-top:12px;align-items:center"><span class="small muted">From</span>' + hsel('wr-from', p.water_from || '09:00') + '<span class="small muted">to</span>' + hsel('wr-to', p.water_to || '20:00') + '</div></div>') +   // no reminders in the iPhone app yet
    '<div class="card"><div class="row between" style="gap:14px"><div><b>Let friends compare lifts</b><div class="small muted" style="font-size:12px;margin-top:2px;line-height:1.4">Friends can see your best weights on exercises you both do. Turning it off hides yours and theirs.</div></div><label class="sw"><input type="checkbox" id="share-sw"' + (p.share_lifts === 0 ? '' : ' checked') + '><i></i></label></div></div>';
};
actions['set-mode'] = (el) => { setMode(el.dataset.v); document.querySelectorAll('[data-a=set-mode]').forEach((b) => b.classList.toggle('on', b === el)); };
document.addEventListener('change', async (ev) => {
  const t = ev.target; if (!t || !t.id) return;
  if (t.id === 'wr-on' || t.id === 'wr-from' || t.id === 'wr-to') {
    try {
      const r = await PUT('/api/prefs/water', { on: $('#wr-on').checked, from: val('wr-from'), to: val('wr-to') });
      if (t.id === 'wr-on') toast(r.on ? 'Water reminders on. Make sure alerts are allowed above.' : 'Water reminders off.');
    } catch (e) { fail(e); }
  }
  if (t.id === 'share-sw') { try { await PUT('/api/prefs/sharing', { share_lifts: t.checked }); toast(t.checked ? 'Friends can compare lifts with you.' : 'Lift comparing is off.'); } catch (e) { fail(e); } }
});
// ------------------------------------------------------------------ one day (tap a date on Today)
let DAY = null;
async function pageDay() {
  const d = await GET('/api/day?date=' + DAY), dt = new Date(DAY + 'T12:00:00'), future = DAY > todayStr();
  const title = DAY === todayStr() ? 'Today' : dt.toLocaleDateString(undefined, { weekday: 'long' });
  let h = head('close-page', dt.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }), title,
    '<div class="daynav"><button class="sq" data-a="day-step" data-n="-1" aria-label="Day before">' + I('back') + '</button><button class="sq" data-a="day-step" data-n="1" aria-label="Day after">' + I('next') + '</button></div>');
  const left = d.calorie_goal - d.totals.calories;
  h += '<div class="dtiles">' + (S.food === false ? '' : '<div><b>' + (d.totals.calories ? r0(d.totals.calories).toLocaleString() : '—') + '</b><span>calories</span></div>') + '<div><b>' + r0(d.water_oz) + '</b><span>of ' + d.water_goal_oz + ' oz water</span></div><div><b>' + (d.weight_lb != null ? lbs(d.weight_lb) : d.steps != null ? d.steps.toLocaleString() : '—') + '</b><span>' + (d.weight_lb != null ? 'lb' : 'steps') + '</span></div></div>';
  // workouts
  const sched = (S.schedule || {})[String((dt.getDay() + 6) % 7)];
  h += '<div class="card"><h3>Workout</h3>';
  if (d.sessions.length) {
    h += d.sessions.map((s) => '<div class="row between" style="margin:2px 0 4px"><b>' + esc(s.plan || 'Workout') + '</b><span class="small muted">' + s.minutes + ' min · ' + new Date(s.started_at * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + '</span></div>' +
      '<div class="row gap8" style="margin:6px 0 8px"><button class="btn alt sm" data-a="repeat-workout" data-id="' + s.id + '">Do it again</button><button class="btn alt sm" data-a="share-session" data-id="' + s.id + '" data-date="' + DAY + '">' + I('share') + ' Share</button></div>' +
      s.exercises.map((e) => '<button class="dex mrow" ' + (e.kind === 'sets' ? 'data-a="ex-stats" data-name="' + esc(e.name) + '"' : 'disabled') + '><span class="grow"><b>' + esc(e.name) + '</b><span>' +
        (e.kind === 'sets' ? (e.sets.length ? e.sets.map((x) => (x.kind ? x.kind.toUpperCase() + ' ' : '') + (x.weight_lb ? lbs(x.weight_lb) + '×' : '') + x.reps + (x.rpe ? ' @' + x.rpe : '') + (x.is_pr ? '★' : '')).join(' · ') : e.sets_done + ' of ' + e.sets_total + ' sets') : (e.note ? esc(e.note) : Math.round(e.seconds / 60) + ' min')) + '</span></span>' + (e.kind === 'sets' ? I('next', 'go') : '') + '</button>').join('')).join('<div class="hr"></div>');
  } else if (sched === 'rest') h += '<p class="muted">Rest day on your schedule.</p>';
  else if (sched) h += '<p class="muted">' + (future ? 'Planned: ' : 'Scheduled but not done: ') + '<b class="soft">' + esc(sched) + '</b></p>';
  else h += '<p class="muted">' + (future ? 'Nothing planned yet. Set up your week on Train.' : 'No workout logged.') + '</p>';
  h += '</div>';
  // food
  if (S.food !== false) {
  h += '<div class="card"><div class="row between"><h3 style="margin:0">Food</h3><button class="linkbtn" data-a="day-food">Open in Food</button></div>';
  if (d.totals.calories) {
    h += '<p class="small muted" style="margin:4px 0 6px">' + r0(d.totals.calories).toLocaleString() + ' of ' + r0(d.calorie_goal).toLocaleString() + ' cal · ' + (left >= 0 ? r0(left).toLocaleString() + ' left' : r0(-left).toLocaleString() + ' over') + ' · P ' + r0(d.totals.protein) + 'g · C ' + r0(d.totals.carbs) + 'g · F ' + r0(d.totals.fat) + 'g</p>' +
      ['breakfast', 'lunch', 'dinner', 'snacks'].filter((m) => d.meals[m]).map((m) => '<div class="dex"><div class="row between"><b style="text-transform:capitalize">' + m + '</b><b>' + r0(d.meals[m].calories).toLocaleString() + ' cal</b></div><span>' + esc(d.meals[m].items.join(', ')) + '</span></div>').join('');
  } else h += '<p class="muted" style="margin-top:6px">Nothing logged.</p>';
  h += '</div>';
  }
  if (d.photos) h += '<button class="btn alt block" data-a="photos">' + I('camera') + ' ' + d.photos + ' progress photo' + (d.photos === 1 ? '' : 's') + ' this day</button>';
  setPage(h);
}
actions['day-open'] = (el) => { DAY = el.dataset.d; openPage(pageDay, 'today'); };
actions['day-step'] = (el) => { DAY = shiftDate(DAY, +el.dataset.n); pageDay(); };
actions['day-food'] = () => { S.foodDate = DAY; G.closePage(); G.go('food'); };

})();
