/* Brickblast audio: pure WebAudio synthesis. Exposes window.SFX per CONTRACT.md. */
(function () {
  'use strict';

  var ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null, mFilter = null;
  var lastPlayed = {};           // name -> ctx time, throttles identical sounds
  var activeVoices = 0;
  var MAX_VOICES = 20;           // shortcut: global cap per play() call, not per oscillator; fine for short SFX
  var THROTTLE = 0.025;

  function now() { return ctx.currentTime; }

  function init() {
    try {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6;
        comp.attack.value = 0.003; comp.release.value = 0.15;
        master = ctx.createGain();
        master.gain.value = SFX.muted ? 0 : 0.8;
        master.connect(comp); comp.connect(ctx.destination);
        sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
        musicBus = ctx.createGain(); musicBus.gain.value = 0.16;
        mFilter = ctx.createBiquadFilter(); mFilter.type = 'lowpass'; mFilter.frequency.value = 5000; mFilter.Q.value = 0.7; // intensity 3 opens it
        musicBus.connect(mFilter); mFilter.connect(master);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // iOS unlock: play a silent buffer inside the gesture
        var s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050);
        s.connect(ctx.destination); s.start(0);
      }
      if (ctx.state !== 'running' && ctx.resume) ctx.resume().catch(function () {});
      if (musicWanted && !musicTimer) startMusic();
    } catch (e) { ctx = null; }
  }

  document.addEventListener('visibilitychange', function () {
    try {
      if (!ctx) return;
      if (document.hidden) { if (ctx.suspend) ctx.suspend().catch(function () {}); }
      else if (ctx.resume) ctx.resume().catch(function () {});
    } catch (e) {}
  });

  // ---- primitives ----
  function env(g, t, vol, atk, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  // oscillator sweep f0 -> f1 over dur, starting delay seconds from now
  function tone(type, f0, f1, dur, vol, delay, dest) {
    var t = now() + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, vol, 0.004, dur);
    o.connect(g); g.connect(dest || sfxBus);
    o.start(t); o.stop(t + dur + 0.02);
    return o;
  }

  // filtered noise burst; filter sweeps freq0 -> freq1
  function noise(dur, vol, ftype, freq0, freq1, delay, dest, q) {
    var t = now() + (delay || 0);
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    s.playbackRate.value = 0.7 + Math.random() * 0.6;
    f.type = ftype; f.Q.value = q || 1;
    f.frequency.setValueAtTime(freq0, t);
    if (freq1 && freq1 !== freq0) f.frequency.exponentialRampToValueAtTime(freq1, t + dur);
    env(g, t, vol, 0.002, dur);
    s.connect(f); f.connect(g); g.connect(dest || sfxBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  function arp(type, notes, step, len, vol) {
    for (var i = 0; i < notes.length; i++) tone(type, notes[i], notes[i], len, vol, i * step);
  }

  function rnd(p) { return p * (0.96 + Math.random() * 0.08); } // slight pitch variation

  // Cartoon voice: pitch follows pts [[sec, hz], ...] with linear ramps; o.f = [filterType, [[sec, hz], ...], q], o.vib = [rateHz, depthHz].
  function voice(type, pts, vol, delay, o) {
    o = o || {};
    var t = now() + (delay || 0), end = pts[pts.length - 1][0], i;
    var osc = ctx.createOscillator(), g = ctx.createGain(), src = osc;
    osc.type = type;
    osc.frequency.setValueAtTime(pts[0][1], t);
    for (i = 1; i < pts.length; i++) osc.frequency.linearRampToValueAtTime(pts[i][1], t + pts[i][0]);
    if (o.f) {
      var f = ctx.createBiquadFilter(), fp = o.f[1];
      f.type = o.f[0]; f.Q.value = o.f[2] || 1;
      f.frequency.setValueAtTime(fp[0][1], t);
      for (i = 1; i < fp.length; i++) f.frequency.linearRampToValueAtTime(fp[i][1], t + fp[i][0]);
      osc.connect(f); src = f;
    }
    if (o.vib) {
      var l = ctx.createOscillator(), lg = ctx.createGain();
      l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
      l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + end + 0.02);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.setValueAtTime(vol, t + end * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + end);
    src.connect(g); g.connect(sfxBus);
    osc.start(t); osc.stop(t + end + 0.02);
  }

  // ---- sound bank: each returns approximate duration (s) for voice accounting ----
  var bank = {
    paddle: function (p) { tone('square', rnd(330 * p), rnd(520 * p), 0.07, 0.25); tone('sine', 165 * p, 120 * p, 0.08, 0.3); return 0.08; },
    wall: function (p) { tone('triangle', rnd(240 * p), 200 * p, 0.05, 0.25); return 0.05; },
    brick: function (p) { tone('square', rnd(660 * p), rnd(880 * p), 0.06, 0.18); noise(0.03, 0.12, 'highpass', 3000, 3000); return 0.06; },
    brickHard: function (p) { tone('square', rnd(300 * p), 220 * p, 0.09, 0.2); noise(0.06, 0.2, 'bandpass', 1500, 800, 0, null, 2); return 0.09; },
    steel: function (p) {
      // inharmonic partials = metallic clank
      [1, 2.76, 5.4, 8.93].forEach(function (r, i) { tone('sine', rnd(420 * r * p), 410 * r * p, 0.25 - i * 0.04, 0.12 / (i + 1)); });
      noise(0.03, 0.2, 'highpass', 5000, 5000);
      return 0.25;
    },
    explode: function (p) {
      noise(0.45, 0.5, 'lowpass', 3000 * p, 150, 0, null, 0.7);
      noise(0.15, 0.3, 'bandpass', 900, 300, 0, null, 1.5);
      tone('sine', 120 * p, 35, 0.35, 0.5);
      return 0.45;
    },
    powerup: function (p) { arp('square', [523, 659, 784, 1047].map(function (f) { return f * p; }), 0.05, 0.08, 0.15); tone('sine', 400 * p, 1600 * p, 0.25, 0.1); return 0.3; },
    powerdown: function (p) { tone('sawtooth', 500 * p, 110 * p, 0.35, 0.15); tone('square', 380 * p, 90 * p, 0.35, 0.08, 0.03); return 0.38; },
    laser: function (p) { tone('sawtooth', rnd(1800 * p), 180 * p, 0.12, 0.15); tone('square', rnd(2400 * p), 300 * p, 0.08, 0.07); return 0.12; },
    lose: function (p) { arp('triangle', [440, 370, 311, 233].map(function (f) { return f * p; }), 0.12, 0.16, 0.25); tone('sawtooth', 200 * p, 50, 0.6, 0.1, 0.4); return 1.0; },
    levelClear: function (p) {
      arp('square', [523, 659, 784, 1047, 1319, 1568].map(function (f) { return f * p; }), 0.07, 0.14, 0.14);
      tone('triangle', 1047 * p, 1047 * p, 0.6, 0.18, 0.42); tone('triangle', 1319 * p, 1319 * p, 0.6, 0.12, 0.42);
      return 1.0;
    },
    gameOver: function (p) {
      arp('triangle', [392, 370, 349, 330, 311, 294].map(function (f) { return f * p; }), 0.22, 0.3, 0.25);
      tone('sawtooth', 147 * p, 73 * p, 1.4, 0.12, 1.3); tone('sine', 98 * p, 49 * p, 1.4, 0.25, 1.3);
      return 2.7;
    },
    launch: function (p) { tone('square', 220 * p, 880 * p, 0.12, 0.15); noise(0.1, 0.12, 'bandpass', 800, 4000, 0, null, 3); return 0.12; },
    combo: function (p) { tone('square', rnd(880 * p), 880 * p, 0.07, 0.14); tone('sine', 1320 * p, 1320 * p, 0.1, 0.1, 0.03); return 0.13; },
    click: function (p) { tone('square', 1200 * p, 900 * p, 0.03, 0.15); return 0.03; },
    bossHit: function (p) { tone('square', rnd(160 * p), 90 * p, 0.18, 0.3); noise(0.12, 0.3, 'lowpass', 2500, 400); tone('sawtooth', 320 * p, 160 * p, 0.12, 0.1); return 0.18; },
    bossDie: function (p) {
      for (var i = 0; i < 5; i++) noise(0.5, 0.45 - i * 0.06, 'lowpass', 3500 / (i + 1), 120, i * 0.18, null, 0.8);
      tone('sine', 140 * p, 30, 1.2, 0.5);
      arp('square', [262, 330, 392, 523, 659, 784].map(function (f) { return f * p; }), 0.08, 0.15, 0.1);
      return 1.5;
    },
    extraLife: function (p) { arp('square', [784, 988, 1175, 1568, 1175, 1568].map(function (f) { return f * p; }), 0.06, 0.1, 0.15); tone('triangle', 1568 * p, 2093 * p, 0.3, 0.1, 0.36); return 0.66; },
    // ---- brick surprises: short and silly ----
    cluck: function (p) {
      tone('square', rnd(950 * p), 700 * p, 0.05, 0.18); tone('square', rnd(900 * p), 650 * p, 0.05, 0.18, 0.08);
      voice('sawtooth', [[0, 650 * p], [0.06, 1150 * p], [0.16, 800 * p]], 0.35, 0.17, { f: ['bandpass', [[0, 1400]], 3] });
      return 0.34;
    },
    quack: function (p) {
      for (var i = 0; i < 2; i++) voice('sawtooth', [[0, rnd(560 * p)], [0.12, 380 * p]], 0.6, i * 0.17, { f: ['bandpass', [[0, 1300], [0.12, 900]], 4] });
      return 0.3;
    },
    boing: function (p) { voice('sine', [[0, 140 * p], [0.06, 520 * p], [0.32, 330 * p]], 0.35, 0, { vib: [17, 60 * p] }); return 0.32; },
    partyHorn: function (p) {
      voice('sawtooth', [[0, 300 * p], [0.12, 520 * p], [0.42, 540 * p]], 0.2, 0, { f: ['lowpass', [[0, 900], [0.12, 2600]], 2], vib: [9, 14] });
      voice('square', [[0, 303 * p], [0.12, 526 * p], [0.42, 546 * p]], 0.07, 0, { f: ['lowpass', [[0, 1800]], 1] });
      noise(0.1, 0.12, 'highpass', 4000, 6000, 0.4);
      return 0.5;
    },
    ghostBoo: function (p) {
      voice('sine', [[0, 260 * p], [0.15, 330 * p], [0.65, 170 * p]], 0.3, 0, { vib: [6, 18] });
      voice('triangle', [[0, 520 * p], [0.15, 660 * p], [0.65, 340 * p]], 0.06, 0, { vib: [6, 30] });
      return 0.65;
    },
    sneeze: function (p) {
      voice('triangle', [[0, 300 * p], [0.28, 620 * p]], 0.12, 0);                  // "ha-a-a"
      noise(0.28, 0.45, 'highpass', 1500, 4500, 0.32, null, 0.8);                      // "CHOO"
      tone('square', 520 * p, 180 * p, 0.12, 0.12, 0.32);
      return 0.6;
    },
    squeak: function (p) { voice('sine', [[0, 1500 * p], [0.06, 2400 * p], [0.16, 1700 * p]], 0.16, 0, { vib: [30, 120] }); return 0.16; },
    meow: function (p) {
      voice('sawtooth', [[0, 480 * p], [0.15, 760 * p], [0.48, 430 * p]], 0.5, 0, { f: ['bandpass', [[0, 900], [0.15, 2300], [0.48, 750]], 3] });
      return 0.48;
    },
    splat: function (p) { noise(0.2, 0.7, 'lowpass', 1600, 250, 0, null, 1.2); tone('sine', 220 * p, 60 * p, 0.16, 0.45); return 0.18; },
    yum: function (p) {
      voice('triangle', [[0, 400 * p], [0.12, 520 * p]], 0.22, 0);
      voice('triangle', [[0, 520 * p], [0.2, 680 * p]], 0.22, 0.14, { vib: [11, 25] });
      tone('sine', 1600 * p, 2200 * p, 0.12, 0.06, 0.3);
      return 0.42;
    },
    // ---- V2 phase A: elements, cards, called shot, clutch (all under 0.6 s) ----
    infuse: function (p) { tone('sine', rnd(600 * p), 1400 * p, 0.16, 0.18); tone('triangle', 1200 * p, 2400 * p, 0.12, 0.08, 0.05); return 0.18; },
    steam: function (p) { noise(0.42, 0.45, 'highpass', 2500, 6000, 0, null, 0.6); tone('sine', 180 * p, 90 * p, 0.25, 0.25); return 0.45; },
    zap: function (p) {
      tone('square', rnd(1400 * p), 180 * p, 0.09, 0.14);
      noise(0.08, 0.3, 'bandpass', 3500, 1200, 0, null, 6); noise(0.05, 0.2, 'bandpass', 5000, 2000, 0.05, null, 6);
      return 0.13;
    },
    flame: function (p) { noise(0.5, 0.5, 'lowpass', 400, 3500, 0, null, 1.2); tone('sawtooth', 90 * p, 160 * p, 0.4, 0.12); return 0.5; },
    freeze: function (p) {
      arp('triangle', [2093, 1760, 1568, 1319].map(function (f) { return f * p; }), 0.05, 0.12, 0.12);
      noise(0.3, 0.15, 'highpass', 7000, 9000, 0.05); return 0.35;
    },
    plasma: function (p) { tone('sawtooth', 200 * p, 1600 * p, 0.3, 0.16); tone('sine', 400 * p, 2400 * p, 0.3, 0.12, 0.04); noise(0.2, 0.15, 'bandpass', 2000, 6000, 0.1, null, 3); return 0.36; },
    fizzle: function (p) { noise(0.25, 0.22, 'bandpass', 1200, 400, 0, null, 2); tone('triangle', 300 * p, 140 * p, 0.2, 0.1); return 0.25; },
    cardOpen: function (p) {
      arp('triangle', [392, 523, 659, 784].map(function (f) { return f * p; }), 0.05, 0.12, 0.12);
      noise(0.35, 0.12, 'bandpass', 800, 5000, 0, null, 2); return 0.4;
    },
    cardPick: function (p) { tone('square', 784 * p, 784 * p, 0.08, 0.14); tone('square', 1175 * p, 1175 * p, 0.16, 0.14, 0.07); return 0.24; },
    calledShot: function (p) { tone('square', 1500 * p, 1500 * p, 0.04, 0.12); tone('square', 2000 * p, 2000 * p, 0.06, 0.12, 0.07); return 0.13; },
    clutch: function (p) { tone('square', 1000 * p, 1000 * p, 0.03, 0.16); tone('square', 750 * p, 750 * p, 0.03, 0.16, 0.18); tone('square', 1000 * p, 1000 * p, 0.03, 0.16, 0.36); return 0.4; },
    // ---- V2 phase B: enemy bricks + gravity ----
    virusSpread: function (p) { voice('sawtooth', [[0, 180 * p], [0.12, 260 * p], [0.3, 140 * p]], 0.12, 0, { f: ['lowpass', [[0, 600], [0.12, 1400], [0.3, 500]], 4], vib: [14, 20] }); return 0.3; },
    magnetPull: function (p) { tone('sine', 110 * p, 70 * p, 0.12, 0.4); noise(0.05, 0.2, 'lowpass', 900, 300); return 0.12; },
    mirrorCopy: function (p) { [1, 1.5, 2].forEach(function (r, i) { tone('sine', 1320 * r * p, 1320 * r * p, 0.25, 0.08, i * 0.04); }); return 0.33; },
    gravityWarn: function (p) { tone('square', 520 * p, 520 * p, 0.06, 0.14); tone('square', 390 * p, 390 * p, 0.06, 0.1, 0.07); return 0.13; },
    gravityShift: function (p) { noise(0.3, 0.4, 'lowpass', 1800, 200, 0, null, 1); tone('sine', 90 * p, 50 * p, 0.3, 0.35); return 0.3; },
    match: function (p) { arp('square', [659, 880, 1175].map(function (f) { return f * p; }), 0.05, 0.1, 0.14); return 0.25; },
    // ---- V2 phase C: overcharge + rhythm ----
    chargeLock: function (p) { tone('sawtooth', 220 * p, 440 * p, 0.12, 0.16); tone('square', 880 * p, 880 * p, 0.08, 0.12, 0.1); return 0.2; },
    chargeStack: function (p) { tone('square', rnd(520 * p), 780 * p, 0.09, 0.15); tone('sine', 1560 * p, 1560 * p, 0.08, 0.08, 0.05); return 0.13; },
    nuke: function (p) {
      noise(0.55, 0.6, 'lowpass', 4000 * p, 120, 0, null, 0.7); tone('sine', 90 * p, 30, 0.55, 0.6);
      tone('sawtooth', 220 * p, 55, 0.45, 0.18); noise(0.2, 0.3, 'highpass', 3000, 8000, 0.05);
      return 0.58;
    },
    chargeLost: function (p) { tone('sawtooth', 440 * p, 110 * p, 0.45, 0.16); tone('square', 330 * p, 82 * p, 0.45, 0.08, 0.05); return 0.5; },
    // launcher styles (cosmetic)
    launchTesla: function (p) { for (var i = 0; i < 6; i++) noise(0.012, 0.3, 'highpass', 5000 + i * 700, 5000, i * 0.018); tone('square', 1800 * p, 600 * p, 0.12, 0.08); return 0.13; },
    launchDragon: function (p) { noise(0.35, 0.45, 'lowpass', 600, 2600, 0, null, 1); tone('sawtooth', 110 * p, 60 * p, 0.3, 0.18); return 0.35; },
    launchAstral: function (p) { [523, 784, 1047].forEach(function (f, i) { tone('sine', f * p, f * 1.5 * p, 0.25, 0.08, i * 0.04); }); return 0.33; },
    // element foley layers (played on top of the brick break)
    foleyIce: function (p) { [1, 2.4, 3.9].forEach(function (r, i) { tone('sine', 2100 * r * p, 2050 * r * p, 0.35 - i * 0.08, 0.06 / (i + 1)); }); return 0.35; },  // high crystal ring
    foleyFire: function (p) { tone('sine', 70 * p, 38 * p, 0.3, 0.35); noise(0.25, 0.18, 'lowpass', 300, 1200, 0, null, 0.8); return 0.3; },          // sub-bass whoosh
    foleyZap: function (p) { for (var i = 0; i < 4; i++) noise(0.015, 0.2, 'highpass', 4000 + i * 900, 4000, i * 0.02); return 0.09; },                // short static crackle
    perfectBeat: function (p) { tone('sine', 1760 * p, 1760 * p, 0.05, 0.12); return 0.05; } // soft click
  };

  // ASMR brick-sound packs: replace 'brick' (break) and 'brickHard' (the hit that lands but doesn't break).
  var pack = 'default';
  var PACKS = {
    mech: { // Mekanik Tuş: keyboard switch click-clack
      brick: function (p) { tone('square', 2400 * p, 1800 * p, 0.012, 0.12); noise(0.03, 0.25, 'bandpass', 3500 * p, 2500, 0.012, null, 4); tone('triangle', 180 * p, 120 * p, 0.04, 0.2, 0.015); return 0.06; },
      brickHard: function (p) { noise(0.02, 0.2, 'bandpass', 2200 * p, 1800, 0, null, 5); tone('square', 1500 * p, 1200 * p, 0.01, 0.08); return 0.03; },
    },
    kadeh: { // Kristal Kadeh: glass ping
      brick: function (p) { [1, 2.76, 5.4].forEach(function (r, i) { tone('sine', 1320 * r * p, 1310 * r * p, 0.5 - i * 0.12, 0.09 / (i + 1)); }); return 0.5; },
      brickHard: function (p) { tone('sine', 2640 * p, 2630 * p, 0.18, 0.06); return 0.18; },
    },
    bambu: { // Bambu-Su: hollow wood knock + water drop
      brick: function (p) { tone('triangle', 420 * p, 300 * p, 0.08, 0.3); noise(0.04, 0.15, 'bandpass', 900 * p, 700, 0, null, 6); tone('sine', 700 * p, 1500 * p, 0.09, 0.12, 0.05); return 0.14; },
      brickHard: function (p) { tone('triangle', 520 * p, 380 * p, 0.06, 0.22); return 0.06; },
    },
  };
  function setPack(id) { pack = PACKS[id] ? id : 'default'; return pack; }

  function play(name, opts) {
    try {
      if (!ctx || SFX.muted || !bank[name]) return;
      if (ctx.state !== 'running') return;
      var t = now();
      if (lastPlayed[name] !== undefined && t - lastPlayed[name] < THROTTLE) return;
      if (activeVoices >= MAX_VOICES) return;
      lastPlayed[name] = t;
      var p = opts && opts.pitch > 0 ? opts.pitch : 1;
      var fn = PACKS[pack] && PACKS[pack][name] || bank[name]; // ASMR sound pack swaps the brick sounds
      var dur = fn(p);
      activeVoices++;
      setTimeout(function () { activeVoices--; }, dur * 1000 + 30);
    } catch (e) {}
  }

  // ---- music: 16th-note step sequencer, Am - F - C - G, original ----
  var BPM = 124, STEP = 60 / BPM / 4, LOOKAHEAD = 0.12;
  var musicWanted = false, musicTimer = null, nextTime = 0, step = 0;
  var anchor = 0, intensity = 0, intensityWanted = 0; // anchor = audio time of step 0; beats every 4 steps from it
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  var ROOTS = [45, 41, 48, 43];                                   // A2 F2 C3 G2
  var CHORDS = [[69, 72, 76], [65, 69, 72], [67, 72, 76], [67, 71, 74]];
  // lead pattern: index into chord tones (+3 = octave up of tone 0), -1 = rest
  var LEAD = [0, -1, 1, 2, -1, 2, 1, -1, 3, -1, 2, 1, 2, -1, 1, -1];
  var LEAD_B = [3, -1, 2, -1, 1, 2, -1, 0, 1, -1, 2, -1, 3, 2, -1, -1];

  function mNote(type, freq, t, dur, vol, cutoff) {
    var o = ctx.createOscillator(), g = ctx.createGain(), dest = g;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (cutoff) {
      var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
      f.frequency.setValueAtTime(cutoff * 3, t); f.frequency.exponentialRampToValueAtTime(cutoff, t + dur);
      o.connect(f); f.connect(g);
    } else o.connect(g);
    env(g, t, vol, 0.005, dur);
    dest.connect(musicBus); o.start(t); o.stop(t + dur + 0.02);
  }

  function mNoise(t, dur, vol, ftype, freq) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = ftype; f.frequency.value = freq;
    env(g, t, vol, 0.001, dur);
    s.connect(f); f.connect(g); g.connect(musicBus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  function kick(t, f0, vol) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    env(g, t, vol, 0.002, 0.18); o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.2);
  }

  // Music styles (LIVEOPS §4): same 124 BPM grid and beat clock, different patterns and timbres.
  var style = 'default';
  var SW_ROOTS = [45, 41, 43, 40], SW_CHORDS = [[69, 72, 76], [65, 69, 72], [67, 71, 74], [64, 68, 71]]; // Am F G E
  var SW_LEAD = [0, -1, 2, 1, 3, -1, 2, -1];                       // one note per beat, 2 bars
  function synthStep(i, t, bar, phrase) {
    var root = SW_ROOTS[bar], chord = SW_CHORDS[bar];
    if (i % 4 === 0) kick(t, 140, 0.9);                              // four on the floor
    if (i === 4 || i === 12) mNoise(t, 0.32, 0.42, 'bandpass', 1300); // big gated snare
    if (i % 2 === 1 || intensity >= 1) mNoise(t, 0.03, 0.14, 'highpass', 8000);
    mNote('sawtooth', mtof(root + (i % 2 ? 12 : 0)), t, STEP * 0.9, 0.3, 420); // octave-bouncing 16th bass
    if (i % 4 === 0) { var li = SW_LEAD[(phrase * 4 + i / 4) % 8]; if (li >= 0) mNote('sawtooth', mtof(li === 3 ? chord[0] + 12 : chord[li]), t, STEP * 3.5, 0.1, 2200); }
    if (i === 0) chord.forEach(function (n) { mNote('sawtooth', mtof(n - 12), t, STEP * 14, 0.05, 900); });
    if (intensity >= 2) mNote('triangle', mtof(chord[i % 3] + 12), t, STEP * 0.8, 0.06);
  }
  var LF_ROOTS = [50, 43, 48, 45], LF_CHORDS = [[62, 65, 69, 72], [59, 62, 65, 69], [60, 64, 67, 71], [57, 60, 64, 67]]; // Dm7 G7 Cmaj7 Am7
  var LF_LEAD = [-1, -1, 2, -1, -1, -1, 3, -1, -1, 1, -1, -1, 0, -1, -1, -1];
  function lofiStep(i, t, bar, phrase) {
    var root = LF_ROOTS[bar], chord = LF_CHORDS[bar], sw = i % 4 === 2 ? STEP * 0.3 : 0; // lazy swing on the off-8ths
    if (i === 0 || i === 10) kick(t, 110, 0.7);
    if (i === 4 || i === 12) mNoise(t, 0.18, 0.32, 'lowpass', 2500);
    if (i % 2 === 0 || intensity >= 2) mNoise(t + sw, 0.03, 0.08, 'highpass', 6000);
    if (i === 0 || i === 7 || i === 10) mNote('sine', mtof(root), t, STEP * 3, 0.5);
    if (i === 0 || i === 8) chord.forEach(function (n, k) { mNote('triangle', mtof(n), t + k * 0.015, STEP * 6, 0.05); }); // rolled keys
    var li = (phrase ? LF_LEAD.slice().reverse() : LF_LEAD)[i];
    if (li >= 0 && intensity >= 1) mNote('triangle', mtof(chord[li] + 12), t + sw, STEP * 2, 0.07);
    if (Math.random() < 0.3) mNoise(t, 0.01, 0.05, 'highpass', 3000); // vinyl crackle
  }

  function scheduleStep(s, t) {
    var bar = Math.floor(s / 16) % 4, i = s % 16, phrase = Math.floor(s / 64) % 2;
    var root = ROOTS[bar], chord = CHORDS[bar];
    if (i === 0 && intensity !== intensityWanted) { // layers change on the bar line
      intensity = intensityWanted;
      if (mFilter && !danger) mFilter.frequency.setTargetAtTime(intensity >= 3 ? 16000 : 5000, t, 0.4);
    }
    if (danger && (i === 0 || i === 8)) { heart(t, 0.5); heart(t + 0.17, 0.35); } // soft heartbeat while in danger
    if (intensity >= 3 && i === 10 && style !== 'default') kick(t, 140, 0.6);
    if (style === 'synthwave') return synthStep(i, t, bar, phrase);
    if (style === 'lofi') return lofiStep(i, t, bar, phrase);
    // drums
    if (i % 4 === 0) kick(t, 150, 0.9);
    if (i === 4 || i === 12) mNoise(t, 0.14, 0.5, 'bandpass', 1800);
    if (i % 2 === 1) mNoise(t, 0.04, 0.22, 'highpass', 7000);
    if (intensity >= 1 && i % 2 === 0) mNoise(t, 0.03, 0.12, 'highpass', 9000);            // +16th hi-hats
    if (intensity >= 3 && i === 10) {                                                          // +extra kick
      var ko = ctx.createOscillator(), kg = ctx.createGain();
      ko.frequency.setValueAtTime(140, t); ko.frequency.exponentialRampToValueAtTime(40, t + 0.1);
      env(kg, t, 0.7, 0.002, 0.15); ko.connect(kg); kg.connect(musicBus); ko.start(t); ko.stop(t + 0.18);
    }
    // bass: driving 8ths with octave pop
    if (i % 2 === 0) mNote('sawtooth', mtof(root + (i % 4 === 2 ? 12 : 0)), t, STEP * 1.8, 0.45, 300);
    // lead
    var pat = phrase ? LEAD_B : LEAD, li = pat[i];
    if (li >= 0) mNote('square', mtof(li === 3 ? chord[0] + 12 : chord[li]), t, STEP * 1.6, 0.16);
    // pad stab on bar start
    if (i === 0) chord.forEach(function (n) { mNote('triangle', mtof(n - 12), t, STEP * 12, 0.08); });
    if (intensity >= 2) { var ai = (phrase ? LEAD : LEAD_B)[i]; if (ai >= 0) mNote('triangle', mtof((ai === 3 ? chord[0] + 12 : chord[ai]) + 12), t, STEP, 0.08); } // +arp
  }

  function tick() {
    try {
      if (!ctx) return;
      if (nextTime < now()) { nextTime = now() + 0.05; anchor = nextTime - step * STEP; } // recover after suspend; keep the beat clock consistent
      while (nextTime < now() + LOOKAHEAD) {
        if (!SFX.muted && ctx.state === 'running') scheduleStep(step, nextTime);
        nextTime += STEP; step++;
      }
    } catch (e) {}
  }

  function startMusic() {
    if (!ctx || musicTimer) return;
    musicBus.gain.cancelScheduledValues(now()); musicBus.gain.setValueAtTime(0.16, now());
    nextTime = now() + 0.1; step = 0; anchor = nextTime;
    musicTimer = setInterval(tick, 25);
  }

  function music(on) {
    try {
      musicWanted = !!on;
      if (!ctx) return;
      if (musicWanted) startMusic();
      else if (musicTimer) {
        clearInterval(musicTimer); musicTimer = null;
        // fade out already-scheduled notes, then restore level for next start
        musicBus.gain.setValueAtTime(musicBus.gain.value, now());
        musicBus.gain.linearRampToValueAtTime(0.0001, now() + 0.2);
      }
    } catch (e) {}
  }

  function setMuted(b) {
    try {
      SFX.muted = !!b;
      if (master) master.gain.setTargetAtTime(SFX.muted ? 0 : 0.8, now(), 0.02);
    } catch (e) {}
  }

  // Rhythm API (MECHANICS_V2 phase C). The clock keeps running while muted, so visual beats stay fair.
  function beatPhase() {
    try {
      if (!ctx) return -1;
      var lat = ctx.outputLatency || ctx.baseLatency || 0, beat = 60 / BPM;
      var x = (ctx.currentTime - lat - anchor) / beat;
      return ((x % 1) + 1) % 1;
    } catch (e) { return -1; }
  }
  // Danger: low-pass the music and add a heartbeat until the danger passes.
  var danger = false;
  function heart(t, vol) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    env(g, t, vol, 0.004, 0.16); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.2); // master: not muffled by the music filter
  }
  function setDanger(on) {
    try {
      danger = !!on;
      if (mFilter) mFilter.frequency.setTargetAtTime(danger ? 700 : intensity >= 3 ? 16000 : 5000, now(), 0.25);
    } catch (e) {}
  }
  function setStyle(id) { style = id === 'synthwave' || id === 'lofi' ? id : 'default'; return style; }
  function setIntensity(n) { try { intensityWanted = Math.max(0, Math.min(3, n | 0)); } catch (e) {} }
  function debugMusic() { return { intensity: intensity, wanted: intensityWanted, filterHz: mFilter ? Math.round(mFilter.frequency.value) : null, running: !!musicTimer, state: ctx ? ctx.state : null, style: style, danger: danger, pack: pack }; }

  var SFX = window.SFX = { init: init, play: play, music: music, setMuted: setMuted, muted: false,
    bpm: BPM, beatPhase: beatPhase, setIntensity: setIntensity, setStyle: setStyle, setDanger: setDanger, setPack: setPack, debugMusic: debugMusic };
})();
