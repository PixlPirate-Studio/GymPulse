/* GymPulse for iPhone: Friends, kept in Apple's iCloud.

   No server needed. Everyone who uses the iPhone app (on the phone alone or connected to a server) is in one
   friends network. Friends add each other with a 6-letter code that works once and lasts 7 days.

   What's kept in iCloud (the app's public iCloud database, fetched only by exact name, never searched):
     p-<id>          your friend card: name, workouts this week, streak, latest workouts/records/badges
     inv-<CODE>      a code you made, pointing to your id
     acc-<CODE>      who used that code (only the first person can, so codes work once)
     nd-<from>-<to>  the latest nudge one friend sent another
     rx-<from>-<to>  the cheers one friend gave another's posts
     ph-<id>-<key>   a smaller copy of a photo you took of a gym machine, so friends at your gym get it too
   Your id is a long random string that only your friends ever learn. Only the creator of an item can change it.
   Weights, body stats, progress photos, food and notes never leave the phone. */
(function () {
  'use strict';
  const N = window.GP_NATIVE, G = window.GP, X = window.GPX;
  if (!N || !G || !X) return;
  const { S, actions, toast, fail, esc, I, $, sheet, closeSheet, GET, ago, tools } = G;
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const plug = (n) => (isNative && Cap.registerPlugin ? Cap.registerPlugin(n) : null);
  const Native = plug('Friends'), Prefs = plug('Preferences'), Share = plug('Share');

  // In a desktop browser (for testing) a page can supply window.__cloud(op, args) instead of iCloud.
  const call = async (op, args) => {
    if (window.__cloud) { const r = await window.__cloud(op, args || {}); if (r && r.error) { const e = new Error(r.message || r.error); e.code = r.error; throw e; } return r; }
    if (!Native) { const e = new Error('Friends works in the GymPulse iPhone app.'); e.code = 'unsupported'; throw e; }
    return Native[op](args || {});
  };
  const cloud = {
    status: () => call('status'),
    save: (name, data, create) => call('save', { name, data: JSON.stringify(data), create: !!create }),
    fetch: async (names) => { const out = {}; if (!names.length) return out; const r = await call('fetch', { names }); for (const [k, v] of Object.entries(r.items || {})) { try { out[k] = JSON.parse(v); } catch (e) {} } return out; },
    remove: (names) => call('remove', { names }).catch(() => {})
  };

  // ---------------- saved state (on this iPhone) ----------------
  const KEY = 'friends_state';
  const pget = async (k) => { try { if (Prefs) return (await Prefs.get({ key: k })).value; return localStorage.getItem('gpn_' + k); } catch (e) { return null; } };
  const pset = async (k, v) => { try { if (Prefs) await Prefs.set({ key: k, value: v }); else localStorage.setItem('gpn_' + k, v); } catch (e) {} };
  const now = () => Math.floor(Date.now() / 1000);
  const DAY = 86400;
  const rnd = (n, abc) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return Array.from(a, (x) => abc[x % abc.length]).join(''); };
  const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let st = null;
  async function load() {
    if (st) return st;
    let s = null; try { s = JSON.parse((await pget(KEY)) || 'null'); } catch (e) {}
    st = Object.assign({ id: null, friends: [], invites: [], removed: [], seen: {}, sent: {}, cheers: {}, cheersIn: {}, cards: {}, nudges: [], last: null, sharePhotos: true, photoSent: {}, imported: {}, photoTried: {} }, s || {});
    if (!st.id) { st.id = rnd(24, 'abcdefghijklmnopqrstuvwxyz0123456789'); await saveState(); }
    return st;
  }
  const saveState = () => pset(KEY, JSON.stringify(st));
  const isFriend = (id) => st.friends.some((f) => f.id === id);

  // ---------------- iCloud status ----------------
  let status = null;
  async function checkStatus() {
    if (status === 'available') return status;
    try { status = (await cloud.status()).status || 'unknown'; } catch (e) { status = e.code === 'unsupported' ? 'unsupported' : 'unknown'; }
    return status;
  }
  const STATUS_TEXT = {
    noAccount: 'Friends uses your iCloud account. Sign in to iCloud in the Settings app, then come back here.',
    restricted: 'iCloud is turned off on this iPhone (Screen Time or a work profile), so Friends can\'t connect.',
    unsupported: 'Friends works in the GymPulse iPhone app, using your iCloud account.',
    unknown: 'Couldn\'t reach iCloud right now. Check your internet and try again.'
  };

  // ---------------- your friend card ----------------
  async function myCard() {
    const [lb, ev] = await Promise.all([GET('/api/leaderboard?today=' + G.todayStr()), GET('/api/feed')]);
    const me = (lb.leaders || []).find((u) => u.me) || {};
    const acts = (ev.events || []).filter((e) => e.user_id === S.me.id && ['workout', 'pr', 'badge', 'challenge'].indexOf(e.type) >= 0 && e.created_at > now() - 30 * DAY)
      .slice(0, 12).map((e) => ({ k: e.type, t: String(e.text || '').slice(0, 140), at: e.created_at }));
    return { v: 1, name: String(me.username || S.me.display_name || S.me.username || 'Friend').slice(0, 40), week: me.workouts || 0, streak: me.streak || 0, acts, removed: st.removed.slice(-200) };
  }
  let publishing = null;
  async function publish(force) {
    if (publishing) return publishing;
    publishing = (async () => {
      try {
        await load();
        if (!st.friends.length && !st.invites.length && !force) return;
        if ((await checkStatus()) !== 'available') return;
        const card = await myCard();
        card.photos = st.sharePhotos ? await sharePhotos() : {};
        const sig = JSON.stringify(card);
        if (!force && st.last && st.last.sig === sig && now() - st.last.at < 6 * 3600) return;
        await cloud.save('p-' + st.id, Object.assign({}, card, { at: now() }));
        st.last = { sig, at: now() }; st.mine = card; await saveState();
      } catch (e) { /* try again next time */ } finally { publishing = null; }
    })();
    return publishing;
  }

  // ---------------- catch up with friends ----------------
  async function refresh(again) {
    await load();
    if ((await checkStatus()) !== 'available') return false;
    const names = [];
    st.invites.forEach((i) => names.push('acc-' + i.code));
    st.friends.forEach((f) => names.push('p-' + f.id, 'nd-' + f.id + '-' + st.id, 'rx-' + f.id + '-' + st.id));
    const items = await cloud.fetch(names);
    let added = false;
    for (const i of st.invites.slice()) {
      const a = items['acc-' + i.code];
      if (a && a.id && a.id !== st.id) {
        addFriend(a.id, a.name); added = true;
        st.invites = st.invites.filter((x) => x.code !== i.code);
        cloud.remove(['inv-' + i.code, 'acc-' + i.code]);
      } else if (i.exp < now()) {
        st.invites = st.invites.filter((x) => x.code !== i.code);
        cloud.remove(['inv-' + i.code]);
      }
    }
    for (const f of st.friends.slice()) {
      const p = items['p-' + f.id];
      if (p && (p.removed || []).indexOf(st.id) >= 0) { dropFriend(f.id); continue; }
      if (p) { st.cards[f.id] = p; if (p.name) f.name = String(p.name).slice(0, 40); }
      const nd = items['nd-' + f.id + '-' + st.id];
      if (nd && nd.at > (st.seen[f.id] || 0) && nd.at > now() - 3 * DAY) {
        st.seen[f.id] = nd.at;
        st.nudges = st.nudges.filter((x) => x.id !== f.id).concat([{ id: f.id, at: nd.at }]);
      }
      const rx = items['rx-' + f.id + '-' + st.id];
      st.cheersIn[f.id] = (rx && rx.acts) || {};
    }
    await saveState();
    if (added) { publish(true); if (!again) return refresh(true); }
    if (st.sharePhotos) importPhotos().catch(() => {});
    return true;
  }
  function addFriend(id, name) {
    if (!id || id === st.id) return;
    st.removed = st.removed.filter((x) => x !== id);
    if (!isFriend(id)) st.friends.push({ id, name: String(name || 'Friend').slice(0, 40), since: now() });
  }
  function dropFriend(id) {
    st.friends = st.friends.filter((f) => f.id !== id);
    delete st.cards[id]; delete st.cheers[id]; delete st.cheersIn[id]; delete st.sent[id];
    st.nudges = st.nudges.filter((x) => x.id !== id);
  }
  const nameOf = (id) => { const f = st.friends.find((x) => x.id === id); return f ? f.name : 'A friend'; };


  // ---------------- machine photos: swap them with friends ----------------
  // Your own photos of gym machines are copied (smaller) to iCloud so friends who don't have one for that
  // machine get yours. Photos you got from a friend aren't passed on again unless you retake them.
  const photoList = async () => { try { return await (await window.fetch('/api/machine-photos', { headers: { 'X-GymPulse': '1' } })).json(); } catch (e) { return { photos: {}, details: {} }; } };
  const ownPhotos = (list) => { const out = {}; for (const [k, v] of Object.entries(list.photos || {})) if (st.imported[k] !== v) out[k] = v; return out; };
  async function smaller(key) {
    const blob = await (await window.fetch('/api/machine-photo/' + encodeURIComponent(key))).blob();
    const bmp = await createImageBitmap(blob);
    let max = 900, q = 0.72;
    for (;;) {
      const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * sc)); c.height = Math.max(1, Math.round(bmp.height * sc));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', q).split(',')[1];
      if (d.length < 600000 || max < 400) return d;
      max = Math.round(max * 0.75); q = 0.6;
    }
  }
  async function sharePhotos() {
    const list = await photoList(), own = ownPhotos(list), out = {};
    let n = 0;
    for (const k of Object.keys(own).slice(0, 80)) {
      if (st.photoSent[k] !== own[k] && n < 8) {
        n++;
        try {
          const d = (list.details || {})[k] || {};
          await cloud.save('ph-' + st.id + '-' + k, { name: d.name || k, kind: d.kind || '', category: d.category || '', v: own[k], img: await smaller(k) });
          st.photoSent[k] = own[k];
        } catch (e) { /* next time */ }
      }
      if (st.photoSent[k] === own[k]) out[k] = own[k];
    }
    await saveState();
    return out;
  }
  let importing = null;
  function importPhotos() {
    if (importing) return importing;
    importing = (async () => {
      const list = await photoList(), have = list.photos || {}, want = [];
      for (const f of st.friends) {
        for (const [k, v] of Object.entries((st.cards[f.id] || {}).photos || {})) {
          if (have[k] || want.some((w) => w.k === k) || st.photoTried[f.id + '/' + k] === v) continue;
          want.push({ f: f.id, k, v });
        }
      }
      let got = 0;
      for (const w of want.slice(0, 6)) {
        st.photoTried[w.f + '/' + w.k] = w.v;
        try {
          const ph = (await cloud.fetch(['ph-' + w.f + '-' + w.k]))['ph-' + w.f + '-' + w.k];
          if (!ph || !ph.img) continue;
          const bin = atob(ph.img), u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          const fd = new FormData();
          fd.append('name', ph.name || w.k);
          if (ph.kind) fd.append('kind', ph.kind);
          if (ph.category) fd.append('category', ph.category);
          fd.append('photo', new Blob([u], { type: 'image/jpeg' }), 'machine.jpg');
          const r = await window.fetch('/api/machine-photo', { method: 'POST', headers: { 'X-GymPulse': '1' }, body: fd });
          if (!r.ok) continue;
          const j = await r.json();
          st.imported[j.key] = j.v; got++;
        } catch (e) { /* skip this one */ }
      }
      await saveState();
      if (got) {
        S.mph = (await photoList()).photos || S.mph;
        if (!$('#sheet') && G.refreshView && S.tab !== 'friends') G.refreshView();
      }
    })().finally(() => { importing = null; });
    return importing;
  }
  actions['fr-photos'] = async () => {
    st.sharePhotos = !st.sharePhotos;
    if (!st.sharePhotos) { cloud.remove(Object.keys(st.photoSent).map((k) => 'ph-' + st.id + '-' + k)); st.photoSent = {}; }
    await saveState();
    toast(st.sharePhotos ? 'Swapping machine photos with friends.' : 'Machine photos stay on this iPhone.');
    draw();
    publish(true);
  };

  // ---------------- the Friends screen ----------------
  const av = (name) => '<div class="av">' + esc(((name || '?')[0] || '?').toUpperCase()) + '</div>';
  const actKey = (a) => a.k + ':' + a.at;
  const setApp = (h) => { const a = $('#app'); if (a) a.innerHTML = h; };
  const head = () => '<div class="head"><div><h1 class="title">Friends</h1><p class="sub">Show up for each other</p></div>' + tools() + '</div>';

  async function view() {
    await load();
    const s = await checkStatus();
    if (s !== 'available') {
      setApp(head() + '<div class="card"><b>Friends uses iCloud</b><p class="small muted" style="margin:6px 0 12px;line-height:1.5">' + esc(STATUS_TEXT[s] || STATUS_TEXT.unknown) + '</p>' +
        (s === 'unsupported' ? '' : '<button class="btn alt block" data-a="fr-retry">Try again</button>') + '</div>');
      return;
    }
    let mine = st.mine;
    try { mine = await myCard(); st.mine = mine; } catch (e) {}
    const done = refresh().catch(() => false);
    const quick = await Promise.race([done, new Promise((r) => setTimeout(() => r('slow'), 3500))]);
    draw(mine);
    publish();
    if (quick === 'slow') done.then((ok) => { if (ok && S.tab === 'friends' && !S.pageFn && !$('#sheet')) draw(mine); });
  }

  function draw(mine) {
    mine = mine || st.mine || { name: 'You', week: 0, streak: 0, acts: [] };
    let h = head();
    st.nudges.filter((n) => n.at > now() - 3 * DAY).forEach((n) => {
      h += '<div class="card hi tight"><div class="row gap12">' + av(nameOf(n.id)) + '<div class="grow"><b>' + esc(nameOf(n.id)) + '</b> nudged you: time to move!<div class="small" style="margin-top:2px">' + ago(n.at) + '</div></div><button class="btn sm alt" data-a="fr-nudge-ok" data-id="' + esc(n.id) + '">OK</button></div></div>';
    });
    h += '<div class="row gap8" style="margin-bottom:12px"><button class="btn grow" data-a="fr-code">' + I('plus') + ' Share my code</button><button class="btn alt grow" data-a="fr-enter">Enter a code</button></div>';
    st.invites.filter((i) => i.exp > now()).forEach((i) => {
      h += '<div class="card tight"><div class="row gap12"><div class="grow small muted">Code <b class="soft mono">' + esc(i.code) + '</b> is waiting for a friend to use it · ' + Math.max(1, Math.ceil((i.exp - now()) / DAY)) + ' days left</div><button class="btn alt sm" data-a="fr-cancel" data-code="' + esc(i.code) + '">Cancel</button></div></div>';
    });

    // This week
    const rows = [{ id: 'me', name: mine.name, week: mine.week, streak: mine.streak, me: true }]
      .concat(st.friends.map((f) => { const c = st.cards[f.id] || {}; const fresh = c.at && c.at > now() - 8 * DAY; return { id: f.id, name: f.name, week: fresh ? c.week || 0 : 0, streak: fresh ? c.streak || 0 : 0 }; }))
      .sort((a, b) => b.week - a.week || b.streak - a.streak || String(a.name).localeCompare(b.name));
    h += '<div class="card"><div class="row between" style="margin-bottom:6px"><h3 style="margin:0;font-size:16px">This week</h3><span class="small muted" style="font-size:12px">Workouts · streak</span></div>' +
      rows.map((u, i) => '<div class="lbrow' + (u.me ? ' me' : '') + '"><span class="rank' + (i === 0 ? ' first' : '') + '">' + (i + 1) + '</span>' + av(u.name) + '<div class="grow"><b>' + esc(u.name) + '</b>' + (u.me ? ' <span class="muted small">(you)</span>' : '') + '</div><span class="mono lime" style="font-weight:700;font-size:13px">' + u.week + ' · ' + u.streak + 'd</span></div>').join('') +
      (rows.length < 2 ? '<p class="small muted" style="margin-top:8px;line-height:1.5">Tap Share my code and send it to a friend. Once they enter it, you\'ll see each other here.</p>' : '') + '</div>';

    // Activity
    const feed = [];
    (mine.acts || []).slice(0, 6).forEach((a) => feed.push({ who: 'me', name: mine.name, a }));
    st.friends.forEach((f) => ((st.cards[f.id] || {}).acts || []).forEach((a) => feed.push({ who: f.id, name: f.name, a })));
    feed.sort((x, y) => y.a.at - x.a.at);
    h += '<div class="eyebrow" style="margin:18px 0 10px">Activity</div>';
    h += feed.length ? feed.slice(0, 25).map((e) => {
      const k = actKey(e.a);
      let right = '', extra = '';
      if (e.who === 'me') {
        const by = st.friends.filter((f) => (st.cheersIn[f.id] || {})[k]).map((f) => f.name);
        if (by.length) extra = ' · 👏 ' + esc(by.join(', '));
      } else {
        const on = !!(st.cheers[e.who] || {})[k];
        right = '<button class="btn sm" data-a="fr-cheer" data-id="' + esc(e.who) + '" data-k="' + esc(k) + '" style="' + (on ? '' : 'background:var(--limebg);color:var(--lime);border:1px solid var(--limeline)') + '">👏 ' + (on ? 'Cheered' : 'Cheer') + '</button>';
      }
      return '<div class="card tight"><div class="row gap12">' + av(e.name) + '<div class="grow"><b>' + esc(e.who === 'me' ? 'You' : e.name) + '</b> ' + esc(e.a.t) + '<div class="small muted" style="margin-top:3px">' + ago(e.a.at) + extra + '</div></div>' + right + '</div></div>';
    }).join('') : '<div class="card muted">Nothing yet. Finish a workout and it shows up here for your friends.</div>';

    // Your friends
    if (st.friends.length) {
      const today = G.todayStr();
      h += '<div class="eyebrow" style="margin:18px 0 10px">Your friends</div><div class="card tight">' + st.friends.map((f) => {
        const c = st.cards[f.id];
        const sub = c && c.at ? 'Updated ' + ago(c.at) : 'Waiting for their first update';
        const sent = st.sent[f.id] === today;
        return '<div class="row gap12" style="padding:6px 0">' + av(f.name) + '<div class="grow"><b>' + esc(f.name) + '</b><div class="small muted" style="font-size:12px">' + esc(sub) + '</div></div>' +
          '<button class="btn sm' + (sent ? ' alt' : '') + '" data-a="fr-nudge" data-id="' + esc(f.id) + '"' + (sent ? ' disabled' : '') + '>' + (sent ? 'Nudged' : 'Nudge') + '</button>' +
          '<button class="btn alt sm" data-a="fr-more" data-id="' + esc(f.id) + '" aria-label="More">•••</button></div>';
      }).join('') + '</div>';
    }
    h += '<div class="card tight" style="margin-top:12px"><div class="row gap12"><div class="grow"><b>Machine photos</b><div class="small muted" style="font-size:12px;line-height:1.45;margin-top:2px">' +
      (st.sharePhotos ? 'Photos you take of gym machines are shared with your friends, and you get theirs for machines you haven\'t photographed.' : 'Your machine photos stay on this iPhone.') + '</div></div>' +
      '<button class="btn alt sm" data-a="fr-photos">' + (st.sharePhotos ? 'Turn off' : 'Turn on') + '</button></div></div>';
    h += '<p class="small muted" style="font-size:12px;line-height:1.5;margin-top:12px">Friends see your name, workouts finished, streak, records and badges' + (st.sharePhotos ? ', and your machine photos' : '') + '. Weights, body stats, progress photos, food and notes stay on your phone. Friend info is kept in Apple\'s iCloud.</p>';
    setApp(h);
  }

  // ---------------- actions ----------------
  actions['fr-retry'] = () => { status = null; G.go('friends'); };
  actions['fr-nudge-ok'] = async (el) => { st.nudges = st.nudges.filter((n) => n.id !== el.dataset.id); await saveState(); draw(); };

  actions['fr-code'] = async () => {
    try {
      await load();
      let inv = st.invites.find((i) => i.exp > now() + DAY);
      if (!inv) {
        for (let n = 0; n < 4 && !inv; n++) {
          const code = rnd(6, CODE_ABC);
          try {
            await cloud.save('inv-' + code, { id: st.id, name: (st.mine && st.mine.name) || '', exp: now() + 7 * DAY }, true);
            inv = { code, exp: now() + 7 * DAY };
          } catch (e) { if (e.code !== 'exists') throw e; }
        }
        if (!inv) throw new Error('Couldn\'t make a code. Try again.');
        st.invites.push(inv); await saveState();
        publish(true);
      }
      sheet('<h2 class="title" style="font-size:22px">Your friend code</h2>' +
        '<div class="mono" style="font-size:40px;letter-spacing:.18em;text-align:center;margin:18px 0;font-weight:700">' + esc(inv.code) + '</div>' +
        '<p class="small muted" style="line-height:1.5;margin-bottom:16px">Send it to a friend. They open GymPulse, tap Friends, then Enter a code. It works once and lasts 7 days.</p>' +
        '<button class="btn block" data-a="fr-send" data-code="' + esc(inv.code) + '">Send my code</button>');
      if (S.tab === 'friends') draw();
    } catch (e) { fail(e); }
  };
  actions['fr-send'] = async (el) => {
    const text = 'Add me on GymPulse so we can keep each other going! Open the app, tap Friends, then Enter a code: ' + el.dataset.code;
    try {
      if (Share) await Share.share({ text, dialogTitle: 'Send your code' });
      else if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Copied. Paste it in a text to your friend.'); }
    } catch (e) { /* closed the share sheet */ }
  };
  actions['fr-enter'] = () => {
    sheet('<h2 class="title" style="font-size:22px">Enter a friend code</h2><p class="small muted" style="line-height:1.5;margin:6px 0 14px">Ask your friend to tap Share my code on their Friends screen.</p>' +
      '<input id="fr-in" class="mono" maxlength="8" autocapitalize="characters" autocorrect="off" autocomplete="off" placeholder="ABC123" style="font-size:24px;letter-spacing:.15em;text-align:center;text-transform:uppercase">' +
      '<button class="btn block" style="margin-top:12px" data-a="fr-redeem">Add friend</button>');
    setTimeout(() => { const i = $('#fr-in'); if (i) i.focus(); }, 50);
  };
  actions['fr-redeem'] = async (el) => {
    const code = String(($('#fr-in') || {}).value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) { toast('Codes are 6 letters and numbers.'); return; }
    el.disabled = true;
    try {
      await load();
      if (st.invites.some((i) => i.code === code)) throw new Error('That\'s your own code. Send it to a friend instead.');
      const inv = (await cloud.fetch(['inv-' + code]))['inv-' + code];
      if (!inv || !inv.id || inv.exp < now()) throw new Error('That code didn\'t work. Check it, or ask your friend for a new one.');
      if (inv.id === st.id) throw new Error('That\'s your own code. Send it to a friend instead.');
      if (isFriend(inv.id)) { closeSheet(); toast('You\'re already friends.'); return; }
      const card = st.mine || (await myCard().catch(() => ({})));
      try { await cloud.save('acc-' + code, { id: st.id, name: card.name || '' }, true); }
      catch (e) { if (e.code === 'exists') throw new Error('That code was already used. Ask your friend for a new one.'); throw e; }
      addFriend(inv.id, inv.name);
      await saveState();
      closeSheet();
      toast('You and ' + (inv.name || 'your friend') + ' are now friends.');
      await publish(true);
      G.go('friends');
    } catch (e) { el.disabled = false; fail(e); }
  };
  actions['fr-cancel'] = async (el) => {
    const code = el.dataset.code;
    st.invites = st.invites.filter((i) => i.code !== code); await saveState();
    cloud.remove(['inv-' + code]);
    draw();
  };
  actions['fr-cheer'] = async (el) => {
    const id = el.dataset.id, k = el.dataset.k;
    const m = Object.assign({}, st.cheers[id] || {});
    if (m[k]) delete m[k]; else m[k] = '👏';
    const keys = Object.keys(m).sort((a, b) => Number(b.split(':')[1]) - Number(a.split(':')[1])).slice(0, 40);
    const next = {}; keys.forEach((x) => { next[x] = m[x]; });
    const prev = st.cheers[id];
    st.cheers[id] = next; draw();
    try { await cloud.save('rx-' + st.id + '-' + id, { acts: next, at: now() }); await saveState(); }
    catch (e) { st.cheers[id] = prev; draw(); fail(e); }
  };
  actions['fr-nudge'] = async (el) => {
    const id = el.dataset.id;
    el.disabled = true;
    try {
      await cloud.save('nd-' + st.id + '-' + id, { at: now() });
      st.sent[id] = G.todayStr(); await saveState();
      toast('Nudge sent to ' + nameOf(id) + '.');
      draw();
    } catch (e) { el.disabled = false; fail(e); }
  };
  actions['fr-more'] = (el) => {
    const id = el.dataset.id;
    sheet('<h2 class="title" style="font-size:22px">' + esc(nameOf(id)) + '</h2>' +
      '<button class="btn alt block" style="margin-top:14px;color:#E5484D" data-a="fr-remove" data-id="' + esc(id) + '">Remove friend</button>' +
      '<p class="small muted" style="margin:6px 0 14px;line-height:1.45">You stop seeing each other\'s workouts, and they can\'t nudge you.</p>' +
      '<button class="btn alt block" data-a="fr-report" data-id="' + esc(id) + '">Report something offensive</button>');
  };
  actions['fr-remove'] = async (el) => {
    const id = el.dataset.id;
    if (!confirm('Remove ' + nameOf(id) + ' as a friend?')) return;
    st.removed = st.removed.filter((x) => x !== id).concat([id]);
    dropFriend(id); await saveState();
    cloud.remove(['nd-' + st.id + '-' + id, 'rx-' + st.id + '-' + id]);
    closeSheet();
    await publish(true);
    draw();
  };
  actions['fr-report'] = async (el) => {
    const id = el.dataset.id, name = nameOf(id);
    const body = 'I want to report a GymPulse friend.%0A%0AName shown: ' + encodeURIComponent(name) + '%0AFriend ID: ' + id + '%0AWhat happened: ';
    closeSheet();
    const em = '__SUPPORT_EMAIL__';
    if (!em || em.indexOf('@') < 0) { toast('Thanks. Use the ••• button to remove them so they can\'t see your posts or nudge you.'); return; }
    window.location.href = 'mailto:' + em + '?subject=GymPulse%20report&body=' + body;
    toast('Thanks. You can also remove them from the ••• button.');
  };

  // ---------------- hooks ----------------
  X.friendsView = view;
  N.friends = { publish, refresh, state: () => st };

  // Update your friend card after a workout is finished.
  const f0 = window.fetch;
  window.fetch = function (input, init) {
    const p = f0.apply(this, arguments);
    try {
      const url = typeof input === 'string' ? input : input && input.url;
      const m = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      if (m === 'POST' && /\/api\/session\/\d+\/finish/.test(url || '')) p.then((r) => { if (r.ok) setTimeout(() => publish(), 1500); }).catch(() => {});
    } catch (e) {}
    return p;
  };

  // When the app opens: update your card and check for nudges.
  (N.ready || Promise.resolve()).then(() => setTimeout(async () => {
    try {
      await load();
      if (!st.friends.length && !st.invites.length) return;
      await refresh();
      const fresh = st.nudges.filter((n) => n.at > now() - DAY && !n.toasted);
      if (fresh.length && S.tab !== 'friends') { toast(nameOf(fresh[0].id) + ' nudged you: time to move!'); fresh.forEach((n) => { n.toasted = true; }); await saveState(); }
      publish();
    } catch (e) {}
  }, 2500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') publish(); });
})();
