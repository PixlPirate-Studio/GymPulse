// Builds the iPhone app's web folder (mobile/www) from the GymPulse code in this repository.
//   www/index.html        the app, with the iPhone start-up script added
//   www/static/           the app's screens, styles and pictures (same files the server uses)
//   www/native/           the iPhone parts (start-up, on-phone engine, screen tweaks)
//   www/pyodide/          Python for the phone, so GymPulse can run without a server
//   www/engine/bundle.json  the GymPulse server code and the small Python libraries it needs
//   ../docs/              the privacy and support pages, published with GitHub Pages for the App Store listing
// The support email comes from mobile/app-info.json.
// Run with: npm run build   (or npm run sync to also copy it into the Xcode project)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mobile = path.resolve(here, '..');
const repo = path.resolve(mobile, '..');
const www = path.join(mobile, 'www');

const copyDir = (src, dst, skip = () => false) => {
  fs.mkdirSync(dst, { recursive: true });
  for (const n of fs.readdirSync(src)) {
    const s = path.join(src, n), d = path.join(dst, n);
    if (skip(n, s)) continue;
    if (fs.statSync(s).isDirectory()) copyDir(s, d, skip); else fs.copyFileSync(s, d);
  }
};

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });

// 1. the app's screens
copyDir(path.join(repo, 'static'), path.join(www, 'static'), (n) => n === 'sw.js' || n === 'index.html');

// 2. index.html with the iPhone start-up script first and the screen tweaks last
let html = fs.readFileSync(path.join(repo, 'static', 'index.html'), 'utf8');
html = html.replace(/<link rel="manifest"[^>]*>\n?/, '');
html = html.replace('<script src="/static/anim.js"></script>',
  '<script src="/capacitor.js"></script>\n<script src="/native/boot.js"></script>\n<script src="/static/anim.js"></script>');
html = html.replace('<script src="/static/extras.js"></script>', '<script src="/static/extras.js"></script>\n<script src="/native/native-ui.js"></script>\n<script src="/native/friends.js"></script>');
if (!html.includes('/native/boot.js') || !html.includes('/native/native-ui.js') || !html.includes('/native/friends.js')) throw new Error('index.html changed: could not add the iPhone scripts');
fs.writeFileSync(path.join(www, 'index.html'), html);
fs.copyFileSync(path.join(mobile, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js'), path.join(www, 'capacitor.js'));

// 3. the iPhone parts
copyDir(path.join(mobile, 'src'), path.join(www, 'native'));

// Support email: the in-app privacy and support pages, the Report button, and the GitHub Pages copies.
const info = JSON.parse(fs.readFileSync(path.join(mobile, 'app-info.json'), 'utf8'));
const email = String(info.supportEmail || '').trim();
if (!email) console.warn('Note: mobile/app-info.json has no supportEmail yet, so the pages show no email.');
const fillEmail = (h) => (email ? h.split('{{EMAIL}}').join(email) : h.split('<a href="mailto:{{EMAIL}}">{{EMAIL}}</a>').join('the Report button on the Friends tab').split('{{EMAIL}}').join(''));
for (const f of ['privacy.html', 'support.html']) {
  const p = path.join(www, 'static', 'legal', f);
  fs.writeFileSync(p, fillEmail(fs.readFileSync(p, 'utf8')));
}
const fr = path.join(www, 'native', 'friends.js');
fs.writeFileSync(fr, fs.readFileSync(fr, 'utf8').split('__SUPPORT_EMAIL__').join(email));
const docs = path.join(repo, 'docs');
fs.mkdirSync(docs, { recursive: true });
// GitHub Pages serves the docs folder on its own, so pictures are copied next to the pages.
for (const f of ['privacy.html', 'support.html']) fs.writeFileSync(path.join(docs, f), fs.readFileSync(path.join(www, 'static', 'legal', f), 'utf8').split('/static/max.png').join('max.png'));
fs.copyFileSync(path.join(repo, 'static', 'max.png'), path.join(docs, 'max.png'));
fs.writeFileSync(path.join(docs, 'index.html'), '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=support.html"><title>GymPulse</title><a href="support.html">GymPulse support</a>\n');
fs.writeFileSync(path.join(docs, '.nojekyll'), '');

// 4. Python for the phone
const pyo = path.join(mobile, 'node_modules', 'pyodide');
fs.mkdirSync(path.join(www, 'pyodide'));
for (const f of ['pyodide.js', 'pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  fs.copyFileSync(path.join(pyo, f), path.join(www, 'pyodide', f));
}

// 5. the GymPulse server code + libraries, as one file the engine unpacks at start
const files = {};
const add = (src, dst) => { files[dst] = fs.readFileSync(src).toString('base64'); };
for (const n of fs.readdirSync(repo)) if (n.endsWith('.py')) add(path.join(repo, n), '/app/' + n);
const lib = path.join(mobile, 'pylib');
const walk = (dir, rel) => {
  for (const n of fs.readdirSync(dir)) {
    const s = path.join(dir, n), r = rel ? rel + '/' + n : n;
    if (n === '__pycache__') continue;
    if (fs.statSync(s).isDirectory()) walk(s, r);
    else if (n.endsWith('.py') || n === 'METADATA' || r.startsWith('tzdata/')) add(s, '/lib/gp/' + r);
  }
};
walk(lib, '');
fs.mkdirSync(path.join(www, 'engine'));
fs.writeFileSync(path.join(www, 'engine', 'bundle.json'), JSON.stringify({ version: 1, files }));

const size = (p) => { let t = 0; const w = (d) => { for (const n of fs.readdirSync(d)) { const s = path.join(d, n); const st = fs.statSync(s); if (st.isDirectory()) w(s); else t += st.size; } }; w(p); return t; };
console.log('Built mobile/www: %s files of GymPulse code, %s MB in all', Object.keys(files).length, (size(www) / 1048576).toFixed(1));
