/* GymPulse: meal pages, nutrition details, recipes with photos and ingredients,
   and the progress photos page. Loads after features.js and plugs in through window.GP. */
(function () {
'use strict';
const G = window.GP;
if (!G) return;
const { S, actions, GET, POST, PUT, DEL, toast, fail, val, esc, I, IF, sheet, closeSheet, openPage, setPage, todayStr, shiftDate, fmtDate, ago, r0, $, NUT, nfmt, cap, MEAL_NAMES, FOODS, defaultMeal } = G;
const X = window.GPX = window.GPX || {};
const HEART = 'M12 21s-7-4.5-9.5-9A5.5 5.5 0 0112 6a5.5 5.5 0 019.5 6C19 16.5 12 21 12 21z';
const CAMERA = 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z';
const sum = (list, k) => list.reduce((a, e) => a + (e[k] || 0), 0);
const unit = (n) => (n[3] === 'cal' ? ' cal' : n[3] === 'mg' ? ' mg' : 'g');
const dayLabel = (d) => (d === todayStr() ? 'Today · ' : '') + new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
// Header for full pages: back button, small line, big title, extra buttons on the right.
const head = (back, eb, title, right) => '<div class="ph pg"><button class="sq" data-a="' + back + '" aria-label="Back">' + I('back') + '</button><div class="grow" style="min-width:0">' + (eb ? '<div class="eb">' + eb + '</div>' : '') + '<h1>' + title + '</h1></div>' + (right ? '<div class="r">' + right + '</div>' : '') + '</div>';
const dayNav = (act) => '<div class="daynav"><button class="sq" data-a="' + act + '" data-d="-1" aria-label="Previous day">' + I('back') + '</button><button class="sq" data-a="' + act + '" data-d="1" aria-label="Next day">' + I('next') + '</button></div>';
const facts = (obj, k) => '<div class="facts">' + NUT.map((n) => '<div><span>' + n[1] + '</span><b>' + nfmt((obj[n[0]] || 0) * (k == null ? 1 : k)) + unit(n) + '</b></div>').join('') + '</div>';
// Calories from protein, carbs and fat as one striped bar.
function macroSplit(t) {
  const p = (t.protein || 0) * 4, c = (t.carbs || 0) * 4, f = (t.fat || 0) * 9, all = p + c + f;
  if (!all) return '';
  const pc = (x) => Math.round(x / all * 100);
  return '<div class="split"><i class="sp" style="width:' + pc(p) + '%"></i><i class="sc" style="width:' + pc(c) + '%"></i><i class="sf" style="width:' + (100 - pc(p) - pc(c)) + '%"></i></div>' +
    '<div class="splitkey"><span><i class="sp"></i>Protein ' + pc(p) + '%</span><span><i class="sc"></i>Carbs ' + pc(c) + '%</span><span><i class="sf"></i>Fat ' + (100 - pc(p) - pc(c)) + '%</span></div>';
}

// =================================================================== meal page
let mealName = 'breakfast';
const ENTRIES = {};
async function pageMeal() {
  const meal = mealName;
  const [d, ml] = await Promise.all([GET('/api/diary?date=' + S.foodDate), GET('/api/meals').catch(() => ({ meals: [] }))]);
  const es = d.entries.filter((e) => e.meal === meal), g = d.goals;
  const t = {}; NUT.forEach((n) => { t[n[0]] = sum(es, n[0]); });
  es.forEach((e) => { ENTRIES[e.id] = e; });
  let h = head('close-page', esc(dayLabel(S.foodDate)), esc(cap(meal)), dayNav('meal-day'));
  h += '<div class="kcal"><div class="l">' + esc(cap(meal)) + ' calories</div><div class="big">' + nfmt(t.calories) + '</div>' +
    '<div class="ft"><span>' + (g.calories ? Math.round(t.calories / g.calories * 100) : 0) + '% of your ' + nfmt(g.calories) + ' cal day</span><span>Day so far ' + nfmt(d.totals.calories) + '</span></div>' +
    (t.calories ? '<div style="margin-top:14px">' + macroSplit(t) + '</div>' : '') + '</div>';
  h += '<div class="qt stat mac">' + G.nutTile('Protein', t.protein, g.protein, 'g', 'c2') + G.nutTile('Carbs', t.carbs, g.carbs, 'g', 'c1') + G.nutTile('Fat', t.fat, g.fat, 'g', 'c3') + '</div>';
  h += '<div class="qt stat mac sm3">' + G.nutTile('Fiber', t.fiber, g.fiber, 'g', 'c3') + G.nutTile('Sugar', t.sugar, g.sugar, 'g', 'c3') + G.nutTile('Sodium', t.sodium, g.sodium, 'mg', 'c3') + '</div>';
  h += '<div class="lbl" style="margin:18px 4px 10px">Foods</div>';
  if (es.length) {
    h += '<div class="plist">' + es.map((e) => '<button class="frow" data-a="entry" data-id="' + e.id + '"><span class="grow" style="min-width:0"><b>' + esc(e.name) + '</b>' +
      '<span class="m">' + r0(e.servings * 100) / 100 + ' × ' + esc(e.serving || 'serving') + '</span>' +
      '<span class="m">P ' + nfmt(e.protein) + 'g · C ' + nfmt(e.carbs) + 'g · F ' + nfmt(e.fat) + 'g' + (e.fiber ? ' · Fiber ' + nfmt(e.fiber) + 'g' : '') + '</span></span><span class="kc">' + nfmt(e.calories) + '<small>cal</small></span></button>').join('') + '</div>';
  } else h += '<div class="card muted" style="text-align:center">Nothing in ' + esc(meal) + ' yet.</div>';
  h += '<button class="btn block big" data-a="add-food" data-meal="' + meal + '">' + I('plus') + ' Add food</button>';
  h += '<div class="row gap8 wrap" style="margin:12px 0"><button class="btn alt sm" data-a="meal-copy">Copy yesterday\'s ' + esc(meal) + '</button>' + (es.length ? '<button class="btn alt sm" data-a="meal-save-one">Save as a meal</button>' : '') + '</div>';
  if (ml.meals.length) h += '<div class="card"><div class="eyebrow" style="font-size:11px;margin-bottom:6px">Quick add a saved meal</div>' + ml.meals.map((m) => '<div class="entry" style="border:0;padding:6px 0"><div class="grow"><b>' + esc(m.name) + '</b><div class="small muted">' + m.items.length + ' item' + (m.items.length === 1 ? '' : 's') + ' · ' + m.calories + ' cal</div></div><button class="btn sm" data-a="meal-quick" data-id="' + m.id + '">Add</button></div>').join('') + '</div>';
  h += '<button class="btn outline block" data-a="nutrition" style="margin-bottom:12px">Full nutrition for the day</button>';
  setPage(h);
}
actions['meal-page'] = (el) => { mealName = el.dataset.m; openPage(pageMeal, 'food'); };
actions['meal-day'] = (el) => { S.foodDate = shiftDate(S.foodDate, +el.dataset.d); pageMeal(); };
actions['meal-copy'] = async () => {
  try { const r = await POST('/api/diary/copy', { from: shiftDate(S.foodDate, -1), to: S.foodDate, meal: mealName }); toast(r.added ? 'Copied ' + r.added + ' item' + (r.added === 1 ? '' : 's') + '.' : 'Nothing was in ' + mealName + ' the day before.'); pageMeal(); } catch (e) { fail(e); }
};
actions['meal-save-one'] = () => sheet('<h2 class="title" style="font-size:22px">Save as a meal</h2><p class="sub" style="margin-bottom:14px">Add this whole ' + esc(mealName) + ' again later in one tap.</p><div class="field"><label>Name</label><input id="sm1-name" placeholder="e.g. My usual ' + esc(mealName) + '"></div><button class="btn block" data-a="meal-save-one-go">Save</button>');
actions['meal-save-one-go'] = async () => { try { await POST('/api/meals', { name: val('sm1-name'), meal: mealName, date: S.foodDate }); closeSheet(); toast('Saved.'); pageMeal(); } catch (e) { fail(e); } };
actions['meal-quick'] = async (el) => { try { await POST('/api/meals/' + el.dataset.id + '/log', { meal: mealName, date: S.foodDate }); toast('Added.'); pageMeal(); } catch (e) { fail(e); } };

// edit one entry: servings, move meal, remove
let entryMeal = null;
function entrySheet(e) {
  entryMeal = e.meal;
  const per = {}; NUT.forEach((n) => { per[n[0]] = (e[n[0]] || 0) / (e.servings || 1); });
  sheet('<h2 class="title" style="font-size:22px">' + esc(e.name) + '</h2><p class="sub" style="margin-bottom:14px">1 serving = ' + esc(e.serving || 'serving') + '</p>' +
    '<div class="field"><label>Servings</label><input id="en-srv" class="inputmono" type="number" step="0.25" inputmode="decimal" value="' + r0(e.servings * 100) / 100 + '"></div><div id="en-facts"></div>' +
    '<div class="flabel" style="margin-top:12px">Meal</div><div class="chips" style="flex-wrap:wrap;overflow:visible" id="en-meals">' + MEAL_NAMES.map((m) => '<button data-a="entry-meal" data-m="' + m + '" class="' + (m === e.meal ? 'on' : '') + '" style="text-transform:capitalize">' + m + '</button>').join('') + '</div>' +
    '<button class="btn block" data-a="entry-save" data-id="' + e.id + '">Save changes</button><div style="height:10px"></div><button class="btn danger block" data-a="entry-del" data-id="' + e.id + '">Remove from ' + esc(e.meal) + '</button>');
  const upd = () => { const b = $('#en-facts'); if (b) b.innerHTML = facts(per, parseFloat(val('en-srv')) || 0); };
  upd(); $('#en-srv').addEventListener('input', upd);
}
actions.entry = (el) => { const e = ENTRIES[el.dataset.id]; if (e) entrySheet(e); };
actions['entry-meal'] = (el) => { entryMeal = el.dataset.m; document.querySelectorAll('#en-meals button').forEach((b) => b.classList.toggle('on', b.dataset.m === entryMeal)); };
actions['entry-save'] = async (el) => {
  const s = parseFloat(val('en-srv')); if (!s) return toast('Type how many servings.');
  try { await PUT('/api/diary/' + el.dataset.id, { servings: s, meal: entryMeal }); closeSheet(); toast('Saved.'); G.refreshView(); } catch (e) { fail(e); }
};
actions['entry-del'] = async (el) => { try { await DEL('/api/diary/' + el.dataset.id); closeSheet(); toast('Removed.'); G.refreshView(); } catch (e) { fail(e); } };

// =================================================================== nutrition for the day
async function pageNutrition() {
  const d = await GET('/api/diary?date=' + S.foodDate), t = d.totals, g = d.goals;
  let h = head('close-page', esc(dayLabel(S.foodDate)), 'Nutrition', dayNav('nut-day'));
  h += '<div class="kcal"><div class="l">Calories</div><div class="big">' + nfmt(t.calories) + '<small style="font-size:20px;opacity:.75"> / ' + nfmt(g.calories) + '</small></div>' + macroSplit(t) +
    '<div class="nt" style="margin-top:12px">' + G.goalNote(g) + '</div></div>';
  h += '<div class="card ntable"><div class="nth"><span>Nutrient</span><span>Eaten</span><span>Goal</span><span>Left</span></div>' + NUT.map((n) => {
    const have = t[n[0]] || 0, goal = g[n[0]] || 0, left = goal - have, lim = n[0] === 'sugar' || n[0] === 'sodium';
    return '<div class="ntr"><div class="ntl"><b>' + n[1] + '</b><span>' + nfmt(have) + '</span><span>' + nfmt(goal) + '</span><span class="' + (left < 0 ? 'over' : '') + '">' + (left < 0 ? '+' + nfmt(-left) : nfmt(left)) + '</span></div><div class="bar8"><i style="width:' + Math.min(100, goal ? have / goal * 100 : 0) + '%' + (left < 0 && lim ? ';background:var(--text)' : '') + '"></i></div></div>';
  }).join('') + '<p class="small muted" style="margin-top:12px;font-size:13px;line-height:1.45">Units: calories, grams, and milligrams for sodium. Sugar and sodium are limits to stay under. Fiber goal is 14 g for every 1,000 cal (USDA guideline). Sodium limit is 2,300 mg (FDA).</p></div>';
  h += '<div class="card"><h3>By meal</h3>' + MEAL_NAMES.map((m) => {
    const es = d.entries.filter((e) => e.meal === m), c = sum(es, 'calories');
    return '<button class="mrow" data-a="meal-page" data-m="' + m + '"><span class="grow"><b style="text-transform:capitalize">' + m + '</b><span class="m">' + (es.length ? 'P ' + nfmt(sum(es, 'protein')) + 'g · C ' + nfmt(sum(es, 'carbs')) + 'g · F ' + nfmt(sum(es, 'fat')) + 'g' : 'Nothing logged') + '</span><i class="tb"><i style="width:' + (t.calories ? c / t.calories * 100 : 0) + '%"></i></i></span><span class="kc">' + nfmt(c) + '<small>cal</small></span>' + I('next', 'go') + '</button>';
  }).join('') + '</div>';
  const top = d.entries.slice().sort((a, b) => b.calories - a.calories).slice(0, 5);
  if (top.length) h += '<div class="card"><h3>Biggest calories today</h3>' + top.map((e) => '<div class="entry"><div class="grow"><b>' + esc(e.name) + '</b><div class="small muted" style="text-transform:capitalize">' + esc(e.meal) + '</div></div><b>' + nfmt(e.calories) + ' cal</b></div>').join('') + '</div>';
  setPage(h);
}
actions.nutrition = () => openPage(pageNutrition, 'food');
actions['nut-day'] = (el) => { S.foodDate = shiftDate(S.foodDate, +el.dataset.d); pageNutrition(); };

// =================================================================== recipes
const rImg = (r) => '/api/recipes/' + r.id + '/photo?v=' + r.photo;
const rTime = (r) => r.prep_minutes || r.cook_minutes ? [r.prep_minutes ? r.prep_minutes + ' min prep' : '', r.cook_minutes ? r.cook_minutes + ' min cook' : ''].filter(Boolean).join(' · ') : r.minutes ? r.minutes + ' min' : '';
async function pageRecipes() {
  const all = (await GET('/api/recipes')).recipes, f = S.recipeFilter;
  const list = all.filter((x) => f === 'all' || (f === 'mine' && x.mine) || (f === 'quick' && x.minutes > 0 && x.minutes <= 20) || (f === 'protein' && x.protein >= 30) || (f === 'saved' && x.cheered));
  let h = head('close-page', 'From you and your friends', 'Recipes', '<button class="btn sm" data-a="recipe-new">' + I('plus') + ' New</button>');
  h += '<div class="chips">' + [['all', 'All'], ['mine', 'Mine'], ['quick', 'Quick'], ['protein', 'High protein'], ['saved', 'Saved']].map((c) => '<button data-a="rfilter2" data-f="' + c[0] + '" class="' + (f === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('') + '</div>';
  if (!list.length) h += '<div class="card muted">' + (all.length ? 'Nothing matches that filter.' : 'No recipes yet. Add your favorite healthy meal and your friends will see it.') + '</div>';
  h += list.map((x) => '<button class="rcard" data-a="recipe-open" data-id="' + x.id + '">' + (x.photo ? '<img src="' + rImg(x) + '" alt="" loading="lazy">' : '<span class="rph">' + I('food') + '</span>') +
    '<span class="rb"><b>' + esc(x.title) + '</b><span class="m">by ' + (x.mine ? 'you' : esc(x.owner)) + (rTime(x) ? ' · ' + rTime(x) : '') + ' · serves ' + x.servings + '</span>' +
    '<span class="rn"><span><b>' + nfmt(x.calories) + '</b> cal</span><span><b>' + nfmt(x.protein) + 'g</b> protein</span><span><b>' + nfmt(x.carbs) + 'g</b> carbs</span><span><b>' + nfmt(x.fat) + 'g</b> fat</span></span>' +
    '<span class="m">per serving' + (x.cheers ? ' · ♥ ' + x.cheers : '') + '</span></span></button>').join('');
  setPage(h);
}
let RVIEW = 'one', LASTR = null;
actions.rview = (el) => { RVIEW = el.dataset.v; pageRecipe(el.dataset.id); };
async function pageRecipe(id) {
  const d = await GET('/api/recipes/' + id), r = d.recipe;
  const lines = (t) => (t || '').split('\n').map((x) => x.trim()).filter(Boolean);
  let h = head('recipes', 'by ' + (r.mine ? 'you' : esc(r.owner)), esc(r.title), '');
  if (r.photo) h += '<img class="rhero" src="' + rImg(r) + '" alt="' + esc(r.title) + '">';
  if (r.description) h += '<p class="rdesc">' + esc(r.description) + '</p>';
  h += '<div class="rmeta"><span>Serves <b>' + r.servings + '</b></span>' + (r.prep_minutes ? '<span>Prep <b>' + r.prep_minutes + ' min</b></span>' : '') + (r.cook_minutes ? '<span>Cook <b>' + r.cook_minutes + ' min</b></span>' : '') + (r.minutes ? '<span>Total <b>' + r.minutes + ' min</b></span>' : '') + '</div>';
  LASTR = r;
  const k = RVIEW === 'whole' ? (r.servings || 1) : 1;
  h += '<div class="seg" style="margin:16px 0 10px">' + [['one', 'Per serving'], ['whole', 'Whole recipe']].map((v) => '<button data-a="rview" data-v="' + v[0] + '" data-id="' + r.id + '" class="' + (RVIEW === v[0] ? 'on' : '') + '">' + v[1] + '</button>').join('') + '</div>' +
    '<div class="qt stat ctr"><div class="c1"><span class="n">' + nfmt(r.calories * k) + '</span><small>calories</small></div><div class="c2"><span class="n">' + nfmt(r.protein * k) + 'g</span><small>protein</small></div><div class="c3"><span class="n">' + nfmt(r.carbs * k) + 'g</span><small>carbs</small></div></div>' +
    '<div class="card tight rsmall"><span>Fat <b>' + nfmt(r.fat * k) + 'g</b></span><span>Fiber <b>' + nfmt(r.fiber * k) + 'g</b></span><span>Sugar <b>' + nfmt(r.sugar * k) + 'g</b></span><span>Sodium <b>' + nfmt(r.sodium * k) + 'mg</b></span></div>';
  const extra = lines(r.ingredients);
  if (r.items.length || extra.length) h += '<div class="card"><h3>Ingredients</h3>' + r.items.map((it) => '<div class="entry"><div class="grow"><b>' + esc(it.name) + '</b><div class="small muted">' + r0(it.servings * 100) / 100 + ' × ' + esc(it.serving) + '</div></div><span class="small muted">' + nfmt(it.calories * it.servings) + ' cal</span></div>').join('') +
    extra.map((x) => '<div class="entry"><div class="grow">' + esc(x) + '</div></div>').join('') + '</div>';
  const st = lines(r.steps);
  if (st.length) h += '<div class="card"><h3>How to make it</h3>' + st.map((x, i) => '<div class="rstep"><span class="num">' + (i + 1) + '</span><p>' + esc(x) + '</p></div>').join('') + '</div>';
  h += '<button class="btn block big" data-a="recipe-log-sheet" data-id="' + r.id + '">' + I('plus') + ' Add to my food diary</button>';
  h += '<div class="row gap8" style="margin:12px 0"><button class="btn alt" style="flex:1" data-a="recipe-grocery" data-id="' + r.id + '">Add to grocery list</button><button class="sq" data-a="recipe-cheer2" data-id="' + r.id + '" style="width:56px;height:56px;' + (r.cheered ? 'background:var(--P2);color:#fff' : '') + '" aria-label="' + (r.cheered ? 'Saved' : 'Save') + '">' + IF(HEART) + '</button></div>';
  h += '<div class="card"><h3>Tips' + (d.tips.length ? ' (' + d.tips.length + ')' : '') + '</h3>' + d.tips.map((t) => '<div class="entry"><div class="grow"><b>' + esc(t.username) + '</b> ' + esc(t.text) + '<div class="small muted">' + ago(t.created_at) + '</div></div>' + (r.mine || t.user_id === S.me.id ? '<button class="linkbtn" data-a="tip-del2" data-id="' + t.id + '" data-rid="' + r.id + '">Delete</button>' : '') + '</div>').join('') +
    '<div class="row gap8" style="margin-top:10px"><input id="tip" placeholder="Share a tip, like a swap or a shortcut"><button class="btn alt sm" data-a="tip-send2" data-id="' + r.id + '">Send</button></div></div>';
  if (r.mine) h += '<div class="row gap8" style="margin-bottom:12px"><button class="btn alt" style="flex:1" data-a="recipe-edit" data-id="' + r.id + '">Edit</button><button class="btn danger" style="flex:1" data-a="recipe-del2" data-id="' + r.id + '">Delete</button></div>';
  setPage(h);
}
actions.recipes = () => openPage(pageRecipes, 'food');
actions.rfilter2 = (el) => { S.recipeFilter = el.dataset.f; pageRecipes(); };
actions['recipe-open'] = (el) => { const id = el.dataset.id; openPage(() => pageRecipe(id), 'food'); };
actions['recipe-cheer2'] = async (el) => { await POST('/api/recipes/' + el.dataset.id + '/cheer'); pageRecipe(el.dataset.id); };
actions['tip-send2'] = async (el) => { try { await POST('/api/recipes/' + el.dataset.id + '/tips', { text: val('tip') }); pageRecipe(el.dataset.id); } catch (e) { fail(e); } };
actions['tip-del2'] = async (el) => { if (confirm('Delete this tip?')) { await DEL('/api/recipes/' + el.dataset.rid + '/tips/' + el.dataset.id); pageRecipe(el.dataset.rid); } };
actions['recipe-del2'] = async (el) => { if (confirm('Delete this recipe?')) { await DEL('/api/recipes/' + el.dataset.id); toast('Recipe deleted.'); openPage(pageRecipes, 'food'); } };
let logMeal = null;
actions['recipe-log-sheet'] = (el) => {
  logMeal = defaultMeal();
  const rn = (LASTR && +LASTR.id === +el.dataset.id && LASTR.servings) || 1;
  sheet('<h2 class="title" style="font-size:22px">Add to my diary</h2><p class="sub" style="margin-bottom:14px">' + esc(dayLabel(S.foodDate)) + '</p><div class="flabel">Meal</div><div class="chips" style="flex-wrap:wrap;overflow:visible" id="rl-meals">' + MEAL_NAMES.map((m) => '<button data-a="rl-meal" data-m="' + m + '" class="' + (m === logMeal ? 'on' : '') + '" style="text-transform:capitalize">' + m + '</button>').join('') + '</div>' +
    '<div class="two"><div class="field"><label>How much?</label><input id="rl-srv" class="inputmono" type="number" step="0.25" inputmode="decimal" value="1"></div>' +
    '<div class="field"><label>Measured in</label><select id="rl-unit" style="font-weight:700"><option value="1"' + (RVIEW === 'whole' ? '' : ' selected') + '>servings</option><option value="' + rn + '"' + (RVIEW === 'whole' ? ' selected' : '') + '>whole recipe</option></select></div></div>' +
    '<div id="rl-facts"></div><button class="btn block" data-a="rl-go" data-id="' + el.dataset.id + '">Add</button>');
  const upd = () => { const b = $('#rl-facts'); if (b && LASTR) b.innerHTML = facts(LASTR, rlAmount()); };
  upd(); ['rl-srv', 'rl-unit'].forEach((i) => { const x = $('#' + i); if (x) { x.addEventListener('input', upd); x.addEventListener('change', upd); } });
};
const rlAmount = () => (parseFloat(val('rl-srv')) || 0) * (parseFloat(val('rl-unit')) || 1);
actions['rl-meal'] = (el) => { logMeal = el.dataset.m; document.querySelectorAll('#rl-meals button').forEach((b) => b.classList.toggle('on', b.dataset.m === logMeal)); };
actions['rl-go'] = async (el) => { try { await POST('/api/recipes/' + el.dataset.id + '/log', { meal: logMeal, servings: Math.round(rlAmount() * 100) / 100 || 1, date: S.foodDate }); closeSheet(); toast('Added to ' + logMeal + '.'); } catch (e) { fail(e); } };

// ---- recipe editor (a full page, so there is room for ingredients) ----
let RD = null;
function readRD() {
  if (!RD || !$('#rd-title')) return;
  RD.title = val('rd-title'); RD.description = val('rd-desc'); RD.servings = val('rd-serv'); RD.prep_minutes = val('rd-prep'); RD.cook_minutes = val('rd-cook');
  RD.ingredients = val('rd-ing'); RD.steps = val('rd-steps'); RD.shared = $('#rd-share').checked;
  document.querySelectorAll('.rd-amt').forEach((inp) => { const it = RD.items[+inp.dataset.i]; if (it) it.servings = parseFloat(inp.value) || 0; });
}
function rdTotals() {
  const per = {}, sv = Math.max(1, parseInt(RD.servings, 10) || 1);
  NUT.forEach((n) => { per[n[0]] = RD.items.reduce((a, it) => a + (it[n[0]] || 0) * (it.servings || 0), 0) / sv; });
  return per;
}
function renderEditor() {
  S.pageFn = renderEditor;
  const r = RD, per = rdTotals();
  const photo = r.photoUrl ? '<img src="' + r.photoUrl + '" alt="">' : r.hadPhoto && !r.dropPhoto ? '<img src="/api/recipes/' + r.id + '/photo?v=' + r.photo + '" alt="">' : '<span>' + IF(CAMERA) + 'Add a photo</span>';
  let h = head(r.id ? 'recipe-open" data-id="' + r.id : 'recipes', r.id ? 'Edit recipe' : 'New recipe', r.title ? esc(r.title) : 'Recipe', '');
  h += '<button class="rphoto" data-a="rd-photo">' + photo + '</button><input type="file" id="rd-file" accept="image/*" hidden>' +
    ((r.photoUrl || (r.hadPhoto && !r.dropPhoto)) ? '<div class="row gap8" style="margin:-4px 0 14px"><button class="btn alt sm" data-a="rd-photo">Change photo</button><button class="btn alt sm" data-a="rd-photo-x">Remove photo</button></div>' : '');
  h += '<div class="field"><label>Title</label><input id="rd-title" value="' + esc(r.title) + '" placeholder="e.g. Chicken burrito bowl"></div>' +
    '<div class="field"><label>Short description</label><textarea id="rd-desc" style="min-height:70px" placeholder="What makes it good, who it\'s for">' + esc(r.description) + '</textarea></div>' +
    '<div class="three"><div class="field"><label>Servings</label><input id="rd-serv" class="inputmono" type="number" inputmode="numeric" min="1" value="' + esc(r.servings) + '"></div><div class="field"><label>Prep (min)</label><input id="rd-prep" class="inputmono" type="number" inputmode="numeric" value="' + esc(r.prep_minutes || '') + '"></div><div class="field"><label>Cook (min)</label><input id="rd-cook" class="inputmono" type="number" inputmode="numeric" value="' + esc(r.cook_minutes || '') + '"></div></div>';
  h += '<div class="lbl" style="margin:8px 4px 10px">Ingredients</div><div class="plist">' + (r.items.length ? r.items.map((it, i) => '<div class="irow"><span class="grow" style="min-width:0"><b>' + esc(it.name) + '</b><span class="m">1 serving = ' + esc(it.serving) + ' · ' + nfmt(it.calories) + ' cal</span><span class="m"><b class="soft">Using ' + (r0(it.servings * 100) / 100) + ' serving' + (it.servings === 1 ? '' : 's') + (G.gramsOf(it.serving) ? ' (' + G.fmtWeight(G.gramsOf(it.serving) * it.servings) + ')' : '') + ' = ' + nfmt((it.calories || 0) * (it.servings || 0)) + ' cal</b></span></span><input class="rd-amt inputmono" data-i="' + i + '" type="number" step="0.25" inputmode="decimal" value="' + (r0(it.servings * 100) / 100) + '" aria-label="Servings used"><button class="sq" data-a="rd-item-x" data-i="' + i + '" aria-label="Remove">×</button></div>').join('') : '<p class="small muted" style="padding:10px 12px">Add foods from your saved foods, search, or scan a barcode. Nutrition adds up by itself.</p>') + '</div>' +
    '<div class="row gap8 wrap" style="margin-bottom:14px"><button class="btn sm" data-a="rd-add">' + I('plus') + ' Add a food</button><button class="btn alt sm" data-a="rd-mine">My foods</button><button class="btn alt sm" data-a="rd-scan">' + I('barcode') + ' Scan</button></div>';
  const totalCal = r.items.reduce((a, it) => a + (it.calories || 0) * (it.servings || 0), 0), nserv = Math.max(1, parseInt(r.servings, 10) || 1);
  if (r.items.length) h += '<p class="small muted" style="margin:0 4px 10px;line-height:1.5">The whole recipe is <b class="soft">' + nfmt(totalCal) + ' cal</b>, split into ' + nserv + ' serving' + (nserv === 1 ? '' : 's') + '. The box beside each ingredient is how many of its servings went in.</p>';
  h += '<div class="card tight"><div class="seg" style="margin-bottom:10px">' + [['one', 'Per serving'], ['whole', 'Whole recipe']].map((v) => '<button data-a="rdview" data-v="' + v[0] + '" class="' + (RVIEW === v[0] ? 'on' : '') + '">' + v[1] + '</button>').join('') + '</div>' + facts(per, RVIEW === 'whole' ? nserv : 1) + '</div>';
  h += '<div class="field"><label>Other ingredients (one per line)</label><textarea id="rd-ing" placeholder="Salt and pepper&#10;1 tsp garlic powder">' + esc(r.ingredients) + '</textarea></div>' +
    '<div class="field"><label>Steps (one per line)</label><textarea id="rd-steps" style="min-height:130px" placeholder="Cook the rice.&#10;Season and grill the chicken.">' + esc(r.steps) + '</textarea></div>' +
    '<label class="check" style="margin-bottom:16px"><input type="checkbox" id="rd-share"' + (r.shared ? ' checked' : '') + '> Share with my friends</label>' +
    '<button class="btn block big" data-a="rd-save">Save recipe</button>';
  setPage(h);
  document.querySelectorAll('.rd-amt').forEach((inp) => inp.addEventListener('change', () => { readRD(); renderEditor(); }));
  const sv = $('#rd-serv'); if (sv) sv.addEventListener('change', () => { readRD(); renderEditor(); });
}
async function openEditor(id) {
  if (id) {
    const r = (await GET('/api/recipes/' + id)).recipe;
    RD = { id: r.id, title: r.title, description: r.description || '', servings: r.servings, prep_minutes: r.prep_minutes, cook_minutes: r.cook_minutes, items: r.items || [], ingredients: r.ingredients || '', steps: r.steps || '', shared: !!r.shared, hadPhoto: !!r.photo, photo: r.photo, photoFile: null, photoUrl: null, dropPhoto: false };
  } else RD = { id: null, title: '', description: '', servings: 2, prep_minutes: '', cook_minutes: '', items: [], ingredients: '', steps: '', shared: true, hadPhoto: false, photoFile: null, photoUrl: null, dropPhoto: false };
  openPage(renderEditor, 'food');
}
actions['recipe-new'] = () => openEditor(null);
actions['recipe-edit'] = (el) => openEditor(el.dataset.id);
const openPicker = (scope) => { readRD(); openPage(() => G.pageAddFood('recipe', { mode: 'recipe', ret: renderEditor, scope: scope || 'all' }), 'food'); };
actions.rdview = (el) => { readRD(); RVIEW = el.dataset.v; renderEditor(); };
actions['rd-add'] = () => openPicker('all');
actions['rd-mine'] = () => openPicker('mine');
actions['rd-scan'] = () => { openPicker('all'); setTimeout(() => { if (actions.scan) actions.scan(); }, 300); };
X.recipeAddItem = (f, servings) => {
  if (!RD || !f) return;
  const it = { name: f.name, serving: f.serving, servings: servings || 1, food_id: f.id };
  NUT.forEach((n) => { it[n[0]] = f[n[0]] || 0; });
  RD.items.push(it); toast('Added ' + f.name + '.'); renderEditor();
};
actions['rd-item-x'] = (el) => { readRD(); RD.items.splice(+el.dataset.i, 1); renderEditor(); };
actions['rd-photo'] = () => { readRD(); const f = $('#rd-file'); if (f) { f.value = ''; f.click(); } };
actions['rd-photo-x'] = () => { readRD(); RD.photoFile = null; RD.photoUrl = null; RD.dropPhoto = true; renderEditor(); };
document.addEventListener('change', (ev) => {
  const f = ev.target;
  if (!f || f.id !== 'rd-file' || !f.files[0] || !RD) return;
  RD.photoFile = f.files[0]; RD.photoUrl = URL.createObjectURL(f.files[0]); RD.dropPhoto = false; renderEditor();
});
async function upload(url, fd) {
  const res = await fetch(url, { method: 'POST', headers: { 'X-GymPulse': '1' }, body: fd, credentials: 'same-origin' });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error), { userMessage: j.error || 'Upload failed.' });
  return j;
}
actions['rd-save'] = async () => {
  readRD();
  const b = { title: RD.title, description: RD.description, servings: RD.servings, prep_minutes: RD.prep_minutes, cook_minutes: RD.cook_minutes, items: RD.items, ingredients: RD.ingredients, steps: RD.steps, shared: RD.shared };
  try {
    let id = RD.id;
    if (id) await PUT('/api/recipes/' + id, b); else id = (await POST('/api/recipes', b)).id;
    if (RD.photoFile) { const fd = new FormData(); fd.append('photo', RD.photoFile); toast('Uploading photo...'); await upload('/api/recipes/' + id + '/photo', fd); }
    else if (RD.dropPhoto && RD.hadPhoto) await DEL('/api/recipes/' + id + '/photo');
    RD = null; toast('Recipe saved.'); openPage(() => pageRecipe(id), 'food');
  } catch (e) { fail(e); }
};

// =================================================================== progress photos
const LABELS = ['Front', 'Side', 'Back', 'Flex', 'Other'];
let PH = { filter: 'All', pick: null, list: [] };
const thumb = (p) => '/api/photos/' + p.id + '/image?size=thumb';
const full = (p) => '/api/photos/' + p.id + '/image';
const tm = (t) => { if (!t) return ''; const [hh, mm] = t.split(':').map(Number); return new Date(2000, 0, 1, hh, mm).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
function diffLine(a, b) {
  const days = Math.abs(daysBetween(a.date, b.date)), wk = days >= 14 ? Math.round(days / 7) + ' weeks' : days + ' day' + (days === 1 ? '' : 's');
  const w = a.weight_lb && b.weight_lb ? (b.weight_lb - a.weight_lb) : null;
  return wk + ' apart' + (w != null ? ' · ' + (w > 0 ? '+' : w < 0 ? '−' : '') + Math.abs(w).toFixed(1) + ' lb' : '');
}
async function pagePhotos() {
  PH.list = (await GET('/api/photos')).photos;
  const ps = PH.list.filter((p) => PH.filter === 'All' || p.label === PH.filter);
  const labels = ['All'].concat(LABELS.filter((l) => PH.list.some((p) => p.label === l)));
  let h = head('close-page', 'Private · only you can see these', 'Progress photos', '');
  h += '<button class="btn block big" data-a="ph-add">' + IF(CAMERA) + ' Add a photo</button><div style="height:14px"></div>';
  if (ps.length >= 2) {
    const a = ps[ps.length - 1], b = ps[0];
    h += '<div class="pcmp"><div class="row between" style="margin-bottom:12px"><b class="pct">' + (PH.pick ? 'Pick a second photo' : 'First vs latest') + '</b><button class="btn alt sm" data-a="ph-pick">' + (PH.pick ? 'Cancel' : 'Compare any two') + '</button></div>' +
      '<div class="pcmp2">' + [a, b].map((p, i) => '<button data-a="ph-open" data-id="' + p.id + '"><img src="' + thumb(p) + '" alt=""><span><b>' + (i ? 'Latest' : 'First') + '</b>' + fmtDate(p.date) + (p.weight_lb ? ' · ' + p.weight_lb + ' lb' : '') + '</span></button>').join('') + '</div>' +
      '<div class="pdiff">' + diffLine(a, b) + '</div></div>';
  }
  if (labels.length > 2) h += '<div class="chips">' + labels.map((l) => '<button data-a="ph-filter" data-l="' + l + '" class="' + (PH.filter === l ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  if (!PH.list.length) h += '<div class="card" style="text-align:center"><p class="muted" style="line-height:1.5">Take one from the front and one from the side every few weeks, in the same spot and light. It shows changes the scale can miss.</p></div>';
  const groups = {};
  ps.forEach((p) => { const k = p.date.slice(0, 7); (groups[k] = groups[k] || []).push(p); });
  Object.keys(groups).forEach((k) => {
    h += '<div class="lbl" style="margin:16px 4px 10px">' + new Date(k + '-15T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) + '</div><div class="pgrid">' +
      groups[k].map((p) => '<button class="ptile' + (PH.pick === p.id ? ' sel' : '') + '" data-a="' + (PH.pick ? 'ph-pick2' : 'ph-open') + '" data-id="' + p.id + '"><img src="' + thumb(p) + '" alt="" loading="lazy">' + (p.label ? '<em>' + esc(p.label) + '</em>' : '') +
        '<span><b>' + new Date(p.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '</b>' + (p.weight_lb ? p.weight_lb + ' lb' : '') + '</span></button>').join('') + '</div>';
  });
  setPage(h);
}
async function pagePhoto(id) {
  if (!PH.list.length) PH.list = (await GET('/api/photos')).photos;
  const i = PH.list.findIndex((x) => x.id === +id), p = PH.list[i];
  if (!p) return pagePhotos();
  const newer = PH.list[i - 1], older = PH.list[i + 1];
  let h = head('photos', esc(fmtDate(p.date)) + (p.time ? ' · ' + tm(p.time) : ''), p.label ? esc(p.label) : 'Photo', '<div class="daynav"><button class="sq" data-a="ph-open" data-id="' + (older ? older.id : '') + '"' + (older ? '' : ' disabled') + ' aria-label="Older">' + I('back') + '</button><button class="sq" data-a="ph-open" data-id="' + (newer ? newer.id : '') + '"' + (newer ? '' : ' disabled') + ' aria-label="Newer">' + I('next') + '</button></div>');
  h += '<img class="pbig" src="' + full(p) + '" alt="Progress photo">';
  h += '<div class="pinfo"><div><span>Date</span><b>' + fmtDate(p.date) + '</b></div><div><span>Time</span><b>' + (p.time ? tm(p.time) : '—') + '</b></div><div><span>Weight</span><b>' + (p.weight_lb ? p.weight_lb + ' lb' : '—') + '</b></div><div><span>Pose</span><b>' + (p.label ? esc(p.label) : '—') + '</b></div></div>';
  const first = PH.list[PH.list.length - 1];
  if (first && first.id !== p.id) h += '<div class="card tight small" style="font-size:15px">Since your first photo (' + fmtDate(first.date) + '): ' + diffLine(first, p) + '</div>';
  if (p.note) h += '<div class="card"><div class="eyebrow" style="font-size:11px;margin-bottom:6px">Notes</div><div style="line-height:1.5;white-space:pre-wrap">' + esc(p.note) + '</div></div>';
  h += '<div class="row gap8"><button class="btn alt" style="flex:1" data-a="ph-edit" data-id="' + p.id + '">Edit details</button><button class="btn danger" style="flex:1" data-a="ph-del" data-id="' + p.id + '">Delete</button></div>';
  setPage(h);
}
async function pageCompare(a, b) {
  const A = PH.list.find((x) => x.id === a), B = PH.list.find((x) => x.id === b);
  if (!A || !B) return pagePhotos();
  const [o, n] = A.date <= B.date ? [A, B] : [B, A];
  let h = head('photos', 'Side by side', 'Compare', '');
  h += '<div class="pcmp2 big">' + [o, n].map((p) => '<button data-a="ph-open" data-id="' + p.id + '"><img src="' + full(p) + '" alt=""><span><b>' + fmtDate(p.date) + '</b>' + (p.weight_lb ? p.weight_lb + ' lb' : '') + (p.label ? ' · ' + esc(p.label) : '') + '</span></button>').join('') + '</div>';
  h += '<div class="pdiff" style="font-size:17px">' + diffLine(o, n) + '</div>';
  setPage(h);
}
function photoForm(p, isNew) {
  const now = new Date(), hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  PH.formLabel = p.label || '';
  sheet('<h2 class="title" style="font-size:22px">' + (isNew ? 'Add a progress photo' : 'Edit photo details') + '</h2><p class="sub" style="margin-bottom:14px">Private. Location data is removed when you upload.</p>' +
    (isNew ? '<button class="rphoto sm" data-a="ph-choose" id="ph-prev"><span>' + IF(CAMERA) + 'Choose or take a photo</span></button><input type="file" id="ph-file" accept="image/*" hidden>' : '') +
    '<div class="two"><div class="field"><label>Date</label><input id="ph-date" type="date" value="' + esc(p.date || todayStr()) + '"></div><div class="field"><label>Time</label><input id="ph-time" type="time" value="' + esc(p.time || (isNew ? hhmm : '')) + '"></div></div>' +
    '<div class="field"><label>Weight (lb)</label><input id="ph-w" class="inputmono" type="number" step="0.1" inputmode="decimal" value="' + esc(p.weight_lb || '') + '" placeholder="Optional"></div>' +
    (isNew ? '<label class="check" style="margin:-4px 0 12px"><input type="checkbox" id="ph-logw" checked> Also log this as my weight for that day</label>' : '') +
    '<div class="flabel">Pose</div><div class="chips" style="flex-wrap:wrap;overflow:visible" id="ph-labels">' + LABELS.map((l) => '<button data-a="ph-label" data-l="' + l + '" class="' + (PH.formLabel === l ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
    '<div class="field"><label>Notes</label><textarea id="ph-note" style="min-height:80px" placeholder="How you feel, what changed, anything to remember">' + esc(p.note || '') + '</textarea></div>' +
    '<button class="btn block" data-a="' + (isNew ? 'ph-upload' : 'ph-save') + '" data-id="' + (p.id || '') + '">' + (isNew ? 'Save photo' : 'Save changes') + '</button>');
}
const phFields = () => ({ date: val('ph-date'), time: val('ph-time'), weight_lb: val('ph-w'), label: PH.formLabel, note: val('ph-note') });
actions.photos = () => { PH.pick = null; openPage(pagePhotos, 'me'); };
actions['ph-filter'] = (el) => { PH.filter = el.dataset.l; pagePhotos(); };
actions['ph-open'] = (el) => { if (!el.dataset.id) return; const id = +el.dataset.id; openPage(() => pagePhoto(id), 'me'); };
actions['ph-pick'] = () => { PH.pick = PH.pick ? null : -1; pagePhotos(); };
actions['ph-pick2'] = (el) => {
  const id = +el.dataset.id;
  if (PH.pick === -1) { PH.pick = id; toast('Now tap a second photo.'); return pagePhotos(); }
  if (PH.pick === id) return;
  const a = PH.pick; PH.pick = null; openPage(() => pageCompare(a, id), 'me');
};
actions['ph-add'] = async () => {
  let w = '';
  try { const ws = (await GET('/api/weights')).weights; if (ws.length) w = ws[ws.length - 1].weight_lb; } catch (e) {}
  PH.file = null; photoForm({ weight_lb: w }, true);
};
actions['ph-edit'] = (el) => { const p = PH.list.find((x) => x.id === +el.dataset.id); if (p) photoForm(p, false); };
actions['ph-label'] = (el) => { PH.formLabel = PH.formLabel === el.dataset.l ? '' : el.dataset.l; document.querySelectorAll('#ph-labels button').forEach((b) => b.classList.toggle('on', b.dataset.l === PH.formLabel)); };
actions['ph-choose'] = () => { const f = $('#ph-file'); if (f) { f.value = ''; f.click(); } };
document.addEventListener('change', (ev) => {
  const f = ev.target;
  if (!f || f.id !== 'ph-file' || !f.files[0]) return;
  PH.file = f.files[0];
  const b = $('#ph-prev'); if (b) b.innerHTML = '<img src="' + URL.createObjectURL(PH.file) + '" alt="">';
});
actions['ph-upload'] = async () => {
  if (!PH.file) return toast('Choose a photo first.');
  const i = phFields(), fd = new FormData();
  fd.append('photo', PH.file); Object.keys(i).forEach((k) => fd.append(k, i[k] || ''));
  toast('Uploading...');
  try {
    await upload('/api/photos', fd);
    if (i.weight_lb && $('#ph-logw') && $('#ph-logw').checked) await POST('/api/weight', { weight_lb: +i.weight_lb, date: i.date }).catch(() => {});
    closeSheet(); toast('Photo saved.'); PH.file = null; openPage(pagePhotos, 'me');
  } catch (e) { if (e.userMessage) fail(e); else toast(window.GP_NATIVE ? 'Something went wrong. Try again.' : 'Can\'t reach the server.'); }
};
actions['ph-save'] = async (el) => { try { PH.list = (await PUT('/api/photos/' + el.dataset.id, phFields())).photos; closeSheet(); toast('Saved.'); pagePhoto(el.dataset.id); } catch (e) { fail(e); } };
actions['ph-del'] = async (el) => { if (confirm('Delete this photo for good?')) { PH.list = (await DEL('/api/photos/' + el.dataset.id)).photos; toast('Photo deleted.'); openPage(pagePhotos, 'me'); } };
// =================================================================== weekly schedule (on Train)
const DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
X.scheduleCard = () => {
  const sc = S.schedule || {}, today = (new Date().getDay() + 6) % 7;
  let closed = false; try { closed = localStorage.getItem('gp_sched_closed') === '1'; } catch (e) {}
  const set = DAYN.map((d, i) => (sc[i] ? d + ': ' + (sc[i] === 'rest' ? 'Rest' : sc[i]) : '')).filter(Boolean);
  const top = '<button class="schedhd" data-a="sched-toggle" aria-expanded="' + !closed + '"><span><b>Weekly schedule</b><span class="small muted">' + (set.length ? set.length + ' day' + (set.length === 1 ? '' : 's') + ' planned' : 'Not set up yet') + '</span></span>' + I('next', 'chev' + (closed ? '' : ' open')) + '</button>';
  if (closed) return '<div class="card sched shut" style="margin-top:26px">' + top + (set.length ? '<p class="small muted" style="margin:8px 0 0;line-height:1.45">' + esc(set.join(' · ')) + '</p>' : '') + '</div>';
  return '<div class="card sched" style="margin-top:26px">' + top +
    '<p class="small muted" style="margin:10px 0 10px;line-height:1.45">Pick a workout for each day. Today will show the right one by itself.</p>' +
    DAYN.map((d, i) => '<div class="srow' + (i === today ? ' now' : '') + '"><b>' + d + '</b><select data-day="' + i + '" class="sched-sel"><option value="">Not set</option><option value="rest"' + (sc[i] === 'rest' ? ' selected' : '') + '>Rest day</option>' +
      S.plans.map((p) => '<option value="' + esc(p) + '"' + (sc[i] === p ? ' selected' : '') + '>' + esc(p) + '</option>').join('') + '</select></div>').join('') + '</div>';
};
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t && t.classList && t.classList.contains('sched-sel')) {
    const days = {}; document.querySelectorAll('.sched-sel').forEach((x) => { if (x.value) days[x.dataset.day] = x.value; });
    try { S.schedule = (await PUT('/api/schedule', { days })).days; try { localStorage.removeItem('gp_pick'); } catch (e) {} toast('Schedule saved.'); } catch (e) { fail(e); }
  }
  if (t && t.id === 'recap-sw') {
    try { await PUT('/api/prefs/planner', { recap: t.checked, tz: tzName() }); toast(t.checked ? 'Sunday recap is on.' : 'Sunday recap is off.'); } catch (e) { fail(e); }
  }
});
actions['sched-toggle'] = () => {
  let closed = false; try { closed = localStorage.getItem('gp_sched_closed') === '1'; localStorage.setItem('gp_sched_closed', closed ? '0' : '1'); } catch (e) {}
  G.refreshView();
};
actions['rest-anyway'] = () => { try { localStorage.setItem('gp_pick', JSON.stringify({ d: todayStr(), p: S.plan })); } catch (e) {} G.refreshView(); };

// =================================================================== quick calories
let qcMeal = 'snacks';
actions['quick-cal'] = (el) => {
  qcMeal = MEAL_NAMES.indexOf(el.dataset.meal) >= 0 ? el.dataset.meal : defaultMeal();
  sheet('<h2 class="title" style="font-size:22px">Quick add</h2><p class="sub" style="margin-bottom:14px">Just the numbers, for when you ate out or already know them.</p>' +
    '<div class="field"><label>Calories</label><input id="qc-cal" class="inputmono" type="number" inputmode="decimal" placeholder="e.g. 450"></div>' +
    '<div class="field"><label>What was it? (optional)</label><input id="qc-name" maxlength="80" placeholder="e.g. Lunch out"></div>' +
    '<div class="three"><div class="field"><label>Protein (g)</label><input id="qc-p" class="inputmono" type="number" inputmode="decimal"></div><div class="field"><label>Carbs (g)</label><input id="qc-c" class="inputmono" type="number" inputmode="decimal"></div><div class="field"><label>Fat (g)</label><input id="qc-f" class="inputmono" type="number" inputmode="decimal"></div></div>' +
    '<div class="flabel">Meal</div><div class="chips" style="flex-wrap:wrap;overflow:visible" id="qc-meals">' + MEAL_NAMES.map((m) => '<button data-a="qc-meal" data-m="' + m + '" class="' + (m === qcMeal ? 'on' : '') + '" style="text-transform:capitalize">' + m + '</button>').join('') + '</div>' +
    '<button class="btn block" data-a="qc-go">Add</button>');
  setTimeout(() => { const i = $('#qc-cal'); if (i) i.focus(); }, 200);
};
actions['qc-meal'] = (el) => { qcMeal = el.dataset.m; document.querySelectorAll('#qc-meals button').forEach((b) => b.classList.toggle('on', b.dataset.m === qcMeal)); };
actions['qc-go'] = async () => {
  try {
    await POST('/api/diary/quick', { meal: qcMeal, date: S.foodDate, calories: val('qc-cal'), name: val('qc-name'), protein: val('qc-p'), carbs: val('qc-c'), fat: val('qc-f') });
    closeSheet(); toast('Added to ' + qcMeal + '.');
    if (S.pageFn && $('#fq')) { G.closePage(); G.go('food'); } else G.refreshView();
  } catch (e) { fail(e); }
};

// =================================================================== plate calculator
const PLATES = [45, 35, 25, 10, 5, 2.5];
let PC = { bar: 45 };
function platesFor(total, bar) {
  let side = (total - bar) / 2; const out = [];
  if (side < 0) return { out, left: 0, under: true };
  PLATES.forEach((p) => { while (side >= p - 1e-9) { out.push(p); side -= p; } });
  return { out, left: Math.round(side * 2 * 10) / 10 };
}
function plateArt(list) {
  const H = { 45: 120, 35: 106, 25: 92, 10: 72, 5: 58, 2.5: 46 }, W = { 45: 22, 35: 20, 25: 18, 10: 14, 5: 12, 2.5: 10 };
  const cls = { 45: 'p45', 35: 'p35', 25: 'p25', 10: 'p10', 5: 'p5', 2.5: 'p2' };
  let x = 70, plates = '';
  list.forEach((p) => { plates += '<rect class="' + cls[p] + '" x="' + x + '" y="' + (70 - H[p] / 2) + '" width="' + W[p] + '" height="' + H[p] + '" rx="4"/>'; x += W[p] + 3; });
  return '<svg class="plateart" viewBox="0 0 330 140" aria-hidden="true"><rect class="pbar" x="0" y="64" width="330" height="12" rx="6"/><rect class="pbar" x="56" y="50" width="12" height="40" rx="3"/>' + plates + '</svg>';
}
function renderPlates() {
  const total = parseFloat(val('pc-w')) || 0, r = platesFor(total, PC.bar), box = $('#pc-out');
  if (!box) return;
  if (!total) { box.innerHTML = '<p class="small muted" style="text-align:center">Type the total weight you want to lift.</p>'; return; }
  if (r.under) { box.innerHTML = '<p class="small muted" style="text-align:center">That\'s less than the bar (' + PC.bar + ' lb).</p>'; return; }
  const groups = {}; r.out.forEach((p) => { groups[p] = (groups[p] || 0) + 1; });
  box.innerHTML = plateArt(r.out) + '<div class="pcl"><b>On each side:</b> ' + (r.out.length ? Object.keys(groups).sort((a, b) => b - a).map((p) => groups[p] + ' × ' + p + ' lb').join(', ') : 'nothing, just the bar') + '</div>' +
    (r.left ? '<p class="small muted" style="text-align:center;margin-top:6px">' + r.left + ' lb can\'t be made with standard plates. This loads ' + (total - r.left) + ' lb.</p>' : '');
}
actions.plates = (el) => {
  const from = el && el.dataset.from ? val(el.dataset.from) : '';
  sheet('<h2 class="title" style="font-size:22px">Plate calculator</h2><p class="sub" style="margin-bottom:14px">See which plates go on each side of the bar.</p>' +
    '<div class="field"><label>Total weight (lb)</label><input id="pc-w" class="inputmono" type="number" inputmode="decimal" step="2.5" value="' + esc(from || '') + '" placeholder="e.g. 135"></div>' +
    '<div class="flabel">Bar</div><div class="chips" style="flex-wrap:wrap;overflow:visible" id="pc-bars">' + [[45, 'Standard 45 lb'], [35, 'Women\'s 35 lb'], [25, 'EZ curl 25 lb'], [0, 'No bar']].map((b) => '<button data-a="pc-bar" data-b="' + b[0] + '" class="' + (PC.bar === b[0] ? 'on' : '') + '">' + b[1] + '</button>').join('') + '</div>' +
    '<div id="pc-out"></div>');
  const i = $('#pc-w'); if (i) { i.addEventListener('input', renderPlates); if (!from) setTimeout(() => i.focus(), 200); }
  renderPlates();
};
// One-line plate hint for the set pop-up (standard 45 lb bar).
X.plateLine = (total) => {
  total = +total || 0; if (total <= 45) return '';
  const r = platesFor(total, 45), groups = {}; r.out.forEach((p) => { groups[p] = (groups[p] || 0) + 1; });
  return r.out.length ? 'On a 45 lb bar, each side: ' + Object.keys(groups).sort((a, b) => b - a).map((p) => groups[p] + ' × ' + p).join(', ') + (r.left ? ' (' + r.left + ' lb short)' : '') : '';
};
actions['pc-bar'] = (el) => { PC.bar = +el.dataset.b; document.querySelectorAll('#pc-bars button').forEach((b) => b.classList.toggle('on', +b.dataset.b === PC.bar)); renderPlates(); };

// =================================================================== weekly recap
const tzName = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };
setTimeout(function sendTz() { if (S.me) PUT('/api/prefs/planner', { tz: tzName() }).catch(() => {}); else setTimeout(sendTz, 3000); }, 2500);
const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
function recapTiles(r) {
  return '<div class="qt stat ctr"><div class="c1"><span class="n">' + r.workouts + '<span class="of">/' + r.workouts_goal + '</span></span><small>workouts</small></div><div class="c2">' + (S.food === false ? '<span class="n">' + r.avg_water_oz + '</span><small>oz water / day</small>' : '<span class="n">' + (r.avg_calories != null ? nfmt(r.avg_calories) : '—') + '</span><small>avg cal / day</small>') + '</div><div class="c3"><span class="n">' + (r.weight_change != null ? signed(r.weight_change) : '—') + '</span><small>lb this week</small></div></div>';
}
X.recapCard = () => {
  const d = (new Date().getDay() + 6) % 7;
  if (d !== 6 && d !== 0) return '';   // Sunday and Monday only
  const end = d === 6 ? todayStr() : shiftDate(todayStr(), -1);
  setTimeout(async () => {
    const slot = $('#recap-slot'); if (!slot) return;
    try {
      const r = await GET('/api/recap?end=' + end, { quiet: true });
      if (!r.workouts && (S.food === false || r.avg_calories == null) && r.weight_change == null) return;
      slot.innerHTML = '<button class="recapc" data-a="recap" data-end="' + end + '"><div class="row between"><b class="pct">' + (d === 6 ? 'Your week so far' : 'Last week') + '</b><span class="det">Details ' + I('next') + '</span></div>' + recapTiles(r) + '</button>';
    } catch (e) {}
  }, 0);
  return '<div id="recap-slot" style="margin-top:14px"></div>';
};
async function pageRecap(end) {
  const r = await GET('/api/recap?end=' + end);
  const day = (x) => new Date(x + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const prevEnd = shiftDate(end, -7), nextEnd = shiftDate(end, 7);
  let h = head('close-page', day(r.start) + ' – ' + day(r.end), 'Weekly recap', '<div class="daynav"><button class="sq" data-a="recap" data-end="' + prevEnd + '" aria-label="Week before">' + I('back') + '</button><button class="sq" data-a="recap" data-end="' + nextEnd + '"' + (end >= todayStr() ? ' disabled' : '') + ' aria-label="Week after">' + I('next') + '</button></div>');
  h += recapTiles(r);
  const row = (k, v, sub) => '<div class="entry"><div class="grow"><b>' + k + '</b>' + (sub ? '<div class="small muted">' + sub + '</div>' : '') + '</div><b>' + v + '</b></div>';
  h += '<div class="card"><h3>Workouts</h3>' + row('Workouts', r.workouts + ' of ' + r.workouts_goal, r.workouts_prev != null ? 'Week before: ' + r.workouts_prev : '') + row('Time in the gym', r.minutes + ' min') + row('Sets done', r.sets) + row('New personal records', r.records) + '</div>';
  h += '<div class="card"><h3>' + (S.food === false ? 'Water' : 'Food &amp; water') + '</h3>' + (S.food === false ? '' : row('Average calories', r.avg_calories != null ? nfmt(r.avg_calories) + ' cal' : '—', 'Goal ' + nfmt(r.calorie_goal) + ' · logged ' + r.food_days + ' of 7 days') + row('Average protein', r.avg_protein != null ? r.avg_protein + ' g' : '—')) + row('Water', r.avg_water_oz + ' oz a day', 'Hit your ' + r.water_goal_oz + ' oz goal on ' + r.water_days_met + ' of 7 days') + '</div>';
  h += '<div class="card"><h3>Weight</h3>' + row('Change this week', r.weight_change != null ? signed(r.weight_change) + ' lb' : '—', r.weight_end != null ? 'Latest ' + r.weight_end + ' lb' : 'No weigh-ins this week') + '</div>';
  h += '<p class="small muted" style="text-align:center;font-size:12px">You get this as a note on Sunday evenings. Turn it off in Settings.</p>';
  setPage(h);
}
actions.recap = (el) => { const end = (el && el.dataset.end) || todayStr(); openPage(() => pageRecap(end), 'me'); };

})();
