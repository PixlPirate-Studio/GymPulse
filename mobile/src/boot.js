/* GymPulse for iPhone: starts before the app's own scripts.

   Two ways to use the app:
     "local"  - everything runs and is saved on this iPhone (the GymPulse engine runs in a background worker)
     "server" - the app talks to the person's own GymPulse server with an API token

   Every /api/ request the screens make goes through window.fetch, so it's routed here to the right place.
   Pictures the screens load from /api/ (machine photos, progress photos) are fetched the same way. */
(function () {
  'use strict';
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const plugin = (n) => (isNative && Cap.registerPlugin ? Cap.registerPlugin(n) : null);
  const Prefs = plugin('Preferences'), FS = plugin('Filesystem'), App = plugin('App'), Splash = plugin('SplashScreen');
  const Share = plugin('Share'), Max = plugin('Max'), Health = plugin('Health'), StatusBar = plugin('StatusBar');
  const realFetch = window.fetch.bind(window);
  const BASE = location.origin + '/';
  const N = window.GP_NATIVE = { native: isNative, mode: null, server: null, token: null, max: null, version: '1.0.0' };
  let readyResolve; N.ready = new Promise((r) => { readyResolve = r; });

  // ---------------- small settings store (UserDefaults on the phone) ----------------
  const pget = async (k) => { try { if (Prefs) return (await Prefs.get({ key: k })).value; return localStorage.getItem('gpn_' + k); } catch (e) { return null; } };
  const pset = async (k, v) => { try { if (Prefs) { if (v == null) await Prefs.remove({ key: k }); else await Prefs.set({ key: k, value: String(v) }); } else if (v == null) localStorage.removeItem('gpn_' + k); else localStorage.setItem('gpn_' + k, String(v)); } catch (e) {} };

  // ---------------- saved files for the on-phone engine ----------------
  // On the iPhone: Library/GymPulse (kept in iCloud/iTunes backups, never cleared by iOS). In a browser: IndexedDB.
  const DIR = 'GymPulse';
  const toB64 = (u8) => { let s = ''; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); };
  const fromB64 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  let idb = null;
  const idbOpen = () => idb || (idb = new Promise((res, rej) => { const r = indexedDB.open('gympulse-phone', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const idbDo = async (mode, fn) => { const d = await idbOpen(); return new Promise((res, rej) => { const t = d.transaction('files', mode); const out = fn(t.objectStore('files')); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); }); };
  const Store = {
    async loadAll() {
      const files = [];
      if (FS) {
        const walk = async (rel) => {
          let r; try { r = await FS.readdir({ path: DIR + (rel ? '/' + rel : ''), directory: 'LIBRARY' }); } catch (e) { return; }
          for (const f of r.files) {
            const p = (rel ? rel + '/' : '') + f.name;
            if (f.type === 'directory') await walk(p);
            else { const d = await FS.readFile({ path: DIR + '/' + p, directory: 'LIBRARY' }); files.push({ path: p, data: fromB64(d.data).buffer }); }
          }
        };
        await walk('');
      } else {
        const keys = await idbDo('readonly', (s) => s.getAllKeys());
        for (const k of keys || []) { const v = await idbDo('readonly', (s) => s.get(k)); files.push({ path: k, data: v.buffer || v }); }
      }
      return files;
    },
    async write(path, u8) {
      if (FS) await FS.writeFile({ path: DIR + '/' + path, directory: 'LIBRARY', data: toB64(u8), recursive: true });
      else await idbDo('readwrite', (s) => s.put(u8, path));
    },
    async remove(path) {
      try { if (FS) await FS.deleteFile({ path: DIR + '/' + path, directory: 'LIBRARY' }); else await idbDo('readwrite', (s) => s.delete(path)); } catch (e) {}
    },
    async wipe() {
      try { if (FS) await FS.rmdir({ path: DIR, directory: 'LIBRARY', recursive: true }); else await idbDo('readwrite', (s) => s.clear()); } catch (e) {}
    }
  };
  // Writes are batched: the newest copy of each file is saved shortly after a change, and right away when the app goes to the background.
  const pending = new Map(); let saveTimer = null, saving = Promise.resolve();
  function queueSave(ch) {
    if (!ch) return;
    for (const w of ch.write) pending.set(w.path, w.data);
    for (const p of ch.remove) pending.set(p, null);
    clearTimeout(saveTimer); saveTimer = setTimeout(flushSaves, 250);
  }
  function flushSaves() {
    clearTimeout(saveTimer);
    const batch = Array.from(pending.entries()); pending.clear();
    saving = saving.then(async () => { for (const [p, d] of batch) { try { if (d) await Store.write(p, d); else await Store.remove(p); } catch (e) { console.warn('save failed', p, e); } } });
    return saving;
  }

  // ---------------- the engine (GymPulse running in a worker) ----------------
  let worker = null, seq = 0; const waiting = new Map();
  function call(msg, transfer) {
    return new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); worker.postMessage(Object.assign({ id }, msg), transfer || []); });
  }
  async function startEngine(name) {
    worker = new Worker(BASE + 'native/engine-worker.js', { type: 'module' });
    worker.onmessage = (e) => { const w = waiting.get(e.data.id); if (!w) return; waiting.delete(e.data.id); if (e.data.ok) w.res(e.data.result); else w.rej(new Error(e.data.error)); };
    const files = await Store.loadAll();
    const r = await call({ type: 'init', base: BASE, files, name: name || '', food: false }, files.map((f) => f.data));
    queueSave(r.changes);
    return r.started;
  }
  async function engineFetch(method, path, headers, body) {
    const r = await call({ type: 'req', method, path, headers, body }, body ? [body] : []);
    queueSave(r.changes);
    return new Response(r.status === 204 || r.status === 304 ? null : r.body, { status: r.status, headers: r.headers });
  }
  const engineJSON = async (method, path, body) => {
    const res = await engineFetch(method, path, { 'X-GymPulse': '1', 'Content-Type': 'application/json' }, body === undefined ? null : new TextEncoder().encode(JSON.stringify(body)).buffer);
    const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'Something went wrong.'); return j;
  };

  // ---------------- photos: shrink on the phone and drop location data before saving ----------------
  async function shrinkImage(file, max) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const sc = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      return await new Promise((res) => cv.toBlob((b) => res(b || file), 'image/jpeg', 0.85));
    } catch (e) { return file; }
  }
  async function bodyOf(init) {
    let body = init && init.body, headers = Object.assign({}, (init && init.headers) || {});
    if (body == null) return { body: null, headers };
    if (typeof body === 'string') return { body: new TextEncoder().encode(body).buffer, headers };
    if (body instanceof FormData) {
      const fd = new FormData();
      for (const [k, v] of body.entries()) {
        if (v instanceof Blob && /^image\//.test(v.type || 'image/')) fd.append(k, await shrinkImage(v, 1600), 'photo.jpg');
        else fd.append(k, v);
      }
      const r = new Response(fd);
      headers['Content-Type'] = r.headers.get('Content-Type');
      return { body: await r.arrayBuffer(), headers };
    }
    if (body instanceof Blob) return { body: await body.arrayBuffer(), headers };
    if (body instanceof ArrayBuffer) return { body, headers };
    return { body: new TextEncoder().encode(String(body)).buffer, headers };
  }

  // ---------------- Max on this iPhone (Apple Intelligence) ----------------
  async function maxStatus() {
    if (N.max) return N.max;
    if (!Max) return (N.max = { available: false, reason: 'browser' });
    try { N.max = await Max.status(); } catch (e) { N.max = { available: false, reason: 'unknown' }; }
    if (!N.max.available) setTimeout(() => { N.max = null; }, 30000);      // check again later (it may still be downloading)
    return N.max;
  }
  const MAX_WHY = {
    device: 'Max needs Apple Intelligence, which runs on iPhone 15 Pro and newer. Everything else in GymPulse works on this iPhone.',
    off: 'Max uses Apple Intelligence. Turn it on in Settings > Apple Intelligence & Siri, then come back.',
    downloading: 'Apple Intelligence is still getting ready on this iPhone. Try Max again in a little while.',
    browser: 'Max runs with Apple Intelligence in the iPhone app.',
    unknown: 'Max isn\'t available on this iPhone right now.'
  };
  N.maxWhy = (r) => MAX_WHY[r] || MAX_WHY.unknown;
  function ndjsonStream(run) {
    const enc = new TextEncoder();
    const stream = new ReadableStream({ async start(ctl) { const send = (o) => ctl.enqueue(enc.encode(JSON.stringify(o) + '\n')); try { await run(send); } catch (e) { send({ error: e.message || 'Max had a problem answering.' }); } ctl.close(); } });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
  }
  function maxChat(init) {
    const b = JSON.parse(init.body || '{}');
    return ndjsonStream(async (send) => {
      const st = await maxStatus();
      if (!st.available) { send({ error: N.maxWhy(st.reason) }); return; }
      const p = await engineJSON('POST', '/api/coach/prompt', { message: b.message, chat: b.chat });
      send({ chat: p.chat });
      const id = 'm' + Date.now();
      const h = await Max.addListener('text', (e) => { if (e.id === id && e.delta) send({ t: e.delta }); });
      let r;
      try { r = await Max.chat({ id, instructions: p.instructions, message: b.message, tools: true }); }
      catch (e) { h.remove(); const done = await engineJSON('POST', '/api/coach/reply', { chat: p.chat.id, text: e.message || 'Max had a problem answering. Try again.' }); send(done); return; }
      h.remove();
      send(await engineJSON('POST', '/api/coach/reply', { chat: p.chat.id, text: r.text || '', workout: r.workout || null }));
    });
  }
  const toDataURL = (blob) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  async function maxIdentify(init) {
    const file = init.body instanceof FormData ? init.body.get('photo') : null;
    const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
    if (!file || !Max) return json({ error: 'Pick the machine from the list instead.' }, 503);
    const img = await toDataURL(await shrinkImage(file, 2000));
    let read = { lines: [], labels: [] };
    try { read = await Max.readPhoto({ image: img }); } catch (e) {}
    let m = await engineJSON('POST', '/api/coach/identify-text', { lines: read.lines || [], labels: read.labels || [] });
    if (m.candidates.length || !m.names || !m.names.length) return json(m);
    const st = await maxStatus();
    if (!st.available) return json({ candidates: [], guess: null, seen: '' });
    try {
      const r = await Max.ask({
        instructions: 'You identify gym machines from clues about a photo. Reply with JSON only, like {"best": "exact name", "others": ["name", "name"]}, using exact names from the list.',
        prompt: 'Words seen in the photo: ' + ((read.lines || []).join(' / ') || 'none') + '\nThings in the photo: ' + ((read.labels || []).join(', ') || 'unknown') +
          '\nWhich of these machines is it?\n' + m.names.join('\n')
      });
      const t = r.text || '', a = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
      m = await engineJSON('POST', '/api/coach/identify-text', { answer: a });
    } catch (e) {}
    return json(m);
  }

  // ---------------- routing every /api/ request ----------------
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    let path = url.indexOf(location.origin) === 0 ? url.slice(location.origin.length) : url;
    if (path.indexOf('/api/') !== 0) return realFetch(input, init);
    await N.ready;
    init = Object.assign({}, init || {});
    const method = (init.method || 'GET').toUpperCase();
    if (N.mode === 'server') {
      const headers = Object.assign({}, init.headers || {}, { Authorization: 'Bearer ' + N.token });
      let res;
      try { res = await realFetch(N.server + path, Object.assign({}, init, { headers, credentials: 'omit', mode: 'cors' })); }
      catch (e) { throw e; }
      if (res.status === 401 && path !== '/api/me') { await disconnect(true); }
      if (path === '/api/logout' && res.ok) { await disconnect(false); }
      return res;
    }
    // on this iPhone
    if (method === 'POST' && path === '/api/coach/chat') return maxChat(init);
    if (method === 'POST' && path === '/api/coach/identify') return maxIdentify(init);
    if (method === 'GET' && path === '/api/coach') {
      const res = await engineFetch('GET', path, init.headers || {}, null), j = await res.json();
      const st = await maxStatus(); j.on = !!st.available; j.why = st.available ? '' : N.maxWhy(st.reason); j.name = j.name || 'Max';
      return new Response(JSON.stringify(j), { status: res.status, headers: { 'Content-Type': 'application/json' } });
    }
    const b = await bodyOf(init);
    return engineFetch(method, path, b.headers, b.body);
  };

  // Pictures the screens load from /api/ (photos of machines, progress photos, profile pictures)
  const imgCache = new Map();
  async function blobURL(path) {
    if (!imgCache.has(path)) imgCache.set(path, window.fetch(path).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? URL.createObjectURL(b) : '')).catch(() => ''));
    return imgCache.get(path);
  }
  function fixImages(root) {
    const els = root.querySelectorAll ? root.querySelectorAll('img[src^="/api/"], [style*="url(/api/"], [style*="url(\'/api/"], [style*="url(&quot;/api/"]') : [];
    const list = Array.from(els); if (root.matches && root.matches('img[src^="/api/"], [style*="/api/"]')) list.push(root);
    for (const el of list) {
      if (el.tagName === 'IMG') {
        const p = el.getAttribute('src'); if (!p || p.indexOf('/api/') !== 0) continue;
        el.removeAttribute('src'); el.dataset.apiSrc = p;
        blobURL(p).then((u) => { if (el.dataset.apiSrc === p && u) el.src = u; });
      } else {
        const st = el.getAttribute('style') || '', m = st.match(/url\((['"]?)(\/api\/[^'")]+)\1\)/);
        if (!m) continue;
        el.style.backgroundImage = 'none';
        blobURL(m[2]).then((u) => { if (u) el.style.backgroundImage = 'url(' + u + ')'; });
      }
    }
  }
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'attributes') fixImages(m.target);
      else m.addedNodes.forEach((n) => { if (n.nodeType === 1) fixImages(n); });
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style'] });

  // ---------------- welcome: on this iPhone, or connect to my server ----------------
  const css = '#gpw *{box-sizing:border-box;flex:none}#gpw{position:fixed;inset:0;z-index:9999;background:#1C1C1E;color:#fff;font-family:Barlow,-apple-system,system-ui,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:calc(env(safe-area-inset-top) + 24px) 26px calc(env(safe-area-inset-bottom) + 24px);overflow-y:auto}' +
    '#gpw h1{font-family:"Archivo Black",-apple-system,sans-serif;text-transform:uppercase;font-size:30px;line-height:1.05;margin:14px 0 8px;font-weight:400}#gpw h1 b{color:#7A4BA0;font-weight:400}' +
    '#gpw p{color:rgba(255,255,255,.72);font-size:16px;line-height:1.45;margin:0 0 22px}#gpw .max{width:110px;height:110px;border-radius:50%;align-self:center}' +
    '#gpw button{display:block;width:100%;border:0;border-radius:22px;padding:18px 18px;font:inherit;font-size:17px;font-weight:700;text-align:left;margin-bottom:12px;cursor:pointer}' +
    '#gpw button small{display:block;font-weight:500;font-size:13px;opacity:.75;margin-top:3px}#gpw .p1{background:#F9E14C;color:#1C1C1E}#gpw .p2{background:#2C2C2E;color:#fff}' +
    '#gpw input{width:100%;box-sizing:border-box;background:#2C2C2E;border:1px solid #3A3A3C;border-radius:16px;color:#fff;font:inherit;font-size:17px;padding:15px 16px;margin-bottom:12px}' +
    '#gpw label{display:block;font-size:13px;font-weight:700;margin:4px 0 6px;color:rgba(255,255,255,.75)}#gpw .err{color:#E5484D;font-weight:700;min-height:20px;margin:-2px 0 10px;font-size:14px}' +
    '#gpw .back{background:none;color:rgba(255,255,255,.7);text-align:center;font-weight:600;padding:12px}#gpw .gpc{text-align:center}' +
    '#gpw .dots{display:flex;gap:6px;justify-content:center;margin-top:18px}#gpw .dots i{width:8px;height:8px;border-radius:50%;background:#F9E14C;animation:gpd 1s infinite}#gpw .dots i:nth-child(2){animation-delay:.15s}#gpw .dots i:nth-child(3){animation-delay:.3s}@keyframes gpd{0%,80%,100%{opacity:.25}40%{opacity:1}}';
  function overlay(html) {
    let el = document.getElementById('gpw');
    if (!el) { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); el = document.createElement('div'); el.id = 'gpw'; (document.body || document.documentElement).appendChild(el); }
    el.innerHTML = html; return el;
  }
  const closeOverlay = () => { const el = document.getElementById('gpw'); if (el) el.remove(); };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getting = (t) => overlay('<img class="max" src="/static/max.png" alt=""><h1 class="gpc">' + esc(t || 'Getting ready') + '</h1><div class="dots"><i></i><i></i><i></i></div>');

  function chooser() {
    return new Promise((done) => {
      const home = () => {
        const el = overlay('<img class="max" src="/static/max.png" alt=""><h1>Welcome to <b>Gym</b>Pulse</h1>' +
          '<p>Log your workouts, see your progress, and ask Max, your coach, for a workout. How do you want to use it?</p>' +
          '<button class="p1" data-w="local">Use it on this iPhone<small>Recommended. No account. Everything stays on your phone.</small></button>' +
          '<button class="p2" data-w="server">Connect to my GymPulse server<small>For people who run GymPulse at home, like on Unraid.</small></button>');
        el.querySelector('[data-w=local]').onclick = name;
        el.querySelector('[data-w=server]').onclick = () => server('');
        if (Splash) Splash.hide();
      };
      const name = () => {
        const el = overlay('<img class="max" src="/static/max.png" alt=""><h1>What should Max call you?</h1><p>Just your first name is fine. You can change it later.</p>' +
          '<input id="gpw-n" maxlength="30" autocomplete="given-name" placeholder="Your name"><button class="p1 gpc" data-w="go">Let\'s go</button><button class="back" data-w="back">Back</button>');
        const go = () => done({ mode: 'local', name: el.querySelector('#gpw-n').value.trim() });
        el.querySelector('[data-w=go]').onclick = go;
        el.querySelector('#gpw-n').onkeydown = (e) => { if (e.key === 'Enter') go(); };
        el.querySelector('[data-w=back]').onclick = home;
        setTimeout(() => el.querySelector('#gpw-n').focus(), 50);
      };
      const server = (msg, last) => {
        last = last || {};
        const el = overlay('<h1>Your <b>Gym</b>Pulse server</h1><p>Use the same address and sign-in you use in Safari.</p>' +
          '<label>Server address</label><input id="gpw-u" autocapitalize="none" autocorrect="off" inputmode="url" placeholder="gym.example.com" value="' + esc(last.u || '') + '">' +
          '<label>Username</label><input id="gpw-a" autocapitalize="none" autocorrect="off" autocomplete="username" value="' + esc(last.a || '') + '">' +
          '<label>Password</label><input id="gpw-p" type="password" autocomplete="current-password">' +
          '<div class="err">' + esc(msg) + '</div><button class="p1 gpc" data-w="go">Connect</button><button class="back" data-w="back">Back</button>');
        el.querySelector('[data-w=back]').onclick = home;
        el.querySelector('[data-w=go]').onclick = async () => {
          const u = el.querySelector('#gpw-u').value.trim(), a = el.querySelector('#gpw-a').value.trim(), p = el.querySelector('#gpw-p').value;
          let base = u.replace(/\/+$/, ''); if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
          if (!u || !a || !p) return server('Fill in all three.', { u, a });
          getting('Connecting');
          try {
            const info = await (await realFetch(base + '/api/v1/server')).json();
            if (info.app !== 'gympulse') throw new Error('That address isn\'t a GymPulse server.');
            const r = await realFetch(base + '/api/v1/auth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: a, password: p, device_name: 'GymPulse for iPhone' }) });
            const j = await r.json().catch(() => ({}));
            if (!r.ok || !j.token) throw new Error(j.error || 'Wrong username or password.');
            done({ mode: 'server', server: base, token: j.token });
          } catch (e) {
            server(e.message && e.message.indexOf('Failed to fetch') < 0 && e.message.indexOf('Load failed') < 0 ? e.message : 'Couldn\'t reach that address. Check it and that your server is on.', { u, a });
          }
        };
      };
      home();
    });
  }
  async function disconnect(expired) {
    await pset('mode', null); await pset('token', null);
    if (N.mode === 'server' && N.token && !expired) { try { await realFetch(N.server + '/api/v1/auth/revoke', { method: 'POST', headers: { Authorization: 'Bearer ' + N.token } }); } catch (e) {} }
    location.reload();
  }
  N.disconnect = () => disconnect(false);
  N.useServerInstead = async () => { await pset('mode', null); location.reload(); };

  // Export: on the phone a download link can't save a file, so share it instead (Save to Files, AirDrop, Mail...).
  N.shareFile = async (path, name) => {
    const res = await window.fetch(path); if (!res.ok) throw new Error('Could not make the file.');
    const blob = await res.blob();
    if (!FS || !Share) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); return; }
    const w = await FS.writeFile({ path: name, directory: 'CACHE', data: toB64(new Uint8Array(await blob.arrayBuffer())) });
    await Share.share({ title: name, files: [w.uri] });
  };

  // ---------------- Apple Health: today's and yesterday's steps ----------------
  async function syncHealth() {
    if (!Health || !N.mode) return;
    try {
      if (!(await Health.available()).available) return;
      if (!(await pget('health_asked'))) { await Health.requestAccess(); await pset('health_asked', '1'); }
      for (const back of [1, 0]) {
        const d = await Health.day({ daysAgo: back });
        if (d.steps == null && d.active_calories == null) continue;
        await window.fetch('/api/health', { method: 'POST', headers: { 'X-GymPulse': '1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: d.date, steps: d.steps != null ? Math.round(d.steps) : undefined, active_calories: d.active_calories, distance_mi: d.distance_mi }) });
      }
    } catch (e) { console.warn('health', e); }
  }
  N.syncHealth = syncHealth;

  // ---------------- start ----------------
  (async () => {
    try {
      if (StatusBar) { try { await StatusBar.setStyle({ style: 'DARK' }); } catch (e) {} }
      N.mode = await pget('mode'); N.server = await pget('server'); N.token = await pget('token');
      let name = '';
      if (!N.mode || (N.mode === 'server' && !N.token)) {
        const c = await chooser();
        N.mode = c.mode; name = c.name || '';
        if (c.mode === 'server') { N.server = c.server; N.token = c.token; await pset('server', c.server); await pset('token', c.token); }
        await pset('mode', c.mode);
      }
      document.documentElement.classList.add('native', 'native-' + N.mode);
      if (N.mode === 'local') { getting(); await startEngine(name); }
      closeOverlay();
    } catch (e) {
      overlay('<h1>Something went wrong</h1><p>' + esc(e.message || e) + '</p><button class="p1 gpc" onclick="location.reload()">Try again</button>');
      throw e;
    } finally {
      if (Splash) { try { await Splash.hide(); } catch (e) {} }
    }
    readyResolve();
    setTimeout(syncHealth, 1500);
    if (App) App.addListener('appStateChange', (s) => { if (s.isActive) syncHealth(); else flushSaves(); });
    window.addEventListener('pagehide', flushSaves);
  })();
})();
