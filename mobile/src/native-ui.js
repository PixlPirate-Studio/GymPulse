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
  // Pull to refresh doesn't exist in the app, so catch up with Apple Health whenever Today opens.
  const baseTab = actions.tab;
  if (baseTab) actions.tab = function (el) { const r = baseTab.apply(this, arguments); if (el && el.dataset && el.dataset.t === 'today' && N.syncHealth) N.syncHealth(); return r; };
})();
