/* GymPulse engine: runs the GymPulse server code inside the phone (Pyodide, in a background worker).
   The app's screens send it requests through boot.js; it answers just like the real server would. */
import { loadPyodide } from '../pyodide/pyodide.mjs';

let py = null, handle = null;
const DATA = '/data';
const snap = new Map();          // path -> "mtime:size", to know which saved files changed

function walk(dir, out) {
  let names = [];
  try { names = py.FS.readdir(dir); } catch (e) { return out; }
  for (const n of names) {
    if (n === '.' || n === '..') continue;
    const p = dir + '/' + n, st = py.FS.stat(p);
    if (py.FS.isDir(st.mode)) walk(p, out);
    else out.push([p, +st.mtime, st.size]);
  }
  return out;
}

// Files in /data that changed since last time, so the app can save them to the phone's storage.
function changes(force) {
  const now = walk(DATA, []), seen = new Set(), write = [], remove = [];
  for (const [p, m, sz] of now) {
    seen.add(p);
    const k = m + ':' + sz, db = /\.db(-journal|-wal)?$/.test(p);
    if (snap.get(p) !== k || (force && db)) {
      snap.set(p, k);
      write.push({ path: p.slice(DATA.length + 1), data: py.FS.readFile(p) });
    }
  }
  for (const p of Array.from(snap.keys())) if (!seen.has(p)) { snap.delete(p); remove.push(p.slice(DATA.length + 1)); }
  return { write, remove };
}

function b64ToBytes(s) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

async function init(m) {
  py = await loadPyodide({ indexURL: m.base + 'pyodide/' });
  // the GymPulse code and the few Python libraries it needs, packed into one file by scripts/build.mjs
  const bundle = await (await fetch(m.base + 'engine/bundle.json')).json();
  for (const [path, b64] of Object.entries(bundle.files)) {
    py.FS.mkdirTree(path.slice(0, path.lastIndexOf('/')));
    py.FS.writeFile(path, b64ToBytes(b64));
  }
  py.FS.mkdirTree(DATA);
  for (const f of m.files || []) {
    const p = DATA + '/' + f.path;
    py.FS.mkdirTree(p.slice(0, p.lastIndexOf('/')));
    py.FS.writeFile(p, new Uint8Array(f.data));
  }
  for (const [p, mt, sz] of walk(DATA, [])) snap.set(p, mt + ':' + sz);
  py.runPython('import sys\nsys.path[:0] = ["/lib/gp", "/app"]');
  const phone = py.pyimport('phone');
  const started = JSON.parse(phone.start(m.name || '', !!m.food));
  handle = phone.handle;
  return { started, changes: changes(false) };
}

function request(m) {
  const body = m.body ? py.toPy(new Uint8Array(m.body)) : undefined;
  const res = handle(m.method, m.path, JSON.stringify(m.headers || {}), body);
  if (body && body.destroy) body.destroy();
  const out = res.toJs();
  res.destroy();
  const status = out[0], headers = JSON.parse(out[1]);
  let data = out[2];
  if (data && data.toJs) { const d = data.toJs(); data.destroy(); data = d; }
  const mutating = m.method !== 'GET' && m.method !== 'HEAD';
  return { status, headers, body: data, changes: mutating ? changes(true) : null };
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      const r = await init(m);
      self.postMessage({ id: m.id, ok: true, result: r });
    } else if (m.type === 'req') {
      const r = request(m);
      const transfer = [];
      if (r.body && r.body.buffer) transfer.push(r.body.buffer);
      self.postMessage({ id: m.id, ok: true, result: r }, transfer);
    }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String(err && err.message || err).slice(-1500) });
  }
};
