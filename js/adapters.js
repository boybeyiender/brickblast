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

  // Online services. Offline until js/config.js has a Supabase URL + anon key; with config null nothing touches the network.
  // The client only sends a run summary; the server (design/BACKEND.sql) recomputes plausibility and owns the stored score.
  var cfg = window.BB_CONFIG || {};
  var ON = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
  function rpc(fn, args) {
    if (!ON) return Promise.resolve(null);
    try {
      return fetch(cfg.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY },
        body: JSON.stringify(args || {}),
      }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  window.Backend = {
    available: ON,
    // modes: 'campaign' (total stars), 'endless' (best score), 'daily' (period = YYYYMMDD), 'mutation' (period = ISO week yyyyww)
    startRun: function (o) { return rpc('start_run', { p_mode: o.mode, p_period: String(o.period || ''), p_guest: o.guestId }).then(function (r) { return r && r.nonce ? { ok: true, nonce: r.nonce } : { ok: false }; }); },
    // s: { mode, period, runId (nonce from startRun, single use), guestId, name, score, depth, level, stars, durationMs, bricks }
    // The name was checked by NameFilter on the client; the server re-checks it (never trust the client).
    submitScore: function (s) { return rpc('submit_score', { p: s }).then(function (r) { return r && r.ok ? { ok: true, rank: r.rank } : { ok: false, reason: r && r.reason }; }); },
    top: function (o) { return rpc('top_scores', { p_mode: o.mode, p_period: String(o.period || ''), p_limit: Math.min(50, o.limit || 20) }).then(function (r) { return Array.isArray(r) ? r : []; }); },
    myRank: function (o) { return rpc('my_rank', { p_mode: o.mode, p_period: String(o.period || ''), p_guest: o.guestId }).then(function (r) { return r && r.rank ? { rank: r.rank, score: r.score } : null; }); },
    linkAccount: function () { return Promise.resolve({ ok: false }); },
    pushSave: function () { return Promise.resolve({ ok: false }); },
    pullSave: function () { return Promise.resolve(null); },
    registerPush: function () { return Promise.resolve({ ok: false }); },
    verifyReceipt: function () { return Promise.resolve({ ok: false }); },
  };
})();
