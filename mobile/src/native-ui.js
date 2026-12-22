/* GymPulse for iPhone: small changes to the app's screens for the iPhone app.
   Loaded after the app's own scripts. Things that only make sense on a shared website (managing users,
   web push alerts, passwords, sign-in) are hidden, and a card shows where the data lives. */
(function () {
  'use strict';
  const N = window.GP_NATIVE, G = window.GP, X = window.GPX;
  if (!N || !G || !X) return;
  const { S, actions, toast, fail, esc, I, $ } = G;
  const local = () => true;

  const gone = (el) => { if (el) el.remove(); };
  const card = (el) => (el ? el.closest('.card') : null);
  const row = (el) => (el ? el.closest('.row') : null);

  const base = X.afterPage;
  X.afterPage = function (name) {
    if (base) base(name);
    if (name !== 'settings') return;
    // Web push alerts only work in Safari's Home Screen app, not inside the iPhone app.
    ['alert', 'nudge'].forEach((c) => gone(row($('input[data-c="' + c + '"]'))));
    gone($('#push-note')); gone(row($('[data-a="test-push"]')));
    gone(card($('input[data-c="restnote"]'))); gone(card($('#recap-sw')));
    // "Download my data": share the file instead (Save to Files, AirDrop, Mail).
    const ex = $('a[href="/api/export"]');
    if (ex) { ex.removeAttribute('href'); ex.removeAttribute('download'); ex.setAttribute('data-a', 'native-export'); ex.textContent = 'Share'; }
    const out = row($('[data-a="logout"]'));
    if (local()) {
      gone(card($('[data-a="food-sources"]'))); gone($('[data-a="food-sources"]'));
      gone($('[data-a="admin"]'));
      gone($('#coach-set')); gone($('#food-set'));
      const dn = $('#dn'); if (dn) { const c = card(dn); const hint = c && c.querySelector('.small.muted[style*="line-height"]'); if (hint) hint.textContent = 'This is the name Max uses for you.'; }
      document.querySelectorAll('#page .small.muted').forEach((el) => { if (/^Login:/.test(el.textContent)) el.textContent = 'On this iPhone'; });
      document.querySelectorAll('#page .badge.amber').forEach((el) => { if (el.textContent === 'Admin') el.remove(); });
      // pairing codes and invites are for connecting other phones to a server
      document.querySelectorAll('#page .card').forEach((c) => { if (/Connect another device|Invite (someone|people)|Time zone/i.test(c.textContent.slice(0, 80))) c.remove(); });
    }
    if (out) {
      const box = document.createElement('div');
      box.className = 'card';
      box.innerHTML = '<div class="eyebrow" style="font-size:10px;margin-bottom:10px">Where your data lives</div><b>On this iPhone</b><div class="small muted" style="margin:4px 0 12px;line-height:1.45">Your workouts stay on your phone and are included in your iPhone\'s iCloud backup. Only what you share on the Friends tab goes to your friends. Use Share above to keep a copy as spreadsheets.</div>' +
          '<div class="small muted" style="line-height:1.45">' + maxLine() + '</div>';
      out.replaceWith(box);
    }
    // Privacy policy and help, built into the app (the same pages the App Store listing links to).
    const pageEl = $('#page');
    if (pageEl && !$('#native-legal')) {
      const c = document.createElement('div');
      c.className = 'card'; c.id = 'native-legal';
      c.innerHTML = '<div class="eyebrow" style="font-size:10px;margin-bottom:10px">About</div><div class="row gap8"><button class="btn alt grow" data-a="native-legal" data-p="support">Help</button><button class="btn alt grow" data-a="native-legal" data-p="privacy">Privacy policy</button></div>' +
        '<div class="small muted" style="margin-top:10px;font-size:12px">GymPulse ' + esc(N.version || '') + '</div>';
      const cards = pageEl.querySelectorAll('.card'); (cards.length ? cards[cards.length - 1].parentNode : pageEl).appendChild(c);
    }
  };
  function maxLine() {
    const m = N.max;
    if (m && m.available) return '✓ Max runs on this iPhone with Apple Intelligence. Your chats stay private on your phone.';
    return esc(N.maxWhy ? N.maxWhy(m ? m.reason : 'unknown') : '');
  }

  actions['native-legal'] = async (el) => {
    try {
      const html = await (await fetch('/static/legal/' + el.dataset.p + '.html')).text();
      const m = html.match(/<main>([\s\S]*)<\/main>/);
      G.sheet('<div class="legal" style="line-height:1.55;font-size:15px">' + (m ? m[1] : '') + '</div>');
      document.querySelectorAll('#sheet .legal a[href$=".html"]').forEach((a) => { const p = a.getAttribute('href').replace('.html', ''); a.removeAttribute('href'); a.setAttribute('data-a', 'native-legal'); a.setAttribute('data-p', p); a.style.textDecoration = 'underline'; });
    } catch (e) { fail(e); }
  };
  actions['native-export'] = async () => {
    try { toast('Getting your data ready…'); await N.shareFile('/api/export', 'GymPulse data.zip'); } catch (e) { fail(e); }
  };
  // ---------------- typing in forms ----------------
  // Show the bar above the keyboard with up/down arrows and Done (the number keypad has no return key),
  // and keep the box you're typing in visible above the keyboard.
  const Cap = window.Capacitor;
  const Kb = Cap && Cap.isNativePlatform && Cap.isNativePlatform() && Cap.registerPlugin ? Cap.registerPlugin('Keyboard') : null;
  if (Kb) { try { Kb.setAccessoryBarVisible({ isVisible: true }); } catch (e) {} }
  const isField = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') && !/^(checkbox|radio|button|submit|file|range)$/i.test(el.type || '');
  // The keyboard slides over the app, so lift the bottom sheet and pages by its exact height.
  let kbH = 0;
  const setKb = (h) => {
    kbH = Math.max(0, Math.round(h || 0));
    document.documentElement.style.setProperty('--kb', kbH + 'px');
    document.documentElement.classList.toggle('kb-open', kbH > 0);
  };
  const reveal = (el) => {
    if (!isField(el) || document.activeElement !== el) return;
    const bottom = window.innerHeight - kbH - 16;
    const r = el.getBoundingClientRect();
    if (r.top < 70 || r.bottom > bottom) {
      const box = el.closest('.sheet') || el.closest('#page');
      if (box) box.scrollTop += r.top - (70 + (bottom - 70) / 2) + r.height / 2;
      else el.scrollIntoView({ block: 'center' });
    }
  };
  document.addEventListener('focusin', (e) => { if (isField(e.target)) { setTimeout(() => reveal(e.target), 60); setTimeout(() => reveal(e.target), 400); } });
  if (Kb) {
    try {
      Kb.addListener('keyboardWillShow', (info) => { setKb(info && info.keyboardHeight); setTimeout(() => reveal(document.activeElement), 30); setTimeout(() => reveal(document.activeElement), 320); });
      Kb.addListener('keyboardDidShow', (info) => { if (info && info.keyboardHeight) setKb(info.keyboardHeight); reveal(document.activeElement); });
      Kb.addListener('keyboardWillHide', () => setKb(0));
    } catch (e) {}
  }
  N.keyboard = (h) => { setKb(h); reveal(document.activeElement); };
  const st = document.createElement('style');
  st.textContent =
    'html.native .modal{padding-bottom:var(--kb,0px);transition:padding-bottom .25s ease;box-sizing:border-box}' +
    'html.native .modal .sheet{max-height:calc(100% - 12px);overscroll-behavior:contain}' +
    'html.native.kb-open .modal .sheet{border-radius:22px;padding-bottom:20px}' +
    'html.native.kb-open #page{bottom:var(--kb,0px)}' +
    'html.native.kb-open body{padding-bottom:var(--kb,0px)}';
  document.head.appendChild(st);
  // Return on the keyboard moves to the next box in the same form.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !isField(e.target) || e.target.tagName === 'TEXTAREA') return;
    const box = e.target.closest('#sheet, #page, #app'); if (!box) return;
    const all = Array.from(box.querySelectorAll('input, select, textarea')).filter((x) => isField(x) && !x.disabled && x.offsetParent);
    const i = all.indexOf(e.target);
    if (i >= 0 && i < all.length - 1) { e.preventDefault(); all[i + 1].focus(); } else e.target.blur();
  });

  // Pull to refresh doesn't exist in the app, so catch up with Apple Health whenever Today opens.
  const baseTab = actions.tab;
  if (baseTab) actions.tab = function (el) { const r = baseTab.apply(this, arguments); if (el && el.dataset && el.dataset.t === 'today' && N.syncHealth) N.syncHealth(); return r; };
})();
