/* GymPulse for iPhone: small changes to the app's screens for the iPhone app.
   Loaded after the app's own scripts. Server-only things (managing users, web push alerts, passwords)
   are hidden when GymPulse runs on the phone, and a card shows where the data lives. */
(function () {
  'use strict';
  const N = window.GP_NATIVE, G = window.GP, X = window.GPX;
  if (!N || !G || !X) return;
  const { S, actions, toast, fail, esc, I, $ } = G;
  const local = () => N.mode === 'local';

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
      box.innerHTML = local()
        ? '<div class="eyebrow" style="font-size:10px;margin-bottom:10px">Where your data lives</div><b>On this iPhone</b><div class="small muted" style="margin:4px 0 12px;line-height:1.45">Nothing is sent anywhere. It\'s included in your iPhone\'s iCloud backup. Use Share above to keep a copy as spreadsheets.</div>' +
          '<div class="small muted" style="margin-bottom:12px;line-height:1.45">' + maxLine() + '</div>' +
          '<button class="btn alt block" data-a="native-switch">Connect to my GymPulse server instead</button>'
        : '<div class="eyebrow" style="font-size:10px;margin-bottom:10px">Where your data lives</div><b>Your GymPulse server</b><div class="small muted" style="margin:4px 0 12px;word-break:break-all">' + esc(N.server || '') + '</div>' +
          '<button class="btn alt block" data-a="native-disconnect" style="color:#E5484D">Disconnect this iPhone</button>';
      out.replaceWith(box);
    }
  };
  function maxLine() {
    const m = N.max;
    if (m && m.available) return '✓ Max runs on this iPhone with Apple Intelligence. Your chats stay private on your phone.';
    return esc(N.maxWhy ? N.maxWhy(m ? m.reason : 'unknown') : '');
  }

  actions['native-export'] = async () => {
    try { toast('Getting your data ready…'); await N.shareFile('/api/export', 'GymPulse data.zip'); } catch (e) { fail(e); }
  };
  actions['native-switch'] = () => {
    if (!confirm('Connect to your own GymPulse server? Your data on this iPhone stays here, so you can come back to it later.')) return;
    N.useServerInstead();
  };
  actions['native-disconnect'] = () => { if (confirm('Disconnect this iPhone from your server?')) N.disconnect(); };

  // Pull to refresh doesn't exist in the app, so catch up with Apple Health whenever Today opens.
  const baseTab = actions.tab;
  if (baseTab) actions.tab = function (el) { const r = baseTab.apply(this, arguments); if (el && el.dataset && el.dataset.t === 'today' && N.syncHealth) N.syncHealth(); return r; };
})();
