/* Brickblast service adapters (LIVEOPS §14). Safe when unavailable; never throw.
   The game reads only `available` flags and results. Real services plug in here later. */
(function () {
  'use strict';

  // Rewarded actions: a free Şans Jetonu first (3 per local day), then Toz at 100 * 2^n (n resets at local midnight).
  // The game attaches its save: { save(), dayKey(), write() }. Day keys are 'YYYYMMDD' strings, so they compare as text.
  var store = null;
  function today(s) {
    var d = store.dayKey();
    if (d > (s.tokens.day || '')) s.tokens = { n: Math.max(3, s.tokens.n | 0), day: d }; // never refill on a backwards clock
    if (d > (s.rr.day || '')) s.rr = { day: d, n: 0 };
  }
  window.Rewards = {
    attach: function (st) { store = st; },
    // true only once a rewarded-video provider is plugged in; the game hides every video-reward button until then
    videoAvailable: function () { return false; },
    // kind: 'revive' | 'reroll' | 'take2'  ->  { ok, via: 'token'|'toz'|null, cost }
    quote: function (kind) {
      try {
        var s = store && store.save();
        if (!s) return { ok: false, via: null, cost: 0 };
        today(s);
        if (s.tokens.n > 0) return { ok: true, via: 'token', cost: 1 };
        var c = 100 * Math.pow(2, s.rr.n);
        return { ok: s.toz >= c, via: 'toz', cost: c };
      } catch (e) { return { ok: false, via: null, cost: 0 }; }
    },
    grant: function (kind) {
      try {
        if (kind === 'video') return Promise.resolve({ ok: false, via: null }); // no video provider yet
        var q = this.quote(kind);
        if (!q.ok) return Promise.resolve({ ok: false, via: null });
        var s = store.save();
        if (q.via === 'token') s.tokens.n--;
        else { s.toz -= q.cost; s.rr.n++; }
        store.write();
        return Promise.resolve({ ok: true, via: q.via });
      } catch (e) { return Promise.resolve({ ok: false, via: null }); }
    },
  };

  // Real-money purchases. false => every real-money surface is hidden (no prices, tiles, teasers).
  window.IAP = {
    available: false,
    products: function () { return Promise.resolve([]); },      // [{ id, price, currency, firstBonus }]
    buy: function () { return Promise.resolve({ ok: false, reason: 'unavailable' }); },
    restore: function () { return Promise.resolve([]); },
  };

  // Sign-in providers. Nothing is connected: no client ids, no network; signIn always rejects until a Backend exists.
  window.Auth = {
    available: false,
    providers: [
      { id: 'google', label: 'Google ile devam et', clientId: null },
      { id: 'email', label: 'E-posta ile devam et', clientId: null },
    ],
    signIn: function () { return Promise.reject(new Error('Henüz bağlı değil')); },
  };

  // Online services. Offline today.
  window.Backend = {
    available: false,
    linkAccount: function () { return Promise.resolve({ ok: false }); },
    pushSave: function () { return Promise.resolve({ ok: false }); },
    pullSave: function () { return Promise.resolve(null); },
    submitScore: function () { return Promise.resolve({ ok: false }); }, // meta: { assisted, cards, seed }
    leaderboard: function () { return Promise.resolve([]); },
    registerPush: function () { return Promise.resolve({ ok: false }); },
    verifyReceipt: function () { return Promise.resolve({ ok: false }); },
  };
})();
