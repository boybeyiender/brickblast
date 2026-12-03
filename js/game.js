/* Brickblast engine. Vanilla canvas, no dependencies. Reads window.LEVELS and window.SFX (both optional). */
(function () {
  'use strict';

  // i18n: T(key, vars, fallback). Rows live in js/i18n.js; English is the default language.
  const T = (k, v, f) => { try { return window.I18N ? I18N.t(k, v, f) : (f != null ? f : k); } catch (e) { return f != null ? f : k; } };

  // ---------- constants ----------
  const W = 360, H = 640, STEP = 1 / 120;
  const COLS = 12, BW = 27, BH = 13, GAP = 2, GX = (W - (COLS * (BW + GAP) - GAP)) / 2;
  const TOP = 44, BRICK_TOP = 64, PY = H - 64, SHIELD_Y = H - 40, BOSS_Y = 96;
  const BASE_SPEED = 388;           // GDD: 420 px/s on a 390-wide field, scaled to 360
  const PADDLE_W = 64, KEY_SPEED = 900, TIMED = 12;
  const SAVE_KEY = 'brickblast.save';
  const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

  const THEMES = [
    { top: '#1a0b3d', bot: '#05020f', acc: '#ff3cac', acc2: '#7b5cff', star: '#bfe3ff' },
    { top: '#032b40', bot: '#010810', acc: '#00e5ff', acc2: '#00ffa3', star: '#c8fbff' },
    { top: '#3d0c2c', bot: '#12030c', acc: '#ffb000', acc2: '#ff3c6e', star: '#ffe3c2' },
    { top: '#0b3016', bot: '#020a04', acc: '#7dff3c', acc2: '#00ffc8', star: '#e0ffd0' },
    { top: '#330814', bot: '#0a0204', acc: '#ff4060', acc2: '#ff9a3c', star: '#ffd0d8' },
  ];
  const HP_COL = ['#2ef2ff', '#4dff88', '#ffe14d', '#ff9a3c', '#ff4fd8'];

  // Power-ups (weights/durations from GDD)
  const PW = {
    wide:   { name: 'WIDE',   col: '#3cf',    good: 1, w: 14, t: TIMED },
    multi:  { name: 'x3',     col: '#ffe14d', good: 1, w: 12 },
    slow:   { name: 'SLOW',   col: '#6f9',    good: 1, w: 12, t: TIMED },
    sticky: { name: 'GLUE',   col: '#c6f',    good: 1, w: 10, t: TIMED },
    laser:  { name: 'LASER',  col: '#ff3cac', good: 1, w: 9,  t: TIMED },
    fire:   { name: 'FIRE',   col: '#ff8a2a', good: 1, w: 7,  t: 8 },
    shield: { name: 'SHIELD', col: '#39f',    good: 1, w: 8 },
    magnet: { name: 'MAGNET', col: '#8ef',    good: 1, w: 8,  t: TIMED },
    life:   { name: '1UP',    col: '#ff6fd8', good: 1, w: 3 },
    narrow: { name: 'NARROW', col: '#ff4a4a', good: 0, w: 10, t: TIMED },
    fast:   { name: 'FAST',   col: '#ff6a00', good: 0, w: 7,  t: TIMED },
  };
  const OPPOSITE = { wide: 'narrow', narrow: 'wide', slow: 'fast', fast: 'slow' };
  const BOSS_INFO = [
    { name: 'GATEKEEPER GOLEM', c1: '#ffb000', c2: '#6b3a00', sub: 'Stone guardian of the first gate' },
    { name: 'HIVE QUEEN',       c1: '#7dff3c', c2: '#1b5e14', sub: 'Mother of the homing swarm' },
    { name: 'TWIN SERPENT',     c1: '#00e5ff', c2: '#00466b', sub: 'Two heads, one hunger' },
    { name: 'CORE OVERLORD',    c1: '#ff3cac', c2: '#4a0a5a', sub: 'The armored heart of the machine' },
    { name: 'THE CAULDRON',     c1: '#b26bff', c2: '#2a1040', sub: 'Kaynıyor…' },
    { name: 'PATIENT ZERO',     c1: '#9dff3c', c2: '#4a1060', sub: 'Hasta Sıfır' },
    // Phase H: Endless boss arc (kinds 6-8; never placed by levels)
    { name: 'AYNA KALKANLI GOLEM', c1: '#cfd8e6', c2: '#3a4256', sub: 'Front is a mirror: hit its sides, back or through a portal' },
    { name: 'PARAZİT KRALİÇE',     c1: '#c46bff', c2: '#2a0f3a', sub: 'Crack the cocoons before they harden' },
    { name: 'BUZ ÇEKİRDEĞİ',       c1: '#00E5FF', c2: '#0a2a4a', sub: 'Freezes balls; a 50 combo cracks its shield' },
  ];
  // Phase B gravity: direction order left, up, right, down; [dc, dr, arrow angle]
  const GRAV_DIRS = [[-1, 0, Math.PI], [0, -1, -Math.PI / 2], [1, 0, 0], [0, 1, Math.PI / 2]];
  // ---------- V2 phase A: elements ----------
  // col = brick colour, ball = infused-ball tint (oil gets a light violet so the ball stays visible).
  const ELEM = {
    F: { name: 'FIRE', col: '#FF4D2D', ball: '#FF6A4D', flash: '#FFD166' }, I: { name: 'ICE', col: '#00E5FF', ball: '#7ff2ff', flash: '#FFFFFF' },
    W: { name: 'WATER', col: '#2f7bff', ball: '#5a9bff' }, E: { name: 'ELECTRIC', col: '#B829FF', ball: '#E0AAFF', flash: '#E0AAFF' },
    O: { name: 'OIL', col: '#00E676', ball: '#c084ff' },
  };
  const REACT = { FI: 'steam', EW: 'zap', FO: 'flame', IW: 'glacier', EF: 'plasma' }; // key = sorted pair
  const RX = {
    steam: { cap: 'STEAM!', col: '#ffffff' }, zap: { cap: 'ZAP!', col: '#E0AAFF' }, flame: { cap: 'FLAME WAVE!', col: '#FF4D2D' },
    glacier: { cap: 'GLACIER!', col: '#00E5FF' }, plasma: { cap: 'PLASMA!', col: '#ff4fd8' }, fizzle: { cap: 'fizzle...', col: '#9aa0aa' },
  };
  const PAIRS = [['F', 'I'], ['W', 'E'], ['O', 'F'], ['I', 'W'], ['F', 'E']];
  // ---------- Rogue cards ----------
  // v(lv) gives the card's main number for card level 1..4 (phase D upgrades); today every card is L1.
  // r: C/R/L rarity, stack: max copies, phase 'C': needs a later system so it is never offered yet, cursed: legendary with a downside.
  const CARDS = [
    { id: 'hot', name: 'Hot Start', r: 'C', tag: 'fire', ab: 'HS', desc: 'Every served ball starts fire-infused' },
    { id: 'ember', name: 'Ember Return', r: 'C', tag: 'fire', ab: 'ER', v: (lv) => (lv >= 5 ? 2 : lv >= 3 ? 3 : 4), desc: 'Every 4th paddle hit infuses fire' },
    { id: 'cold', name: 'Cold Edges', r: 'C', tag: 'ice', ab: 'CE', v: (lv) => 0.8 - (lv - 1) * 0.05, desc: 'Hits on the outer 20% of the paddle infuse ice' },
    { id: 'rain', name: 'Rain Dance', r: 'C', tag: 'water', ab: 'RD', v: (lv) => [6, 7, 8, 10, 12][lv - 1], desc: 'Every 8 s an empty top-half cell becomes Water (max 6)' },
    { id: 'static', name: 'Static', r: 'C', tag: 'electric', ab: 'ST', desc: '3 wall bounces in a row infuse electric' },
    { id: 'slick', name: 'Slick Barrels', r: 'C', tag: 'oil', ab: 'SB', v: (lv) => 0.25 + (lv - 1) * 0.06, desc: 'Oil bricks have a 25% capsule drop' },
    { id: 'wide', name: 'Wide Load', r: 'C', ab: 'WL', stack: 2, v: (lv) => 0.15 + (lv - 1) * 0.04, desc: 'Paddle +15% width (stacks x2)' },
    { id: 'lucky', name: 'Lucky Tenth', r: 'C', ab: 'LT', v: (lv) => [10, 9, 8, 7, 6][lv - 1], desc: 'Every 10th destroyed brick drops a capsule' },
    { id: 'safety', name: 'Safety Net', r: 'C', ab: 'SN', desc: 'Each floor starts with Shield Floor' },
    { id: 'keeper', name: 'Combo Keeper', r: 'C', tag: 'combo', ab: 'CK', desc: 'First paddle touch after combo 10+ keeps half the combo' },
    { id: 'bounty', name: 'Bounty', r: 'C', ab: 'BO', v: (lv) => 500 + (lv - 1) * 125, desc: 'P bricks give +500 and drop 2 capsules' },
    { id: 'soft', name: 'Soft Serve', r: 'C', ab: 'SS', v: (lv) => 5 + (lv - 1) * 1.25, desc: 'First 5 s of each floor: ball speed x0.8' },
    { id: 'bullet', name: 'Bullet Time', r: 'R', tag: 'combo', ab: 'BT', desc: '2 bricks within 0.25 s: 1 s of slow-mo' },
    { id: 'bigbang', name: 'Big Bang', r: 'R', tag: 'X', ab: 'BB', desc: 'Explosive radius +1 (5x5)' },
    { id: 'fatigue', name: 'Steel Fatigue', r: 'R', ab: 'SF', v: (lv) => [6, 5, 4, 3, 2][lv - 1], desc: 'Steel has 6 hp and cracks visibly' },
    { id: 'conductor', name: 'Conductor', r: 'R', tag: 'water/electric', ab: 'CO', desc: 'Lightning also jumps to Electric and hits neighbours' },
    { id: 'wildfire', name: 'Wildfire', r: 'R', tag: 'fire/oil', ab: 'WF', desc: 'Flame Waves also run the rows above and below' },
    { id: 'overclock', name: 'Overclock', r: 'R', tag: 'charge', ab: 'OC', desc: 'NUKLEER needs 1 fewer stack (min 2)' },
    { id: 'twinspark', name: 'Twin Spark', r: 'R', ab: 'TS', desc: 'Multi-ball gives +1 ball; splits keep the infusion' },
    { id: 'metronome', name: 'Metronome', r: 'R', tag: 'rhythm', ab: 'MT', desc: 'PERFECT BEAT window x2' },
    { id: 'prism', name: 'Prism', r: 'L', tag: 'elements', ab: 'PR', desc: 'Ball holds 2 infusions; a reaction uses the older' },
    { id: 'phoenix', name: 'Phoenix', r: 'L', tag: 'fire', ab: 'PH', desc: 'Once per run your last ball revives, on fire' },
    { id: 'philo', name: "Philosopher's Brick", r: 'L', tag: 'elements', ab: 'PB', desc: 'Every reaction turns 1 normal brick into a Prize' },
    { id: 'chainmaster', name: 'Chain Master', r: 'L', tag: 'elements', ab: 'CM', desc: 'Reaction kills react again (up to 5 links)' },
    { id: 'glass', name: 'Glass Cannon', r: 'L', cursed: true, ab: 'GC', desc: 'Ball damage x2  -  but max lives 1' },
    { id: 'midas', name: 'Midas', r: 'L', cursed: true, ab: 'MI', desc: 'Capsules x2  -  but every 3rd is bad' },
    { id: 'haste', name: 'Haste', r: 'L', cursed: true, ab: 'HA', desc: 'Score x1.5  -  but ball speed x1.2' },
    // Card pack 2 (user spec). L1 -> L5 values from the spec, linear in between; adaptations noted in GDD "Rogue cards: pack 2".
    { id: 'core', name: 'Kızgın Çekirdek', r: 'C', tag: 'fire', el: 'F', ab: 'KÇ', v: (lv) => (lv >= 5 ? 1.7 : 1.2), desc: 'A broken Fire brick melts Ice in the 3x3 around it (L5: 4x4)' },
    { id: 'hv', name: 'Yüksek Gerilim', r: 'C', tag: 'electric', el: 'E', ab: 'YG', v: (lv) => lv + 1, desc: 'Chain Lightning jumps to +2 extra bricks (L5: +6)' },
    { id: 'icearmor', name: 'Buzul Zırhı', r: 'C', tag: 'ice', el: 'I', ab: 'BZ', v: (lv) => [1, 1, 2, 2, 3][lv - 1], desc: '2+ rows broken at once: the next gravity shift is frozen (L5: 3)' },
    { id: 'leak', name: 'Yanıcı Sızıntı', r: 'R', tag: 'oil/fire', el: 'OF', ab: 'YS', v: (lv) => 0.3 + (lv - 1) * 0.1125, desc: 'Gravity matches: 30% per cell to drip Oil below (L5: 75%)' },
    { id: 'thermal', name: 'Termal Şok', r: 'R', tag: 'fire/ice', el: 'FI', ab: 'TŞ', v: (lv) => 0.5 + (lv - 1) * 0.25, desc: 'Each Steam: score x+0.5 (L5: +1.5) and the combo survives' },
    { id: 'rod', name: 'Paratoner', r: 'R', tag: 'electric', el: 'E', ab: 'PA', v: (lv) => 0.25 + (lv - 1) * 0.0875, desc: 'Each broken brick: 25% to arc into a neighbour (L5: 60%)' },
    { id: 'catalyst', name: 'Katalizör Kazan', r: 'R', tag: 'elements', el: 'FIWEO', ab: 'KK', v: (lv) => (lv >= 5 ? 2 : 3), desc: 'Every 3rd reaction: the toughest brick becomes a 1-hp element (L5: 2nd)' },
    { id: 'overpress', name: 'Aşırı Basınç', r: 'L', tag: 'fire/oil', el: 'FO', ab: 'AB', v: (lv) => (lv >= 5 ? 50 : 0), desc: 'NÜKLEER kills every Virus, Magnet and Mirror (L5: +50 Toz)' },
    { id: 'abszero', name: 'Mutlak Sıfır', r: 'L', tag: 'ice/electric', el: 'IE', ab: 'MS', v: (lv) => (lv >= 5 ? 2 : 1), desc: 'Glacier: a shock clears 1 random row (L5: 2 rows)' },
    // Phase G top modifiers (Rare picks)
    { id: 'split', name: 'Split Shot', r: 'R', tag: 'mod', ab: 'SP', v: (lv) => (lv >= 4 ? 4 : 5), desc: 'Every 5th brick hit spawns a mini ball (max 4 balls)' },
    { id: 'pierce', name: 'Pierce', r: 'R', tag: 'mod', ab: 'PI', v: (lv) => [10, 9, 8, 7, 6][lv - 1], desc: 'Every 10th paddle shot pierces bricks up to the top row' },
    { id: 'boomerang', name: 'Boomerang', r: 'R', tag: 'mod', ab: 'BU', v: (lv) => 5 + Math.floor((lv - 1) / 2), desc: 'The first 5 balls that fall come back up once per floor' },
    { id: 'well', name: 'Gravity Well', r: 'R', tag: 'mod', ab: 'GW', v: (lv) => 2 + (lv - 1) * 0.25, desc: 'A paddle catch opens a 2 s well that lifts nearby balls' },
    { id: 'stone', name: 'Felsefe Taşı', r: 'L', tag: 'elements', el: 'FIWEO', ab: 'FT', v: (lv) => 0.2 + (lv - 1) * 0.075, desc: 'Triple Reaction: run Toz +20% (L5: +50%), cap stays 300' },
  ];
  const CARD = {};
  CARDS.forEach((c) => { CARD[c.id] = c; });
  const MAXLV = 5; // card levels 1..5 (old saves with L1-L4 keep their level)
  const RAR = { C: { name: 'COMMON', col: '#9fb4d8' }, R: { name: 'RARE', col: '#2ef2ff' }, L: { name: 'LEGENDARY', col: '#ffd23c' } };
  const DAILY_MODS = [
    { id: 'fast', name: 'FAST BALLS', desc: 'Ball speed x1.25' },
    { id: 'lasers', name: 'LASERS ONLY', desc: 'Every capsule is a laser' },
    { id: 'onelife', name: 'ONE LIFE', desc: 'No second chances' },
    { id: 'steel', name: 'STEEL MAZE', desc: 'Steel walls split the field' },
    { id: 'double', name: 'DOUBLE POINTS', desc: 'Every point counts twice' },
    { id: 'storm', name: 'ELEMENT STORM', desc: '40% of bricks are elements' },
    { id: 'outbreak', name: 'OUTBREAK', desc: '4 viruses are already spreading' },
    { id: 'gravity', name: 'GRAVITY DAY', desc: 'Every 6 paddle hits the bricks slide' },
    { id: 'onbeat', name: 'ON BEAT', desc: 'Wider perfect window, combo +3 on beat' },
  ];
  // First-time caption cards. Keys: brick types, hp4/hp5, pw_<power-up>, modes.
  const TIPS = {
    S: 'STEEL - unbreakable, go around it', X: 'EXPLOSIVE - blasts its 8 neighbours',
    P: 'PRIZE - always drops a power-up', M: 'MOVING - slides side to side',
    R: 'REGEN - heals itself, finish it fast', hp4: 'TOUGH BRICK - 4 hits to break', hp5: 'ARMORED BRICK - 5 hits to break',
    endless: 'ENDLESS - stop the rows reaching the red line', daily: 'DAILY - same level for everyone today',
    F: 'FIRE - break it and your ball catches fire', I: 'ICE - 2 hits. Fire + Ice = STEAM blast',
    W: 'WATER - Water + Electric = CHAIN LIGHTNING', E: 'ELECTRIC - Fire + Electric = PLASMA',
    O: 'OIL - Fire + Oil = FLAME WAVE along the row', infuse: 'INFUSED - now hit a DIFFERENT element',
    rogue: 'ROGUE RUN - 15 floors, a card after each', deck: 'DECK - your cards sit bottom-left; see PAUSE',
    V: 'VIRUS - spreads every 5 s, wipe it out fast', A: 'MAGNET - pulls bricks in and bends your ball',
    Y: 'MIRROR - copies blasts to the other side', grav: 'GRAVITY - every 6 hits the bricks slide; 3 in a row break',
    charge: 'CHARGE - combo 5+: tap the pill to LOCK, stack it, then NUKE', beat: 'PERFECT BEAT - hit on the beat: combo fills x2',
    kazan: 'KAZAN - element bricks fill the cauldron; full = a brew',
    puzzle: 'SİMYA BULMACASI - everyone starts with the same 3 cards', mutation: 'MUTATION - own best score; no card levels or Son Şans',
    start: 'START CARD - pick your opening card for this run',
    Q: 'PRISM - the ball passes through and splits in 3 (15 passes = boom)', G: 'PORTAL - in at blue, out at orange: x1.5 speed, x2 hit',
    H: 'PORTAL EXIT - balls from the blue portal come out here',
  };
  Object.keys(PW).forEach((k) => { TIPS['pw_' + k] = (PW[k].good ? 'POWER-UP ' : 'AVOID ') + PW[k].name + ' - ' + {
    wide: 'bigger paddle', multi: 'splits every ball in 3', slow: 'slower ball', sticky: 'catch, then tap to release',
    laser: 'auto-firing cannons', fire: 'ball burns through bricks', shield: 'saves one ball', magnet: 'pulls good capsules in',
    life: 'one extra life', narrow: 'smaller paddle', fast: 'faster ball' }[k]; });
  // Brick surprises (GDD "Brick Surprises"): comic one-offs when a brick breaks. name/cap are Turkish on purpose.
  const FUN = [
    { id: 'chicken', name: 'TAVUK', cap: 'BAK BAK!' },
    { id: 'face', name: 'YÜZ', cap: 'AH!' },
    { id: 'party', name: 'PARTİ', cap: 'PARTİ!' },
    { id: 'frog', name: 'KURBAĞA', cap: 'VRAK!' },
    { id: 'ghost', name: 'HAYALET', cap: 'BÖÖ!' },
    { id: 'pizza', name: 'PİZZA', cap: 'YUM!' },
    { id: 'sneeze', name: 'HAPŞIRIK', cap: 'HAPŞU!' },
    { id: 'balloon', name: 'BALON', cap: 'GÜLE GÜLE!' },
    { id: 'poop', name: 'KAKA', cap: 'EW!' },
    { id: 'ducks', name: 'ÖRDEKLER', cap: 'VAK VAK!' },
    { id: 'cat', name: 'KEDİ', cap: 'MİYAV!' },
  ];
  const FUN_P = 0.08, FUN_CD = 3, FUN_MAX = 2; // chance per destroyed brick, cooldown (s), max running at once
  const BUBBLY = '"Arial Rounded MT Bold","Varela Round","Nunito",' + FONT;

  // Cosmetics: unlocked by total stars (never spent).
  const BALL_SKINS = [
    { id: 'classic', name: 'CLASSIC', cost: 0 },
    { id: 'fire', name: 'FIRE TRAIL', cost: 5 },
    { id: 'rainbow', name: 'RAINBOW', cost: 10 },
    { id: 'pixel', name: 'PIXEL', cost: 20 },
    { id: 'comet', name: 'COMET', cost: 35 },
    { id: 'ghost', name: 'GHOST', cost: 50 },
    { id: 'simya', name: 'SIMYA TOPU', cost: 0, special: 'cal' }, // login calendar day 7
  ];
  const PADDLE_SKINS = [
    { id: 'neon', name: 'NEON', cost: 0 },
    { id: 'gold', name: 'GOLD', cost: 5, c: ['#8a5a00', '#fff3b0', '#ffb000'] },
    { id: 'ice', name: 'ICE', cost: 10, c: ['#2a8fd8', '#ffffff', '#99eeff'] },
    { id: 'candy', name: 'CANDY', cost: 20, c: ['#ff5fa8', '#ffd6ea', '#ff5fa8'] },
    { id: 'plasma', name: 'PLASMA', cost: 35 },
    { id: 'void', name: 'VOID', cost: 60, c: ['#000000', '#1a1030', '#000000'] },
  ];
  // Phase D3 cosmetics (LIVEOPS §4/§6/§13). Sets and music cost Kristal; trails and frames cost 30 shards; season items are earned only.
  const SETS = [{ id: 'default', name: 'SİMYA VİTRAY', cost: 0 }, { id: 'retro', name: 'RETRO NEON', cost: 0 }, { id: 'neon', name: 'NEON CYBER', cost: 300 }, { id: 'wood', name: 'AHŞAP', cost: 500 },
    { id: 'water', name: 'SULUBOYA', cost: 500 }, { id: 'crystal', name: 'KRİSTAL', cost: 800 },
    { id: 'gul', name: 'GÜL VİTRAY', fuse: true }, { id: 'gece', name: 'GECE VİTRAY', fuse: true }]; // fuse: only from Simya Sentezi
  const MUSIC = [{ id: 'default', name: 'KLASİK', cost: 0 }, { id: 'synthwave', name: 'SYNTHWAVE', cost: 300 }, { id: 'lofi', name: 'LO-FI', cost: 300 }];
  const TRAILS = [{ id: 'none', name: 'YOK' }, { id: 'ember', name: 'KOR', col: '#ff7a2a', cost: 30 }, { id: 'aurora', name: 'AURORA', col: '#7dff3c', cost: 30 },
    { id: 'violet', name: 'MENEKŞE', col: '#c46bff', cost: 30 }, { id: 'season', name: 'SEZON İZİ', col: '#ffd23c', season: true },
    { id: 'stardust', name: 'YILDIZ TOZU', col: '#ffe9a8', cost: 30, style: 'star' }, { id: 'spark', name: 'ŞİMŞEK', col: '#E0AAFF', cost: 30, style: 'bolt' },
    { id: 'ink', name: 'MÜREKKEP', col: '#4a6cff', cost: 30, style: 'ink' },
    { id: 'rbplasma', name: 'GÖKKUŞAĞI PLAZMA', col: '#ff4fd8', cost: 30, style: 'rainbow' }, { id: 'bloodmoon', name: 'KANLI AY', col: '#c8102e', cost: 30, style: 'moon' },
    { id: 'pixel8', name: '8-BIT PİKSEL', col: '#7dff3c', cost: 30, style: 'pixel' }];
  const FRAMES = [{ id: 'none', name: 'YOK' }, { id: 'bronz', name: 'BRONZ', col: '#d08a4a', cost: 30 }, { id: 'gumus', name: 'GÜMÜŞ', col: '#dfe6f0', cost: 30 },
    { id: 'cyan', name: 'CAMGÖBEĞİ', col: '#2ef2ff', cost: 30 }, { id: 's10', name: 'SEZON I', col: '#7dff3c', season: true },
    { id: 's20', name: 'SEZON II', col: '#b26bff', season: true }, { id: 's30', name: 'SEZON III', col: '#ffd23c', season: true }];
  // Finishers (cosmetic only): one free, two for Kristal. Sound packs swap the brick sounds (SFX.setPack).
  const FINS = [{ id: 'none', name: 'YOK' }, { id: 'karadelik', name: 'KARA DELİK', cost: 0 }, { id: 'ejderha', name: 'EJDERHA NEFESİ', cost: 400 },
    { id: 'kiyamet', name: 'KRİSTAL KIYAMET', cost: 600 }];
  const PACKS = [{ id: 'default', name: 'KLASİK', cost: 0 }, { id: 'mech', name: 'MEKANİK TUŞ', cost: 200 }, { id: 'kadeh', name: 'KRİSTAL KADEH', cost: 300 },
    { id: 'bambu', name: 'BAMBU-SU', cost: 300 }];
  // Cosmetics v2: launchers (serve animation, recoil, sound) and boss finishers (boss kills only). Kristal or crafted.
  const LAUNCHERS = [{ id: 'none', name: 'KLASİK', cost: 0 }, { id: 'tesla', name: 'TESLA BOBİNİ', cost: 300, snd: 'launchTesla' },
    { id: 'dragon', name: 'EJDER AĞZI', cost: 450, snd: 'launchDragon' }, { id: 'astral', name: 'ASTRAL USTURLAP', cost: 600, snd: 'launchAstral' }];
  const BOSSFINS = [{ id: 'none', name: 'YOK', cost: 0 }, { id: 'bh', name: 'KARA DELİK YUTMASI', cost: 800 }, { id: 'meteor', name: 'GÖKTAŞI YAĞMURU', cost: 800 },
    { id: 'storm', name: 'ZİNCİRLEME ŞİMŞEK KIYAMETİ', cost: 800 }];
  const COS = { set: SETS, music: MUSIC, trail: TRAILS, frame: FRAMES, fin: FINS, pack: PACKS, launcher: LAUNCHERS, bossfin: BOSSFINS };
  // Kristal bundles: the shown discount is computed from the real prices of the items you don't own yet (no invented %).
  const BUNDLES = [{ id: 'kozmik', name: 'KOZMİK BOŞLUK', price: 1300, items: [['launcher', 'astral'], ['bossfin', 'bh'], ['set', 'neon']] },
    { id: 'antik', name: 'ANTİK SAAT', price: 1150, items: [['set', 'wood'], ['pack', 'mech'], ['bossfin', 'meteor']] }];
  const CRAFT_POOL = [['launcher', 'tesla'], ['launcher', 'dragon'], ['launcher', 'astral'], ['bossfin', 'bh'], ['bossfin', 'meteor'], ['bossfin', 'storm']];
  // Season Rogue starting perks (sidegrades): max 1 per run, never in Daily or Mutations.
  const PERKS = { piroman: { name: 'PİROMAN', desc: 'Hot Start, max 2 lives' }, hidrolog: { name: 'HİDROLOG', desc: 'Rain Dance, no free reroll' },
    kaotik: { name: 'KAOTİK', desc: 'Random common + 1 cursed' } };
  // Weekend Mutations (Fri-Sun local): the ISO week picks one; Endless with its own best score.
  const MUTS = [
    { id: 'heyelan', name: 'HEYELAN', desc: 'Gravity shift every 5 hits' },
    { id: 'patlama', name: 'BÜYÜK PATLAMA', desc: 'Blast radius x2, X bricks twice as often' },
    { id: 'sel', name: 'ELEMENT SELİ', desc: '60% element bricks, reactions +5 combo' },
    { id: 'salgin', name: 'SALGIN', desc: 'A virus in every new row, virus cap x2' },
    { id: 'ayna', name: 'AYNA DÜNYA', desc: 'Mirror bricks everywhere, every X is mirrored' },
    { id: 'ritim', name: 'RİTİM HÜCUMU', desc: 'Perfect window x2, music starts at intensity 2' },
    { id: 'cam', name: 'CAM TOP', desc: '1 life, score x2' },
  ];
  const PIGGY_CAP = 500; // Simya İksiri: Kristal saved up from level clears (claimable only through a future IAP)
  const MUT_TIERS = [[15000, 10], [40000, 25], [80000, 50]]; // local personal-best tiers: score -> Kristal, once each per week
  // Power-up synergies: active while both halves are active (aegis is event-based, see applyPower).
  const SYNERGIES = [
    { id: 'flame', name: 'FLAME LASERS', on: () => effects.laser && effects.fire },
    { id: 'swarm', name: 'SWARM', on: () => effects.magnet && balls.length > 1 },
    { id: 'fan', name: 'FAN CATCH', on: () => effects.wide && effects.sticky },
    { id: 'meteor', name: 'METEOR', on: () => effects.slow && effects.fire },
    { id: 'aegis', name: 'AEGIS', on: () => shieldRegen },
  ];
  const DANGER_Y = PY - 66; // endless: a brick touching this line ends the run

  // Used only if js/levels.js is missing or broken.
  const FALLBACK = [
    { name: 'Fallback Field', theme: 0, speed: 1, boss: false,
      rows: ['............', '.1111111111.', '.2222222222.', '.3P33XX33P3.', '..M......R..', 'S..........S'] },
    { name: 'Fallback Boss', theme: 4, speed: 1, boss: true,
      rows: ['............', '............', '............', '............', '............', '..S..22..S..'] },
  ];
  const LV = () => (Array.isArray(window.LEVELS) && window.LEVELS.length ? window.LEVELS : FALLBACK);

  // ---------- utils ----------
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  function circRect(c, x, y, w, h) {
    const px = clamp(c.x, x, x + w), py = clamp(c.y, y, y + h);
    const dx = c.x - px, dy = c.y - py;
    return dx * dx + dy * dy < c.r * c.r;
  }

  // ---------- save ----------
  // Strict validation for user levels (import codes and saved levels). Returns a clean level or an error string.
  const ED_CHARS = ['.', '1', '2', '3', '4', '5', 'S', 'X', 'P', 'M', 'R', 'F', 'I', 'W', 'E', 'O', 'V', 'A', 'Y', 'Q', 'G', 'H'];
  const ED_SPEEDS = [0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4];
  // Player name: js/namefilter.js decides; without it nothing new is accepted. Names stay local (no backend).
  function nameCheck(n) { try { return window.NameFilter ? NameFilter.check(n) : { ok: false, reason: T('nf:missing') }; } catch (e) { return { ok: false, reason: 'Bu isim kabul edilmiyor.' }; } }
  function validateLevel(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return 'Not a level';
    if (typeof o.name !== 'string') return 'Missing name';
    const name = o.name.replace(/[^\x20-\x7e]/g, '').trim().slice(0, 24) || 'UNTITLED';
    if (typeof o.theme !== 'number' || !isFinite(o.theme)) return 'Bad theme';
    if (typeof o.speed !== 'number' || !isFinite(o.speed)) return 'Bad speed';
    if (!Array.isArray(o.rows) || o.rows.length < 1 || o.rows.length > 14) return 'Need 1-14 rows';
    for (const r of o.rows) if (typeof r !== 'string' || !/^[.1-5SXPMRFIWEOVAYQGH]{12}$/.test(r)) return 'Rows must be 12 legal chars';
    if (!o.rows.some((r) => /[1-5XPMRFIWEOVAY]/.test(r))) return 'Needs a breakable brick';
    const rows = o.rows.slice();
    while (rows.length < 14) rows.push('............');
    const out = { name, theme: Math.round(Math.min(4, Math.max(0, o.theme))), speed: Math.round(Math.min(1.4, Math.max(0.8, o.speed)) * 10) / 10, rows };
    if (o.bossKind !== undefined) {
      if (typeof o.bossKind !== 'number' || !isFinite(o.bossKind)) return 'Bad bossKind';
      out.bossKind = Math.round(Math.min(5, Math.max(0, o.bossKind)));
    }
    if (o.gravity !== undefined) out.gravity = !!o.gravity; // behaviour arrives in phase B
    return out;
  }
  const save = { unlocked: 0, best: 0, muted: false, stars: [], endlessBest: 0, endlessDepth: 0, skin: { ball: 'classic', paddle: 'neon' },
    custom: [], daily: { date: '', best: 0, streak: 0 }, ach: {}, stats: { bricks: 0, pills: 0, bossKinds: {}, syn: {} }, tips: {}, seenSurprises: {},
    rogue: { best: 0, bestFloor: 0, runs: 0 },
    // phase D economy (LIVEOPS §5); every field is type-checked on load
    toz: 0, kristal: 0, shards: 0, tokens: { n: 3, day: '' }, rr: { day: '', n: 0 }, cards: {}, kazan: { ess: 0, brewStart: 0 },
    cal: { day: 0, last: '', got7: false }, freezes: 0, frozen: [], shop: { day: '', offers: [], bought: [] }, firstLaunch: 0, guestId: '', achK: {},
    // phase D3
    slot2: false, cos: { owned: {}, set: 'default', music: 'default', trail: 'none', frame: 'none', fin: 'none', pack: 'default', launcher: 'none', bossfin: 'none' },
    frags: 0, // Kristal Parçaları from boss kills (crafting)
    season: { id: null, xp: 0, claimed: [] },
    mastery: { fire: 0, ice: 0, electric: 0, oil: 0 }, piggy: 0, fuseDay: '', // phase F
    account: null, loginSeen: false, name: '', lang: 'en', // login screen (v1.12): no provider is connected, so account stays null
    mut: { week: 0, best: 0, tiers: 0, played: [] }, perks: {}, perk: '' };
  save.stats.react = {}; save.stats.called = 0;
  const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const num = (v, d) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : d);
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && typeof s === 'object') {
      if (Number.isInteger(s.unlocked) && s.unlocked >= 0) save.unlocked = s.unlocked;
      if (typeof s.best === 'number' && isFinite(s.best)) save.best = s.best;
      save.muted = !!s.muted;
      if (Array.isArray(s.stars)) save.stars = s.stars.map((n) => clamp(n | 0, 0, 3));
      if (typeof s.endlessBest === 'number' && isFinite(s.endlessBest)) save.endlessBest = s.endlessBest;
      if (Number.isInteger(s.endlessDepth) && s.endlessDepth >= 0) save.endlessDepth = s.endlessDepth;
      if (s.skin && typeof s.skin === 'object') {
        if (BALL_SKINS.some((k) => k.id === s.skin.ball)) save.skin.ball = s.skin.ball;
        if (PADDLE_SKINS.some((k) => k.id === s.skin.paddle)) save.skin.paddle = s.skin.paddle;
      }
      if (isObj(s.daily) && typeof s.daily.date === 'string') save.daily = { date: s.daily.date, best: num(s.daily.best, 0), streak: num(s.daily.streak, 0) | 0, paid: typeof s.daily.paid === 'string' ? s.daily.paid : '' };
      if (isObj(s.ach)) Object.keys(s.ach).forEach((k) => { if (s.ach[k] === true) save.ach[k] = true; });
      if (isObj(s.tips)) Object.keys(s.tips).forEach((k) => { if (s.tips[k] === true) save.tips[k] = true; });
      if (isObj(s.seenSurprises)) FUN.forEach((f) => { if (s.seenSurprises[f.id] === true) save.seenSurprises[f.id] = true; });
      if (Array.isArray(s.custom)) save.custom = s.custom.map(validateLevel).filter((l) => typeof l !== 'string').slice(0, 10);
      if (isObj(s.stats)) {
        save.stats.bricks = num(s.stats.bricks, 0); save.stats.pills = num(s.stats.pills, 0);
        if (isObj(s.stats.bossKinds)) save.stats.bossKinds = s.stats.bossKinds;
        if (isObj(s.stats.syn)) save.stats.syn = s.stats.syn;
        if (isObj(s.stats.react)) save.stats.react = s.stats.react;
        save.stats.called = num(s.stats.called, 0);
      }
      save.toz = num(s.toz, 0) | 0; save.kristal = num(s.kristal, 0) | 0; save.shards = num(s.shards, 0) | 0;
      save.freezes = clamp(num(s.freezes, 0) | 0, 0, 2);
      if (isObj(s.tokens)) save.tokens = { n: clamp(num(s.tokens.n, 3) | 0, 0, 5), day: String(s.tokens.day || '') };
      if (isObj(s.rr)) save.rr = { day: String(s.rr.day || ''), n: clamp(num(s.rr.n, 0) | 0, 0, 20) };
      if (isObj(s.cards)) Object.keys(s.cards).forEach((k) => { if (CARD[k]) save.cards[k] = clamp(s.cards[k] | 0, 1, MAXLV); });
      if (isObj(s.kazan)) save.kazan = { ess: clamp(num(s.kazan.ess, 0), 0, 100), brewStart: num(s.kazan.brewStart, 0) };
      if (isObj(s.cal)) save.cal = { day: clamp(num(s.cal.day, 0) | 0, 0, 7), last: String(s.cal.last || ''), got7: !!s.cal.got7 };
      if (Array.isArray(s.frozen)) save.frozen = s.frozen.filter((x) => typeof x === 'string').slice(-60);
      if (isObj(s.shop)) save.shop = { day: String(s.shop.day || ''), offers: Array.isArray(s.shop.offers) ? s.shop.offers.filter(isObj).slice(0, 3) : [], bought: Array.isArray(s.shop.bought) ? s.shop.bought.filter(Number.isInteger) : [] };
      save.firstLaunch = num(s.firstLaunch, 0);
      if (typeof s.guestId === 'string' && /^[\w-]{8,64}$/.test(s.guestId)) save.guestId = s.guestId;
      if (isObj(s.achK)) Object.keys(s.achK).forEach((k) => { if (s.achK[k] === true) save.achK[k] = true; });
      save.slot2 = !!s.slot2;
      if (['en', 'tr', 'de', 'es'].includes(s.lang)) save.lang = s.lang; // anything else (or missing) -> English
      save.loginSeen = s.loginSeen === undefined ? true : !!s.loginSeen;
      if (typeof s.name === 'string' && s.name.length >= 3 && s.name.length <= 16) { const c = window.NameFilter ? nameCheck(s.name) : { ok: true, name: s.name }; if (c.ok) save.name = c.name; } // re-checked on load (kept if the filter script failed to load) // an existing save is not a first launch
      if (isObj(s.account) && typeof s.account.provider === 'string' && typeof s.account.id === 'string') save.account = { provider: s.account.provider.slice(0, 20), id: s.account.id.slice(0, 64) };
      if (isObj(s.mastery)) for (const k of Object.keys(save.mastery)) save.mastery[k] = num(s.mastery[k], 0) | 0;
      save.frags = clamp(num(s.frags, 0) | 0, 0, 9999);
      save.piggy = clamp(num(s.piggy, 0) | 0, 0, PIGGY_CAP); save.fuseDay = typeof s.fuseDay === 'string' ? s.fuseDay : '';
      if (isObj(s.cos)) {
        if (isObj(s.cos.owned)) Object.keys(s.cos.owned).forEach((k) => { const [t, id] = k.split(':'); if (s.cos.owned[k] === true && COS[t] && COS[t].some((o) => o.id === id)) save.cos.owned[k] = true; });
        for (const t of Object.keys(COS)) { const it = COS[t].find((o) => o.id === s.cos[t]); if (it && ((!it.cost && !it.season && !it.fuse) || save.cos.owned[t + ':' + it.id])) save.cos[t] = it.id; }
      }
      if (isObj(s.season) && Number.isInteger(s.season.id) && Math.abs(s.season.id) < 10000) save.season = { id: s.season.id, xp: clamp(num(s.season.xp, 0) | 0, 0, 12000),
        claimed: Array.isArray(s.season.claimed) ? s.season.claimed.filter((n) => Number.isInteger(n) && n >= 1 && n <= 30) : [] };
      if (isObj(s.mut)) save.mut = { week: num(s.mut.week, 0) | 0, best: num(s.mut.best, 0), tiers: clamp(num(s.mut.tiers, 0) | 0, 0, 7),
        played: Array.isArray(s.mut.played) ? s.mut.played.filter((id) => MUTS.some((m) => m.id === id)) : [] };
      if (isObj(s.perks)) Object.keys(PERKS).forEach((k) => { if (s.perks[k] === true) save.perks[k] = true; });
      if (PERKS[s.perk] && save.perks[s.perk]) save.perk = s.perk;
      if (isObj(s.rogue)) save.rogue = { best: num(s.rogue.best, 0), bestFloor: num(s.rogue.bestFloor, 0) | 0, runs: num(s.rogue.runs, 0) | 0 };
    }
  } catch (e) { /* corrupt or blocked storage: start fresh */ }
  if (!save.guestId) { try { save.guestId = crypto.randomUUID(); } catch (e) { save.guestId = 'g-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); } }
  if (!save.firstLaunch) save.firstLaunch = Date.now();
  if (!save.name) save.name = 'Oyuncu' + (save.guestId.replace(/\D/g, '') + '0000').slice(0, 4); // default: 4 digits of the guest id
  // Language: re-labels the data tables (names keep their English/Turkish source as fallback) and switches I18N.
  const I18N_LANGS = () => (window.I18N ? I18N.langs : [{ code: 'en', name: 'English' }]);
  function setLanguage(code) { save.lang = code; applyLang(); writeSave(); if (a11yEl) { a11yEl.remove(); a11yEl = null; } } // the hidden login dialog is rebuilt in the new language
  function applyLang() {
    try { if (window.I18N) I18N.setLang(save.lang); } catch (e) { /* ignore */ }
    const loc = (o, prop, key) => { const src = '_' + prop; if (o[src] === undefined) o[src] = o[prop]; o[prop] = T(key, null, o[src]); };
    CARDS.forEach((c) => { loc(c, 'name', 'card.' + c.id + '.name'); loc(c, 'desc', 'card.' + c.id + '.desc'); });
    ACH.forEach((a) => { loc(a, 'name', 'ach.' + a.id + '.name'); loc(a, 'desc', 'ach.' + a.id + '.desc'); });
    if (!TIPS0) TIPS0 = Object.assign({}, TIPS);
    Object.keys(TIPS0).forEach((k) => { TIPS[k] = T('tip.' + k, null, TIPS0[k]); });
    FUN.forEach((f) => { loc(f, 'name', 'fun.' + f.id + '.name'); loc(f, 'cap', 'fun.' + f.id + '.cap'); });
    BOSS_INFO.forEach((b, i) => { loc(b, 'name', 'boss.' + i + '.name'); loc(b, 'sub', 'boss.' + i + '.sub'); });
    Object.keys(PW).forEach((k) => loc(PW[k], 'name', 'pw.' + k));
    Object.keys(RX).forEach((k) => loc(RX[k], 'cap', 'rx.' + k));
    Object.keys(ELEM).forEach((k) => loc(ELEM[k], 'name', 'elem.' + k));
    Object.keys(RAR).forEach((k) => loc(RAR[k], 'name', 'rar.' + k));
    DAILY_MODS.forEach((m) => { loc(m, 'name', 'dmod.' + m.id + '.name'); loc(m, 'desc', 'dmod.' + m.id + '.desc'); });
    MUTS.forEach((m) => { loc(m, 'name', 'mut.' + m.id + '.name'); loc(m, 'desc', 'mut.' + m.id + '.desc'); });
    Object.keys(PERKS).forEach((k) => { loc(PERKS[k], 'name', 'perk.' + k + '.name'); loc(PERKS[k], 'desc', 'perk.' + k + '.desc'); });
    Object.keys(COS).forEach((kind) => COS[kind].forEach((o) => loc(o, 'name', 'cos.' + kind + '.' + o.id)));
    BUNDLES.forEach((b) => loc(b, 'name', 'bundle.' + b.id));
    BALL_SKINS.forEach((s) => loc(s, 'name', 'skin.ball.' + s.id));
    PADDLE_SKINS.forEach((s) => loc(s, 'name', 'skin.paddle.' + s.id));
  }
  let TIPS0 = null;
  function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
  // Skin stars = level stars + 1 per 25 endless rows (max 10) + 1 per achievement.
  const totalStars = () => save.stars.reduce((s, n) => s + (n || 0), 0) + Math.min(10, Math.floor(save.endlessDepth / 25)) + Object.keys(save.ach).filter((k) => ACH.some((a) => a.id === k)).length;
  const count = (o) => Object.keys(o).length;
  // prog() => [current, goal] shows a counter on the achievements screen.
  const ACH = [
    { id: 'first_clear', name: 'First Steps', desc: 'Clear any level' },
    { id: 'flawless', name: 'Untouchable', desc: 'Clear a level without losing a ball' },
    { id: 'combo4', name: 'Max Combo', desc: 'Reach the x4 combo multiplier' },
    { id: 'chain', name: 'Chain Reaction', desc: 'Break 8 bricks with one explosion chain' },
    { id: 'multi9', name: 'Ball Pit', desc: 'Have 9 balls in play at once' },
    { id: 'rich', name: 'High Roller', desc: 'Score 100,000 in one run' },
    { id: 'boss_any', name: 'Giant Slayer', desc: 'Defeat any boss' },
    { id: 'boss_fast', name: 'Speedrun', desc: 'Defeat a boss within 30 s', },
    { id: 'boss_all', name: 'Boss Rush', desc: 'Defeat all 4 boss types', prog: () => [bossRush(), 4] },
    { id: 'syn_one', name: 'Chemistry', desc: 'Trigger a power-up combo' },
    { id: 'syn_all', name: 'Mad Scientist', desc: 'Trigger all 5 power-up combos', prog: () => [count(save.stats.syn), 5] },
    { id: 'laser_only', name: 'Sharpshooter', desc: 'Clear a level using only laser damage' },
    { id: 'deep50', name: 'Deep Diver', desc: 'Reach endless depth 50', prog: () => [save.endlessDepth, 50] },
    { id: 'deep100', name: 'Abyss', desc: 'Reach endless depth 100', prog: () => [save.endlessDepth, 100] },
    { id: 'stars10', name: 'Star Collector', desc: '3-star 10 levels', prog: () => [save.stars.filter((n) => n === 3).length, 10] },
    { id: 'daily_one', name: 'Daily Grind', desc: 'Finish a daily challenge' },
    { id: 'streak7', name: 'Dedicated', desc: 'Play the daily 7 days in a row', prog: () => [save.daily.streak, 7] },
    { id: 'bricks1000', name: 'Demolition', desc: 'Break 1000 bricks', prog: () => [save.stats.bricks, 1000] },
    { id: 'pills50', name: 'Collector', desc: 'Catch 50 power-ups', prog: () => [save.stats.pills, 50] },
    { id: 'architect', name: 'Architect', desc: 'Test-clear a level you built' },
    { id: 'fun5', name: 'Giggles', desc: 'See 5 different brick surprises', prog: () => [count(save.seenSurprises), 5] },
    { id: 'fun_all', name: 'Comedy Club', desc: 'See all 11 brick surprises', prog: () => [count(save.seenSurprises), FUN.length] },
    { id: 'react1', name: 'Alchemist', desc: 'Trigger any element reaction' },
    { id: 'react_all', name: 'Periodic Table', desc: 'Trigger all 5 element reactions', prog: () => [count(save.stats.react), 5] },
    { id: 'zap10', name: 'Thunderstruck', desc: 'One Chain Lightning destroys 10 bricks' },
    { id: 'called', name: 'Called It', desc: 'Land 10 called shots', prog: () => [save.stats.called, 10] },
    { id: 'clutch', name: 'Clutch', desc: 'Clear a level before the clutch timer ends' },
    { id: 'rogue_win', name: 'Run Complete', desc: 'Finish a Rogue Run' },
    { id: 'rogue_leg', name: 'Legendary Deck', desc: 'Hold 3 legendary cards in one run' },
    { id: 'cursed', name: 'Deal With It', desc: 'Win a Rogue Run holding 2 cursed cards' },
    { id: 'steril', name: 'Sterile', desc: 'Wipe out every virus before they max out' },
    { id: 'mirror', name: 'Seeing Double', desc: 'A mirror copies a reaction' },
    { id: 'landslide', name: 'Landslide', desc: '3 cascades from one gravity shift' },
    { id: 'tilt', name: 'Tilt Master', desc: 'Clear a gravity level without losing a ball' },
    { id: 'boss_w2', name: 'World Breaker', desc: 'Beat both World 2 bosses' },
    { id: 'nuke', name: 'NÜKLEER', desc: 'Detonate a charge' },
    { id: 'nuke4', name: 'Meltdown', desc: 'Detonate a 4-stack charge' },
    { id: 'greedy', name: 'Too Greedy', desc: 'Lose the ball holding 3+ stacks' },
    { id: 'beat8', name: 'On Beat', desc: '8 PERFECT BEATs in a row' },
    { id: 'band', name: 'Full Band', desc: 'Push the music to intensity 3' },
    { id: 'bounce10', name: 'Tek Sekme', desc: '10 bricks between two paddle/wall contacts' },
    { id: 'brew1', name: 'İlk Demleme', desc: 'Open the Kazan' },
    { id: 'cal7', name: 'Sadık', desc: 'Reach login calendar day 7' },
    { id: 'card4', name: 'Usta Simyacı', desc: 'Upgrade a card to L4' },
    { id: 'season30', name: 'Mevsim Ustası', desc: 'Reach season tier 30' },
    { id: 'mutant', name: 'Mutant', desc: 'Play 3 different weekend mutations', prog: () => [save.mut.played.length, 3] },
    { id: 'share', name: 'Haberci', desc: 'Share a daily puzzle score' },
  ];
  // Kristal per achievement (LIVEOPS §1), on top of the +1 skin star. Granted once per id (save.achK).
  const ACH_EASY = ['first_clear', 'daily_one', 'architect', 'fun5', 'react1', 'brew1', 'cal7', 'share'];
  const ACH_HARD = ['deep100', 'syn_all', 'fun_all', 'nuke4', 'rogue_win', 'streak7', 'bounce10', 'season30'];
  const achKristal = (id) => (ACH_EASY.includes(id) ? 10 : ACH_HARD.includes(id) ? 50 : 25);
  { // retroactive: achievements unlocked before Kristal existed pay once
    let k = 0;
    for (const id of Object.keys(save.ach)) if (!save.achK[id] && ACH.some((a) => a.id === id)) { save.achK[id] = true; k += achKristal(id); }
    if (k) { save.kristal += k; writeSave(); }
  }
  applyLang(); // after every table (ACH, COS, ...) exists
  const bossRush = () => [0, 1, 2, 3].filter((k) => save.stats.bossKinds[k]).length; // the original 4 only

  // ---------- audio ----------
  const lastPlay = {};
  function sfx(name, opts) {
    const S = window.SFX;
    if (!S || typeof S.play !== 'function') return;
    const t = performance.now();
    if (lastPlay[name] && t - lastPlay[name] < 30) return; // multi-ball spam guard
    lastPlay[name] = t;
    try { S.play(name, opts); } catch (e) { /* ignore */ }
  }
  let audioStarted = false;
  function initAudio() {
    const S = window.SFX;
    if (!S) return;
    try {
      if (S.init) S.init();
      if (S.setMuted) S.setMuted(save.muted);
      if (S.setStyle) S.setStyle(save.cos.music);
      if (S.setPack) S.setPack(save.cos.pack);
      if (!audioStarted) { audioStarted = true; if (S.music) S.music(true); }
    } catch (e) { /* ignore */ }
  }
  function toggleMute() {
    save.muted = !save.muted; writeSave();
    try { if (window.SFX && SFX.setMuted) SFX.setMuted(save.muted); } catch (e) { /* ignore */ }
  }
  const vibrate = (ms) => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms); } catch (e) { /* ignore */ } };

  // ---------- canvas / scaling ----------
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const safeEl = document.getElementById('safe');
  let dpr = 1, vw = 360, vh = 640, scale = 1, ox = 0, oy = 0;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    vw = window.innerWidth; vh = window.innerHeight;
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    let l = 0, r = 0, t = 0, b = 0;
    if (safeEl) {
      const cs = getComputedStyle(safeEl);
      l = parseFloat(cs.paddingLeft) || 0; r = parseFloat(cs.paddingRight) || 0;
      t = parseFloat(cs.paddingTop) || 0; b = parseFloat(cs.paddingBottom) || 0;
    }
    const aw = vw - l - r, ah = vh - t - b;
    scale = Math.min(aw / W, ah / H);
    ox = l + (aw - W * scale) / 2; oy = t + (ah - H * scale) / 2;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));
  if (window.visualViewport) visualViewport.addEventListener('resize', resize);
  resize();

  // ---------- state ----------
  let screen = 'title';          // title | select | skins | play | pause | clear | over
  let endless = false, depth = 0, descendT = 0, endlessHits = 0, rowId = 100;
  let synOn = {}, synSeen = {}, banner = null, zones = [], shieldRegen = false, shieldRegenT = 0, lastLifeT = -99;
  let daily = false, dailyMod = DAILY_MODS[0], debugDate = null;
  let userLvl = false, edTest = false, ed = null, edMsg = null, painting = false, delArm = null;
  let intro = null, toasts = [], tipQueue = [], tip = null;
  let levelBallsLost = 0, levelBallHit = false, levelLaserHit = false, chainDepth = 0, chainKills = 0;
  // V2 phase A: elements, cards, rogue run
  let burns = [], arcs = [], deck = [], rogue = null, rogueOn = false, offer = null, offerPending = false, endlessCardAt = 15000;
  let runRerolls = 0, runPhoenix = false, runKills = 0, midasN = 0, bulletT = 0, lastKillT = -9, rainT = 0, rainMade = 0;
  let clutch = null, called = null, achPage = 0;
  // Phase D: economy. clockOffset lets ?debug fake the clock; everything time-based reads nowMs().
  let clockOffset = 0, runToz = 0, paidScore = 0, runAssisted = false, levelAssisted = false, reviveLevel = false, reviveRun = false;
  let bounceKills = 0, notice = null, cardPage = 0, kazanResult = null, speedArm = 0, convArm = 0, importArm = 0, calPopup = null, calSeen = '';
  const nowMs = () => Date.now() + clockOffset;
  // Phase D3: active weekend mutation (null outside a mutation run), season perk for this Rogue run, UI pages and confirm arms.
  // Juice pass: Toz sparks flying to the HUD counter, scorched rows, steam heat haze, directional shake, danger audio.
  let sparks = [], scorches = [], heat = null, shakeDir = 'r', tozSeen = 0, tozPunch = 0, tozFrom = null, dangerOn = false;
  // Phase F: biome override after a boss climax, climax ring, finisher actor, row-clear times, fuse confirm, level-start Kristal.
  // Card pack 2 state: frozen gravity shifts, Termal Şok multiplier, reactions this run, recent reaction elements, Felsefe Taşı Toz bonus, card beams.
  // Phase G: turn counter (TURN = one paddle touch), split-shot hits, boomerangs left, gravity wells, prism aim preview.
  // Phase H: Endless arc (which boss is next), Frost Core shield cracked for this turn.
  let arcIdx = 0, frostCrack = false;
  let turnN = 0, splitHits = 0, boomLeft = 0, wells = [], wellCd = 0;
  const BALL_CAP = 40; // hard cap on balls on screen (prism splits, mini balls): protects phones; multi-ball keeps its own 9
  let gravBlock = 0, thermalMult = 0, thermalKeep = false, runReacts = 0, reactLog = [], tozBoost = 0, cardBeams = [], rodDepth = 0;
  // Leaderboard: single-use run nonce from Backend.startRun (only when Backend.available), run clock and bricks for the summary.
  let runNonce = null, runStartMs = 0, runBricks = 0, boardMode = 'endless', board = null;
  let bossFin = null; // boss finisher actor (cosmetic only: the board is not changed by it)
  let climaxBiome = null, climax = null, finisher = null, finCd = 0, finNext = 25000, rowClears = [], fuseArm = 0, fuseSel = -1, levelKr = 0, piggyGain = 0;
  let mut = null, runPerk = '', mutXpDone = false, skinsPage = 0, sezonPage = -1, slot2Arm = 0;
  let autoPilot = false; // ?debug only: paddle follows the lowest ball
  // Phase B: enemy bricks + gravity
  let virusT = 0, virusStart = 0, virusCapped = false, virusSeen = false, sterileDone = false, magnetT = 0, magnetList = [];
  let grav = null, gravHits = 0, gravIdx = 0, mirrorLines = [], mirrorCopying = 0;
  // Phase C: overcharge + rhythm
  let charge = { locked: false, stacks: 0 }, sinceTouch = 0, nukeMult = 1, nukeFlash = 0, perfectOn = false, perfStreak = 0, perfT = 0, musicInt = 0, beatLog = [];
  const PILL = { x: 6, y: 500, w: 52, h: 52 };
  let time = 0, levelIdx = 0, level = FALLBACK[0], themeIdx = 0;
  let lives = 3, score = 0, levelStartScore = 0, levelLivesLost = 0, levelTime = 0, par = 0;
  let bricks = [], balls = [], pills = [], lasers = [], shots = [], parts = [], pops = [], rings = [];
  let bosses = [], beam = null, deadRegen = [];
  let fun = [], funCd = 0, funForce = null, funCount = 0; // brick-surprise actors
  const paddle = { x: W / 2, y: PY, w: PADDLE_W, h: 10, sq: 0, stun: 0, puff: 0, face: null };
  let effects = {}, shield = false, combo = 0, paddleHits = 0, goodStreak = 0;
  let shake = 0, hitstop = 0, slowmo = 0, flashRed = 0, laserCd = 0, freeBall = false;
  let ended = false, clearing = false, nextLife = 0, timers = [];
  let clearInfo = null, clearT = 0, starsShown = 0, lastPtrType = 'mouse';
  let ui = [], focus = 0, kbNav = false, hover = null, selPage = 0;
  let fade = 0, fadeDir = 0, fadeFn = null;
  const keys = {};
  const LIFE_AT = [20000, 50000, 100000];
  const STARS = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: rand(0.3, 1), tw: rand(0.5, 3), p: rand(0, 6) }));
  const demo = { x: 80, y: 420, vx: 150, vy: -190, r: 6, trail: [] };

  const later = (t, fn) => timers.push({ t, fn });
  function go(fn) { if (fadeDir === 1) return; fadeDir = 1; fadeFn = fn; } // fading in (-1): the new screen already owns input
  function setScreen(s) { screen = s; focus = 0; kbNav = false; ui = []; }

  // ---------- achievements / tips ----------
  function unlock(id) {
    if (save.ach[id]) return;
    const a = ACH.find((x) => x.id === id);
    if (!a) return;
    save.ach[id] = true;
    const kr = save.achK[id] ? 0 : achKristal(id);
    save.achK[id] = true; save.kristal += kr; writeSave();
    toasts.push({ name: a.name, k: kr, t: 2.8, on: false }); // sound plays when it actually shows (see updateNotes)
  }
  function showTip(key) {
    if (!TIPS[key] || save.tips[key] || tipQueue.includes(key) || (tip && tip.key === key)) return;
    tipQueue.push(key);
  }
  function tipBricks(list) {
    for (const k of list) showTip(k.type === 'n' ? (k.max >= 4 ? 'hp' + k.max : '') : k.type);
  }
  function resetTips() { save.tips = {}; writeSave(); pop(W / 2, 470, T('toast.tips_reset'), '#fff', 14); }
  // Toasts and tips run on real time; both wait while a boss intro is showing (toasts would cover the HP bar).
  function updateNotes(dt) {
    const o = toasts[0];
    if (o && !(screen === 'play' && intro) && screen !== 'card' && screen !== 'deck') { // never cover a card pick
      if (!o.on) { o.on = true; sfx('extraLife'); }
      if ((o.t -= dt) <= 0) toasts.shift();
    }
    if (edMsg && (edMsg.t -= dt) <= 0) edMsg = null;
    if (notice && (notice.t -= dt) <= 0) notice = null;
    if (speedArm > 0) speedArm -= dt;
    if (convArm > 0) convArm -= dt;
    if (fuseArm > 0) fuseArm -= dt;
    if (craftArm > 0) craftArm -= dt;
    if (bundleArm > 0) bundleArm -= dt;
    if (slot2Arm > 0) slot2Arm -= dt;
    if (importArm > 0) importArm -= dt;
    if (delArm && (delArm.t -= dt) <= 0) delArm = null;
    if (screen !== 'play' || intro) return;
    if (tip && (tip.t -= dt) <= 0) tip = null;
    if (!tip && tipQueue.length) { const key = tipQueue.shift(); save.tips[key] = true; writeSave(); tip = { key, t: 3 }; }
  }

  // ---------- daily ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const dateKey = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const todayKey = () => debugDate || dateKey(new Date(nowMs()));
  function yesterdayKey() {
    const k = todayKey(), d = new Date(Math.floor(k / 10000), Math.floor(k / 100) % 100 - 1, k % 100 - 1);
    return dateKey(d);
  }
  const fmtKey = (k) => Math.floor(k / 10000) + '-' + String(Math.floor(k / 100) % 100).padStart(2, '0') + '-' + String(k % 100).padStart(2, '0');
  // Streak is alive if the last daily was today/yesterday, or every missed day since is already frozen.
  const streakNow = () => {
    if (!save.daily.date) return 0;
    const g = dayDiff(save.daily.date, todayKey());
    if (g <= 1) return save.daily.streak;
    for (let i = 1; i < g; i++) if (!save.frozen.includes(String(addDays(save.daily.date, i)))) return 0;
    return save.daily.streak;
  };
  const keyDate = (k) => { k = +k; return new Date(Math.floor(k / 10000), Math.floor(k / 100) % 100 - 1, k % 100); };
  const dayDiff = (a, b) => Math.round((keyDate(b) - keyDate(a)) / 86400000);
  const addDays = (k, n) => { const d = keyDate(k); d.setDate(d.getDate() + n); return dateKey(d); };
  // One shared Streak Freeze check (login calendar + daily streak): every missed day must be frozen; spends freezes as needed.
  function coverMissed(lastKey) {
    const g = dayDiff(lastKey, todayKey());
    if (g <= 1) return true;
    const missing = [];
    for (let i = 1; i < g; i++) { const d = String(addDays(lastKey, i)); if (!save.frozen.includes(d)) missing.push(d); }
    if (missing.length > save.freezes) return false;
    if (missing.length) { save.freezes -= missing.length; save.frozen = save.frozen.concat(missing).slice(-60); note(T('toast.freeze_used')); }
    return true;
  }
  const dailyBestToday = () => (save.daily.date === String(todayKey()) ? save.daily.best : 0);
  // Deterministic level + modifier for a date key.
  function dailyLevel(key) {
    const rnd = mulberry32(key);
    const mod = DAILY_MODS[Math.floor(rnd() * DAILY_MODS.length)];
    const base = 6 + Math.floor(rnd() * 20), rows = ['............'];
    for (let r = 0; r < 10; r++) {
      const row = rowChars(base + r * 2, rnd);
      if (mod.id === 'steel' && r % 3 === 1) { row[2] = 'S'; row[9] = 'S'; if (r === 7) { row[5] = 'S'; row[6] = 'S'; } }
      rows.push(row.join(''));
    }
    if (mod.id === 'storm') for (let r = 1; r < rows.length; r++) rows[r] = rows[r].split('').map((ch) => (/[1-5XPR]/.test(ch) && rnd() < 0.4 ? 'FIWEO'[(rnd() * 5) | 0] : ch)).join('');
    if (mod.id === 'outbreak') { // 4 seeded viruses in empty cells
      for (let i = 0, tries = 0; i < 4 && tries < 200; tries++) {
        const r = 2 + Math.floor(rnd() * 8), c = Math.floor(rnd() * COLS);
        if (rows[r][c] === '.') { rows[r] = rows[r].slice(0, c) + 'V' + rows[r].slice(c + 1); i++; }
      }
    }
    dropSealed(rows);
    return { mod, level: { name: T('menu.daily') + ' ' + fmtKey(key), theme: key % 5, speed: 1.1, boss: false, rows, daily: true, gravity: mod.id === 'gravity' } };
  }
  // Steel can seal bricks into a pocket (e.g. 2026-09-16); flood from below and drop bricks the ball can never reach.
  function dropSealed(rows) {
    const g = rows.map((r) => r.split('')), seen = {}, q = [[g.length, 0]];
    while (q.length) {
      const [r, c] = q.pop();
      if (r < 0 || r > g.length || c < 0 || c >= COLS || seen[r * 16 + c] || (r < g.length && g[r][c] === 'S')) continue;
      seen[r * 16 + c] = true; q.push([r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]);
    }
    g.forEach((row, r) => { rows[r] = row.map((ch, c) => (ch === 'S' || seen[r * 16 + c] ? ch : '.')).join(''); });
    return rows;
  }
  function recordDaily() {
    lbSubmit('daily');
    const t = String(todayKey());
    if (save.daily.date !== t) {
      const g = save.daily.date ? dayDiff(save.daily.date, t) : 99;
      save.daily.streak = g < 1 ? save.daily.streak : save.daily.date && coverMissed(save.daily.date) ? save.daily.streak + 1 : 1; // backwards clock: no change
      save.daily.date = t; save.daily.best = 0;
    }
    save.daily.best = Math.max(save.daily.best, score);
    writeSave();
    unlock('daily_one');
    if (save.daily.streak >= 7) unlock('streak7');
  }

  // ---------- fx ----------
  function burst(x, y, col, n, spd, size) {
    for (let i = 0; i < n && parts.length < 800; i++) {
      const a = Math.random() * Math.PI * 2, s = rand(0.3, 1) * (spd || 160);
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.35, 0.8), max: 0.8, col, size: rand(1.5, size || 3.5) });
    }
  }
  const ring = (x, y, col, max) => rings.push({ x, y, r: 4, max: max || 60, life: 0.4, col });
  const pop = (x, y, txt, col, size) => pops.push({ x, y, txt, col: col || '#fff', size: size || 12, life: 0.9 });
  // Big labels (combos, extra life, surprise captions) take the nearest free vertical lane so they never stack
  // on each other, the COMBO POWER banner or the level-name intro.
  function lanePop(x, y, txt, col, size, bub) {
    const w = txt.length * size * 0.62 + 8, h = size * 1.25, life = bub ? 1.2 : 0.9;
    const busy = pops.filter((p) => p.lane).map((p) => [p.x - p.w / 2, p.y - p.h / 2, p.w, p.h]);
    if (banner) busy.push([0, H * 0.36 - 18, W, 54]);
    if (levelTime < 1.8) busy.push([0, H * 0.52 - 12, W, 52]);
    if (balls.some((b) => b.stuck && b.serve)) busy.push([0, PY - 50, W, 20]); // TAP TO LAUNCH hint
    if (toasts.length) busy.push([36, TOP + (bosses.length ? 26 : 8), W - 72, 42]); // achievement toast
    x = clamp(x, w / 2 + 4, W - w / 2 - 4);
    let yy = y;
    for (let i = 0; i < 11; i++) {
      yy = clamp(y + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (h + 4), TOP + 30, H - 80);
      if (!busy.some((b) => x - w / 2 < b[0] + b[2] && x + w / 2 > b[0] && yy - h / 2 < b[1] + b[3] && yy + h / 2 > b[1])) break;
    }
    pops.push({ x, y: yy, txt, col: col || '#fff', size, life, max: life, lane: true, bub: !!bub, w, h });
  }
  const addShake = (a, dir) => { a *= reduceMotion ? 0.3 : 1; if (a >= shake || dir) shakeDir = dir || 'r'; shake = Math.max(shake, a); };
  const hitStop = (s) => { hitstop = Math.max(hitstop, reduceMotion ? s * 0.4 : s); }; // 4-6 frames at 60 Hz for big moments only

  function addScore(n) {
    score += Math.round(n * (daily && dailyMod.id === 'double' ? 2 : 1) * (has('haste') ? 1.5 : 1) * (mutIs('cam') ? 2 : 1) * (1 + thermalMult));
    if (score >= 100000) unlock('rich');
    if (score >= finNext) { finNext += 25000; triggerFinisher(); }
    if (endless && score >= endlessCardAt && !ended) { endlessCardAt = Math.round(endlessCardAt * 1.8); offerPending = true; }
    while (nextLife < LIFE_AT.length && score >= LIFE_AT[nextLife]) {
      nextLife++;
      if (lives < lifeCap()) { lives++; sfx('extraLife'); lanePop(W / 2, H / 2, T('pop.extra_life'), '#ff6fd8', 20); }
    }
  }
  const multiplier = () => Math.min(4, 1 + Math.floor(combo / 3) * 0.5);
  const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12]; // semitones: C D E F G A B C
  // Element mastery: breaks + infusions per element. 50 = gold frame, 200 / 600 = the element's two new looks.
  const MASTERY_AT = [50, 200, 600], MKEY = { F: 'fire', I: 'ice', E: 'electric', O: 'oil' };
  const MLOOK = { F: [null, '#3D7BFF', '#EDE8FF'], I: [null, '#5C8DFF', '#E6FBFF'], E: [null, '#FF2BD6', '#FFE46B'] }; // fire: blue flame -> white plasma
  const masteryLv = (t) => { const n = MKEY[t] ? save.mastery[MKEY[t]] : 0; return MASTERY_AT.filter((m) => n >= m).length; };
  function masteryAdd(t) {
    const key = MKEY[t];
    if (!key || userLvl) return;
    const before = masteryLv(t);
    save.mastery[key]++;
    if (masteryLv(t) > before) { lanePop(W / 2, H * 0.4, T('pop.mastery_up') + ELEM[t].name + ' ' + masteryLv(t), ELEM[t].col, 18, true); sfx('powerup'); writeSave(); }
  }
  const has = (id) => deck.filter((e) => e.id === id).length;            // copies held (0 when not)
  const cardLevel = (id) => clamp((save.cards[id] | 0) || 1, 1, MAXLV);    // Rogue card level, upgraded with Toz
  const cardV = (id) => { const e = deck.find((o) => o.id === id); return CARD[id].v(e ? e.lv : 1); };
  const lifeCap = () => (has('glass') ? 1 : runPerk === 'piroman' ? 2 : 5);

  // ---------- level setup ----------
  function brickValue(k) { return k.type === 'M' ? 75 : k.type === 'R' ? 120 : k.type === 'S' ? 300 : 50 * k.max; }

  function makeBrick(ch, c, y, row) {
    const k = { x: GX + c * (BW + GAP), y, w: BW, h: BH, row, type: 'n', hp: 1, max: 1, flash: 0, regen: 0, vx: 0, dead: false };
    if (ch >= '1' && ch <= '5') { k.hp = k.max = +ch; }
    else if (ch === 'S') { k.type = 'S'; k.hp = k.max = Infinity; }
    else if (ch === 'X' || ch === 'P') k.type = ch;
    else if (ch === 'M') { k.type = 'M'; k.vx = (c < COLS / 2 ? 1 : -1) * 60; }
    else if (ch === 'R') { k.type = 'R'; k.hp = k.max = 2; }
    else if (ELEM[ch]) { k.type = ch; if (ch === 'I') k.hp = k.max = 2; }
    else if (ch === 'V') k.type = 'V';
    else if (ch === 'A') { k.type = 'A'; k.hp = k.max = 3; }
    else if (ch === 'Y') { k.type = 'Y'; k.hp = k.max = 2; }
    else if (ch === 'Q' || ch === 'G' || ch === 'H') { k.type = ch; k.hp = k.max = 1; k.passes = 0; } // gates: never damaged (see GATES)
    else return null;
    return k;
  }

  // `custom` is a synthetic level object (endless mode); otherwise level i from LEVELS.
  function startLevel(i, custom) {
    const list = LV();
    levelIdx = custom ? 0 : clamp(i, 0, list.length - 1);
    level = custom || list[levelIdx] || FALLBACK[0];
    endless = !!(custom && custom.endless); daily = !!(custom && custom.daily); userLvl = !!(custom && custom.user); rogueOn = !!(custom && custom.rogue);
    themeIdx = ((level.theme | 0) % 5 + 5) % 5;
    bricks = []; pills = []; lasers = []; shots = []; parts = []; pops = []; rings = []; timers = []; deadRegen = [];
    effects = {}; shield = false; combo = 0; paddleHits = 0; goodStreak = 0; beam = null;
    zones = []; synOn = {}; banner = null; shieldRegen = false; shieldRegenT = 0; lastLifeT = -99;
    intro = null; tip = null; tipQueue = []; levelBallsLost = 0; levelBallHit = false; levelLaserHit = false;
    levelLivesLost = 0; levelTime = 0; ended = false; clearing = false; slowmo = 0; hitstop = 0;
    levelStartScore = score; freeBall = !custom && levelIdx === 0;
    paddle.x = W / 2; paddle.w = PADDLE_W; paddle.stun = 0; paddle.puff = 0; paddle.face = null;
    fun = []; funCd = 0;
    sparks = []; scorches = []; heat = null; tozSeen = hudToz(); tozFrom = null;
    gravBlock = 0; thermalMult = 0; thermalKeep = false; reactLog = []; cardBeams = [];
    turnN = 0; splitHits = 0; boomLeft = has('boomerang') ? cardV('boomerang') : 0; wells = []; wellCd = 0;
    climaxBiome = null; climax = null; finisher = null; rowClears = []; levelKr = save.kristal; piggyGain = 0;
    burns = []; arcs = []; clutch = null; called = null; rainT = 0; rainMade = 0; bulletT = 0; lastKillT = -9;
    virusT = 0; magnetT = 0; grav = null; gravHits = 0; gravIdx = 0; mirrorLines = []; mirrorCopying = 0; virusCapped = false; sterileDone = false;
    charge = { locked: false, stacks: 0 }; sinceTouch = 0; nukeMult = 1; perfectOn = false; perfStreak = 0;
    levelAssisted = false; reviveLevel = false; bounceKills = 0;
    if (!custom) lbStart('campaign'); // campaign board = total stars; one nonce per level attempt
    if (has('safety')) shield = true;
    const rows = Array.isArray(level.rows) ? level.rows.slice(0, 14) : [];
    rows.forEach((row, r) => {
      row = String(row);
      for (let c = 0; c < COLS; c++) {
        const k = makeBrick(row[c] || '.', c, BRICK_TOP + r * (BH + GAP), r);
        if (k) bricks.push(k);
      }
    });
    bosses = level.boss ? makeBosses(levelIdx + 1, level.bossKind) : [];
    if (level.hpScale) for (const b of bosses) b.hp = b.max = Math.ceil(b.max * level.hpScale);
    if (bosses.length) startIntro(false);
    tipBricks(bricks);
    virusStart = bricks.filter((k) => k.type === 'V').length; virusSeen = virusStart > 0;
    if (chargeOn()) showTip('charge');
    par = level.boss ? 6000 : 0.6 * bricks.filter((k) => k.type !== 'S').reduce((s, k) => s + brickValue(k), 0);
    resetBall();
  }

  function newRun(i) { lives = 3; score = 0; nextLife = 0; synSeen = {}; deck = []; resetRunEconomy(); startLevel(i); }

  // ---------- endless ----------
  function startEndless(m) {
    arcIdx = 0; frostCrack = false;
    lives = 3; score = 0; nextLife = 0; synSeen = {}; deck = []; runRerolls = 1; runPhoenix = false; runKills = 0; endlessCardAt = 15000; offerPending = false; resetRunEconomy();
    mut = m || null; // weekend mutation rules (set before the first rows are generated)
    lbStart(m ? 'mutation' : 'endless');
    startLevel(0, { name: m ? m.name : T('menu.endless'), theme: 0, speed: 1, boss: false, rows: [], endless: true });
    depth = 0; descendT = 0; endlessHits = 0;
    for (let i = 0; i < 6; i++) descend(true);
    showTip('endless');
  }
  function startDaily() {
    lives = 3; score = 0; nextLife = 0; synSeen = {}; resetRunEconomy();
    deck = dailyCards(todayKey()).map((id) => ({ id, lv: 1 })); // Simya Bulmacası: same 3 cards for everyone, L1
    lbStart('daily');
    const d = dailyLevel(todayKey());
    dailyMod = d.mod;
    startLevel(0, d.level);
    if (dailyMod.id === 'onelife') lives = 1;
    showTip('daily'); showTip('puzzle');
  }
  function descend(quiet) {
    for (const k of bricks) k.y += BH + GAP;
    depth++; descendT = 0; endlessHits = 0;
    level.speed = Math.min(1.3, 1 + depth * 0.004);
    themeIdx = Math.floor(depth / 25) % 5;
    if (depth % 25 === 0) spawnMiniBoss(); else genRow();
    if (depth >= 50) unlock('deep50');
    if (depth >= 100) unlock('deep100');
    if (!quiet) { sfx('wall'); addShake(2); }
  }
  function rowChars(d, rnd) {
    const hpMax = clamp(1 + Math.floor(d / 12), 1, 5);
    const fill = 0.5 + Math.min(0.35, d * 0.008);
    const special = d > 3 && d % 7 === 0 ? (rnd() < 0.5 ? 'P' : 'X') : null;
    const half = [];
    for (let c = 0; c < COLS / 2; c++) {
      let ch = '.';
      if (rnd() < fill) {
        const r = rnd();
        ch = special && r < 0.35 ? special : d > 15 && r < 0.04 ? 'S' : d > 20 && r < 0.1 ? 'R' : String(1 + Math.floor(rnd() * hpMax));
      }
      half.push(ch);
    }
    const row = half.concat(half.slice().reverse()); // mirrored rows read as shapes, not noise
    if (d > 10 && rnd() < 0.2) { const gaps = row.map((ch, c) => (ch === '.' ? c : -1)).filter((c) => c >= 0); if (gaps.length > 2) row[gaps[(rnd() * gaps.length) | 0]] = 'M'; }
    return row;
  }
  function genRow() {
    rowId++;
    const added = [];
    let row = rowChars(depth, Math.random);
    if (depth > 30 && depth % 7 === 0) row = elementize(row, Math.random, 0.7); // element row
    if (depth > 40) sprinkle(row, Math.random, Math.random() < 0.15 ? 1 : 0, Math.random() < 0.1 ? 1 : 0); // V and A only (mirrors need symmetry)
    if (mut) mutateRow(row);
    row.forEach((ch, c) => { const k = makeBrick(ch, c, BRICK_TOP, rowId); if (k) { bricks.push(k); added.push(k); } });
    tipBricks(added);
  }
  // Weekend mutation row rules (mirrored pairs keep rows symmetric).
  function mutateRow(row) {
    const pick = (re) => { const idx = row.map((x, c) => (c < COLS / 2 && re.test(x) ? c : -1)).filter((c) => c >= 0); return idx.length ? idx[(Math.random() * idx.length) | 0] : -1; };
    const pair = (ch, re) => { const c = pick(re); if (c >= 0) row[c] = row[COLS - 1 - c] = ch; };
    if (mut.id === 'patlama' && Math.random() < 0.5) pair('X', /[1-5]/);
    else if (mut.id === 'sel') row.splice(0, COLS, ...elementize(row, Math.random, 0.6));
    else if (mut.id === 'salgin') sprinkle(row, Math.random, 1, 0);
    else if (mut.id === 'ayna') { if (depth % 2) pair('Y', /[1-5]/); if (Math.random() < 0.3) pair('X', /[1-5]/); }
  }
  // Element row: bricks become one reactive pair, left half vs right half, so crossing the middle reacts.
  function elementize(row, rnd, p) {
    const pair = PAIRS[(rnd() * PAIRS.length) | 0];
    return row.map((ch, c) => (/[1-5XPR]/.test(ch) && rnd() < p ? pair[c < COLS / 2 ? 0 : 1] : ch));
  }

  // Turn up to nv bricks into viruses and na into magnets.
  function sprinkle(row, rnd, nv, na) {
    for (const [ch, n] of [['V', nv], ['A', na]]) for (let i = 0; i < n; i++) {
      const idx = row.map((x, c) => (/[1-5]/.test(x) ? c : -1)).filter((c) => c >= 0);
      if (idx.length) row[idx[(rnd() * idx.length) | 0]] = ch;
    }
    return row;
  }

  // ---------- rogue run ----------
  function rogueLevel(floor, rnd) {
    const act = Math.ceil(floor / 5), fl = (floor - 1) % 5 + 1, rows = [], d = floor * 4;
    if (fl === 5) { // boss floor: empty band + shield rows
      for (let i = 0; i < 5; i++) rows.push('............');
      for (let r = 0; r < 3; r++) rows.push((r === 1 ? elementize(rowChars(d + r, rnd), rnd, 0.6) : rowChars(d + r, rnd)).join(''));
      const kinds = act === 1 ? [0, 1, 4] : act === 2 ? [1, 2, 4] : [5]; // finale: Patient Zero
      return { name: T('lvl.act_boss', { n: act }), theme: 4, speed: Math.min(1.3, 1 + floor * 0.02), boss: true, rogue: true,
        bossKind: kinds[(rnd() * kinds.length) | 0], hpScale: [0.6, 0.8, 1][act - 1], rows: dropSealed(rows) };
    }
    rows.push('............');
    for (let r = 0; r < 8; r++) {
      let row = rowChars(d + r, rnd);
      if (r % 3 === 1) row = elementize(row, rnd, 0.7); // element rows every act
      if (act >= 2 && r % 3 === 2) sprinkle(row, rnd, 1, r === 5 ? 1 : 0); // Act 2+: enemy bricks
      rows.push(row.join(''));
    }
    const tilt = act >= 2 && fl === 3; // event floor: gravity on
    return { name: tilt ? T('lvl.tilt') : T('over.floor') + floor, theme: floor % 5, speed: Math.min(1.3, 1 + floor * 0.02), boss: false, rogue: true, gravity: tilt, rows: dropSealed(rows) };
  }
  function startRogue() {
    lives = 3; score = 0; nextLife = LIFE_AT.length; synSeen = {}; // no score-based extra lives in rogue
    deck = []; runRerolls = 1; runPhoenix = false; runKills = 0; midasN = 0; resetRunEconomy();
    const seed = (Date.now() % 2147483647) | 0;
    rogue = { seed, code: seed.toString(36).toUpperCase(), floor: 1 };
    save.rogue.runs++; writeSave();
    startRogueFloor(); // drawn behind the start pick; rebuilt from the same seed after it
    startOffer();
    showTip('rogue');
  }
  function startRogueFloor() { startLevel(0, rogueLevel(rogue.floor, mulberry32(rogue.seed + rogue.floor * 7919))); }
  function saveRogue() {
    save.rogue.best = Math.max(save.rogue.best, score);
    save.rogue.bestFloor = Math.max(save.rogue.bestFloor, Math.min(15, rogue.floor));
    writeSave();
  }
  function makeOffer() {
    const act = rogue ? Math.ceil(rogue.floor / 5) : 1 + Math.min(2, Math.floor(depth / 30));
    const wC = act >= 2 ? 60 : 70, wR = act >= 2 ? 30 : 25;
    const ok = (c) => !c.phase && (c.stack ? has(c.id) < c.stack : !has(c.id));
    const out = [];
    for (let i = 0; i < 3; i++) {
      const roll = Math.random() * 100, rar = roll < wC ? 'C' : roll < wC + wR ? 'R' : 'L';
      let pool = CARDS.filter((c) => ok(c) && !c.cursed && c.r === rar && !out.includes(c.id));
      if (!pool.length) pool = CARDS.filter((c) => ok(c) && !c.cursed && !out.includes(c.id));
      if (pool.length) out.push(pool[(Math.random() * pool.length) | 0].id);
    }
    const cursed = CARDS.filter((c) => c.cursed && ok(c)); // one slot may be a cursed legendary
    if (cursed.length && out.length === 3 && Math.random() < 0.3) out[2] = cursed[(Math.random() * cursed.length) | 0].id;
    return out;
  }
  function openOffer(from) {
    offer = { from, cards: makeOffer(), t: 0, title: from === 'rogue' ? T('over.floor') + (rogue.floor - 1) + T('offer.floor_cleared') : T('offer.card_time') };
    setScreen('card'); sfx('cardOpen');
  }
  function rerollOffer() { if (runRerolls > 0) { runRerolls--; offer.cards = makeOffer(); offer.t = 0; sfx('cardOpen'); } }
  function takeCard(id) {
    deck.push({ id, lv: rogueOn ? cardLevel(id) : 1 }); // card levels are Rogue-only
    if (id === 'glass') lives = Math.min(lives, 1);
    if (id === 'boomerang') boomLeft = cardV('boomerang'); // also when picked mid-run (Endless)
    if (deck.filter((e) => CARD[e.id].r === 'L').length >= 3) unlock('rogue_leg');
  }
  function pickCard(id) {
    if (!offer || fadeDir === 1) return; // a pick during the fade would be swallowed by go() after the card was taken
    if (id && offer.take === 2) { takeCard(id); sfx('cardPick'); offer.cards = offer.cards.filter((c) => c !== id); offer.take = 1; return; } // keep 2: first pick stays here
    if (id) { takeCard(id); sfx('cardPick'); showTip('deck'); }
    if (offer.from === 'start') go(() => { offer = null; applyPerk(); startRogueFloor(); setScreen('play'); });
    else if (offer.from === 'rogue') go(() => { offer = null; startRogueFloor(); setScreen('play'); });
    else { offer = null; setScreen('play'); }
  }

  // Endless boss arc: every 10 turns (paddle touches) one of 3 bosses in order, if no boss is up. Not in Weekend Mutations.
  function spawnArcBoss() {
    const kind = 6 + arcIdx % 3, tier = Math.floor(arcIdx / 3); arcIdx++;
    const hp = [30, 32, 40][kind - 6] + tier * 15;
    bosses = [{ kind, x: W / 2, y: BOSS_Y, w: kind === 8 ? 64 : 90, h: kind === 8 ? 44 : 38, t: 0, fireT: 3, flash: 0, dead: false, rage: false, hits: 0, vx: 55, phase: 0, hp, max: hp, arc: true }];
    for (const k of bricks) if (!k.dead && k.y < BRICK_TOP + 5 * (BH + GAP)) { k.dead = true; burst(k.x + k.w / 2, k.y + k.h / 2, brickColor(k), 4); } // clear the boss band
    startIntro(false);
  }
  function arcTurn(b) { // runs on every paddle touch
    if (endless && !mut && !intro && turnN % 10 === 0 && !bosses.some((o) => !o.dead)) spawnArcBoss();
    const boss = bosses.find((o) => !o.dead && o.arc);
    frostCrack = false;
    for (const o of balls) o.iced = false; // frozen balls thaw every turn
    if (!boss) return;
    if (boss.kind === 7) { // Parasite Queen: last turn's cocoons harden into 50-hp armour, then 3 new ones
      for (const k of bricks) if (!k.dead && k.type === 'K' && k.born < turnN) { k.type = 'n'; k.hp = k.max = 50; k.flash = 0.3; burst(k.x + k.w / 2, k.y + k.h / 2, '#c46bff', fxN(6), 90, 2); }
      const free = [];
      for (let r = 5; r <= 11; r++) for (let c = 0; c < COLS; c++) if (emptyCell(c, r)) free.push([c, r]);
      for (let i = 0; i < 3 && free.length; i++) {
        const [c, r] = free.splice((Math.random() * free.length) | 0, 1)[0], k = makeBrick('1', c, BRICK_TOP + r * (BH + GAP), r);
        k.type = 'K'; k.born = turnN; k.flash = 0.2; bricks.push(k);
      }
      sfx('virusSpread');
    } else if (boss.kind === 8) { // Frost Core: freeze up to 3 balls for this turn, never the last free one (or the one on the paddle)
      const free = balls.filter((o) => !o.dead && !o.stuck && o !== b);
      free.slice(0, Math.min(3, free.length)).forEach((o) => { o.iced = true; burst(o.x, o.y, '#bff3ff', fxN(6), 60, 2); });
      if (free.length) sfx('freeze');
    }
  }
  // Arc boss defeat: big hit-stop + shake, normal bricks cleared, +50 Toz (inside the run cap), a free top-mod card pick.
  function arcReward(b) {
    hitstop = Math.max(hitstop, reduceMotion ? 0.1 : 0.25); addShake(16, 'c');
    for (const k of bricks) if (!k.dead && (k.type === 'n' || k.type === 'K')) { k.dead = true; burst(k.x + k.w / 2, k.y + k.h / 2, brickColor(k), fxN(4), 140, 2); }
    const got = tozGain(50);
    lanePop(W / 2, H * 0.42, T('pop.arc_boss') + got + T('cur.dust_suf'), '#F5B700', 18, true);
    const pool = ['split', 'pierce', 'boomerang', 'well'].filter((id) => !has(id));
    for (let i = pool.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; } // shuffle: any 3 of the unheld mods
    if (pool.length) later(1.2, () => { if (ended) return; offer = { from: 'endless', cards: pool.slice(0, 3), t: 0, title: T('offer.boss_reward') }; setScreen('card'); sfx('cardOpen'); });
  }
  function spawnMiniBoss() {
    bosses = makeBosses(((depth / 25 - 1) % 4) * 5 + 5);
    for (const b of bosses) b.hp = b.max = Math.ceil(b.max * 0.4);
    for (const k of bricks) if (!k.dead && k.y < BRICK_TOP + 5 * (BH + GAP)) { k.dead = true; burst(k.x + k.w / 2, k.y + k.h / 2, brickColor(k), 4); } // clear the boss band
    startIntro(true);
  }
  // Boss intro: freezes play ~2.2 s (tap to skip) while the bosses slide in from above.
  function startIntro(mini) {
    intro = { t: 0, dur: 2.2, mini, kind: bosses[0].kind, beeps: 0 };
    for (const b of bosses) { b.born = levelTime; b.homeY = b.y; }
    sfx('bossHit'); addShake(6);
  }
  function updateIntro(dt) {
    intro.t += dt;
    const e = clamp((intro.t - 0.4) / 1.2, 0, 1), ease = 1 - Math.pow(1 - e, 3);
    for (const b of bosses) b.y = b.homeY - 150 * (1 - ease);
    if (intro.beeps < 3 && intro.t > 0.5 * (intro.beeps + 1)) { intro.beeps++; sfx('steel'); }
    if (intro.t >= intro.dur) { for (const b of bosses) b.y = b.homeY; intro = null; }
  }
  function skipIntro() { intro.t = Math.max(intro.t, intro.dur - 0.15); }

  function saveEndless() {
    lbSubmit(mut ? 'mutation' : 'endless');
    if (mut) { saveMut(); return; }
    save.endlessBest = Math.max(save.endlessBest, score);
    save.endlessDepth = Math.max(save.endlessDepth, depth);
    writeSave();
  }
  function endlessOver() {
    if (ended) return;
    ended = true; shots = []; flashRed = 0.6; addShake(12); sfx('lose'); vibrate(30);
    saveEndless(); payRun();
    later(1.0, () => { sfx('gameOver'); go(() => setScreen('over')); });
  }

  function resetBall() {
    const hot = has('hot'); // Hot Start: served balls start fire-infused
    balls = [{ x: paddle.x, y: PY - 6, vx: 0, vy: 0, r: 5, stuck: true, serve: true, off: 0, stuckT: 0, sq: 0, trail: [], inf: hot ? ['F'] : [], infHits: hot ? 3 : 0, walls: 0 }];
    called = null;
  }

  // ---------- bosses ----------
  function makeBosses(num, kindOverride) {
    // bossKind 0-4 picks a boss; anything else (and Patient Zero = 5 until phase B) keeps the old cycle
    const kind = Number.isInteger(kindOverride) && kindOverride >= 0 && kindOverride <= 5 ? kindOverride : ((Math.round(num / 5) - 1) % 4 + 4) % 4;
    const mk = (o) => Object.assign({ kind, x: W / 2, y: BOSS_Y, w: 96, h: 38, t: 0, fireT: 2.5, flash: 0, dead: false, rage: false, hits: 0, vx: 60, phase: 0 }, o);
    if (kind === 0) return [mk({ hp: 20, max: 20 })];
    if (kind === 1) return [mk({ hp: 35, max: 35, w: 84, h: 40, regenT: 6 })];
    if (kind === 2) return [mk({ hp: 25, max: 25, w: 60, h: 30, side: 1, fireT: 2 }), mk({ hp: 25, max: 25, w: 60, h: 30, side: -1, fireT: 3.75 })];
    if (kind === 4) return [mk({ hp: 45, max: 45, w: 80, h: 40, vx: 50, fireT: 2, dripT: 3 })];
    if (kind === 5) return [mk({ hp: 70, max: 70, w: 70, h: 44, fireT: 3, seedT: 3, gravT: 0 })];
    return [mk({ hp: 60, max: 60, w: 70, h: 40, ang: 0, beamT: 5, fireT: 3 })];
  }
  const bossRect = (b) => ({ x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h });
  function overlordPlates(b) {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const a = b.ang + i * Math.PI / 2;
      out.push({ x: b.x + Math.cos(a) * 70 - 9, y: b.y + Math.sin(a) * 30 - 6, w: 18, h: 12 });
    }
    return out;
  }
  function fireShot(x, y, vx, vy, o) { shots.push(Object.assign({ x, y, vx, vy, r: 5, t: 0, dead: false }, o)); }
  // A blob arcs into a random empty shield-row cell (rows 5-7) and becomes that element brick.
  function lobBlob(b, el) {
    const free = [];
    for (let r = 5; r <= 7; r++) for (let c = 0; c < COLS; c++) if (!brickAt(c, BRICK_TOP + r * (BH + GAP))) free.push([r, c]);
    if (!free.length) return;
    const [row, c] = free[(Math.random() * free.length) | 0];
    shots.push({ blob: 1, el, row, c, x: b.x, y: b.y + 10, x0: b.x, y0: b.y + 10, tx: GX + c * (BW + GAP) + BW / 2, ty: BRICK_TOP + row * (BH + GAP) + BH / 2, t: 0, r: 6, vx: 0, vy: 0, col: ELEM[el].col, dead: false });
  }

  function updateBoss(b, dt) {
    if (b.dead) return;
    const alive = bosses.filter((o) => !o.dead).length;
    const sp = (b.rage ? 1.5 : 1) * (b.kind === 2 && alive === 1 ? 1.5 : 1);
    b.t += dt * sp; b.flash = Math.max(0, b.flash - dt);
    if (!b.rage && b.hp <= b.max / 2 && b.kind !== 2) { b.rage = true; addShake(6); pop(b.x, b.y + 30, T('pop.rage'), '#ff4060', 16); }
    if (b.kind === 0) {
      b.x += b.vx * (b.rage ? 1.5 : 1) * dt;
      if (b.x < b.w / 2 + 6) { b.x = b.w / 2 + 6; b.vx = Math.abs(b.vx); }
      if (b.x > W - b.w / 2 - 6) { b.x = W - b.w / 2 - 6; b.vx = -Math.abs(b.vx); }
      b.y = BOSS_Y + Math.sin(b.t * 2) * 3;
      if ((b.fireT -= dt) <= 0) {
        b.fireT = 3;
        if (b.rage) { fireShot(b.x - 20, b.y + 16, 0, 160, { rock: 1, r: 6 }); fireShot(b.x + 20, b.y + 16, 0, 160, { rock: 1, r: 6 }); }
        else fireShot(b.x, b.y + 16, 0, 160, { rock: 1, r: 6 });
      }
    } else if (b.kind === 1) {
      b.x = W / 2 + Math.sin(b.t * 0.7) * 115; b.y = BOSS_Y + Math.sin(b.t * 1.4) * 14;
      if ((b.fireT -= dt) <= 0) {
        b.fireT = 4;
        for (let i = -1; i <= 1; i++) fireShot(b.x + i * 16, b.y + 18, i * 40, 120, { homing: 1, col: '#ffe14d' });
      }
      if (b.rage && deadRegen.length && (b.regenT -= dt) <= 0) {
        b.regenT = 6;
        const k = deadRegen.shift(); k.dead = false; k.hp = k.max; k.flash = 0.3; if (!bricks.includes(k)) bricks.push(k);
        burst(k.x + k.w / 2, k.y + k.h / 2, '#4dff88', 10);
      }
    } else if (b.kind === 2) {
      b.x = W / 2 + Math.sin(b.t) * 120 * b.side; b.y = BOSS_Y + Math.cos(b.t * 2) * 12 * b.side;
      if ((b.fireT -= dt) <= 0) { b.fireT = 3.5; fireShot(b.x, b.y + 14, 90, 150, { zig: 1, col: '#00e5ff' }); }
    } else if (b.kind === 4) { // The Cauldron: bobs side to side, lobs element blobs into the shield rows, drips acid
      b.x += b.vx * dt;
      if (b.x < b.w / 2 + 6) { b.x = b.w / 2 + 6; b.vx = Math.abs(b.vx); }
      if (b.x > W - b.w / 2 - 6) { b.x = W - b.w / 2 - 6; b.vx = -Math.abs(b.vx); }
      b.y = BOSS_Y + Math.sin(b.t * 2.2) * 5;
      if ((b.fireT -= dt) <= 0) {
        b.fireT = b.rage ? 3 : 4;
        const els = b.rage ? PAIRS[(Math.random() * PAIRS.length) | 0] : ['FIWEO'[(Math.random() * 5) | 0]]; // rage: always a reactive pair
        for (const el of els) lobBlob(b, el);
      }
      if ((b.dripT -= dt) <= 0) { b.dripT = 3; fireShot(b.x + rand(-18, 18), b.y + 20, 0, 150, { r: 4, col: '#9dff3c' }); }
    } else if (b.kind === 6 || b.kind === 8) { // Golem / Frost Core: slow sweep, aimed shots
      b.x += b.vx * (b.rage ? 1.4 : 1) * (b.kind === 8 ? 0.6 : 1) * dt;
      if (b.x < b.w / 2 + 6) { b.x = b.w / 2 + 6; b.vx = Math.abs(b.vx); }
      if (b.x > W - b.w / 2 - 6) { b.x = W - b.w / 2 - 6; b.vx = -Math.abs(b.vx); }
      b.y = BOSS_Y + Math.sin(b.t * 1.5) * 4;
      if ((b.fireT -= dt) <= 0) { b.fireT = b.rage ? 2.5 : 3.5; const a = Math.atan2(paddle.y - b.y, paddle.x - b.x); fireShot(b.x, b.y + b.h / 2, Math.cos(a) * 150, Math.sin(a) * 150, { col: b.kind === 8 ? '#bff3ff' : '#cfd8e6' }); }
    } else if (b.kind === 7) { // Parasite Queen: lazy figure-8
      b.x = W / 2 + Math.sin(b.t * 0.6) * 80; b.y = BOSS_Y + Math.sin(b.t * 1.2) * 8;
      if ((b.fireT -= dt) <= 0) { b.fireT = b.rage ? 3 : 4.5; fireShot(b.x, b.y + 20, rand(-30, 30), 120, { homing: 1, col: '#c46bff' }); }
    } else if (b.kind === 5) { // Patient Zero: pulsing figure-8, seeds viruses, homing spores, rage = gravity shifts
      b.x = W / 2 + Math.sin(b.t * 0.8) * 70; b.y = BOSS_Y + Math.sin(b.t * 1.6) * 10;
      if ((b.seedT -= dt) <= 0) { b.seedT = 5; seedViruses(2); }
      if ((b.fireT -= dt) <= 0) { b.fireT = b.rage ? 2.5 : 5; fireShot(b.x, b.y + 22, rand(-40, 40), 130, { homing: 1, col: '#9dff3c' }); }
      if (b.rage && gravityReady() && (b.gravT += dt) >= 8) { b.gravT = 0; queueShift(); }
    } else {
      b.x = W / 2 + Math.sin(b.t * 0.5) * 10; b.y = BOSS_Y + Math.sin(b.t * 1.3) * 4;
      b.ang += dt * (b.rage ? 2.4 : 1.2);
      if ((b.fireT -= dt) <= 0) {
        b.fireT = b.rage ? 2.5 : 4;
        const a0 = Math.atan2(paddle.y - b.y, paddle.x - b.x);
        for (let i = -2; i <= 2; i++) { const a = a0 + i * 0.22; fireShot(b.x, b.y + 20, Math.cos(a) * 170, Math.sin(a) * 170, { col: '#ff3cac' }); }
      }
      if (!beam && (b.beamT -= dt) <= 0) { b.beamT = 6; beam = { x: paddle.x, t: 0, hit: false }; }
    }
  }

  function damageBoss(b, dmg) {
    if (b.dead) return;
    if (b.kind === 5) dmg *= 1 - Math.min(0.6, 0.1 * virusCount()); // each living virus shields Patient Zero 10%
    if (b.kind === 8 && frostCrack) dmg *= 3; // Frost Core: shield cracked by a 50+ combo this turn
    b.hp -= dmg; b.flash = 0.1; b.hits++;
    addScore(100); sfx('bossHit'); addShake(4); hitstop = Math.max(hitstop, 0.06); vibrate(10);
    burst(b.x, b.y, BOSS_INFO[b.kind].c1, 8, 200);
    if (b.hits % 4 === 0) spawnPill(b.x, b.y + b.h / 2);
    if (b.hp <= 0) {
      b.dead = true; b.hp = 0;
      save.stats.bossKinds[b.kind] = true;
      if (bosses.every((o) => o.dead)) {
        unlock('boss_any');
        if (levelTime - (b.born || 0) < 30 && !levelAssisted) unlock('boss_fast');
        if (bossRush() >= 4) unlock('boss_all');
        if (save.stats.bossKinds[4] && save.stats.bossKinds[5]) unlock('boss_w2');
      }
      sfx('bossDie'); addShake(14); slowmo = 0.25; vibrate(40);
      const lvN = rogueOn && rogue ? rogue.floor : levelIdx + 1;
      if (!userLvl && !endless && lvN % 10 === 0 && bosses.every((o) => o.dead || o === b)) { // boss at level 10/20/30: climax, then the next biome
        climax = { x: b.x, y: b.y, t: 0 }; addShake(10, 'c');
        later(0.6, () => { climaxBiome = Math.min(2, biome() + 1); });
      }
      for (let i = 0; i < 4; i++) ring(b.x, b.y, i % 2 ? '#fff' : BOSS_INFO[b.kind].c1, 80 + i * 40);
      burst(b.x, b.y, BOSS_INFO[b.kind].c1, 70, 360, 5); burst(b.x, b.y, '#fff', 30, 260);
      if (bosses.every((o) => o.dead)) {
        addScore(5000); lanePop(W / 2, BOSS_Y + 40, T('pop.boss_down'), '#fff', 20);
        shots = []; beam = null;
        if (!userLvl) { const fr = b.arc ? 2 : 1; save.frags = Math.min(9999, save.frags + fr); writeSave(); pop(b.x, b.y + 40, '+' + fr + T('pop.frags'), '#7df0ff', 11); } // crafting drop
        if (save.cos.bossfin !== 'none') bossFin = { id: save.cos.bossfin, t: 0, x: b.x, y: b.y, ghosts: bricks.filter((k) => !k.dead).slice(0, 60).map((k) => ({ x: k.x, y: k.y, col: brickColor(k) })) };
        else { finCd = 0; triggerFinisher(); } // the normal finisher, if one is equipped
      }
      if (b.arc) arcReward(b);
      checkClear();
    }
  }

  // ---------- power-ups ----------
  function rollPower() {
    if (daily && dailyMod.id === 'lasers') return 'laser';
    let keysList = Object.keys(PW);
    if (goodStreak >= 3) keysList = keysList.filter((k) => !PW[k].good);
    const boost = endless ? Math.min(10, Math.floor(depth / 10)) : Math.max(0, levelIdx + 1 - 10); // bad share +1% per level after 10
    const weight = (k) => PW[k].w + (PW[k].good ? 0 : boost * PW[k].w / 17);
    let total = 0; keysList.forEach((k) => { total += weight(k); });
    let r = Math.random() * total;
    for (const k of keysList) { r -= weight(k); if (r <= 0) return k; }
    return keysList[0];
  }
  function spawnPill(x, y) {
    const n = has('midas') ? 2 : 1; // Midas: capsules x2, every 3rd one bad
    for (let i = 0; i < n; i++) {
      if (pills.length >= 2 * n) return;
      let type = rollPower();
      if (n > 1 && ++midasN % 3 === 0) type = Math.random() < 0.5 ? 'narrow' : 'fast';
      goodStreak = PW[type].good ? goodStreak + 1 : 0;
      pills.push({ x: x + (i - (n - 1) / 2) * 16, y, type, dead: false });
      showTip('pw_' + type);
    }
  }
  function applyPower(type, x) {
    const d = PW[type];
    addScore(d.good ? 100 : 250);
    if (++save.stats.pills >= 50) unlock('pills50');
    if (OPPOSITE[type] && effects[OPPOSITE[type]]) { delete effects[OPPOSITE[type]]; }
    else if (d.t) effects[type] = d.t;
    if (type === 'multi') {
      const src = balls.filter((b) => !b.stuck);
      if (!src.length && balls.length) { release(balls[0]); src.push(balls[0]); }
      for (const b of src) {
        for (const a of has('twinspark') ? [-0.35, 0.35, 0.7] : [-0.35, 0.35]) {
          if (balls.length >= 9) break;
          const c = Math.cos(a), s = Math.sin(a);
          balls.push({ x: b.x, y: b.y, vx: b.vx * c - b.vy * s, vy: b.vx * s + b.vy * c, r: b.r, stuck: false, serve: false, off: 0, stuckT: 0, sq: 0, trail: [],
            inf: (b.inf || []).slice(), infHits: b.infHits || 0, walls: 0 }); // splits copy the infusion
        }
      }
      if (balls.length >= 9) unlock('multi9');
    } else if (type === 'shield') shield = true;
    else if (type === 'life') {
      if (lives < lifeCap()) lives++; else addScore(1000);
      sfx('extraLife');
    }
    // AEGIS synergy: shield + extra life within 8 s of each other => shield regenerates once
    if ((type === 'life' && shield) || (type === 'shield' && levelTime - lastLifeT < 8)) shieldRegen = true;
    if (type === 'life') lastLifeT = levelTime;
    if (type !== 'life') sfx(d.good ? 'powerup' : 'powerdown');
    pop(x, PY - 18, d.good ? d.name + '!' : T('pop.uh_oh') + d.name, d.col, 14);
    ring(x, PY, d.col, 50);
  }

  // ---------- bricks ----------
  const GATES = 'QGH'; // prism + portal pair: the ball passes through them; they never take damage and don't block a clear
  const isGate = (k) => GATES.includes(k.type);
  function damageBrick(k, dmg) {
    if (k.dead || isGate(k)) return;
    if (k.type === 'S') {
      k.flash = 0.08; sfx('steel'); burst(k.x + k.w / 2, k.y + k.h / 2, '#dfe8ff', 4, 120, 2);
      if (has('fatigue')) { k.shp = (k.shp === undefined ? cardV('fatigue') : k.shp) - dmg; if (k.shp <= 0) destroyBrick(k); }
      return;
    }
    if (k.frozen > 0) { dmg = Math.max(dmg, k.hp); burst(k.x + k.w / 2, k.y + k.h / 2, '#e0f8ff', fxN(10), 140, 3); } // frozen: shatters on any hit
    k.hp -= dmg; k.flash = 0.08; k.regen = 0;
    combo += perfectOn ? (daily && dailyMod.id === 'onbeat' ? 3 : 2) : 1; // PERFECT BEAT: combo fills faster until the next paddle touch
    if (multiplier() >= 4) unlock('combo4');
    if (combo >= 50 && !frostCrack && bosses.some((o) => !o.dead && o.kind === 8)) { frostCrack = true; lanePop(W / 2, BOSS_Y + 50, T('pop.shield_broken'), '#00E5FF', 18, true); sfx('freeze'); }
    if (combo % 5 === 0) {
      sfx('combo', { pitch: Math.min(2, 1 + combo * 0.05) });
      lanePop(W / 2, H * 0.45, T('pop.combo_x') + multiplier(), '#ffe14d', Math.min(30, 16 + combo * 0.6));
    }
    if (k.hp <= 0) destroyBrick(k);
    else {
      addScore(10 * multiplier()); sfx('brickHard');
      burst(k.x + k.w / 2, k.y + k.h / 2, brickColor(k), 4, 100, 2);
    }
  }
  function destroyBrick(k) {
    if (isGate(k)) return; // prisms only leave through their own explosion
    k.dead = true;
    if (++save.stats.bricks >= 1000) unlock('bricks1000');
    runBricks++;
    if (ELEM[k.type]) { kazanAdd(1); masteryAdd(k.type); }
    if (k.type === 'F' && has('core')) {
      const ice = near(k.x + k.w / 2, k.y + k.h / 2, cardV('core')).filter((o) => o.type === 'I');
      if (ice.length) { cardFx('core', k.x + k.w / 2, k.y + k.h / 2); for (const o of ice) later(0.05, () => { if (!o.dead) { burst(o.x + o.w / 2, o.y + o.h / 2, '#FF4D2D', fxN(6), 90, 2); destroyBrick(o); } }); }
    }
    if (has('rod') && !rodDepth && Math.random() < cardV('rod')) {
      const n = near(k.x + k.w / 2, k.y + k.h / 2, 1).filter((o) => o !== k && o.type !== 'S');
      if (n.length) {
        const o = n[(Math.random() * n.length) | 0];
        arcs.push({ x1: k.x + k.w / 2, y1: k.y + k.h / 2, x2: o.x + o.w / 2, y2: o.y + o.h / 2, t: 0.3 }); cardFx('rod', o.x + o.w / 2, o.y + o.h / 2);
        later(0.05, () => { rodDepth++; try { damageBrick(o, 1); } finally { rodDepth--; } });
      }
    }
    if (!bricks.some((o) => !o.dead && o.type !== 'S' && Math.abs(o.y - k.y) < 3)) { // this break emptied its row
      rowClears = rowClears.filter((t) => levelTime - t < 0.6); rowClears.push(levelTime);
      if (has('icearmor') && rowClears.filter((t) => levelTime - t < 0.3).length === 2) { gravBlock = cardV('icearmor'); cardFx('icearmor', W / 2, k.y); lanePop(W / 2, k.y, T('pop.glacier_armor'), '#00E5FF', 13); }
      if (rowClears.length >= 4) { rowClears = []; triggerFinisher(); }
    }
    if (++bounceKills >= 10) unlock('bounce10'); // Tek Sekme: reset on every paddle/wall contact
    if (chainDepth) chainKills++;
    if (k.type === 'R') deadRegen.push(k);
    const cx = k.x + k.w / 2, cy = k.y + k.h / 2, col = brickColor(k);
    sinceTouch++;
    const pts = brickValue(k) * (nukeMult > 1 ? nukeMult : multiplier()); // nuke kills: x(stacks+2) instead of the combo multiplier
    addScore(pts); pop(cx, cy, '+' + Math.round(pts), col, 11);
    burst(cx, cy, col, 11); addShake(2); tozFrom = { x: cx, y: cy };
    sfx('brick', { pitch: Math.pow(2, MAJOR[clamp(combo - 1, 0, 7)] / 12) }); // combo climbs a major scale, capped at an octave
    if (k.type === 'I') { // ice shatters into crystal shards that fall to the floor and fade
      for (let i = 0; i < fxN(10) && parts.length < 800; i++) parts.push({ x: cx + rand(-10, 10), y: cy, vx: rand(-70, 70), vy: rand(-120, 0), life: rand(1.4, 2), max: 2, col: i % 2 ? '#e6f9ff' : '#9be8ff', size: rand(3, 5), g: 520, shard: true, rot: rand(0, 6) });
      sfx('foleyIce'); vibrate(8);
    } else if (k.type === 'F') sfx('foleyFire');
    else if (k.type === 'E') sfx('foleyZap');
    if (k.type === 'P' || Math.random() < 0.1) spawnPill(cx, cy);
    if (deck.length) {
      if (k.type === 'O' && has('slick') && Math.random() < cardV('slick')) spawnPill(cx, cy);
      if (has('lucky') && ++runKills % cardV('lucky') === 0) spawnPill(cx, cy);
      if (k.type === 'P' && has('bounty')) { addScore(cardV('bounty')); spawnPill(cx, cy); }
      if (has('bullet')) { if (levelTime - lastKillT < 0.25) bulletT = 1; lastKillT = levelTime; }
    }
    maybeSurprise(k, cx, cy, col);
    if (k.type === 'X') {
      sfx('explode'); addShake(6); hitstop = Math.max(hitstop, 0.04);
      ring(cx, cy, '#ff9a3c', 50); ring(cx, cy, '#fff', 30); burst(cx, cy, '#ff6a00', 24, 240, 4);
      if (!chainDepth) chainKills = 0;
      chainDepth++;
      blast(cx, cy, k);
      if (mutIs('ayna') && !mirrorCopying) { const mx = W - cx; ring(mx, cy, '#c9d3e6', 50); later(0.15, () => { mirrorCopying++; try { blast(mx, cy, null); } finally { mirrorCopying--; } }); }
      if (--chainDepth === 0 && chainKills >= 8) unlock('chain');
      mirrorCheck(colOf(k), rowOf(k), (tc) => { // a mirror replays the blast on the other side
        const x = GX + tc * (BW + GAP) + BW / 2;
        sfx('explode'); ring(x, cy, '#ff9a3c', 50); ring(x, cy, '#fff', 30); burst(x, cy, '#ff6a00', fxN(24), 240, 4);
        blast(x, cy, null);
      });
    }
    checkClear();
  }
  // X blast: 1 dmg to every non-steel brick in 3x3 (5x5 with Big Bang) around (cx, cy).
  function blast(cx, cy, self) {
    const rad = (has('bigbang') ? 2.2 : 1.2) * (mutIs('patlama') ? 2 : 1);
    for (const o of bricks) {
      if (o === self || o.dead || o.type === 'S') continue;
      if (Math.abs(o.x + o.w / 2 - cx) <= (BW + GAP) * rad && Math.abs(o.y + o.h / 2 - cy) <= (BH + GAP) * rad) damageBrick(o, 1);
    }
  }
  function brickColor(k) {
    if (k.type === 'S') return '#9a9483'; // desaturated grey-bronze
    if (k.type === 'X') return '#ff4a3a';
    if (k.type === 'P') return '#ffd23c';
    if (k.type === 'M') return '#b57bff';
    if (k.type === 'R') return k.hp >= 2 ? '#3dff9a' : '#a8ff6a';
    if (k.type === 'I') return masteryLv('I') >= 2 ? MLOOK.I[masteryLv('I') - 1] : k.hp >= 2 ? '#00E5FF' : '#8ff4ff';
    if (k.type === 'V') return '#7dff3c';
    if (k.type === 'A') return '#e23b4a';
    if (k.type === 'Y') return '#c9d3e6';
    if (k.type === 'Q') return '#dff4ff';
    if (k.type === 'K') return '#d7b8ff';
    if (k.type === 'G') return '#2f6bff';
    if (k.type === 'H') return '#ff8a2a';
    if (ELEM[k.type]) { const lv = masteryLv(k.type); return (MLOOK[k.type] && lv >= 2 && MLOOK[k.type][lv - 1]) || ELEM[k.type].col; }
    return HP_COL[clamp(k.hp, 1, 5) - 1];
  }
  function checkClear() {
    if (clearing || ended || endless) return;
    const done = level.boss ? bosses.length > 0 && bosses.every((b) => b.dead) : !bricks.some((k) => !k.dead && k.type !== 'S' && !isGate(k));
    if (!done) return;
    clearing = true; slowmo = Math.max(slowmo, 0.25); shots = []; beam = null;
    later(1.1, levelComplete);
  }
  function levelComplete() {
    if (!userLvl) { // custom levels can't farm these: a 2-brick level would make them trivial
      unlock('first_clear');
      if (levelBallsLost === 0) unlock('flawless');
      if (!levelBallHit && levelLaserHit) unlock('laser_only');
    }
    const lvlScore = score - levelStartScore;
    const bonusTime = Math.max(0, Math.round(120 - levelTime)) * 10;
    const clutchWin = !!(clutch && clutch.t > 0);
    const bonus = (1000 + 500 * lives + bonusTime) * (clutchWin ? 2 : 1);
    if (level.gravity && !userLvl && levelBallsLost === 0) unlock('tilt');
    if (clutchWin) { unlock('clutch'); lanePop(W / 2, H * 0.45, T('pop.clutch'), '#ffe14d', 18, true); }
    addScore(bonus);
    payRun();
    if (daily && save.daily.paid !== String(todayKey())) { save.daily.paid = String(todayKey()); save.toz += 250; note(T('toast.daily_dust')); seasonXp(120); } // outside the run cap
    if (!daily && !userLvl) seasonXp(level.boss ? 100 : rogueOn ? 30 : 50); // season XP: boss 100, Rogue floor 30, level 50
    const stars = levelLivesLost === 0 && lvlScore >= par ? 3 : levelLivesLost <= 1 ? 2 : 1;
    if (!userLvl) { piggyGain = Math.min(PIGGY_CAP - save.piggy, Math.floor(Math.max(0, save.kristal - levelKr) / 2)); save.piggy += piggyGain; } // 50% of this level's Kristal, capped
    if (daily) recordDaily();
    else if (userLvl) { if (edTest) unlock('architect'); }
    else if (rogueOn) { // rogue never touches campaign stars, unlocks or best
      rogue.floor++;
      if (rogue.floor > 15) { unlock('rogue_win'); if (deck.filter((e) => CARD[e.id].cursed).length >= 2) unlock('cursed'); }
      saveRogue();
    }
    else {
      save.stars[levelIdx] = Math.max(save.stars[levelIdx] || 0, stars);
      save.unlocked = Math.max(save.unlocked, Math.min(levelIdx + 1, LV().length - 1));
      save.best = Math.max(save.best, score);
      if (save.stars.filter((n) => n === 3).length >= 10) unlock('stars10');
      lbSubmit('campaign', { stars: save.stars.reduce((a, n) => a + (n || 0), 0) });
    }
    writeSave();
    sfx('levelClear');
    clearInfo = { stars, bonus, last: daily || userLvl || rogueOn || levelIdx >= LV().length - 1 };
    if (rogueOn && rogue.floor <= 15) { go(() => openOffer('rogue')); return; }
    go(() => { setScreen('clear'); clearT = 0; starsShown = 0; });
  }

  // ---------- brick surprises ----------
  const fxN = (n) => (reduceMotion ? Math.ceil(n / 3) : n);
  const liveBalls = () => balls.filter((b) => !b.stuck && !b.dead);
  function nearestBall(x, y) {
    let best = null, d = 1e9;
    for (const b of liveBalls()) { const e = Math.hypot(b.x - x, b.y - y); if (e < d) { d = e; best = b; } }
    return best;
  }
  // Closest live brick to k within r px (steel only if asked).
  function neighbour(k, r, steel) {
    let best = null, d = r;
    for (const o of bricks) {
      if (o === k || o.dead || (o.type === 'S' && !steel)) continue;
      const e = Math.hypot(o.x - k.x, o.y - k.y);
      if (e < d) { d = e; best = o; }
    }
    return best;
  }
  // Rotate a ball by a radians; fixAngle keeps it out of near-horizontal loops.
  function nudgeBall(b, a) {
    const c = Math.cos(a), s = Math.sin(a), vx = b.vx * c - b.vy * s;
    b.vy = b.vx * s + b.vy * c; b.vx = vx; fixAngle(b); b.sq = 1;
  }
  const onPaddle = (a, r) => a.y + r >= paddle.y && a.y - r <= paddle.y + paddle.h && Math.abs(a.x - paddle.x) <= paddle.w / 2 + r;
  const say = (x, y, txt, col) => lanePop(x, y - 22, txt, col || '#fff', 17, true);
  const canFun = (id, k) => !fun.some((a) => a.id === id) &&
    (id === 'frog' ? !!neighbour(k, 45) : id === 'sneeze' ? !!neighbour(k, 60, true) : true);
  function seeSurprise(id) {
    if (save.seenSurprises[id]) return;
    save.seenSurprises[id] = true; writeSave();
    const n = count(save.seenSurprises);
    if (n >= 5) unlock('fun5');
    if (n >= FUN.length) unlock('fun_all');
  }
  function maybeSurprise(k, x, y, col) {
    let id = funForce; funForce = null;
    if (!id) {
      if (intro || clearing || ended || funCd > 0 || fun.filter((a) => a.main).length >= FUN_MAX || Math.random() >= FUN_P) return;
      const pool = FUN.filter((f) => canFun(f.id, k));
      if (!pool.length) return;
      const fresh = pool.filter((f) => !save.seenSurprises[f.id]);
      const list = fresh.length && Math.random() < 0.5 ? fresh : pool; // lean toward ones the player hasn't met yet
      id = list[(Math.random() * list.length) | 0].id;
    } else if (!canFun(id, k)) return;
    const a = { id, main: true, x, y, t: 0, col, w: k.w, h: k.h };
    seeSurprise(id); // first, so a new achievement toast is already queued when the caption picks its lane
    const cap = FUN.find((f) => f.id === id).cap;
    if (id === 'chicken') { a.dir = x < W / 2 ? -1 : 1; a.egg = Math.random() < 0.5; sfx('cluck'); say(x, y, cap); }
    else if (id === 'face') { a.vx = rand(-50, 50); a.vy = -120; a.rot = 0; a.spin = rand(5, 8) * (Math.random() < 0.5 ? -1 : 1); sfx('boing'); say(x, y, cap, '#ffe14d'); }
    else if (id === 'party') {
      for (let i = 0; i < fxN(36) && parts.length < 800; i++) parts.push({ x, y, vx: rand(-150, 150), vy: rand(-280, -80), life: rand(0.9, 1.5), max: 1.5, col: HP_COL[i % 5], size: rand(2, 4), g: 170 });
      ring(x, y, '#ffe14d', 50); sfx('partyHorn'); say(x, y, cap, '#ff4fd8');
    }
    else if (id === 'frog') { a.to = neighbour(k, 45); a.x0 = x; a.y0 = y; sfx('boing'); say(x, y, cap, '#7dff3c'); }
    else if (id === 'pizza' || id === 'poop') { a.vy = 60; sfx(id === 'pizza' ? 'boing' : 'squeak', { pitch: id === 'pizza' ? 1.4 : 0.5 }); }
    else if (id === 'sneeze') a.k = neighbour(k, 60, true);
    else if (id === 'balloon') { a.vy = 0; sfx('squeak'); say(x, y, cap, col); }
    else if (id === 'ducks') { a.dir = Math.random() < 0.5 ? 1 : -1; a.x = a.dir > 0 ? -20 : W + 20; a.y = TOP + 14; sfx('quack'); say(W / 2, TOP + 52, cap, '#ffe14d'); }
    fun.push(a); funCd = FUN_CD; funCount++;
  }
  function updateFun(dt) {
    if (funCd > 0) funCd -= dt;
    paddle.puff = Math.max(0, paddle.puff - dt * 1.6);
    if (paddle.face && (paddle.face.t -= dt) <= 0) paddle.face = null;
    for (const a of fun) {
      const t = (a.t += dt);
      if (a.id === 'chicken') {
        if (t > 0.35) a.x += a.dir * 170 * dt;
        if (a.egg && t > 0.6) { a.egg = false; fun.push({ id: 'egg', x: a.x, y: a.y + 4, t: 0, vy: 40 }); sfx('cluck', { pitch: 1.3 }); }
        if (a.x < -30 || a.x > W + 30) a.dead = true;
      } else if (a.id === 'egg' || a.id === 'pizza' || a.id === 'poop') {
        a.vy = Math.min(a.id === 'egg' ? 220 : 150, a.vy + 300 * dt); a.y += a.vy * dt;
        if (onPaddle(a, 7)) {
          a.dead = true; paddle.sq = 1;
          if (a.id === 'egg') { addScore(250); pop(a.x, PY - 16, '+250', '#fff6c0', 13); sfx('cluck', { pitch: 1.5 }); burst(a.x, PY, '#fff6c0', fxN(10), 120, 2); }
          else if (a.id === 'pizza') { addScore(150); paddle.puff = 1; paddle.face = { k: 'yum', t: 1.3 }; say(paddle.x, PY, 'YUM!', '#ffe14d'); sfx('yum'); burst(a.x, PY, '#ffd23c', fxN(8), 100, 2); }
          else { paddle.puff = 0.5; paddle.face = { k: 'ew', t: 1.4 }; say(paddle.x, PY, 'EW!', '#a8ff6a'); sfx('splat'); burst(a.x, PY, '#8a5a2b', fxN(8), 90, 2); }
        } else if (a.y > H + 12) a.dead = true;
      } else if (a.id === 'face') {
        if (t > 0.45) { a.vy += 700 * dt; a.y += a.vy * dt; a.x += a.vx * dt; a.rot += a.spin * dt; }
        if (a.y > H + 30) a.dead = true;
      } else if (a.id === 'party') {
        if (t > 1.1) a.dead = true;
      } else if (a.id === 'frog') { // crouch 0.15 s, hop 0.5 s, land with 1 dmg, sit, poof
        const k = a.to, f = clamp((t - 0.15) / 0.5, 0, 1);
        a.x = a.x0 + (k.x + k.w / 2 - a.x0) * f; a.y = a.y0 + (k.y - 4 - a.y0) * f - Math.sin(f * Math.PI) * 30;
        if (f >= 1 && !a.hit) { a.hit = true; addShake(2); if (!k.dead) damageBrick(k, 1); }
        if (t > 1.2) { a.dead = true; burst(a.x, a.y, '#7dff3c', fxN(10), 110, 2); }
      } else if (a.id === 'ghost') {
        if (!a.said && t > 0.35) { a.said = true; say(a.x, a.y, T('fun.ghost.cap'), '#dfe8ff'); sfx('ghostBoo'); }
        const b = t > 0.3 && t < 1.9 ? nearestBall(a.x, a.y) : null;
        if (b) { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1; if (d > 16) { a.x += dx / d * 130 * dt; a.y += dy / d * 130 * dt; } }
        else a.y -= 35 * dt;
        if (t > 2.6) a.dead = true;
      } else if (a.id === 'sneeze') {
        const k = a.k;
        if (!k.dead) { a.x = k.x + k.w / 2; a.y = k.y + k.h / 2; a.kc = brickColor(k); }
        if (!a.said && t > 0.55) {
          a.said = true; say(a.x, a.y, T('fun.sneeze.cap'), '#bfffe0'); sfx('sneeze'); addShake(3);
          for (let i = 0; i < fxN(14) && parts.length < 800; i++) parts.push({ x: a.x, y: a.y + 5, vx: rand(-120, 120), vy: rand(20, 160), life: rand(0.3, 0.6), max: 0.6, col: '#dfffee', size: rand(1.5, 3) });
          for (const b of liveBalls()) nudgeBall(b, rand(0.12, 0.28) * (Math.random() < 0.5 ? -1 : 1));
        }
        if (t > 1.1) a.dead = true;
      } else if (a.id === 'balloon') {
        if (t > 0.3) { a.vy = Math.max(-150, a.vy - 160 * dt); a.y += a.vy * dt; a.x += Math.sin(t * 3) * 25 * dt; }
        if (a.y < -40) a.dead = true;
      } else if (a.id === 'ducks') {
        a.x += a.dir * 95 * dt;
        if (!a.q2 && t > 0.8) { a.q2 = true; sfx('quack', { pitch: 1.3 }); }
        if ((a.dir > 0 && a.x > W + 120) || (a.dir < 0 && a.x < -120)) a.dead = true;
      } else if (a.id === 'cat') { // pops up, swats the nearest ball when it comes close (or the air at 1.2 s), ducks back down
        if (!a.swat) {
          const b = nearestBall(a.x, a.y), d = b ? Math.hypot(b.x - a.x, b.y - a.y) : 1e9;
          if (t > 0.3 && (d < 70 || t > 1.2)) {
            a.swat = t; a.pa = b ? Math.atan2(b.y - a.y, b.x - a.x) : -Math.PI / 2 + rand(-0.6, 0.6);
            if (b && d < 90) nudgeBall(b, rand(0.15, 0.3) * (Math.random() < 0.5 ? -1 : 1));
            say(a.x, a.y, T('fun.cat.cap'), '#ffb86b'); sfx('meow');
          }
        } else if (t - a.swat > 0.7) a.dead = true;
      }
    }
    fun = fun.filter((a) => !a.dead);
  }

  // ---------- life / paddle hits ----------
  function loseLife() {
    if (ended || screen !== 'play') return; // run already over, or a card/game-over screen is up
    combo = 0; effects = {}; paddle.stun = 0; beam = null; levelBallsLost++;
    addShake(10); flashRed = 0.5; vibrate(30);
    burst(paddle.x, PY, '#ff4060', 30, 220);
    if (freeBall) { freeBall = false; lanePop(W / 2, H / 2, T('pop.free_ball'), '#fff', 18); sfx('powerdown'); resetBall(); return; }
    lives--; levelLivesLost++;
    sfx('lose'); hitstop = 0.12;
    if (lives <= 0) {
      ended = true; shots = [];
      if (endless) saveEndless(); else if (daily) recordDaily(); else if (rogueOn) saveRogue(); else if (userLvl) writeSave(); else { save.best = Math.max(save.best, score); writeSave(); }
      payRun();
      later(1.0, () => { sfx('gameOver'); go(() => setScreen('over')); });
    } else resetBall();
  }
  function stunPaddle() {
    paddle.stun = 1; combo = 0; addShake(5); vibrate(15);
    sfx('powerdown'); burst(paddle.x, PY, '#ffe14d', 16, 180);
    pop(paddle.x, PY - 20, T('pop.stunned'), '#ffe14d', 13);
  }

  // ---------- ball ----------
  function ballSpeed() {
    const ramp = 1 + Math.min(0.2, Math.floor(paddleHits / 10) * 0.02);
    return BASE_SPEED * (+level.speed || 1) * ramp * (effects.slow ? 0.7 : 1) * (effects.fast ? 1.35 : 1) * (daily && dailyMod.id === 'fast' ? 1.25 : 1)
      * (has('haste') ? 1.2 : 1) * (has('soft') && levelTime < cardV('soft') ? 0.8 : 1);
  }
  function release(b) {
    const sp = ballSpeed();
    const a = b.serve ? rand(-0.35, 0.35) : clamp(b.off / (paddle.w / 2), -1, 1) * 1.13;
    b.vx = Math.sin(a) * sp; b.vy = -Math.cos(a) * sp;
    b.stuck = false; b.serve = false;
  }
  // FAN CATCH synergy: every caught ball leaves together in an even spread (at least 3 balls).
  function fanLaunch() {
    const st = balls.filter((b) => b.stuck);
    if (!st.length) return;
    while (st.length < 3 && balls.length < 9) { const c = Object.assign({}, st[0], { trail: [], inf: (st[0].inf || []).slice() }); balls.push(c); st.push(c); }
    const sp = ballSpeed();
    st.forEach((b, i) => {
      const a = -0.7 + 1.4 * i / (st.length - 1);
      b.vx = Math.sin(a) * sp; b.vy = -Math.cos(a) * sp; b.stuck = false; b.serve = false;
    });
    sfx('launch'); ring(paddle.x, PY, PW.sticky.col, 70);
  }
  function launch() {
    if (synOn.fan && balls.some((b) => b.stuck)) { fanLaunch(); return; }
    let any = false;
    for (const b of balls) if (b.stuck) { release(b); any = true; }
    if (any) { const L = LAUNCHERS.find((o) => o.id === save.cos.launcher); sfx(L && L.snd ? L.snd : 'launch'); launcherKick(); }
  }
  // Launcher recoil: paddle dips, plus a style burst at the ball.
  function launcherKick() {
    const id = save.cos.launcher, b = balls[0];
    if (id === 'none' || !b) return;
    paddle.sq = 1;
    if (id === 'tesla') for (let i = 0; i < 5; i++) arcs.push({ x1: paddle.x + rand(-20, 20), y1: PY, x2: b.x + rand(-14, 14), y2: b.y - rand(10, 40), t: 0.25 });
    else if (id === 'dragon') { for (let i = 0; i < fxN(16) && parts.length < 800; i++) parts.push({ x: b.x + rand(-6, 6), y: PY - 4, vx: rand(-90, 90), vy: rand(10, 80), life: rand(0.3, 0.6), max: 0.6, col: i % 2 ? '#FFD166' : '#FF4D2D', size: rand(3, 5), g: -80 }); ring(b.x, PY - 6, '#FF4D2D', 30); }
    else if (id === 'astral') { ring(b.x, b.y, '#F5B700', 50); ring(b.x, b.y, '#a8c0ff', 34); }
  }
  // Aiming animation while a ball waits on the paddle.
  function drawLauncherAim() {
    const id = save.cos.launcher, b = balls.find((o) => o.stuck);
    if (id === 'none' || !b || intro) return;
    ctx.save();
    if (id === 'tesla') { // coil arcs from both paddle ends to the ball
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#E0AAFF'; ctx.lineWidth = 1.5;
      for (const sx of [paddle.x - paddle.w / 2 + 4, paddle.x + paddle.w / 2 - 4]) { ctx.beginPath(); ctx.moveTo(sx, PY + 2); for (let j = 1; j < 5; j++) ctx.lineTo(sx + (b.x - sx) * j / 5 + rand(-4, 4), PY + 2 + (b.y - PY - 2) * j / 5 - rand(2, 8)); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    } else if (id === 'dragon') { // flickering flame plume over the ball
      const f = 0.7 + 0.3 * Math.sin(time * 11); ctx.globalCompositeOperation = 'lighter';
      for (const [c, s2] of [['rgba(255,77,45,0.45)', 1], ['rgba(255,209,102,0.6)', 0.55]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(b.x - 9 * s2, b.y + 2); ctx.quadraticCurveTo(b.x, b.y - 26 * f * s2, b.x + 9 * s2, b.y + 2); ctx.closePath(); ctx.fill(); }
    }
    else if (id === 'astral') { ctx.strokeStyle = '#F5B700'; ctx.globalAlpha = 0.7; ctx.lineWidth = 1; ctx.translate(b.x, b.y); for (let i = 0; i < 2; i++) { ctx.rotate(time * (i ? -2 : 1.4)); ctx.beginPath(); ctx.ellipse(0, 0, 13 + i * 5, 5 + i * 2, 0, 0, Math.PI * 2); ctx.stroke(); } }
    ctx.restore();
  }
  function fixAngle(b) {
    const sp = Math.hypot(b.vx, b.vy) || 1, min = sp * 0.3;
    if (Math.abs(b.vy) < min) {
      b.vy = (b.vy < 0 ? -1 : 1) * min;
      b.vx = (b.vx < 0 ? -1 : 1) * Math.sqrt(sp * sp - min * min);
    }
  }
  function paddleHit(b) {
    const rel = clamp((b.x - paddle.x) / (paddle.w / 2), -1, 1);
    const a = rel * 1.13, sp = ballSpeed();  // 1.13 rad = 65 degrees
    b.vx = Math.sin(a) * sp; b.vy = -Math.cos(a) * sp; b.y = paddle.y - b.r;
    b.sq = 1; paddle.sq = 1; paddleHits++; b.walls = 0; bounceKills = 0;
    b.portalN = 0; b.boost = false; turnN++;
    arcTurn(b);
    if (turnN % 3 === 0) relocatePortals(); // portals move to a free cell every 3 turns
    if (has('pierce') && paddleHits % cardV('pierce') === 0) { b.pierce = true; cardFx('pierce', b.x, b.y); lanePop(b.x, PY - 30, T('pop.pierce'), '#2ef2ff', 12); }
    if (has('well') && wellCd <= 0) { wells.push({ x: b.x, y: PY - 30, t: cardV('well') }); wellCd = 4; cardFx('well', b.x, PY - 30); }
    if ((level.gravity || (daily && dailyMod.id === 'gravity') || mutIs('heyelan')) && ++gravHits >= (mutIs('heyelan') ? 5 : 6)) queueShift();
    if (endless && balls.length === 1) endlessHits++; // multi-ball would otherwise force rapid descents
    if (b.inf && b.inf.length && --b.infHits <= 0) b.inf = []; // infusion fades after 3 paddle touches
    if (has('ember') && paddleHits % cardV('ember') === 0) infuse(b, 'F');
    if (has('cold') && Math.abs(rel) >= cardV('cold')) infuse(b, 'I');
    checkBeat(b);
    const alone = balls.filter((o) => !o.dead && !o.stuck).length <= 1;
    if (chargeOn() && charge.locked) chargeTouch(); // locked: combo survives the touch
    else if (alone) {
      if (chargeOn() && combo > 0) cashCombo();
      if (thermalKeep) thermalKeep = false; // Termal Şok: this touch keeps the combo
      else { combo = has('keeper') && combo >= 10 ? Math.floor(combo / 2) : 0; if (!combo) thermalMult = 0; }
    }
    sinceTouch = 0;
    sfx('paddle');
    burst(b.x, paddle.y, THEMES[themeIdx].acc, 5, 90, 2);
    if (effects.sticky) { b.stuck = true; b.serve = false; b.off = b.x - paddle.x; b.stuckT = 0; }
  }

  // Returns true if the ball bounced on this axis.
  function collideAxis(b, axis, h) {
    if (axis === 'x' && b.vx === 0) return false; // no x motion: y pass handles the hit (avoids double damage)
    let bounced = false;
    for (const k of bricks) {
      if (k.dead || Math.abs(k.y + k.h / 2 - b.y) > 14 || Math.abs(k.x + k.w / 2 - b.x) > 20) continue;
      if (!circRect(b, k.x, k.y, k.w, k.h)) continue;
      if (isGate(k)) { if (b.skip !== k) gate(b, k); continue; }
      if (b.pierce && k.type !== 'S') { if (levelTime - (k.burnT || -1) > 0.15) { k.burnT = levelTime; ballHitBrick(b, k); } continue; } // Pierce: no bounce
      if (effects.fire && k.type !== 'S') { if (levelTime - (k.burnT || -1) > 0.15) { k.burnT = levelTime; ballHitBrick(b, k); } continue; } // 1 dmg per pass
      if (bounced) continue;
      const toward = axis === 'x' ? (b.vx > 0) === (b.x < k.x + k.w / 2) : (b.vy > 0) === (b.y < k.y + k.h / 2);
      if (!toward) continue;
      bounced = true;
      ballHitBrick(b, k);
    }
    for (const o of bosses) {
      if (o.dead) continue;
      const solids = o.kind === 3 ? overlordPlates(o) : [];
      for (const p of solids) {
        if (bounced || !circRect(b, p.x, p.y, p.w, p.h)) continue;
        const toward = axis === 'x' ? (b.vx > 0) === (b.x < p.x + p.w / 2) : (b.vy > 0) === (b.y < p.y + p.h / 2);
        if (toward) { bounced = true; sfx('steel'); burst(b.x, b.y, '#dfe8ff', 4, 120, 2); }
      }
      const r = bossRect(o);
      if (!bounced && circRect(b, r.x, r.y, r.w, r.h)) {
        const toward = axis === 'x' ? (b.vx > 0) === (b.x < o.x) : (b.vy > 0) === (b.y < o.y);
        if (toward) {
          bounced = true; levelBallHit = true;
          if (o.kind === 6 && axis === 'y' && b.y > o.y && !b.boost) { o.flash = 0.06; sfx('steel'); burst(b.x, b.y, '#ffffff', 5, 120, 2); pop(b.x, b.y - 10, T('pop.mirror'), '#cfd8e6', 10); } // mirror front: 0 damage
          else damageBoss(o, (effects.fire ? 2 : 1) * (has('glass') ? 2 : 1) * (b.boost ? 2 : 1));
          b.boost = false;
        }
      }
    }
    if (bounced) {
      if (axis === 'x') { b.x -= b.vx * h; b.vx = -b.vx; } else { b.y -= b.vy * h; b.vy = -b.vy; }
      b.sq = 1; fixAngle(b);
    }
    return bounced;
  }

  // Prism: split into 3 rays (incoming -30 / 0 / +30 deg), rays keep the infusion; 15 passes = explode.
  // Portal G -> H: exit at x1.5 speed, x2 damage on the first brick; max 3 passes per ball per turn, then transparent.
  function gate(b, k) {
    b.skip = k;
    if (k.type === 'Q') {
      k.passes++; k.flash = 0.12; sfx('mirrorCopy');
      const a = Math.atan2(b.vx, -b.vy), sp = Math.hypot(b.vx, b.vy);
      for (const d of [-Math.PI / 6, Math.PI / 6]) {
        if (balls.length >= BALL_CAP) break;
        const n = { x: b.x, y: b.y, vx: Math.sin(a + d) * sp, vy: -Math.cos(a + d) * sp, r: b.r, stuck: false, serve: false, off: 0, stuckT: 0, sq: 0, trail: [],
          inf: b.inf ? b.inf.slice() : [], infHits: b.infHits || 0, walls: 0, skip: k, boost: b.boost };
        fixAngle(n); balls.push(n);
      }
      burst(k.x + k.w / 2, k.y + k.h / 2, '#dff4ff', fxN(6), 90, 2);
      if (k.passes >= 15) { // explode: 1-cell shockwave, then gone
        k.dead = true; const cx = k.x + k.w / 2, cy = k.y + k.h / 2;
        sfx('explode'); ring(cx, cy, '#dff4ff', 50); burst(cx, cy, '#a8e8ff', fxN(20), 200, 3); blast(cx, cy, k); checkClear();
      }
    } else if (k.type === 'G') {
      if ((b.portalN || 0) >= 3) return; // anti-stuck: transparent for this ball until its next paddle touch
      const gs = bricks.filter((o) => !o.dead && o.type === 'G'), hs = bricks.filter((o) => !o.dead && o.type === 'H');
      const out = hs[gs.indexOf(k)] || hs[0];
      if (!out) return;
      const sp = Math.hypot(b.vx, b.vy) || 1, ox = out.x + out.w / 2, oy = out.y + out.h / 2;
      ring(k.x + k.w / 2, k.y + k.h / 2, '#2f6bff', 30);
      b.x = ox + b.vx / sp * 12; b.y = oy + b.vy / sp * 12; // just outside the exit, so a touching brick is still hit head-on b.trail = [];
      b.portalN = (b.portalN || 0) + 1; b.boost = true; b.skip = out;
      ring(ox, oy, '#ff8a2a', 30); sfx('infuse', { pitch: 0.7 });
    }
  }
  function drawPrismAim() {
    const b = balls.find((o) => o.stuck);
    if (!b || intro) return;
    const a = b.serve ? 0 : clamp(b.off / (paddle.w / 2), -1, 1) * 1.13;
    let x = b.x, y = b.y, dx = Math.sin(a) * 4, dy = -Math.cos(a) * 4, hit = null;
    for (let i = 0; i < 160 && !hit && y > TOP; i++) {
      x += dx; y += dy;
      if (x < 5 || x > W - 5) { dx = -dx; x = clamp(x, 5, W - 5); }
      const k = bricks.find((o) => !o.dead && x >= o.x - b.r && x <= o.x + o.w + b.r && y >= o.y - b.r && y <= o.y + o.h + b.r); // ball-wide ray
      if (k) { if (k.type === 'Q') hit = k; else break; }
    }
    if (!hit) return;
    const cx = hit.x + hit.w / 2, cy = hit.y + hit.h / 2, inA = Math.atan2(dx, -dy);
    ctx.save(); ctx.setLineDash([4, 4]); ctx.lineDashOffset = -time * 20; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.7;
    ctx.strokeStyle = '#dff4ff'; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(cx, cy); ctx.stroke();
    [-Math.PI / 6, 0, Math.PI / 6].forEach((d, i) => { ctx.strokeStyle = ['#ff4fd8', '#00e5ff', '#7dff3c'][i]; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(inA + d) * 90, cy - Math.cos(inA + d) * 90); ctx.stroke(); });
    ctx.restore();
  }
  function relocatePortals() {
    for (const k of bricks) {
      if (k.dead || (k.type !== 'G' && k.type !== 'H')) continue;
      const free = [];
      for (let r = 1; r <= 10; r++) for (let c = 0; c < COLS; c++) if (emptyCell(c, r)) free.push([c, r]);
      if (!free.length) continue;
      const [c, r] = free[(Math.random() * free.length) | 0];
      burst(k.x + k.w / 2, k.y + k.h / 2, brickColor(k), fxN(6), 80, 2);
      k.x = GX + c * (BW + GAP); k.y = BRICK_TOP + r * (BH + GAP); k.flash = 0.2;
    }
  }
  function drawGateGlyph(k, x, y, w, h) {
    const cx = x + w / 2, cy = y + h / 2;
    ctx.save();
    if (k.type === 'Q') { // prism: triangle with a rainbow edge + pass counter
      ctx.fillStyle = 'rgba(40,60,90,0.55)'; ctx.beginPath(); ctx.moveTo(cx, y + 1.5); ctx.lineTo(cx + 6, y + h - 1.5); ctx.lineTo(cx - 6, y + h - 1.5); ctx.closePath(); ctx.fill();
      ['#ff4d2d', '#ffd166', '#00e676', '#00e5ff', '#b829ff'].forEach((c, i) => { ctx.strokeStyle = c; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(cx + 4, cy - 1 + i); ctx.lineTo(x + w - 2, cy - 4 + i * 2); ctx.stroke(); });
      if (k.passes) text(String(15 - k.passes), x + 4, cy + 0.5, 6, '#14233a');
    } else { // portal: spinning ring
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.setLineDash([3, 2]); ctx.lineDashOffset = (k.type === 'G' ? -1 : 1) * time * 12;
      ctx.beginPath(); ctx.ellipse(cx, cy, 9, 4.5, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function updateBall(b, dt) {
    if (b.stuck) {
      b.off = clamp(b.off, -paddle.w / 2 + 4, paddle.w / 2 - 4);
      b.x = paddle.x + b.off; b.y = paddle.y - b.r - 0.5;
      b.stuckT += dt;
      if (synOn.fan && !b.serve) { if (b.stuckT > 1.5 || balls.every((o) => o.stuck)) fanLaunch(); return; }
      if (b.stuckT > (b.serve ? 3 : 2)) { release(b); sfx('launch'); }
      return;
    }
    const sp = ballSpeed() * (b.boost ? 1.5 : 1); // portal exit: x1.5 until the first brick
    if (magnetList.length) bendToMagnets(b, dt);
    for (const wl of wells) if (b.vy > 0 && Math.hypot(b.x - wl.x, b.y - wl.y) < 110) b.vy -= 900 * dt; // Gravity Well lifts falling balls
    if (synOn.swarm && b.vy > 0 && b.y > H * 0.4) b.vx += clamp((paddle.x - b.x) / 60, -1, 1) * sp * 2.5 * dt; // SWARM: home on the paddle
    const m = Math.hypot(b.vx, b.vy) || 1;
    b.vx = b.vx / m * sp; b.vy = b.vy / m * sp;
    const n = Math.max(1, Math.ceil(sp * dt / 3)), h = dt / n; // sub-steps of <=3px (ball r=5) so nothing tunnels
    for (let i = 0; i < n; i++) {
      b.x += b.vx * h;
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); wallBounce(b); }
      else if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); wallBounce(b); }
      else collideAxis(b, 'x', h);
      b.y += b.vy * h;
      if (b.y < TOP + b.r) { b.y = TOP + b.r; b.vy = Math.abs(b.vy); wallBounce(b); }
      else collideAxis(b, 'y', h);
      if (b.vy > 0 && b.y + b.r >= paddle.y && b.y - b.r <= paddle.y + paddle.h &&
          Math.abs(b.x - paddle.x) <= paddle.w / 2 + b.r) { paddleHit(b); if (b.stuck) return; }
      if (shield && b.vy > 0 && b.y + b.r >= SHIELD_Y) {
        b.y = SHIELD_Y - b.r; b.vy = -Math.abs(b.vy); shield = false;
        if (shieldRegen) { shieldRegen = false; shieldRegenT = 2; }
        sfx('wall'); ring(b.x, SHIELD_Y, '#39f', 70); burst(b.x, SHIELD_Y, '#39f', 20, 200);
      }
      if (b.y > H + 12) {
        if (boomLeft > 0 && !b.boomed) { // Boomerang: comes back up once, in an arc
          boomLeft--; b.boomed = true; b.y = H - 20; b.vy = -Math.abs(b.vy); b.vx = (b.x < W / 2 ? 1 : -1) * Math.abs(b.vy) * 0.6; fixAngle(b);
          cardFx('boomerang', b.x, b.y); ring(b.x, H - 20, '#ffd23c', 40); sfx('boing'); return;
        }
        b.dead = true; return;
      }
    }
    if (b.skip && (b.skip.dead || !circRect(b, b.skip.x - 3, b.skip.y - 3, b.skip.w + 6, b.skip.h + 6))) b.skip = null; // left the gate
    if (b.pierce && b.y < TOP + 14) b.pierce = false; // Pierce ends at the top row
    if (synOn.meteor && (b.zt = (b.zt || 0) + dt) > 0.1 && zones.length < 40) { b.zt = 0; zones.push({ x: b.x, y: b.y, t: 1.5, tick: 0.2 }); }
    const flame = effects.fire ? 0.6 : save.skin.ball === 'fire' ? 0.25 : 0; // fire-trail skin reuses the fireball embers
    if (Math.random() < flame && parts.length < 800)
      parts.push({ x: b.x, y: b.y, vx: rand(-30, 30), vy: rand(-30, 10), life: 0.35, max: 0.35, col: Math.random() < 0.5 ? '#ff8a2a' : '#ffe14d', size: rand(2, 4) });
  }
  function wallBounce(b) {
    bounceKills = 0;
    // tiny jitter breaks perfect repeating loops
    const a = rand(-0.03, 0.03), c = Math.cos(a), s = Math.sin(a);
    const vx = b.vx * c - b.vy * s; b.vy = b.vx * s + b.vy * c; b.vx = vx;
    fixAngle(b); b.sq = 1; sfx('wall');
    if (has('static') && ++b.walls >= 3) { b.walls = 0; infuse(b, 'E'); } // 3 wall bounces in a row
  }

  // ---------- elements: infusion + reactions ----------
  const infOf = (b) => (effects.fire && !(b.inf && b.inf.length) ? ['F'] : b.inf || []); // Fireball = permanent fire
  function infuse(b, el) {
    if (!b.inf) b.inf = [];
    if (!b.inf.includes(el)) {
      b.inf.push(el);
      while (b.inf.length > (has('prism') ? 2 : 1)) b.inf.shift();
      sfx('infuse'); burst(b.x, b.y, ELEM[el].ball, fxN(8), 90, 2); showTip('infuse'); masteryAdd(el);
    }
    b.infHits = 3;
  }
  // Every ball-vs-brick hit comes through here: same element refreshes, a different element reacts.
  function ballHitBrick(b, k) {
    b.walls = 0;
    if (k.type !== 'S') levelBallHit = true;
    const el = ELEM[k.type] ? k.type : null, cur = infOf(b);
    if (el && cur.length && !cur.includes(el)) {
      const a = cur[0];
      if (b.inf && b.inf.length) b.inf.shift(); // the older infusion is used up
      react(a, el, k, b, 0);
    } else {
      if (el && cur.includes(el)) b.infHits = 3;
      damageBrick(k, (has('glass') ? 2 : 1) * (b.boost ? 2 : 1));
      if (el && k.dead) infuse(b, el);
    }
    b.boost = false; // portal bonus is used by the first brick
    if (has('split') && ++splitHits % cardV('split') === 0 && balls.filter((o) => !o.dead).length < 4) { // Split Shot mini ball
      const a = Math.atan2(b.vx, -b.vy) + rand(-0.6, 0.6), sp = Math.hypot(b.vx, b.vy);
      balls.push({ x: b.x, y: b.y, vx: Math.sin(a) * sp, vy: Math.abs(Math.cos(a) * sp), r: 3.5, stuck: false, serve: false, off: 0, stuckT: 0, sq: 0, trail: [], inf: [], infHits: 0, walls: 0 });
      cardFx('split', b.x, b.y);
    }
    if (k.dead) resolveCalled(k);
  }
  const colOf = (k) => Math.round((k.x - GX) / (BW + GAP));
  function brickAt(c, y) { const x = GX + c * (BW + GAP); return bricks.find((o) => !o.dead && Math.abs(o.y - y) < 3 && Math.abs(o.x - x) < 14) || null; }
  const near = (x, y, n) => bricks.filter((o) => !o.dead && Math.abs(o.x + o.w / 2 - x) <= (BW + GAP) * (n + 0.2) && Math.abs(o.y + o.h / 2 - y) <= (BH + GAP) * (n + 0.2));
  // Damage from a reaction. Kills never react again, except with Chain Master (5 links).
  function rHit(o, dmg, C) {
    if (o.dead || o.type === 'S') return;
    const el = ELEM[o.type] ? o.type : null;
    damageBrick(o, o.type === 'V' && C.fire ? dmg * 2 : dmg); // fire is the cure
    if (o.dead && el && C.chain && C.link < 5 && el !== C.el) react(C.el, el, o, null, C.link + 1, C.copy);
  }
  function react(a, el, k, ball, link, copy) {
    const kind = REACT[[a, el].sort().join('')] || 'fizzle', R = RX[kind];
    const cx = k.x + k.w / 2, cy = k.y + k.h / 2;
    sfx(kind);
    lanePop(cx, cy - 12, R.cap, R.col, kind === 'fizzle' ? 12 : 18, kind !== 'fizzle');
    if (kind === 'fizzle') { addScore(50); burst(cx, cy, '#9aa0aa', fxN(14), 80, 3); if (!k.dead) damageBrick(k, 1); return kind; }
    combo += 3 + (mutIs('sel') ? 5 : 0);
    save.stats.react[kind] = true; unlock('react1');
    if (kind === 'steam' && has('thermal')) { thermalMult = Math.min(3, thermalMult + cardV('thermal')); thermalKeep = true; cardFx('thermal', cx, cy); lanePop(cx, cy + 14, 'x' + (1 + thermalMult).toFixed(1), '#FFD166', 13); }
    runReacts++;
    if (has('catalyst') && runReacts % cardV('catalyst') === 0) { // Katalizör Kazan: toughest brick -> 1-hp element
      const t = bricks.filter((o) => !o.dead && o !== k && o.type === 'n').sort((a, b) => b.hp - a.hp)[0];
      if (t) { const e2 = 'FIWEO'[(Math.random() * 5) | 0]; t.type = e2; t.hp = t.max = 1; t.flash = 0.3; cardFx('catalyst', t.x + t.w / 2, t.y + t.h / 2); }
    }
    reactLog = reactLog.filter((r2) => levelTime - r2.t < 0.5); reactLog.push({ t: levelTime, a, b: el });
    if (has('stone') && !tozBoost && new Set(reactLog.flatMap((r2) => [r2.a, r2.b])).size >= 3) { // Felsefe Taşı: Triple Reaction
      tozBoost = cardV('stone'); cardFx('stone', cx, cy); lanePop(W / 2, H * 0.36, T('pop.triple') + Math.round(tozBoost * 100) + '%', '#F5B700', 15, true);
    }
    if (kind === 'glacier' && has('abszero')) { // Mutlak Sıfır (adapted: the Glacier column freeze triggers it)
      const rows = [...new Set(bricks.filter((o) => !o.dead && o.type !== 'S').map((o) => o.y))];
      for (let n = 0; n < cardV('abszero') && rows.length; n++) {
        const y = rows.splice((Math.random() * rows.length) | 0, 1)[0];
        cardFx('abszero', W / 2, y + BH / 2); arcs.push({ x1: 0, y1: y + BH / 2, x2: W, y2: y + BH / 2, t: 0.4 });
        for (const o of bricks) if (!o.dead && o.type !== 'S' && Math.abs(o.y - y) < 3) later(0.1, () => { if (!o.dead) destroyBrick(o); });
      }
    }
    tozGain(5); kazanAdd(3);
    if (count(save.stats.react) >= 5) unlock('react_all');
    const C = { el, link: link || 0, chain: !!has('chainmaster'), copy: !!copy, fire: kind === 'steam' || kind === 'flame' || kind === 'plasma' };
    if (!copy) mirrorCheck(colOf(k), rowOf(k), (tc) => { // copies never re-mirror
      react(a, el, { x: GX + tc * (BW + GAP), y: k.y, w: BW, h: BH, dead: true, type: el }, null, 0, true);
      unlock('mirror');
    });
    if (!k.dead) destroyBrick(k);
    if (C.fire || kind === 'zap') for (const o of bricks) if (!o.dead && o.type === 'K') { burst(o.x + o.w / 2, o.y + o.h / 2, '#c46bff', fxN(6), 120, 2); destroyBrick(o); } // reactions burn cocoons
    if (C.fire) for (const pt of parts) if (pt.shard && Math.hypot(pt.x - cx, pt.y - cy) < 90) { // nearby ice shards flash to steam
      pt.shard = false; pt.puff = true; pt.col = Math.random() < 0.5 ? '#ffffff' : '#ffb070'; pt.g = -50; pt.vy = -rand(30, 70); pt.size *= 1.8; pt.life = pt.max = 0.7;
    }
    if (kind === 'steam') {
      ring(cx, cy, '#ffffff', 60); vibrate([30, 20, 20, 20, 10]);
      if (!reduceMotion) heat = { x: cx, y: cy, t: 0.5 };
      for (let i = 0; i < fxN(26) && parts.length < 800; i++) parts.push({ x: cx + rand(-22, 22), y: cy + rand(-10, 10), vx: rand(-40, 40), vy: rand(-90, -20), life: rand(0.5, 1), max: 1, col: '#e8f4ff', size: rand(3, 6), g: -30 });
      for (const o of near(cx, cy, 1)) rHit(o, 2, C);
    } else if (kind === 'zap') zapChain(k, cx, cy, C);
    else if (kind === 'flame') flameWave(k, C);
    else if (kind === 'glacier') {
      ring(cx, cy, '#9be8ff', 70);
      for (const o of bricks) if (!o.dead && o.type !== 'S' && Math.abs(o.x + o.w / 2 - cx) < 8) { o.frozen = 6; burst(o.x + o.w / 2, o.y + o.h / 2, '#bfefff', fxN(5), 60, 2); }
      addShake(6, 'y'); // a column freezes: vertical shake
    } else if (kind === 'plasma') { // reuses the Fireball timer; the ball now counts as fire
      effects.fire = Math.max(effects.fire || 0, 3);
      if (ball) { ball.inf = ['F']; ball.infHits = 3; }
      ring(cx, cy, '#ff4fd8', 60); burst(cx, cy, '#ff4fd8', fxN(20), 200, 3);
    }
    addShake(4); hitStop(0.08);
    for (const o of bosses) if (!o.dead && o.kind === 4 && Math.hypot(o.x - cx, o.y - cy) < 90) damageBoss(o, 3); // Cauldron hates chemistry
    if (has('philo')) {
      const n = bricks.filter((o) => !o.dead && o.type === 'n');
      if (n.length) { const o = n[(Math.random() * n.length) | 0]; o.type = 'P'; o.hp = o.max = 1; o.flash = 0.3; }
    }
    return kind;
  }
  // Chain Lightning: greedy nearest-hop through every W (and E with Conductor), 0.05 s per jump, max 12.
  function zapChain(k, cx, cy, C) {
    const kinds = has('conductor') ? 'WE' : 'W';
    const left = bricks.filter((o) => !o.dead && o !== k && kinds.includes(o.type)), path = [];
    let px = cx, py = cy;
    while (left.length && path.length < 12) {
      let bi = 0, bd = 1e9;
      left.forEach((o, i) => { const d = Math.hypot(o.x + o.w / 2 - px, o.y + o.h / 2 - py); if (d < bd) { bd = d; bi = i; } });
      const o = left.splice(bi, 1)[0];
      path.push({ o, x1: px, y1: py }); px = o.x + o.w / 2; py = o.y + o.h / 2;
    }
    let kills = 1;
    path.forEach((p, i) => later(0.05 * (i + 1), () => {
      const o = p.o, ox = o.x + o.w / 2, oy = o.y + o.h / 2;
      arcs.push({ x1: p.x1, y1: p.y1, x2: ox, y2: oy, t: 0.3 });
      if (!o.dead) { o.flash = 0.1; o.swell = 0.1; later(0.1, () => { if (!o.dead) { rHit(o, 99, C); if (o.dead) kills++; } }); }
      if (i === 0) vibrate([10, 40, 10]);
      if (has('conductor')) for (const n of near(ox, oy, 1)) if (n !== o) rHit(n, 1, C);
      sfx('zap', { pitch: 1 + i * 0.05 });
      if (i === path.length - 1 && kills >= 10) unlock('zap10');
    }));
    if (has('hv')) { // Yüksek Gerilim: +N extra jumps to the nearest bricks of any kind
      const extra = bricks.filter((o) => !o.dead && o !== k && o.type !== 'S' && !path.some((p) => p.o === o));
      extra.sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py));
      extra.slice(0, cardV('hv')).forEach((o, j) => later(0.05 * (path.length + j + 1), () => {
        const ox = o.x + o.w / 2, oy = o.y + o.h / 2;
        arcs.push({ x1: px, y1: py, x2: ox, y2: oy, t: 0.3 }); cardFx('hv', ox, oy);
        if (!o.dead) rHit(o, 99, C);
      }));
    }
  }
  // Flame Wave: runs both ways along the row (0.08 s per cell) until steel or the wall, then the row burns 3 s.
  function flameWave(k, C) {
    const c0 = colOf(k);
    const run = (y, dir, from) => {
      for (let i = from; ; i++) {
        const c = c0 + dir * i;
        if (c < 0 || c >= COLS) break;
        const o = brickAt(c, y);
        if (o && o.type === 'S') break;
        later(0.08 * Math.max(1, i), () => {
          const t = brickAt(c, y);
          if (t) rHit(t, 1, C);
          const fx = GX + c * (BW + GAP) + BW / 2, fy = y + BH / 2;
          for (let j = 0; j < fxN(5) && parts.length < 800; j++) parts.push({ x: fx + rand(-8, 8), y: fy, vx: rand(-20, 20), vy: rand(-110, -40), life: rand(0.3, 0.6), max: 0.6, col: j % 2 ? '#ffe14d' : '#ff7a1a', size: rand(2, 4), g: -60 });
        });
      }
    };
    run(k.y, -1, 1); run(k.y, 1, 1);
    burns.push({ y: k.y, t: 3, tick: 1 }); scorches.push({ y: k.y, t: 7 }); // charred for a round after the 3 s burn
    addShake(6, 'x');
    if (has('wildfire')) for (const dy of [-1, 1]) { const y = k.y + dy * (BH + GAP); run(y, -1, 0); run(y, 1, 1); } // no burn
  }
  // Called Shot: while the serve ball sits on the paddle, tap a brick to mark it.
  function tryCall(p) {
    if (called || !balls.some((b) => b.stuck && b.serve) || intro) return false;
    const k = bricks.find((o) => !o.dead && o.type !== 'S' && inRect(p, o));
    if (!k) return false;
    called = k; sfx('calledShot'); return true;
  }
  function resolveCalled(k) { // only the first brick the ball destroys counts
    if (!called) return;
    if (k === called) {
      addScore(1000); combo = Math.max(combo, 5);
      lanePop(k.x + k.w / 2, k.y, T('pop.called_it'), '#ff4060', 16, true);
      if (++save.stats.called >= 10) unlock('called');
    }
    called = null;
  }

  // ---------- phase B: enemy bricks + gravity ----------
  const rowOf = (k) => Math.round((k.y - BRICK_TOP) / (BH + GAP));
  const brickRC = (c, r) => brickAt(c, BRICK_TOP + r * (BH + GAP));
  const bossBand = () => bosses.some((o) => !o.dead);
  const emptyCell = (c, r) => c >= 0 && c < COLS && r >= (bossBand() ? 5 : 0) && r <= 11 && !brickRC(c, r);
  const virusCount = () => bricks.filter((k) => !k.dead && k.type === 'V').length;
  const virusCap = () => (bosses.some((o) => !o.dead && o.kind === 5) ? 16 : Math.min(20, Math.max(3, virusStart * 3))) * (mutIs('salgin') ? 2 : 1);
  function addVirus(c, r) {
    const k = makeBrick('V', c, BRICK_TOP + r * (BH + GAP), r);
    k.flash = 0.25; bricks.push(k); virusSeen = true; tipBricks([k]);
    burst(k.x + k.w / 2, k.y + k.h / 2, '#7dff3c', fxN(8), 90, 2);
  }
  function seedViruses(n) { // Patient Zero
    const free = [];
    for (let r = 5; r <= 11; r++) for (let c = 0; c < COLS; c++) if (emptyCell(c, r)) free.push([c, r]);
    for (let i = 0; i < n && free.length && virusCount() < 16; i++) { const [c, r] = free.splice((Math.random() * free.length) | 0, 1)[0]; addVirus(c, r); }
    if (n) sfx('virusSpread');
  }
  function updateEnemies(dt) {
    const paused = intro || grav || balls.every((b) => b.stuck && b.serve);
    // Virus: every 5 s each virus spawns one into an empty orthogonal cell, up to the cap
    const vs = bricks.filter((k) => !k.dead && k.type === 'V');
    if (virusSeen && !vs.length && !sterileDone && !virusCapped && !clearing) {
      sterileDone = true; addScore(2000); lanePop(W / 2, H * 0.42, T('pop.sterile'), '#7dff3c', 20, true); unlock('steril'); sfx('powerup');
    }
    if (vs.length && !paused && (virusT += dt) >= 5) {
      virusT = 0;
      let n = vs.length;
      const cap = virusCap();
      for (const v of vs) {
        if (n >= cap) break;
        const c = colOf(v), r = rowOf(v), opts = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].filter(([a, b]) => emptyCell(a, b));
        if (!opts.length) continue;
        const [a, b] = opts[(Math.random() * opts.length) | 0];
        addVirus(a, b); n++;
      }
      if (n >= cap) virusCapped = true;
      sfx('virusSpread');
    }
    // Magnet: every 4 s pulls the nearest movable brick in its row one cell closer
    magnetList = bricks.filter((k) => !k.dead && k.type === 'A');
    if (magnetList.length && !paused && (magnetT += dt) >= 4) {
      magnetT = 0;
      for (const m of magnetList) {
        const r = rowOf(m), mc = colOf(m);
        let best = null, bd = 99;
        for (const k of bricks) {
          if (k.dead || 'SMA'.includes(k.type) || rowOf(k) !== r) continue;
          const c = colOf(k), dir = Math.sign(mc - c);
          if (dir && Math.abs(mc - c) < bd && !brickRC(c + dir, r)) { bd = Math.abs(mc - c); best = { k, dir }; }
        }
        if (best) { best.k.x += best.dir * (BW + GAP); best.k.sx = (best.k.sx || 0) - best.dir * (BW + GAP); m.flash = 0.15; sfx('magnetPull'); }
      }
    }
    // Gravity warning: 1.5 s of arrow + chevrons and 3 ticks, then the slide
    if (grav) {
      grav.t += dt;
      if (grav.beeps < 3 && grav.t >= grav.beeps * 0.5) { grav.beeps++; sfx('gravityWarn'); }
      if (grav.t >= 1.5) { const d = grav.d; grav = null; doShift(d, 1); }
    }
  }
  // A magnet within 60 px turns the ball's heading toward it by up to 25 deg/s (speed unchanged).
  function bendToMagnets(b, dt) {
    for (const m of magnetList) {
      const dx = m.x + m.w / 2 - b.x, dy = m.y + m.h / 2 - b.y;
      if (dx * dx + dy * dy > 3600) continue;
      let d = Math.atan2(dy, dx) - Math.atan2(b.vy, b.vx);
      d = clamp(Math.atan2(Math.sin(d), Math.cos(d)), -0.436 * dt, 0.436 * dt);
      const c = Math.cos(d), s = Math.sin(d), vx = b.vx * c - b.vy * s;
      b.vy = b.vx * s + b.vy * c; b.vx = vx; fixAngle(b);
    }
  }
  // Mirror: an X blast or reaction within 2 cells is replayed at column 11-c after 0.15 s; 1 dmg to the mirror, max once/s.
  function mirrorCheck(c, r, replay) {
    if (mirrorCopying) return false;
    for (const m of bricks) {
      if (m.dead || m.type !== 'Y' || levelTime - (m.lastCopy || -9) < 1) continue;
      if (Math.max(Math.abs(colOf(m) - c), Math.abs(rowOf(m) - r)) > 2) continue;
      m.lastCopy = levelTime; m.flash = 0.25;
      const tc = COLS - 1 - c, tx = GX + tc * (BW + GAP) + BW / 2, ty = BRICK_TOP + r * (BH + GAP) + BH / 2;
      mirrorLines.push({ x1: m.x + m.w / 2, y1: m.y + m.h / 2, x2: tx, y2: ty, t: 0.7 });
      sfx('mirrorCopy');
      later(0.15, () => { mirrorCopying++; try { replay(tc); } finally { mirrorCopying--; } });
      damageBrick(m, 1);
      return true;
    }
    return false;
  }
  // Gravity shift: queued after 6 paddle hits on gravity levels (or by Patient Zero's rage).
  const gravityReady = () => !grav && !clearing && !ended;
  function queueShift() {
    if (!gravityReady()) return;
    if (gravBlock > 0) { gravBlock--; gravHits = 0; lanePop(W / 2, H * 0.45, T('pop.shift_frozen'), '#00E5FF', 14); return; } // Buzul Zırhı
    grav = { d: GRAV_DIRS[gravIdx++ % 4], t: 0, beeps: 0 }; gravHits = 0; showTip('grav');
  }
  // Bricks slide cell by cell to the wall, steel or another brick; S, M and A are anchors.
  // Rows 0-11 only (never into the paddle rows 12-13), and never into the boss band while a boss lives.
  function slideAll(dc, dr) {
    const rMin = bossBand() ? 5 : 0, occ = {}, live = bricks.filter((k) => !k.dead);
    for (const k of live) occ[rowOf(k) * 16 + colOf(k)] = k;
    const mov = live.filter((k) => !'SMAQGH'.includes(k.type));
    mov.sort((a, b) => (colOf(b) * dc + rowOf(b) * dr) - (colOf(a) * dc + rowOf(a) * dr)); // leading edge first
    let moved = 0;
    for (const k of mov) {
      let c = colOf(k), r = rowOf(k);
      if (r > 11 || r < rMin) continue;
      const c0 = c, r0 = r;
      delete occ[r * 16 + c];
      for (;;) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nc >= COLS || nr < rMin || nr > 11 || occ[nr * 16 + nc]) break;
        c = nc; r = nr;
      }
      occ[r * 16 + c] = k;
      if (c !== c0 || r !== r0) {
        const nx = GX + c * (BW + GAP), ny = BRICK_TOP + r * (BH + GAP);
        k.sx = (k.sx || 0) + k.x - nx; k.sy = (k.sy || 0) + k.y - ny; k.x = nx; k.y = ny; k.row = r; moved++;
      }
    }
    for (const b of balls) for (const k of live) { // a ball inside a slid brick goes to the brick's far edge, same velocity
      if (k.dead || !circRect(b, k.x, k.y, k.w, k.h)) continue;
      if (dc > 0) b.x = k.x + k.w + b.r; else if (dc < 0) b.x = k.x - b.r; else if (dr > 0) b.y = k.y + k.h + b.r; else b.y = k.y - b.r;
    }
    return moved;
  }
  // Runs of 3+ matching bricks in a row or column: same digit hp, same element, or same X/P/R/V.
  function findMatches() {
    const key = (k) => (k.type === 'n' ? 'n' + k.hp : 'XPRVFIWEO'.includes(k.type) ? k.type : null);
    const g = {}, hit = new Set(), runs = [], dirs = [0, 0];
    for (const k of bricks) if (!k.dead) g[rowOf(k) * 16 + colOf(k)] = k;
    const at = (c, r) => (c >= 0 && c < COLS ? g[r * 16 + c] : null);
    for (const [dc, dr] of [[1, 0], [0, 1]]) for (let r = 0; r < 14; r++) for (let c = 0; c < COLS; c++) {
      const k = at(c, r), kk = k && key(k);
      if (!kk) continue;
      const pk = at(c - dc, r - dr);
      if (pk && key(pk) === kk) continue; // only count from the start of a run
      let n = 1;
      while (at(c + dc * n, r + dr * n) && key(at(c + dc * n, r + dr * n)) === kk) n++;
      if (n >= 3) { runs.push(n); dirs[dc]++; for (let i = 0; i < n; i++) hit.add(at(c + dc * i, r + dr * i)); }
    }
    return { list: [...hit], runs, rowRuns: dirs[1], colRuns: dirs[0] };
  }
  function doShift(d, cascade) {
    const moved = slideAll(d[0], d[1]);
    if (!moved && cascade > 1) return;
    sfx('gravityShift'); addShake(4);
    later(0.3, () => {
      const m = findMatches();
      if (!m.list.length) return;
      m.runs.forEach((len) => addScore(100 * len * cascade));
      addShake(5, m.rowRuns >= m.colRuns ? 'x' : 'y');
      if (m.runs.length >= 3) hitStop(0.09); // 3+ lines cleared at once
      combo += 2;
      sfx('match', { pitch: 1 + cascade * 0.2 });
      lanePop(W / 2, H * 0.45, cascade > 1 ? T('pop.cascade') + cascade : T('pop.match'), '#7dff3c', 18, true);
      for (const k of m.list) if (!k.dead) destroyBrick(k); // elements in a match don't react; X still explodes
      if (has('leak')) for (const k of m.list) { // Yanıcı Sızıntı (adapted: match clusters stand in for placed L/T shapes)
        const c = colOf(k), r = rowOf(k) + 1;
        if (r <= 11 && emptyCell(c, r) && Math.random() < cardV('leak')) { const o = makeBrick('O', c, BRICK_TOP + r * (BH + GAP), r); o.flash = 0.2; bricks.push(o); cardFx('leak', o.x + o.w / 2, o.y + o.h / 2); }
      }
      if (cascade >= 3) unlock('landslide');
      else later(0.25, () => doShift(d, cascade + 1));
    });
  }

  // ---------- phase D: economy (LIVEOPS) ----------
  const note = (txt) => { notice = { txt, t: 2.5 }; };
  const RUN_TOZ_CAP = 300;
  // Toz earned inside a run (score + reactions) never exceeds 300; custom levels earn nothing.
  function tozGain(n) {
    if (userLvl || n <= 0) return 0;
    const g = Math.max(0, Math.min(Math.floor(n * (1 + tozBoost)), RUN_TOZ_CAP - runToz)); // Felsefe Taşı boost, cap unchanged
    runToz += g; save.toz += g;
    return g;
  }
  function payRun() { // 15 Toz per 1 000 new points since the last payout
    if (score > paidScore) { tozGain((score - paidScore) / 1000 * 15); paidScore = score; }
    writeSave();
  }
  const lbOn = () => { try { return !!(window.Backend && Backend.available); } catch (e) { return false; } };
  const lbPeriod = (mode) => (mode === 'daily' ? String(todayKey()) : mode === 'mutation' ? String(isoWeek(todayKey())) : '');
  function lbStart(mode) {
    runNonce = null; runStartMs = Date.now(); runBricks = 0;
    if (!lbOn()) return; // offline: local bests only, no network
    try { Backend.startRun({ mode, period: lbPeriod(mode), guestId: save.guestId }).then((r) => { runNonce = r && r.ok ? r.nonce : null; }); } catch (e) { /* ignore */ }
  }
  // Sends the run summary once per nonce. The server recomputes plausibility and re-checks the name (client checks are a convenience only).
  function lbSubmit(mode, extra) {
    if (!lbOn() || !runNonce || userLvl) return;
    const nc = nameCheck(save.name);
    if (!nc.ok) return; // a name the filter rejects is never sent
    const s = Object.assign({ mode, period: lbPeriod(mode), runId: runNonce, guestId: save.guestId, name: nc.name, score, depth: endless ? depth : 0,
      level: levelIdx + 1, stars: 0, durationMs: Date.now() - runStartMs, bricks: runBricks }, extra || {});
    runNonce = null;
    try { Backend.submitScore(s).then(() => { board = null; }); } catch (e) { /* ignore */ }
  }
  function resetRunEconomy() { runReacts = 0; tozBoost = 0; runToz = 0; paidScore = 0; runAssisted = false; reviveRun = false; mut = null; runPerk = ''; mutXpDone = false; finNext = 25000; }
  // Card levels (Rogue only): L1->2 200, L2->3 500, L3->4 1 200 Toz.
  // Upgrade cost from level lv to lv+1, by rarity (user table): C 150/350/800/1800, R 300/700/1600/3500, L 600/1400/3200/7000.
  const UPGC = { C: [150, 350, 800, 1800], R: [300, 700, 1600, 3500], L: [600, 1400, 3200, 7000] };
  const upgCost = (id, lv) => UPGC[CARD[id].r][lv - 1];
  const topUpKr = (missing) => Math.max(1, Math.ceil(missing / 15)); // converter rate 100 Kristal = 1 500 Toz
  function upgradeCard(id) {
    const lv = cardLevel(id);
    if (lv >= MAXLV || save.toz < upgCost(id, lv)) return false;
    save.toz -= upgCost(id, lv); save.cards[id] = lv + 1;
    if (lv + 1 >= 4) unlock('card4');
    writeSave(); sfx('powerup'); note(CARD[id].name + ' -> L' + (lv + 1));
    return true;
  }
  function topUpAndUpgrade(id) { // "Eksik Tozu X Kristal ile tamamla"
    if (cardLevel(id) >= MAXLV) return;
    const lv = cardLevel(id), k = topUpKr(upgCost(id, lv) - save.toz);
    if (save.kristal < k) return;
    save.kristal -= k; save.toz += k * 15; upgradeCard(id);
  }
  // Rewards adapter (js/adapters.js): tokens first, then Toz at a doubling price per local day.
  try { if (window.Rewards && Rewards.attach) Rewards.attach({ save: () => save, dayKey: () => String(todayKey()), write: writeSave }); } catch (e) { /* adapters missing */ }
  const rwQuote = (kind) => { try { return window.Rewards ? Rewards.quote(kind) : { ok: false }; } catch (e) { return { ok: false }; } };
  const rwLabel = (q) => (q.via === 'token' ? '1 JETON' : q.via === 'toz' ? q.cost + ' TOZ' : '-');
  function rwGrant(kind, fn) { try { if (window.Rewards) Rewards.grant(kind).then((r) => { if (r && r.ok) fn(); }); } catch (e) { /* ignore */ } }
  // Son Şans: 1 per level (campaign), 1 per act (rogue), 1 per run (endless); never in Daily or custom levels.
  function canRevive() {
    if (daily || userLvl || mut) return false;
    if (rogueOn) return rogue.revAct !== Math.ceil(rogue.floor / 5);
    return endless ? !reviveRun : !reviveLevel;
  }
  function doRevive() { // counts as a lost life: no 3 stars, no Untouchable, no Speedrun
    if (rogueOn) rogue.revAct = Math.ceil(rogue.floor / 5); else if (endless) reviveRun = true; else reviveLevel = true;
    runAssisted = levelAssisted = true;
    const live = bricks.filter((k) => !k.dead && k.type !== 'S');
    const ys = [...new Set(live.map((k) => k.y))].sort((a, b) => b - a).slice(0, endless ? 3 : 2); // lowest rows / nearest the danger line
    for (const k of live) if (ys.includes(k.y)) { k.dead = true; burst(k.x + k.w / 2, k.y + k.h / 2, brickColor(k), fxN(5), 120, 3); }
    lives = 1; ended = false; clearing = false; shots = []; beam = null; timers = []; charge = { locked: false, stacks: 0 };
    resetBall(); setScreen('play');
    lanePop(W / 2, H * 0.45, T('pop.last_chance'), '#7dff3c', 22, true); sfx('extraLife');
  }
  // Kazan: element bricks +1 essence, reactions +3, capacity 100, then a 6 h real-clock brew.
  const BREW_MS = 6 * 3600 * 1000;
  function kazanState() {
    const z = save.kazan, n = nowMs();
    if (z.brewStart && n < z.brewStart) z.brewStart = n; // clock went backwards: never grant early
    if (!z.brewStart) return { st: 'fill' };
    const left = z.brewStart + BREW_MS - n;
    return left <= 0 ? { st: 'ready', left: 0 } : { st: 'brew', left };
  }
  function kazanAdd(n) {
    if (userLvl || save.kazan.brewStart) return; // essence during a brew is lost
    save.kazan.ess = Math.min(100, save.kazan.ess + n); showTip('kazan');
    if (save.kazan.ess >= 100) { save.kazan.brewStart = nowMs(); lanePop(W / 2, H * 0.4, T('pop.cauldron_full'), '#b26bff', 16, true); writeSave(); }
  }
  const kazanSpeedCost = () => { const st = kazanState(); return st.st === 'brew' ? 10 * Math.ceil(st.left / 3600000) : 0; };
  function kazanSpeed() {
    const c = kazanSpeedCost();
    if (!c || save.kristal < c) return;
    save.kristal -= c; save.kazan.brewStart = nowMs() - BREW_MS; writeSave(); sfx('powerup'); note(T('toast.cauldron_ready'));
  }
  function kazanOpen() { // 300-500 Toz always, 70% 3-6 shards, 30% +1 card level (maxed card -> 20 Kristal)
    if (kazanState().st !== 'ready') return;
    const out = [], toz = 300 + Math.floor(Math.random() * 201);
    save.toz += toz; out.push('+' + toz + T('cur.dust_suf'));
    if (Math.random() < 0.7) { const sh = 3 + Math.floor(Math.random() * 4); save.shards += sh; out.push('+' + sh + T('kazan.out_shards')); }
    if (Math.random() < 0.3) {
      const pool = CARDS.filter((c) => !c.phase), d = pool[(Math.random() * pool.length) | 0];
      if (cardLevel(d.id) >= MAXLV) { save.kristal += 20; out.push(d.name + T('kazan.max_bonus')); }
      else { save.cards[d.id] = cardLevel(d.id) + 1; out.push(d.name + ' -> L' + save.cards[d.id]); if (save.cards[d.id] >= 4) unlock('card4'); }
    }
    save.kazan = { ess: 0, brewStart: 0 }; kazanResult = out;
    unlock('brew1'); seasonXp(40); writeSave(); sfx('levelClear');
  }
  // Login calendar: first open of each local day; a missed day resets to day 1 unless freezes cover it.
  const CAL = [null, ['toz', 100, '100 TOZ'], ['tok', 1, '1 JETON'], ['kr', 15, '15 KRİSTAL'], ['toz', 150, '150 TOZ'], ['sh', 5, '5 PARÇA'], ['toz', 200, '200 TOZ'], ['kr', 50, '50 KRİSTAL']];
  const calLabel = (r) => r[1] + ' ' + T('w.' + { toz: 'dust', tok: 'token', kr: 'crystal', sh: 'shards' }[r[0]]);
  const calDue = () => { const t = String(todayKey()), l = save.cal.last; return l !== t && !(l && +t < +l); }; // backwards clock: nothing due
  function calClaim() {
    if (!calDue()) return null;
    const l = save.cal.last;
    const day = !l ? 1 : coverMissed(l) ? save.cal.day % 7 + 1 : 1;
    save.cal.day = day; save.cal.last = String(todayKey());
    const r = CAL[day];
    if (r[0] === 'toz') save.toz += r[1]; else if (r[0] === 'kr') save.kristal += r[1]; else if (r[0] === 'sh') save.shards += r[1];
    else save.tokens.n = Math.min(5, save.tokens.n + 1);
    if (day === 7) { save.cal.got7 = true; unlock('cal7'); } // Simya Topu skin (first cycle) + 50 Kristal
    seasonXp(20);
    writeSave(); sfx('powerup');
    return { day, reward: calLabel(r) + (day === 7 ? ' + ' + T('skin.ball.simya', null, 'SIMYA TOPU') : '') };
  }
  // Shop: 3 daily offers seeded by YYYYMMDD + guestId, stored in the save, refreshed only when the day moves forward.
  function hashStr(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function shopRefresh() {
    const t = String(todayKey());
    if (save.shop.day === t || (save.shop.day && +t < +save.shop.day)) return;
    const rnd = mulberry32(hashStr(t + save.guestId)), pool = ['shards', 'token', 'card'], offers = [{ kind: 'free', n: 100 }];
    for (let i = 0; i < 2; i++) {
      const kind = pool.splice((rnd() * pool.length) | 0, 1)[0];
      if (kind === 'shards') offers.push({ kind, n: 10, cost: 40, cur: 'kr' });
      else if (kind === 'token') offers.push({ kind, n: 1, cost: 150, cur: 'toz' });
      else { const cs = CARDS.filter((c) => !c.phase); offers.push({ kind, id: cs[(rnd() * cs.length) | 0].id }); }
    }
    save.shop = { day: t, offers, bought: [] }; writeSave();
  }
  function offerInfo(o) {
    if (o.kind === 'free') return { title: T('shop.free') + o.n + T('cur.dust_suf'), cost: 0, cur: '', ok: true };
    if (o.kind === 'shards') return { title: o.n + T('shop.shards10'), cost: o.cost, cur: 'kr', ok: save.kristal >= o.cost };
    if (o.kind === 'token') return { title: T('shop.token1'), cost: o.cost, cur: 'toz', ok: save.toz >= o.cost && save.tokens.n < 5, cap: save.tokens.n >= 5 };
    if (o.kind === 'card' && CARD[o.id]) {
      const lv = cardLevel(o.id), real = upgCost(o.id, Math.min(lv, MAXLV - 1)), cost = Math.round(real * 0.8); // -20% of the real Toz price
      return { title: CARD[o.id].name + ' -> L' + Math.min(MAXLV, lv + 1), cost, real, cur: 'toz', ok: lv < MAXLV && save.toz >= cost, max: lv >= MAXLV };
    }
    return { title: '?', cost: 0, cur: '', ok: false };
  }
  function buyOffer(i) {
    const o = save.shop.offers[i], f = o && offerInfo(o);
    if (!f || !f.ok || save.shop.bought.includes(i)) return;
    if (f.cur === 'kr') save.kristal -= f.cost; else if (f.cur === 'toz') save.toz -= f.cost;
    if (o.kind === 'free') save.toz += o.n;
    else if (o.kind === 'shards') save.shards += o.n;
    else if (o.kind === 'token') save.tokens.n = Math.min(5, save.tokens.n + 1);
    else if (o.kind === 'card') { save.cards[o.id] = cardLevel(o.id) + 1; if (save.cards[o.id] >= 4) unlock('card4'); }
    save.shop.bought.push(i); writeSave(); sfx('powerup'); note(T('toast.got') + f.title);
  }
  function convert() { // 100 Kristal -> 1 500 Toz, one way
    if (save.kristal < 100) return;
    save.kristal -= 100; save.toz += 1500; writeSave(); sfx('powerup'); note(T('toast.convert'));
  }

  // ---------- phase D3: season, cosmetics, mutations, daily puzzle ----------
  // Simya Günlüğü: fixed 30-day windows from 2027-01-01 (local), so every device agrees on the id without a server.
  const seasonDay = () => dayDiff(20270101, todayKey());
  const seasonId = () => Math.floor(seasonDay() / 30);
  const seasonLeft = () => 30 - (seasonDay() - seasonId() * 30);
  const STIER = 400;
  const seasonTier = () => Math.min(30, Math.floor(save.season.xp / STIER));
  const ROMAN = { 10: 'I', 20: 'II', 30: 'III' };
  function tierReward(t) {
    const perk = { 5: 'piroman', 15: 'hidrolog', 25: 'kaotik' }[t];
    if (perk) return { k: 'perk', id: perk, label: T('season.perk') + PERKS[perk].name };
    if (t % 10 === 0) return { k: 'frame', id: 's' + t, label: T('season.frame') + ROMAN[t] + (t === 30 ? T('season.trail') : '') };
    const n = 100 + (t % 3) * 100;
    return { k: 'toz', n, label: n + T('season.toz') };
  }
  function claimTier(t) {
    if (t > seasonTier() || save.season.claimed.includes(t)) return false;
    const r = tierReward(t);
    if (r.k === 'toz') save.toz += r.n;
    else if (r.k === 'perk') save.perks[r.id] = true;
    else { save.cos.owned['frame:' + r.id] = true; if (t === 30) save.cos.owned['trail:season'] = true; }
    save.season.claimed.push(t); writeSave();
    return true;
  }
  // A new season auto-claims the old season's earned free rewards, then starts at 0 XP. A backwards clock changes nothing.
  function seasonCheck() {
    if (!isObj(save.season)) save.season = { id: null, xp: 0, claimed: [] }; // defensive: never let a bad season object stop the hub
    const id = seasonId(), z = save.season;
    if (z.id === id || (z.id !== null && id < z.id)) return;
    if (z.id !== null) for (let t = 1; t <= seasonTier(); t++) claimTier(t);
    save.season = { id, xp: 0, claimed: [] }; writeSave();
  }
  function seasonXp(n) {
    seasonCheck();
    const before = seasonTier();
    save.season.xp = Math.min(30 * STIER, save.season.xp + n);
    const t = seasonTier();
    if (t > before) note(T('toast.season_tier') + t + '!');
    if (t >= 30) unlock('season30');
    writeSave();
  }
  // Cosmetics: kind is set | music | trail | frame. Owned items equip; tapping the equipped trail/frame takes it off.
  const owns = (kind, id) => { const it = COS[kind].find((o) => o.id === id); return !!it && ((!it.cost && !it.season && !it.fuse) || !!save.cos.owned[kind + ':' + id]); };
  function useCos(kind, id) {
    const it = COS[kind].find((o) => o.id === id);
    if (!it) return false;
    if (!owns(kind, id)) {
      if (it.season || it.fuse || !it.cost) return false;
      const shards = kind === 'trail' || kind === 'frame';
      if ((shards ? save.shards : save.kristal) < it.cost) return false;
      if (shards) save.shards -= it.cost; else save.kristal -= it.cost;
      save.cos.owned[kind + ':' + id] = true; sfx('powerup'); note(T('toast.got') + it.name);
    } else if (save.cos[kind] === id && (kind === 'trail' || kind === 'frame')) id = COS[kind][0].id;
    save.cos[kind] = id;
    if (kind === 'music') applyMusic();
    if (kind === 'pack') { try { if (window.SFX && SFX.setPack) SFX.setPack(id); } catch (e) { /* ignore */ } }
    writeSave();
    return true;
  }
  function applyMusic() { try { if (window.SFX && SFX.setStyle) SFX.setStyle(save.cos.music); } catch (e) { /* ignore */ } }
  const cosCol = (kind) => { const it = COS[kind].find((o) => o.id === save.cos[kind]); return it && it.col; };
  // Permanent 2nd Rogue starting card slot.
  function buySlot2() {
    if (save.slot2 || save.kristal < 500) return;
    save.kristal -= 500; save.slot2 = true; writeSave(); sfx('powerup'); note(T('toast.slot2'));
  }
  // Weekend Mutations: Fri 00:00 - Sun 23:59 local. ISO week (yyyyww) of the date picks the rule set.
  function isoWeek(k) {
    const d = keyDate(k); d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7); // Thursday of this ISO week
    const y = d.getFullYear(), j4 = new Date(y, 0, 4);
    return y * 100 + 1 + Math.round((Math.round((d - j4) / 86400000) - 3 + (j4.getDay() + 6) % 7) / 7);
  }
  const weekendOn = () => [5, 6, 0].includes(keyDate(todayKey()).getDay());
  const curMut = () => MUTS[isoWeek(todayKey()) % MUTS.length];
  const mutIs = (id) => !!mut && mut.id === id;
  const mutLeft = () => { const d = keyDate(todayKey()); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (7 - d.getDay()) % 7 + 1) - new Date(nowMs()); };
  function startMutation() {
    const m = curMut();
    startEndless(m);
    if (m.id === 'cam') { lives = 1; nextLife = LIFE_AT.length; }
    showTip('mutation');
  }
  function saveMut() { // own weekly best + local tiers
    const wk = isoWeek(todayKey());
    if (save.mut.week !== wk) save.mut = { week: wk, best: 0, tiers: 0, played: save.mut.played };
    save.mut.best = Math.max(save.mut.best, score);
    MUT_TIERS.forEach(([pts, kr], i) => { if (score >= pts && !(save.mut.tiers & (1 << i))) { save.mut.tiers |= 1 << i; save.kristal += kr; note(T('toast.mut_tier') + kr + T('cur.crystal_sp')); } });
    if (!save.mut.played.includes(mut.id)) save.mut.played.push(mut.id);
    if (save.mut.played.length >= 3) unlock('mutant');
    if (!mutXpDone) { mutXpDone = true; seasonXp(60); }
    writeSave();
  }
  // Daily Simya Bulmacası: the date seed also draws 3 starting cards (common/rare, never cursed), L1 for everyone.
  function dailyCards(key) {
    const rnd = mulberry32((key * 31 + 7) | 0), pool = CARDS.filter((c) => !c.phase && !c.cursed && c.r !== 'L'), out = [];
    while (out.length < 3) out.push(pool.splice((rnd() * pool.length) | 0, 1)[0].id);
    return out;
  }
  const fmtPts = (n) => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  function shareText() {
    const k = todayKey(), d = String(k % 100).padStart(2, '0') + '.' + String(Math.floor(k / 100) % 100).padStart(2, '0') + '.' + Math.floor(k / 10000);
    return T('daily.share_prefix') + d + ' — ' + fmtPts(dailyBestToday()) + T('daily.share_points') + ' — ' + dailyCards(k).map((id) => CARD[id].name).join(', ') + ' — ' + location.origin;
  }
  // Score card drawn on an offscreen canvas (no network). The frame is the equipped profile frame (gold with the season III frame).
  function shareCard() {
    const c = document.createElement('canvas'); c.width = 600; c.height = 800;
    const g = c.getContext('2d'), k = todayKey(), fc = cosCol('frame') || '#8a6d3b';
    g.fillStyle = '#0D0F14'; g.fillRect(0, 0, 600, 800);
    g.fillStyle = '#161A23'; g.fillRect(40, 40, 520, 720);
    g.strokeStyle = fc; g.lineWidth = 10; g.strokeRect(30, 30, 540, 740);
    g.strokeStyle = '#F5B700'; g.globalAlpha = 0.12; g.lineWidth = 2; g.beginPath(); g.arc(300, 420, 220, 0, Math.PI * 2); g.arc(300, 420, 150, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
    const t = (s2, y, size, col) => { g.font = '800 ' + size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s2, 300, y); };
    t(T('daily.title'), 110, 44, '#F5B700'); t(fmtKey(k), 160, 28, '#ffffff');
    t(fmtPts(dailyBestToday()), 300, 96, '#ffffff'); t(T('daily.points'), 370, 28, 'rgba(255,255,255,0.6)');
    dailyCards(k).forEach((id, i) => t(CARD[id].name, 470 + i * 50, 30, '#c9a3ff'));
    ['FIWEO', '12345'].forEach((row, r) => row.split('').forEach((ch, j) => { // a row of gems, drawn with the same brick code
      const b = makeBrick(ch, 0, 0, 0), col = brickColor(b); g.fillStyle = col; g.globalAlpha = 0.9; g.fillRect(140 + j * 66, 640 + r * 40, 60, 28); g.globalAlpha = 1; g.strokeStyle = '#8a6d3b'; g.lineWidth = 2; g.strokeRect(140 + j * 66, 640 + r * 40, 60, 28);
    }));
    t(save.name, 200, 26, '#F5B700');
    t('BRICKBLAST', 740, 22, 'rgba(255,255,255,0.5)');
    return c;
  }
  // navigator.share, falling back to the clipboard, then to a prompt.
  function shareDaily() {
    const txt = shareText(), done = () => unlock('share');
    const ask = () => { try { window.prompt(T('prompt.copy_score'), txt); done(); } catch (e) { /* ignore */ } };
    const clip = () => { try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => { note(T('toast.share_copied')); done(); }, ask); else ask(); } catch (e) { ask(); } };
    const textOnly = () => { try { if (navigator.share) navigator.share({ text: txt }).then(done, (e) => { if (!e || e.name !== 'AbortError') clip(); }); else clip(); } catch (e) { clip(); } };
    try { // with the score card image when the platform can share files; otherwise the PNG is saved and the text copied
      shareCard().toBlob((blob) => {
        const file = blob && typeof File === 'function' ? new File([blob], 'simya-bulmacasi.png', { type: 'image/png' }) : null;
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], text: txt }).then(done, (e) => { if (!e || e.name !== 'AbortError') textOnly(); });
        else {
          if (blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'simya-bulmacasi.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
          textOnly();
        }
      }, 'image/png');
    } catch (e) { textOnly(); }
    return txt;
  }
  // Rogue start: pick 1 of 3 commons (slot 2: keep 2), plus at most one unlocked season perk.
  function startOffer() {
    const pool = CARDS.filter((c) => !c.phase && c.r === 'C'), cards = [];
    while (cards.length < 3) cards.push(pool.splice((Math.random() * pool.length) | 0, 1)[0].id);
    offer = { from: 'start', cards, t: 0, title: T('offer.start_card'), take: save.slot2 ? 2 : 1 };
    setScreen('card'); sfx('cardOpen'); showTip('start');
  }
  function applyPerk() {
    runPerk = save.perk && save.perks[save.perk] ? save.perk : '';
    if (runPerk === 'piroman') { if (!has('hot')) takeCard('hot'); lives = 2; }
    else if (runPerk === 'hidrolog') { if (!has('rain')) takeCard('rain'); runRerolls = 0; }
    else if (runPerk === 'kaotik') {
      const cs = CARDS.filter((c) => !c.phase && c.r === 'C' && !has(c.id)), cu = CARDS.filter((c) => c.cursed);
      takeCard(cs[(Math.random() * cs.length) | 0].id); takeCard(cu[(Math.random() * cu.length) | 0].id);
    }
  }
  function cyclePerk() {
    const ids = [''].concat(Object.keys(PERKS).filter((k) => save.perks[k]));
    save.perk = ids[(ids.indexOf(save.perk) + 1) % ids.length]; writeSave();
  }

  // ---------- phase C: overcharge ----------
  // Unlocked after clearing L20; always on in Rogue and Endless.
  const chargeOn = () => rogueOn || endless || save.unlocked >= 20;
  const nukeNeed = () => Math.max(2, 3 - has('overclock')); // Overclock: 1 fewer stack
  function cashCombo() {
    addScore(20 * combo); sfx('combo', { pitch: 1 + Math.min(combo, 20) * 0.03 });
    if (combo >= 3) pop(paddle.x, PY - 26, T('pop.cash') + 20 * combo, '#ffe14d', 12);
  }
  // Pill tap / second finger / C / right-click. Never moves the paddle or launches the ball.
  function chargeTap() {
    if (!chargeOn() || screen !== 'play' || intro || ended) return false;
    if (!charge.locked) {
      if (combo < 5) { sfx('click', { pitch: 0.6 }); return false; }
      charge.locked = true; charge.stacks = 0; sfx('chargeLock'); ring(PILL.x + PILL.w / 2, PILL.y + PILL.h / 2, '#ff4060', 40);
      return true;
    }
    if (charge.stacks >= nukeNeed()) { detonate(); return true; }
    sfx('click', { pitch: 0.6 });
    return false;
  }
  // While locked: a touch after 4+ broken bricks adds a stack, a touch after none removes one; at 4 it auto-detonates.
  function chargeTouch() {
    if (charge.stacks >= 4) { detonate(); return; }
    if (sinceTouch >= 4) { charge.stacks++; sfx('chargeStack', { pitch: 1 + charge.stacks * 0.2 }); }
    else if (sinceTouch === 0) {
      charge.stacks--;
      if (charge.stacks < 0) { charge.locked = false; charge.stacks = 0; cashCombo(); combo = 0; } // stalled: the lock cashes out
    }
  }
  function detonate() {
    const n = charge.stacks, b = balls.find((o) => !o.stuck && !o.dead) || balls[0];
    const x = b ? b.x : paddle.x, y = b ? b.y : PY;
    charge = { locked: false, stacks: 0 };
    shock(x, y, n);
    const c = clamp(Math.round((x - GX - BW / 2) / (BW + GAP)), 0, COLS - 1), r = Math.round((y - BRICK_TOP - BH / 2) / (BH + GAP));
    mirrorCheck(c, r, (tc) => shock(GX + tc * (BW + GAP) + BW / 2, y, n, true));
    cashCombo(); combo = 0;
    unlock('nuke'); if (n >= 4) unlock('nuke4');
  }
  // NÜKLEER shockwave: 3 stacks = 3 dmg within 140 px; 4 stacks = 2 dmg to the whole board and steel within 140 px breaks.
  // Bosses take 10 + 5 per stack. Kills score x (stacks + 2).
  function shock(x, y, n, copy) {
    nukeMult = n + 2;
    for (const o of bricks) {
      if (o.dead) continue;
      const d = Math.hypot(o.x + o.w / 2 - x, o.y + o.h / 2 - y);
      if (o.type === 'S') { if (n >= 4 && d <= 140) destroyBrick(o); }
      else if (n >= 4) damageBrick(o, 2);
      else if (d <= 140) damageBrick(o, 3);
    }
    for (const o of bosses) if (!o.dead) damageBoss(o, 10 + 5 * n);
    if (has('overpress') && !copy) { // Aşırı Basınç: every enemy brick dies; L5 +50 Toz
      for (const o of bricks) if (!o.dead && 'VAY'.includes(o.type)) { cardFx('overpress', o.x + o.w / 2, o.y + o.h / 2); destroyBrick(o); }
      if (cardV('overpress')) tozGain(cardV('overpress'));
    }
    nukeMult = 1;
    hitstop = Math.max(hitstop, 0.12); addShake(14, 'c'); nukeFlash = 0.45; sfx('nuke'); vibrate(60);
    for (let i = 0; i < 3; i++) ring(x, y, i === 1 ? '#ffe14d' : '#fff', n >= 4 ? 260 + i * 80 : 140 + i * 30);
    burst(x, y, '#ffe14d', fxN(50), 380, 5);
    if (!copy) lanePop(W / 2, H * 0.4, T('pop.nuke_combo'), '#ffe14d', 26, true);
  }
  function chargeLost() {
    const n = charge.stacks;
    if (n >= 3) unlock('greedy');
    score = Math.max(levelStartScore, score - 1000 * n);
    charge = { locked: false, stacks: 0 }; combo = 0;
    sfx('chargeLost'); lanePop(W / 2, H * 0.45, n ? T('pop.charge_lost_n') + 1000 * n : T('pop.charge_lost'), '#ff4060', 18, true);
  }

  // ---------- phase C: rhythm ----------
  const beatPhase = () => { try { return window.SFX && SFX.beatPhase ? SFX.beatPhase() : -1; } catch (e) { return -1; } };
  const bpm = () => (window.SFX && SFX.bpm) || 124;
  // PERFECT BEAT: paddle hit within +-60 ms of a quarter note (Metronome x2, On Beat daily x1.5).
  function checkBeat(b) {
    const ph = beatPhase();
    let ok = false;
    if (ph >= 0) {
      const off = Math.min(ph, 1 - ph) * 60 / bpm(), win = 0.06 * (has('metronome') ? 2 : 1) * (daily && dailyMod.id === 'onbeat' ? 1.5 : 1) * (mutIs('ritim') ? 2 : 1);
      ok = off <= win;
      beatLog.push(+ph.toFixed(3)); if (beatLog.length > 20) beatLog.shift();
    }
    perfectOn = ok;
    if (ok) {
      perfT = 0.35; sfx('perfectBeat'); pop(b.x, PY - 14, T('pop.perfect'), '#ffd23c', 11); showTip('beat');
      if (++perfStreak >= 8) unlock('beat8');
    } else perfStreak = 0;
  }

  // ---------- main update ----------
  function update(dt) {
    if (ended) return;
    levelTime += dt;
    // paddle
    const dir = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    if (paddle.stun > 0) paddle.stun -= dt;
    else if (dir) paddle.x += dir * KEY_SPEED * dt;
    const tw = PADDLE_W * (1 + cardV('wide') * has('wide')) * (effects.wide ? 1.5 : effects.narrow ? 0.6 : 1);
    paddle.w += (tw - paddle.w) * Math.min(1, dt * 10);
    if (autoPilot && balls.length) { const b = balls.reduce((m, o) => (o.y > m.y ? o : m)); paddle.x = b.x + (Math.random() - 0.5) * paddle.w * 0.8; } // debug only
    paddle.x = clamp(paddle.x, paddle.w / 2, W - paddle.w / 2);
    paddle.sq = Math.max(0, paddle.sq - dt * 6);
    // timed effects
    for (const k in effects) { effects[k] -= dt; if (effects[k] <= 0) delete effects[k]; }
    updateSynergies(dt);
    if (shieldRegenT > 0 && (shieldRegenT -= dt) <= 0) { shield = true; ring(W / 2, SHIELD_Y, '#39f', 120); pop(W / 2, SHIELD_Y - 20, T('pop.shield_restored'), '#39f', 13); sfx('powerup'); }
    // bricks
    for (const k of bricks) {
      if (k.dead) continue;
      k.flash = Math.max(0, k.flash - dt);
      if (k.swell > 0) k.swell -= dt;
      if (k.frozen > 0) k.frozen -= dt;
      if (k.sx) k.sx = Math.abs(k.sx) < 0.5 ? 0 : k.sx * (1 - Math.min(1, dt * 14)); // slide animation
      if (k.sy) k.sy = Math.abs(k.sy) < 0.5 ? 0 : k.sy * (1 - Math.min(1, dt * 14));
      if (k.type === 'M') {
        const ox0 = k.x; k.x += k.vx * dt;
        let blocked = k.x < GX || k.x + k.w > W - GX;
        if (!blocked) for (const o of bricks) if (o !== k && !o.dead && o.row === k.row && k.x < o.x + o.w && k.x + k.w > o.x) { blocked = true; break; }
        if (blocked) { k.x = ox0; k.vx = -k.vx; }
      } else if (k.type === 'R' && k.hp < k.max) {
        k.regen += dt;
        if (k.regen >= 4) { k.hp++; k.regen = 0; k.flash = 0.15; burst(k.x + k.w / 2, k.y + k.h / 2, '#3dff9a', 6, 80, 2); }
      }
    }
    // endless: rows descend on a shrinking timer or every 8 paddle hits; paused while a mini-boss lives
    if (endless) {
      if (bosses.length && bosses.every((b) => b.dead)) bosses = [];
      if (!bosses.length && !balls.every((b) => b.stuck)) {
        descendT += dt;
        if (descendT >= Math.max(3.5, 9 - depth * 0.06) || endlessHits >= 8) descend();
      }
      if (bricks.some((k) => !k.dead && k.y + k.h >= DANGER_Y)) { endlessOver(); return; }
    }
    updateEnemies(dt);
    spawnSparks();
    const dz = lives === 1 || (endless && bricks.some((k) => !k.dead && k.y + k.h >= DANGER_Y - 45)); // danger: heartbeat + muffled music
    if (dz !== dangerOn) setDanger(dz);
    const it = clamp(Math.max(Math.floor(multiplier()) - 1, mutIs('ritim') ? 2 : 0), 0, 3); // x1->0, x2->1, x3->2, x4->3
    if (it !== musicInt) { musicInt = it; try { if (window.SFX && SFX.setIntensity) SFX.setIntensity(it); } catch (e) { /* ignore */ } if (it >= 3) unlock('band'); }
    if (perfT > 0) perfT -= dt;
    if (finCd > 0) finCd -= dt;
    if (wellCd > 0) wellCd -= dt;
    for (const wl of wells) wl.t -= dt;
    if (wells.length) wells = wells.filter((wl) => wl.t > 0);
    // burning rows (Flame Wave): 1 dmg/s for 3 s
    for (const z of burns) {
      z.t -= dt;
      if ((z.tick -= dt) <= 0) { z.tick = 1; for (const o of bricks) if (!o.dead && o.type !== 'S' && Math.abs(o.y - z.y) < 3) damageBrick(o, o.type === 'V' ? 2 : 1); }
    }
    burns = burns.filter((z) => z.t > 0);
    // Rain Dance: every 8 s an empty top-half cell becomes Water
    if (has('rain') && (rainT += dt) >= 8) {
      rainT = 0;
      if (rainMade < cardV('rain')) {
        const r0 = bosses.some((o) => !o.dead) ? 5 : 0, free = [];
        for (let r = r0; r <= 6; r++) for (let c = 0; c < COLS; c++) if (!brickAt(c, BRICK_TOP + r * (BH + GAP))) free.push([r, c]);
        if (free.length) {
          const [r, c] = free[(Math.random() * free.length) | 0], k = makeBrick('W', c, BRICK_TOP + r * (BH + GAP), r);
          k.flash = 0.3; bricks.push(k); rainMade++; burst(k.x + k.w / 2, k.y + k.h / 2, ELEM.W.col, fxN(8), 80, 2);
        }
      }
    }
    // Clutch: 3 or fewer breakable bricks left starts a 15 s ring; clear in time for a x2 clear bonus
    if (!endless && !level.boss && !clearing) {
      if (!clutch && levelTime > 1 && bricks.filter((o) => !o.dead && o.type !== 'S').length <= 3) { clutch = { t: 15 }; sfx('clutch'); }
      if (clutch && clutch.t > 0) clutch.t -= dt;
    }
    // METEOR burn zones: 1 dmg to touching bricks every 0.5 s
    for (const z of zones) {
      z.t -= dt;
      if ((z.tick -= dt) <= 0) {
        z.tick = 0.5;
        for (const k of bricks) if (!k.dead && k.type !== 'S' && circRect({ x: z.x, y: z.y, r: 12 }, k.x, k.y, k.w, k.h)) damageBrick(k, 1);
      }
    }
    zones = zones.filter((z) => z.t > 0);
    // bosses
    for (const b of bosses) updateBoss(b, dt);
    if (beam) {
      beam.t += dt;
      if (beam.t > 0.8 && beam.t < 1.8 && !beam.hit && Math.abs(paddle.x - beam.x) < paddle.w / 2 + 6) { beam.hit = true; stunPaddle(); }
      if (beam.t >= 1.8) beam = null;
    }
    // balls
    if (balls.length && balls.every((o) => o.iced)) balls.forEach((o) => { o.iced = false; }); // never leave only frozen balls
    for (const b of balls) {
      if (b.iced) continue; // Frost Core: out of play for this turn
      updateBall(b, dt);
      b.sq = Math.max(0, b.sq - dt * 8);
      b.trail.push(b.x, b.y); if (b.trail.length > (save.skin.ball === 'comet' ? 40 : 24)) b.trail.splice(0, 2);
    }
    if (balls.some((b) => b.dead)) {
      balls = balls.filter((b) => !b.dead);
      if (!balls.length) {
        if (clearing) resetBall();
        else if (has('phoenix') && !runPhoenix) { // Phoenix: once per run, revive from the top on fire, no life lost
          runPhoenix = true;
          const sp = ballSpeed();
          balls = [{ x: W / 2, y: TOP + 160, vx: rand(-0.4, 0.4) * sp, vy: sp * 0.9, r: 5, stuck: false, serve: false, off: 0, stuckT: 0, sq: 0, trail: [], inf: ['F'], infHits: 3, walls: 0 }];
          lanePop(W / 2, H * 0.4, T('pop.phoenix'), '#ff7a1a', 22, true); sfx('plasma'); burst(W / 2, TOP + 160, '#ff7a1a', fxN(30), 200, 4);
        } else { if (charge.locked) chargeLost(); loseLife(); }
      }
    }
    // capsules
    for (const p of pills) {
      p.y += 140 * dt;
      if (effects.magnet && PW[p.type].good) p.x += clamp(paddle.x - p.x, -1, 1) * Math.min(Math.abs(paddle.x - p.x), 220 * dt);
      if (p.y + 7 >= paddle.y && p.y - 7 <= paddle.y + paddle.h && Math.abs(p.x - paddle.x) <= paddle.w / 2 + 16) { p.dead = true; applyPower(p.type, p.x); }
      else if (p.y > H + 10) p.dead = true;
    }
    pills = pills.filter((p) => !p.dead);
    updateFun(dt);
    // lasers
    if (effects.laser) {
      laserCd -= dt;
      if (laserCd <= 0) {
        laserCd = 0.35; sfx('laser');
        lasers.push({ x: paddle.x - paddle.w / 2 + 5, y: paddle.y }, { x: paddle.x + paddle.w / 2 - 5, y: paddle.y });
      }
    }
    for (const l of lasers) {
      l.y -= 560 * dt;
      if (l.y < TOP) { l.dead = true; continue; }
      for (const k of bricks) {
        if (k.dead || l.x < k.x || l.x > k.x + k.w || l.y < k.y || l.y > k.y + k.h) continue;
        if (synOn.flame && k.type !== 'S') { // FLAME LASERS pierce: 1 dmg per brick passed
          l.hits = l.hits || [];
          if (!l.hits.includes(k)) { l.hits.push(k); levelLaserHit = true; if (k.type === 'O') react('F', 'O', k, null, 0); else damageBrick(k, 1); } // bolts ignite oil only
          continue;
        }
        l.dead = true; if (k.type !== 'S') levelLaserHit = true; damageBrick(k, 1); break;
      }
      if (l.dead) continue;
      for (const o of bosses) {
        if (o.dead) continue;
        if (o.kind === 3 && overlordPlates(o).some((p) => inRect(l, p))) { l.dead = true; break; }
        if (inRect(l, bossRect(o))) { l.dead = true; levelLaserHit = true; damageBoss(o, 0.5); break; }
      }
    }
    lasers = lasers.filter((l) => !l.dead);
    // boss shots
    for (const s of shots) {
      if (s.blob) { // Cauldron blob: arc into its cell, then become an element brick
        s.t += dt;
        const f = Math.min(1, s.t / 0.9);
        s.x = s.x0 + (s.tx - s.x0) * f; s.y = s.y0 + (s.ty - s.y0) * f - Math.sin(f * Math.PI) * 50;
        if (f >= 1) {
          s.dead = true;
          const y = BRICK_TOP + s.row * (BH + GAP);
          if (!brickAt(s.c, y)) { const k = makeBrick(s.el, s.c, y, s.row); k.flash = 0.2; bricks.push(k); tipBricks([k]); }
          burst(s.tx, s.ty, s.col, fxN(10), 120, 3); sfx('brickHard', { pitch: 0.7 });
        }
        continue;
      }
      s.t += dt;
      if (s.homing) s.vx = clamp(s.vx + Math.sign(paddle.x - s.x) * 120 * dt, -90, 90);
      if (s.zig && s.t > 0.35) { s.t = 0; s.vx = -s.vx; }
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.x < s.r || s.x > W - s.r) s.vx = -s.vx;
      if (s.y + s.r >= paddle.y && s.y - s.r <= paddle.y + paddle.h && Math.abs(s.x - paddle.x) <= paddle.w / 2 + s.r) { s.dead = true; stunPaddle(); }
      else if (s.y > H + 10) s.dead = true;
    }
    shots = shots.filter((s) => !s.dead);
    if (bricks.some((k) => k.dead)) bricks = bricks.filter((k) => !k.dead);
  }

  function updateSynergies(dt) {
    for (const s of SYNERGIES) {
      const on = !!s.on();
      if (on && !synOn[s.id]) {
        ring(paddle.x, PY, '#ffe14d', 90);
        if (!synSeen[s.id]) { synSeen[s.id] = true; banner = { name: s.name, t: 2 }; sfx('combo', { pitch: 1.8 }); addShake(4); }
        save.stats.syn[s.id] = true; unlock('syn_one');
        if (count(save.stats.syn) >= SYNERGIES.length) unlock('syn_all');
      }
      synOn[s.id] = on;
    }
    if (banner && (banner.t -= dt) <= 0) banner = null;
  }

  function updateFx(dt) {
    for (const p of parts) {
      p.life -= dt; p.vy += (p.g || 320) * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.shard && p.y > SHIELD_Y + 8) { p.y = SHIELD_Y + 8; p.vy = 0; p.vx *= 0.85; } // shards settle on the floor
    }
    for (const z of scorches) z.t -= dt;
    scorches = scorches.filter((z) => z.t > 0);
    if (heat && (heat.t -= dt) <= 0) heat = null;
    for (const k of sparks) k.t += dt / k.dur;
    if (sparks.some((k) => k.t >= 1)) { tozPunch = 1; sfx('click', { pitch: 1.6 }); }
    sparks = sparks.filter((k) => k.t < 1);
    tozPunch = Math.max(0, tozPunch - dt * 5);
    parts = parts.filter((p) => p.life > 0);
    for (const r of rings) { r.life -= dt; r.r += (r.max - r.r) * Math.min(1, dt * 10); }
    rings = rings.filter((r) => r.life > 0);
    for (const p of pops) { p.life -= dt; p.y -= (p.bub ? 12 : 30) * dt; }
    for (const a of arcs) a.t -= dt;
    arcs = arcs.filter((a) => a.t > 0);
    for (const a of mirrorLines) a.t -= dt;
    mirrorLines = mirrorLines.filter((a) => a.t > 0);
    pops = pops.filter((p) => p.life > 0);
  }

  // ---------- level editor ----------
  const EY = 58, CH = 21, CW = BW + GAP; // editor cells are taller than game bricks for easier touch painting
  const blankRows = () => Array.from({ length: 14 }, () => '.'.repeat(COLS).split(''));
  function newEditor(lvl, idx) {
    ed = { name: lvl ? lvl.name : T('ed.default_name'), theme: lvl ? lvl.theme : 0, speed: lvl ? lvl.speed : 1.0,
      rows: lvl ? lvl.rows.map((r) => r.split('')) : blankRows(), brush: '1', undo: [], idx: idx === undefined ? null : idx,
      extra: lvl ? edExtra(lvl) : {} }; // bossKind/gravity survive edit + share round trips
  }
  function edExtra(l) {
    const x = {};
    if (l.bossKind !== undefined) x.bossKind = l.bossKind;
    if (l.gravity !== undefined) x.gravity = l.gravity;
    return x;
  }
  const edMsgSet = (txt, col) => { edMsg = { txt, col: col || '#fff', t: 2.5 }; };
  const edLevel = () => Object.assign({ name: ed.name, theme: ed.theme, speed: ed.speed, rows: ed.rows.map((r) => r.join('')) }, ed.extra || {});
  function edPush() { ed.undo.push(JSON.stringify(ed.rows)); if (ed.undo.length > 20) ed.undo.shift(); }
  function edUndo() { if (ed.undo.length) { ed.rows = JSON.parse(ed.undo.pop()); sfx('click'); } }
  function edCell(p) {
    const c = Math.floor((p.x - GX + GAP / 2) / CW), r = Math.floor((p.y - EY) / CH);
    return c >= 0 && c < COLS && r >= 0 && r < 14 && p.x >= GX - 2 && p.x <= W - GX + 2 ? { c, r } : null;
  }
  // Paints every cell along the segment from the previous pointer sample, so fast swipes leave no gaps.
  function edPaint(p, first) {
    const from = first || !ed.last ? p : ed.last;
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.y - from.y) / 6));
    let changed = false;
    for (let i = 1; i <= n; i++) {
      const cell = edCell({ x: from.x + (p.x - from.x) * i / n, y: from.y + (p.y - from.y) * i / n });
      if (cell && ed.rows[cell.r][cell.c] !== ed.brush) { ed.rows[cell.r][cell.c] = ed.brush; changed = true; }
    }
    ed.last = p;
    if (changed) sfx('wall');
  }
  function edMirror() { edPush(); for (const row of ed.rows) for (let c = 0; c < COLS / 2; c++) row[COLS - 1 - c] = row[c]; sfx('click'); }
  function edClear() { edPush(); ed.rows = blankRows(); }
  function edRename() {
    let n = null;
    try { n = window.prompt(T('prompt.level_name'), ed.name); } catch (e) { /* prompt blocked */ }
    if (n === null) return;
    const v = validateLevel(Object.assign(edLevel(), { name: n }));
    ed.name = typeof v === 'string' ? (n.replace(/[^\x20-\x7e]/g, '').trim().slice(0, 24) || 'UNTITLED') : v.name;
  }
  function playUser(lvl, test) {
    edTest = !!test; lives = 3; score = 0; nextLife = 0; synSeen = {}; deck = []; resetRunEconomy();
    startLevel(0, Object.assign({}, lvl, { boss: false, user: true }));
  }
  function edTestPlay() {
    const v = validateLevel(edLevel());
    if (typeof v === 'string') { edMsgSet(T('err:' + v, null, v), '#ff4060'); sfx('powerdown'); return; }
    go(() => { playUser(v, true); setScreen('play'); });
  }
  function edSave() {
    const v = validateLevel(edLevel());
    if (typeof v === 'string') { edMsgSet(T('err:' + v, null, v), '#ff4060'); sfx('powerdown'); return; }
    if (ed.idx !== null && save.custom[ed.idx]) save.custom[ed.idx] = v;
    else if (save.custom.length >= 10) { edMsgSet(T('ed.max10'), '#ff4060'); return; }
    else { save.custom.push(v); ed.idx = save.custom.length - 1; }
    writeSave(); edMsgSet(T('ed.saved'), '#7dff3c'); sfx('powerup');
  }
  // Share code: "BB1:" + base64(JSON). Decoded with JSON.parse only, then validateLevel; never eval.
  function encodeLevel(l) {
    const rows = l.rows.slice();
    while (rows.length > 1 && rows[rows.length - 1] === '............') rows.pop();
    return 'BB1:' + btoa(unescape(encodeURIComponent(JSON.stringify(Object.assign({ name: l.name, theme: l.theme, speed: l.speed, rows }, edExtra(l))))));
  }
  function decodeLevel(code) {
    if (typeof code !== 'string') return 'No code';
    code = code.trim();
    if (code.length > 2000 || code.slice(0, 4) !== 'BB1:') return 'Not a Brickblast code';
    let o;
    try { o = JSON.parse(decodeURIComponent(escape(atob(code.slice(4))))); } catch (e) { return 'Code is damaged'; }
    return validateLevel(o);
  }
  function edCopy() {
    const v = validateLevel(edLevel());
    if (typeof v === 'string') { edMsgSet(T('err:' + v, null, v), '#ff4060'); return; }
    const code = encodeLevel(v);
    const fallback = () => { try { window.prompt(T('prompt.copy_level'), code); } catch (e) { /* ignore */ } };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(() => edMsgSet(T('ed.copied'), '#7dff3c'), fallback);
      else fallback();
    } catch (e) { fallback(); }
  }
  function edImport() {
    let code = null;
    try { code = window.prompt(T('prompt.paste_level')); } catch (e) { /* prompt blocked */ }
    if (code === null) return;
    const v = decodeLevel(code);
    if (typeof v === 'string') { edMsgSet(T('ed.import_failed') + T('err:' + v, null, v), '#ff4060'); sfx('powerdown'); return; }
    edPush(); ed.rows = v.rows.map((r) => r.split('')); ed.name = v.name; ed.theme = v.theme; ed.speed = v.speed; ed.idx = null; ed.extra = edExtra(v);
    edMsgSet(T('ed.imported') + '"' + v.name + '"', '#7dff3c'); sfx('powerup');
  }

  // ---------- input ----------
  function toLogical(e) { return { x: (e.clientX - ox) / scale, y: (e.clientY - oy) / scale }; }
  const PAUSE_RECT = { x: W - 44, y: 4, w: 40, h: 36 };
  const ptr = { id: null, type: '', lastX: 0, t: 0, moved: 0 };
  function hitButton(p) {
    for (let i = ui.length - 1; i >= 0; i--) if (!ui[i].disabled && inRect(p, ui[i])) return ui[i];
    return null;
  }
  function pauseGame() { if (screen === 'play' && fadeDir !== 1) { setScreen('pause'); sfx('click'); writeSave(); } }

  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    initAudio();
    lastPtrType = e.pointerType || 'mouse';
    const p = toLogical(e); hover = p; kbNav = false;
    if (fadeDir === 1) return;
    if (screen === 'editor' && ed && edCell(p)) { edPush(); painting = true; edPaint(p, true); return; }
    if (screen !== 'play') { const b = hitButton(p); if (b) { sfx('click'); b.fn(); } return; }
    if (inRect(p, PAUSE_RECT)) { pauseGame(); return; }
    if (intro) { skipIntro(); return; }
    // Charge input is checked before ptr is set, so it can never start a drag or a launch.
    if (chargeOn() && inRect(p, PILL)) { chargeTap(); return; }
    if (ptr.id !== null && e.pointerType === 'touch' && e.pointerId !== ptr.id) { chargeTap(); return; } // second finger
    if (e.pointerType === 'mouse' && e.button === 2) { chargeTap(); return; } // right-click
    if (e.pointerType === 'mouse' && tryCall(p)) return; // click a brick before serving = Called Shot
    ptr.id = e.pointerId; ptr.type = e.pointerType; ptr.lastX = p.x; ptr.t = performance.now(); ptr.moved = 0;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (e.pointerType === 'mouse') { if (paddle.stun <= 0) paddle.x = p.x; launch(); }
  });
  cv.addEventListener('pointermove', (e) => {
    const p = toLogical(e); hover = p;
    if (e.pointerType === 'mouse') kbNav = false;
    if (painting && screen === 'editor') { edPaint(p); return; }
    if (screen !== 'play') return;
    if (e.pointerType === 'mouse') { if (paddle.stun <= 0) paddle.x = p.x; }
    else if (e.pointerId === ptr.id) { // keep tracking while stunned so the paddle doesn't jump when the stun ends
      const dx = p.x - ptr.lastX; ptr.lastX = p.x; ptr.moved += Math.abs(dx);
      if (paddle.stun <= 0) paddle.x += dx;
    }
  });
  function endPtr(e) {
    painting = false;
    if (e.pointerId !== ptr.id) return;
    if (ptr.type !== 'mouse' && screen === 'play' && ptr.moved < 10 && performance.now() - ptr.t < 200 && !tryCall(toLogical(e))) launch();
    ptr.id = null;
  }
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', (e) => { painting = false; if (e.pointerId === ptr.id) ptr.id = null; });
  // iOS audio unlock needs these real gesture events too
  ['touchstart', 'touchend', 'click'].forEach((ev) => document.addEventListener(ev, initAudio, { passive: true }));
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    initAudio();
    const c = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(c)) e.preventDefault();
    keys[c] = true;
    if (e.repeat || fadeDir === 1) return;
    if (screen === 'play') {
      if (c === 'Space' || c === 'Enter' || c === 'ArrowUp' || c === 'KeyW') { if (intro) skipIntro(); else launch(); }
      else if (c === 'KeyP' || c === 'Escape') pauseGame();
      else if (c === 'KeyC') chargeTap();
      return;
    }
    const n = ui.length;
    if (!n) return;
    const step = (d) => { kbNav = true; for (let i = 0; i < n; i++) { focus = ((focus + d) % n + n) % n; if (!ui[focus].disabled) break; } sfx('wall'); };
    if (c === 'ArrowDown' || c === 'ArrowRight' || (c === 'Tab' && !e.shiftKey)) { e.preventDefault(); step(1); }
    else if (c === 'ArrowUp' || c === 'ArrowLeft' || c === 'Tab') { e.preventDefault(); step(-1); }
    else if (c === 'Enter' || c === 'Space') { const b = ui[clamp(focus, 0, n - 1)]; if (b && !b.disabled) { sfx('click'); b.fn(); } }
    else if (c === 'Escape' || c === 'KeyP') {
      if (screen === 'pause') { setScreen('play'); sfx('click'); }
      else if (screen === 'deck') setScreen('pause');
      else if (screen === 'login') leaveLogin();
      else if (screen !== 'title' && screen !== 'card') { sfx('click'); go(() => setScreen('title')); } // never drop a card pick
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  window.addEventListener('blur', pauseGame);

  // ---------- drawing helpers ----------
  function rr(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function text(s, x, y, size, col, align, glow) {
    ctx.font = '800 ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = col || '#fff';
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 12; }
    ctx.fillText(s, x, y);
    ctx.shadowBlur = 0;
  }
  function starShape(cx, cy, r, filled, col) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.45 : r;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    ctx.closePath();
    if (filled) { ctx.fillStyle = col || '#ffe14d'; ctx.shadowColor = col || '#ffe14d'; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0; }
    else { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
  const th = () => THEMES[themeIdx];

  function btn(label, x, y, w, h, fn, o) {
    o = o || {};
    const i = ui.length;
    ui.push({ x, y, w, h, fn, disabled: !!o.disabled });
    const hot = !o.disabled && ((hover && !kbNav && inRect(hover, { x, y, w, h })) || (kbNav && focus === i));
    const acc = o.col || th().acc;
    ctx.save();
    rr(x, y, w, h, Math.min(14, h / 2));
    ctx.globalAlpha = o.disabled ? 0.06 : hot ? 0.35 : 0.12;
    ctx.fillStyle = o.disabled ? '#fff' : acc; ctx.fill();
    ctx.globalAlpha = o.disabled ? 0.25 : 1;
    ctx.lineWidth = hot ? 3 : 2; ctx.strokeStyle = acc;
    ctx.shadowColor = acc; ctx.shadowBlur = hot ? 20 : 8; ctx.stroke();
    ctx.restore();
    if (label) text(label, x + w / 2, y + h / 2 + 1, o.size || 18, o.disabled ? '#888' : '#fff');
  }

  // ---------- background ----------
  const BOARD_SCREENS = ['play', 'pause', 'clear', 'over', 'card', 'deck', 'editor'];
  let bgCache = null, artRot = 0, artT = 0;
  // Biome by band: campaign level 1-5 / 6-10 / 11+, Rogue floor the same, Endless depth <25 / <50 / 50+. Hub screens use 0.
  const biome = () => {
    if (!BOARD_SCREENS.includes(screen) || screen === 'editor') return 0;
    if (climaxBiome !== null) return climaxBiome;
    const n = endless ? (depth < 25 ? 1 : depth < 50 ? 6 : 11) : rogueOn && rogue ? rogue.floor : userLvl ? 1 : levelIdx + 1;
    return n <= 5 ? 0 : n <= 10 ? 1 : 2;
  };
  function buildBg(board, key, bio) {
    const c = document.createElement('canvas'); c.width = Math.max(1, cv.width); c.height = Math.max(1, cv.height);
    const g = c.getContext('2d');
    g.fillStyle = '#0D0F14'; g.fillRect(0, 0, c.width, c.height);
    if (board) {
      g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
      g.fillStyle = '#161A23'; g.fillRect(0, TOP, W, H - TOP);
      g.strokeStyle = '#2C3240'; g.lineWidth = 0.5; g.beginPath();
      for (let c2 = 0; c2 <= COLS; c2++) { const x = GX - GAP / 2 + c2 * (BW + GAP); g.moveTo(x, TOP); g.lineTo(x, H); }
      for (let r = 0; BRICK_TOP - GAP / 2 + r * (BH + GAP) < H; r++) { const y = BRICK_TOP - GAP / 2 + r * (BH + GAP); g.moveTo(0, y); g.lineTo(W, y); }
      g.stroke();
      g.strokeStyle = 'rgba(245,183,0,0.22)'; g.lineWidth = 1; g.strokeRect(0.5, TOP + 0.5, W - 1, H - TOP - 1); // faint gold inlay
      if (bio === 2) { // Astral Gözlemevi: faint star map (seeded, so it is the same every time)
        const rnd = mulberry32(1111), st = [];
        g.fillStyle = 'rgba(220,230,255,0.5)';
        for (let i = 0; i < 70; i++) { const x = rnd() * W, y = TOP + rnd() * (H - TOP), r2 = rnd() < 0.15 ? 1.1 : 0.5; st.push([x, y]); g.fillRect(x, y, r2, r2); }
        g.strokeStyle = 'rgba(160,190,255,0.12)'; g.lineWidth = 0.6; g.beginPath();
        for (let i = 0; i < 18; i += 3) { g.moveTo(st[i][0], st[i][1]); g.lineTo(st[i + 1][0], st[i + 1][1]); g.lineTo(st[i + 2][0], st[i + 2][1]); } // constellations
        g.stroke();
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    const vg = g.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.35, c.width / 2, c.height / 2, Math.hypot(c.width, c.height) / 2);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = vg; g.fillRect(0, 0, c.width, c.height); // corner vignette
    return { key, cv: c };
  }
  function drawArtBg() {
    const board = BOARD_SCREENS.includes(screen), bio = biome(), key = cv.width + 'x' + cv.height + ':' + scale + ':' + board + ':' + bio;
    if (!bgCache || bgCache.key !== key) bgCache = buildBg(board, key, bio); // rebuilt only on resize, screen kind or biome change
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!cv.width || !cv.height) return; // mid-resize: nothing to draw into; the key changes, so the cache rebuilds next frame
    ctx.drawImage(bgCache.cv, 0, 0);
    const m = screen === 'play' ? multiplier() : 1, dt = Math.min(0.1, time - artT); artT = time;
    artRot += dt * 0.06 * (1 + (m - 1) * 0.8); // spins faster with the combo multiplier
    gameTransform(0, 0);
    ctx.save(); ctx.translate(W / 2, 300); ctx.strokeStyle = '#F5B700'; ctx.lineWidth = 1;
    ctx.globalAlpha = 0.05 + (m - 1) * 0.01; // 5% -> 8% at x4
    ctx.rotate(artRot);
    ctx.beginPath(); ctx.arc(0, 0, 150, 0, Math.PI * 2); ctx.arc(0, 0, 138, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); for (let i = 0; i < 36; i++) { const a = i * Math.PI / 18, r2 = i % 3 ? 144 : 128; ctx.moveTo(Math.cos(a) * 138, Math.sin(a) * 138); ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); } ctx.stroke();
    ctx.rotate(-artRot * 2.2);
    ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); for (let i = 0; i < 2; i++) for (let j = 0; j <= 3; j++) { const a = -Math.PI / 2 + i * Math.PI / 3 + j * Math.PI * 2 / 3; j ? ctx.lineTo(Math.cos(a) * 96, Math.sin(a) * 96) : ctx.moveTo(Math.cos(a) * 96, Math.sin(a) * 96); } ctx.stroke(); // hexagram
    ctx.rotate(artRot * 1.6);
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.moveTo(-150, 0); ctx.lineTo(150, 0); ctx.moveTo(0, -150); ctx.lineTo(0, 150); ctx.stroke(); // astrolabe cross
    ctx.restore();
    if (bio === 1 && board) { // Simya Laboratuvarı: gold liquid flowing in channels between grid lines, brighter with the combo
      ctx.save(); ctx.strokeStyle = '#F5B700'; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.18 + (m - 1) * 0.08; ctx.setLineDash([10, 14]); ctx.lineDashOffset = -time * 24;
      ctx.beginPath();
      for (const c2 of [2, 6, 10]) { const x = GX - GAP / 2 + c2 * (BW + GAP); ctx.moveTo(x, TOP); ctx.lineTo(x, H); }
      for (const r of [16, 26]) { const y = BRICK_TOP - GAP / 2 + r * (BH + GAP); ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke(); ctx.restore();
    } else if (bio === 2 && board) { // Astral Gözlemevi: two extra slow astrolabe rings
      ctx.save(); ctx.translate(W / 2, 300); ctx.strokeStyle = '#a8c0ff'; ctx.globalAlpha = 0.07; ctx.lineWidth = 1;
      ctx.rotate(-artRot * 0.4); ctx.beginPath(); ctx.ellipse(0, 0, 175, 70, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.rotate(artRot * 0.9); ctx.beginPath(); ctx.ellipse(0, 0, 175, 70, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (climax) drawClimax();
  }
  function drawBackground() {
    if (save.cos.set !== 'retro') { drawArtBg(); return; }
    const t = th();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, vh);
    g.addColorStop(0, t.top); g.addColorStop(1, t.bot);
    ctx.fillStyle = g; ctx.fillRect(0, 0, vw, vh);
    if (musicInt && screen === 'play') { ctx.globalAlpha = 0.08 * musicInt; ctx.fillStyle = t.acc2; ctx.globalCompositeOperation = 'lighter'; ctx.fillRect(0, 0, vw, vh); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; } // steady lift per intensity
    ctx.globalCompositeOperation = 'lighter';
    const big = Math.max(vw, vh) * 0.5;
    for (let i = 0; i < 2; i++) {
      const nx = vw * (0.5 + 0.35 * Math.sin(time * 0.07 + i * 2.5)), ny = vh * (0.35 + 0.25 * Math.cos(time * 0.05 + i * 1.7));
      const rg = ctx.createRadialGradient(nx, ny, 0, nx, ny, big);
      rg.addColorStop(0, i ? t.acc2 : t.acc); rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.12; ctx.fillStyle = rg; ctx.fillRect(0, 0, vw, vh);
    }
    ctx.fillStyle = t.star;
    for (const s of STARS) {
      const y = ((s.y + time * 0.012 * s.z) % 1) * vh;
      ctx.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(time * s.tw + s.p))) * s.z;
      const sz = s.z * 1.8;
      ctx.fillRect(s.x * vw, y, sz, sz);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function gameTransform(sx, sy) {
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (ox + sx * scale), dpr * (oy + sy * scale));
  }
  function drawGrid() {
    if (save.cos.set !== 'retro') return; // synthwave floor belongs to the Retro Neon set
    const hz = H * 0.58;
    ctx.save();
    ctx.globalAlpha = 0.14; ctx.strokeStyle = th().acc2; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const f = (i + (time * 0.5) % 1) / 10, y = hz + (H - hz) * f * f; ctx.moveTo(0, y); ctx.lineTo(W, y); }
    for (let i = -9; i <= 9; i++) { ctx.moveTo(W / 2 + i * 10, hz); ctx.lineTo(W / 2 + i * 60, H); }
    ctx.stroke();
    ctx.restore();
  }

  // ---------- scene drawing ----------
  function drawBrick(k, set) {
    if (!set) set = save.cos.set;
    if (k.swell > 0) { // electric hit: scale pop around the centre before it breaks
      const sc = 1 + 0.25 * Math.sin((1 - k.swell / 0.1) * Math.PI), cx = k.x + k.w / 2, cy = k.y + k.h / 2;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy); const sw = k.swell; k.swell = 0; drawBrick(k, set); k.swell = sw; ctx.restore(); return;
    }
    const col = brickColor(k), x = k.x + (k.sx || 0), y = k.y + (k.sy || 0), w = k.w, h = k.h;
    brickBody(set, k.flash > 0 ? (ELEM[k.type] && ELEM[k.type].flash) || '#fff' : col, x, y, w, h, k.type);
    const cx = x + w / 2, cy = y + h / 2;
    if (k.type === 'S') {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5;
      const s = ((time * 30 + x) % (w + 20)) - 10;
      ctx.beginPath(); ctx.moveTo(x + s, y + h); ctx.lineTo(x + s + 6, y); ctx.stroke();
      ctx.fillStyle = 'rgba(40,50,70,0.6)'; ctx.fillRect(x + 3, cy - 1, 2, 2); ctx.fillRect(x + w - 5, cy - 1, 2, 2);
    } else if (k.type === 'X') {
      const p = 0.5 + 0.5 * Math.sin(time * 8 + x);
      ctx.fillStyle = 'rgba(255,230,80,' + (0.5 + p * 0.5) + ')';
      ctx.beginPath(); ctx.arc(cx, cy, 2.5 + p * 1.5, 0, Math.PI * 2); ctx.fill();
    } else if (k.type === 'P') {
      ctx.fillStyle = 'rgba(255,255,255,' + (0.3 + 0.3 * Math.sin(time * 5 + x)) + ')'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      text('?', cx, cy + 0.5, 10, '#6b4a00');
    } else if (k.type === 'M') {
      text(k.vx > 0 ? '>>' : '<<', cx, cy + 0.5, 8, 'rgba(40,0,80,0.8)');
    } else if (k.type === 'R') {
      ctx.fillStyle = 'rgba(0,70,30,0.7)'; ctx.fillRect(cx - 4, cy - 1, 8, 2); ctx.fillRect(cx - 1, cy - 4, 2, 8);
    } else if (ELEM[k.type]) drawElemGlyph(k.type, x, y, w, h);
    else if ('VAY'.includes(k.type)) drawEnemyGlyph(k, x, y, w, h);
    else if (isGate(k)) drawGateGlyph(k, x, y, w, h);
    else if (k.type === 'K') { ctx.strokeStyle = 'rgba(60,20,90,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, 7, 4, 0, 0, Math.PI * 2); ctx.moveTo(x + w / 2 - 7, y + h / 2); ctx.lineTo(x + w / 2 + 7, y + h / 2); ctx.stroke(); } // cocoon
    const steelCrack = k.type === 'S' && k.shp !== undefined;
    if ((k.type !== 'S' && k.hp < k.max) || steelCrack) { // cracks (Steel Fatigue cracks steel too)
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 5, y + 2); ctx.lineTo(x + 10, y + 7); ctx.lineTo(x + 8, y + h - 2);
      if (k.max - k.hp > 1 || (steelCrack && k.shp <= 3)) { ctx.moveTo(x + w - 4, y + 3); ctx.lineTo(x + w - 10, y + 8); }
      ctx.stroke();
    }
    if (k.frozen > 0) { // Glacier: icy shell, shatters on any hit
      ctx.globalAlpha = 0.5 + 0.2 * Math.sin(time * 6 + x); rr(x, y, w, h, 3); ctx.fillStyle = '#c8f1ff'; ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  // Theme sets (LIVEOPS §4): only the body changes; the base fill stays the brick colour so V2 glyphs read the same.
  function brickBody(set, col, x, y, w, h, type) {
    if (set === 'default') { gemBody(col, x, y, w, h, type); return; }
    if (set === 'gul' || set === 'gece') { // rare vitray themes from Simya Sentezi
      gemBody(col, x, y, w, h, type);
      ctx.save(); rr(x, y, w, h, 2); ctx.clip();
      ctx.fillStyle = set === 'gul' ? 'rgba(255,70,140,0.22)' : 'rgba(20,30,110,0.32)'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(20,12,8,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); // lead came
      ctx.moveTo(x + w * 0.33, y); ctx.lineTo(x + w * 0.5, y + h); ctx.moveTo(x + w * 0.75, y); ctx.lineTo(x + w * 0.6, y + h); ctx.stroke();
      if (set === 'gece') { ctx.fillStyle = '#F5B700'; ctx.fillRect(x + (x * 3) % (w - 4) + 2, y + 3, 1.2, 1.2); ctx.fillRect(x + (x * 7) % (w - 4) + 2, y + h - 5, 1.2, 1.2); }
      ctx.restore(); return;
    }
    if (set === 'neon') {
      ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 10; rr(x, y, w, h, 2); ctx.fillStyle = col; ctx.fill(); ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,0.16)'; for (let yy = y + 2; yy < y + h - 1; yy += 3) ctx.fillRect(x + 1, yy, w - 2, 1); // scanlines
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 1; rr(x + 0.5, y + 0.5, w - 1, h - 1, 2); ctx.stroke();
    } else if (set === 'wood') {
      rr(x, y, w, h, 2); ctx.fillStyle = col; ctx.fill();
      ctx.save(); rr(x, y, w, h, 2); ctx.clip();
      ctx.strokeStyle = 'rgba(70,35,5,0.3)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 0; i < 3; i++) { const gy = y + 3 + i * (h - 5) / 2, o = (x * 7 + i * 13) % 9; ctx.moveTo(x, gy); ctx.bezierCurveTo(x + w * 0.3, gy - 2 + o / 4, x + w * 0.6, gy + 2, x + w, gy - 1); }
      ctx.stroke(); ctx.restore();
      ctx.strokeStyle = 'rgba(70,35,5,0.55)'; ctx.lineWidth = 1.5; rr(x + 0.75, y + 0.75, w - 1.5, h - 1.5, 2); ctx.stroke();
    } else if (set === 'water') {
      ctx.globalAlpha = 0.3; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x + w / 2 + 1, y + h / 2 + 1, w / 2 + 3, h / 2 + 3, 0, 0, Math.PI * 2); ctx.fill(); // wash
      ctx.globalAlpha = 0.92; rr(x, y, w, h, 5); ctx.fill();
      ctx.globalAlpha = 0.22; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(x + w * 0.35, y + h * 0.35, w * 0.25, h * 0.2, 0, 0, Math.PI * 2); ctx.fill(); // paper glint
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(x + 3, y + h - 2, w - 6, 1.5); // pigment pooling at the edge
      ctx.globalAlpha = 1;
    } else if (set === 'crystal') {
      ctx.globalAlpha = 0.3; ctx.fillStyle = col; rr(x - 2, y - 2, w + 4, h + 4, 3); ctx.fill(); ctx.globalAlpha = 1;
      rr(x, y, w, h, 1); ctx.fillStyle = col; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.55, y); ctx.lineTo(x, y + h); ctx.fill(); // facets
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.moveTo(x + w, y + h); ctx.lineTo(x + w * 0.45, y + h); ctx.lineTo(x + w, y); ctx.fill();
      const sp = (time * 0.7 + x * 0.013) % 3; // prism sparkle sweeping the bricks
      if (sp < 1) { ctx.fillStyle = 'rgba(255,255,255,' + (1 - Math.abs(sp - 0.5) * 2) + ')'; ctx.fillRect(x + w * sp - 1, y + 1, 2, 2); }
    } else {
      ctx.globalAlpha = 0.22; ctx.fillStyle = col; rr(x - 2, y - 2, w + 4, h + 4, 5); ctx.fill(); // cheap glow
      ctx.globalAlpha = 1;
      rr(x, y, w, h, 3); ctx.fillStyle = col; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x + 2, y + 2, w - 4, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 2, y + h - 3, w - 4, 2);
    }
  }
  // Default art: translucent crystal gem, aged brass + obsidian frame, animated inner fill per element. No shadowBlur.
  function gemBody(col, x, y, w, h, type) {
    ctx.globalAlpha = 0.88; rr(x, y, w, h, 2); ctx.fillStyle = col; ctx.fill();
    ctx.globalAlpha = 1;
    ctx.save(); rr(x, y, w, h, 2); ctx.clip();
    if (type === 'O') { // heavy iridescent black-violet liquid
      ctx.fillStyle = '#1c0f2a'; ctx.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
      for (const [c, a, ph] of [['#7a3cff', 0.6, 0], ['#00E676', 0.35, 2]]) {
        ctx.globalAlpha = a; ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y + h);
        for (let i = 0; i <= 6; i++) ctx.lineTo(x + w * i / 6, y + h * 0.55 + Math.sin(time * 2 + i * 0.9 + ph + x * 0.1) * 2);
        ctx.lineTo(x + w, y + h); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = 'rgba(13,15,20,0.26)'; ctx.fillRect(x, y + h * 0.55, w, h); // depth: darker lower half
      ctx.fillStyle = 'rgba(255,255,255,0.34)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.5, y); ctx.lineTo(x, y + h * 0.8); ctx.fill(); // facet
    }
    if (type === 'F') { // slow rising embers
      ctx.fillStyle = '#FFD166';
      for (let i = 0; i < 3; i++) { const ex = x + 3 + ((i * 9 + x * 0.37) % (w - 6)), ey = y + h - ((time * 9 + i * 5 + x) % h); ctx.globalAlpha = 0.9 * (ey - y) / h; ctx.fillRect(ex, ey, 1.6, 1.6); }
      ctx.globalAlpha = 1;
    } else if (type === 'I') { // geometric fracture lines + cold mist
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.8; ctx.beginPath();
      const f = (x * 7) % 5;
      ctx.moveTo(x + w * 0.28 + f, y); ctx.lineTo(x + w * 0.46, y + h * 0.6); ctx.lineTo(x + w * 0.72, y + h);
      ctx.moveTo(x + w * 0.46, y + h * 0.6); ctx.lineTo(x + w * 0.12, y + h); ctx.stroke();
      ctx.globalAlpha = 0.18; ctx.fillStyle = '#ffffff'; ctx.fillRect(x + ((time * 8 + x) % (w + 10)) - 10, y, 10, h); ctx.globalAlpha = 1;
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(13,15,20,0.7)'; ctx.lineWidth = 1; rr(x + 1.5, y + 1.5, w - 3, h - 3, 1.5); ctx.stroke(); // obsidian inner line
    ctx.strokeStyle = masteryLv(type) ? '#F5B700' : '#8a6d3b'; rr(x + 0.5, y + 0.5, w - 1, h - 1, 2); ctx.stroke(); // aged brass frame (gold with mastery)
    if (type === 'E') { // a thin plasma arc running along the frame
      const per = 2 * (w + h), d = (time * 45 + x * 3) % per, pt = (q) => (q < w ? [x + q, y] : q < w + h ? [x + w, y + q - w] : q < 2 * w + h ? [x + w - (q - w - h), y + h] : [x, y + h - (q - 2 * w - h)]);
      ctx.strokeStyle = '#E0AAFF'; ctx.lineWidth = 1.4; ctx.beginPath();
      for (let i = 0; i <= 4; i++) { const [px, py] = pt((d + i * 2) % per); if (i) ctx.lineTo(px + rand(-0.8, 0.8), py + rand(-0.8, 0.8)); else ctx.moveTo(px, py); }
      ctx.stroke();
    }
  }
  // 4. Glow without bloom: one radial-gradient sprite per colour, drawn additively.
  const glowCache = {};
  function glowSprite(col) {
    let c = glowCache[col];
    if (!c) {
      c = glowCache[col] = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, col); gr.addColorStop(0.3, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.6; g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }
    return c;
  }
  // Enemy bricks: virus (wobbling spots, swells before it spreads), magnet (U + field ring), mirror (chrome shine).
  function drawEnemyGlyph(k, x, y, w, h) {
    const cx = x + w / 2, cy = y + h / 2, s = h / 13;
    ctx.save();
    if (k.type === 'V') {
      const sw = screen === 'play' && virusT > 4 ? (virusT - 4) : 0, wob = Math.sin(time * 6 + x) * 1.2;
      if (sw) { ctx.globalAlpha = 0.5 * sw; ctx.strokeStyle = '#b2ff7a'; ctx.lineWidth = 2; rr(x - 2 * sw, y - 2 * sw, w + 4 * sw, h + 4 * sw, 4); ctx.stroke(); ctx.globalAlpha = 1; }
      ctx.fillStyle = '#7a2aa8';
      for (const [dx, dy, r] of [[-6, -1, 2.2], [1, 2, 1.8], [7, -2, 1.6], [-1, -3.5, 1.2]]) { ctx.beginPath(); ctx.arc(cx + dx * s + wob, cy + dy * s, r * s, 0, Math.PI * 2); ctx.fill(); }
    } else if (k.type === 'A') {
      ctx.strokeStyle = '#dfe6f0'; ctx.lineWidth = 2.4 * s; ctx.lineCap = 'butt'; ctx.beginPath();
      ctx.arc(cx, cy - 1 * s, 3.6 * s, Math.PI, 0, true); ctx.stroke();
      ctx.fillStyle = '#dfe6f0'; ctx.fillRect(cx - 4.8 * s, cy - 1 * s, 2.4 * s, 2.5 * s); ctx.fillRect(cx + 2.4 * s, cy - 1 * s, 2.4 * s, 2.5 * s);
      if (screen === 'play') { ctx.globalAlpha = 0.12 + 0.06 * Math.sin(time * 4); ctx.strokeStyle = '#ff7a8a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, 60, 0, Math.PI * 2); ctx.stroke(); }
    } else if (k.type === 'Y') {
      rr(x, y, w, h, 3); ctx.clip();
      const sx = x + ((time * 25 + x * 2) % (w + 20)) - 10;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx, y + h); ctx.lineTo(sx + 7, y); ctx.moveTo(sx + 5, y + h); ctx.lineTo(sx + 9, y); ctx.stroke();
      ctx.strokeStyle = 'rgba(80,90,120,0.8)'; ctx.lineWidth = 1; rr(x + 2, y + 2, w - 4, h - 4, 2); ctx.stroke();
    }
    ctx.restore();
  }
  // One-glyph icons for element bricks (also used by the editor palette).
  function drawElemGlyph(t, x, y, w, h) {
    const cx = x + w / 2, cy = y + h / 2, s = h / 13;
    ctx.save();
    const top = masteryLv(t) >= 3; // pale mastery looks: darker glyphs keep contrast
    if (t === 'F') { // flame
      ctx.fillStyle = top ? '#ff7a1a' : '#ffe14d'; ctx.beginPath(); ctx.moveTo(cx, cy - 5 * s);
      ctx.quadraticCurveTo(cx + 5 * s, cy, cx + 3 * s, cy + 4.5 * s); ctx.lineTo(cx - 3 * s, cy + 4.5 * s); ctx.quadraticCurveTo(cx - 5 * s, cy, cx, cy - 5 * s); ctx.fill();
      ctx.fillStyle = '#ff3a1a'; ctx.beginPath(); ctx.arc(cx, cy + 2 * s, 1.6 * s, 0, Math.PI * 2); ctx.fill();
    } else if (t === 'I') { // snowflake
      ctx.strokeStyle = top ? '#2a5fd8' : '#ffffff'; ctx.lineWidth = 1.3; ctx.beginPath();
      for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.moveTo(cx - Math.cos(a) * 4.5 * s, cy - Math.sin(a) * 4.5 * s); ctx.lineTo(cx + Math.cos(a) * 4.5 * s, cy + Math.sin(a) * 4.5 * s); }
      ctx.stroke();
    } else if (t === 'W') { // droplet
      ctx.fillStyle = '#d4e6ff'; ctx.beginPath(); ctx.arc(cx, cy + 1.5 * s, 3 * s, 0, Math.PI); ctx.lineTo(cx, cy - 4.5 * s); ctx.closePath(); ctx.fill();
    } else if (t === 'E') { // bolt
      ctx.strokeStyle = top ? '#5a2a00' : '#ffffff'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.beginPath();
      ctx.moveTo(cx - 3 * s, cy - 4.5 * s); ctx.lineTo(cx + 1 * s, cy - 0.5 * s); ctx.lineTo(cx - 1 * s, cy + 0.5 * s); ctx.lineTo(cx + 3 * s, cy + 4.5 * s); ctx.stroke();
    } else if (t === 'O') { // rainbow sheen sliding across the dark barrel
      rr(x, y, w, h, 3); ctx.clip();
      const sx = x + ((time * 20 + x * 3) % (w + 16)) - 8, g = ctx.createLinearGradient(sx - 6, 0, sx + 6, 0);
      ['#ff4fd8', '#ffe14d', '#4dff88', '#2ef2ff'].forEach((c, i) => g.addColorStop(i / 3, c));
      ctx.globalAlpha = 0.55; ctx.fillStyle = g; ctx.fillRect(sx - 6, y, 12, h);
      ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x + 3, cy - 0.5, w - 6, 1);
    }
    ctx.restore();
  }

  function drawBoss(b) {
    const info = BOSS_INFO[b.kind], r = bossRect(b);
    const c1 = b.flash > 0 ? '#fff' : info.c1;
    ctx.save();
    ctx.shadowColor = info.c1; ctx.shadowBlur = 20;
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, c1); g.addColorStop(1, b.flash > 0 ? '#fff' : info.c2);
    ctx.fillStyle = g;
    if (b.kind === 0) { // golem: blocky with shoulders
      rr(r.x, r.y + 6, r.w, r.h - 6, 6); ctx.fill();
      rr(r.x - 8, r.y + 2, 16, 18, 4); ctx.fill(); rr(r.x + r.w - 8, r.y + 2, 16, 18, 4); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (let i = 0; i < 4; i++) ctx.fillRect(r.x + 10 + i * 22, r.y + 26, 12, 4);
    } else if (b.kind === 1) { // hive queen: wings + striped abdomen
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#d8fff0';
      const fl = Math.sin(time * 30) * 4;
      ctx.beginPath(); ctx.ellipse(b.x - 30, b.y - 10 + fl, 22, 10, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(b.x + 30, b.y - 10 - fl, 22, 10, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(b.x, b.y, r.w / 2 - 12, r.h / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (let i = -1; i <= 1; i++) ctx.fillRect(b.x + i * 12 - 3, b.y - 14, 6, 28);
    } else if (b.kind === 2) { // serpent head: wedge
      ctx.beginPath();
      ctx.moveTo(r.x, r.y + 6); ctx.lineTo(r.x + r.w, r.y + 6); ctx.lineTo(r.x + r.w - 8, r.y + r.h); ctx.lineTo(b.x, r.y + r.h + 8); ctx.lineTo(r.x + 8, r.y + r.h);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,0.3)';
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(r.x + 8 + i * 11, r.y + 10, 3, 0, Math.PI * 2); ctx.fill(); }
    } else if (b.kind === 4) { // cauldron: pot with a brew cycling through the element colours
      ctx.beginPath(); ctx.ellipse(b.x, b.y + 4, r.w / 2, r.h / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#1a1028'; ctx.fillRect(b.x - 24, b.y + r.h / 2, 6, 7); ctx.fillRect(b.x + 18, b.y + r.h / 2, 6, 7); // legs
      rr(b.x - r.w / 2 - 4, b.y - r.h / 2 + 1, r.w + 8, 7, 3); ctx.fill(); // rim
      const brew = ELEM['FIWEO'[Math.floor(time * 1.5) % 5]].ball;
      ctx.fillStyle = brew; ctx.beginPath(); ctx.ellipse(b.x, b.y - r.h / 2 + 2, r.w / 2 - 3, 3.5, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.8; ctx.beginPath();
        ctx.arc(b.x + Math.sin(time * 2 + i * 2) * 25, b.y - r.h / 2 - ((time * 20 + i * 7) % 14), 2.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (b.kind === 6) { // mirror-shield golem: block body, silver mirror on the front (bottom)
      rr(r.x, r.y, r.w, r.h - 8, 6); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#e8f0ff'; rr(r.x - 4, r.y + r.h - 9, r.w + 8, 9, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(r.x + ((time * 60) % r.w), r.y + r.h - 8, 6, 7); // mirror shine
      ctx.fillStyle = '#ff4060'; ctx.fillRect(b.x - 14, r.y + 10, 6, 5); ctx.fillRect(b.x + 8, r.y + 10, 6, 5);
    } else if (b.kind === 7) { // parasite queen: blob + crown
      ctx.beginPath(); ctx.ellipse(b.x, b.y + 3, r.w / 2, r.h / 2 - 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#F5B700'; ctx.beginPath(); ctx.moveTo(b.x - 14, r.y + 4); ctx.lineTo(b.x - 10, r.y - 6); ctx.lineTo(b.x - 4, r.y + 2); ctx.lineTo(b.x, r.y - 8); ctx.lineTo(b.x + 4, r.y + 2); ctx.lineTo(b.x + 10, r.y - 6); ctx.lineTo(b.x + 14, r.y + 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2a0f3a'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(b.x - 24 + i * 12, b.y + 6 + Math.sin(time * 4 + i) * 2, 3, 0, Math.PI * 2); ctx.fill(); }
    } else if (b.kind === 8) { // frost core: hexagon core + ice shield ring (cracked when frostCrack)
      ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + time * 0.5; ctx.lineTo(b.x + Math.cos(a) * r.h / 2, b.y + Math.sin(a) * r.h / 2); } ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = frostCrack ? 'rgba(255,255,255,0.35)' : '#bff3ff'; ctx.lineWidth = 3; ctx.setLineDash(frostCrack ? [4, 6] : []);
      ctx.beginPath(); ctx.arc(b.x, b.y, r.h / 2 + 7, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      if (frostCrack) text('x3', b.x, b.y, 12, '#ffffff');
    } else if (b.kind === 5) { // Patient Zero: pulsing spore blob with purple lesions
      const p = 1 + Math.sin(time * 5) * 0.06;
      ctx.beginPath(); ctx.ellipse(b.x, b.y, r.w / 2 * p, r.h / 2 / p, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#7a2aa8';
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + time * 0.4; ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * r.w * 0.3, b.y + Math.sin(a) * r.h * 0.3, 3 + (i % 3), 0, Math.PI * 2); ctx.fill(); }
      const vc = virusCount();
      if (vc) text(T('boss.shield') + Math.min(60, vc * 10) + '%', b.x, b.y + r.h / 2 + 9, 8, '#9dff3c');
    } else { // overlord: core orb + plates
      ctx.beginPath(); ctx.arc(b.x, b.y, r.h / 2 + 2, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = info.c1; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(b.x, b.y, 70, 30, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
      for (const p of overlordPlates(b)) { rr(p.x, p.y, p.w, p.h, 3); ctx.fillStyle = '#c9d3ea'; ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(p.x + 2, p.y + 2, p.w - 4, 2); }
    }
    // eye tracking the paddle (all bosses)
    const ex = b.x + clamp((paddle.x - b.x) / 40, -5, 5), ey = b.y + 2 + (b.kind === 2 ? 2 : 0);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y + 2, b.kind === 3 ? 9 : 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = b.rage ? '#ff2040' : '#140a33'; ctx.beginPath(); ctx.arc(ex, ey + 1, b.kind === 3 ? 4.5 : 3.5, 0, Math.PI * 2); ctx.fill();
    if (b.rage) { ctx.globalAlpha = 0.25 + 0.15 * Math.sin(time * 12); ctx.fillStyle = '#ff2040'; rr(r.x - 4, r.y - 2, r.w + 8, r.h + 6, 8); ctx.fill(); }
    ctx.restore();
  }

  function drawBossBar() {
    if (!bosses.length) return;
    const hp = bosses.reduce((s, b) => s + Math.max(0, b.hp), 0), max = bosses.reduce((s, b) => s + b.max, 0);
    const info = BOSS_INFO[bosses[0].kind], x = 50, y = TOP + 4, w = W - 100;
    rr(x, y, w, 7, 3.5); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
    ctx.save(); ctx.shadowColor = info.c1; ctx.shadowBlur = 10;
    rr(x + 1, y + 1, Math.max(0, (w - 2) * hp / max), 5, 2.5); ctx.fillStyle = info.c1; ctx.fill(); ctx.restore();
    ctx.font = '800 8px ' + FONT; const nw = ctx.measureText(info.name).width + 10;
    rr(W / 2 - nw / 2, y + 9, nw, 12, 6); ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fill(); // backing: the boss sprite can pass under the title
    text(info.name, W / 2, y + 15, 8, 'rgba(255,255,255,0.9)');
  }

  function paddleBody(id, x, y, w, h, stunned) {
    const t = th(), sk = PADDLE_SKINS.find((s) => s.id === id) || PADDLE_SKINS[0];
    let c = sk.c || [t.acc2, '#fff', t.acc];
    if (id === 'plasma') { const hu = time * 120; c = ['hsl(' + (hu % 360) + ',100%,55%)', '#fff', 'hsl(' + ((hu + 140) % 360) + ',100%,55%)']; }
    if (stunned) c = ['#777', '#bbb', '#777'];
    ctx.save();
    ctx.shadowColor = stunned ? '#ffe14d' : id === 'void' || !sk.c ? t.acc : c[2]; ctx.shadowBlur = 18;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, c[0]); g.addColorStop(0.5, c[1]); g.addColorStop(1, c[2]);
    if (stunned && Math.floor(time * 20) % 2) ctx.globalAlpha = 0.5;
    rr(x, y, w, h, h / 2); ctx.fillStyle = g; ctx.fill();
    ctx.shadowBlur = 0;
    if (id === 'void') { ctx.strokeStyle = t.acc; ctx.lineWidth = 1.5; ctx.stroke(); }
    if (id === 'candy') {
      ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (let sx = x - h; sx < x + w; sx += 8) { ctx.beginPath(); ctx.moveTo(sx, y + h); ctx.lineTo(sx + 4, y + h); ctx.lineTo(sx + 4 + h, y); ctx.lineTo(sx + h, y); ctx.fill(); }
    }
    ctx.restore();
  }

  function drawPaddle() {
    const pf = paddle.puff, wob = pf * Math.sin((1 - pf) * 22) * 0.25; // YUM puff: springy swell that settles
    const w = paddle.w * (1 + paddle.sq * 0.05 + pf * 0.15 - wob * 0.3), h = paddle.h * (1 - paddle.sq * 0.1 + pf * 0.8 + wob);
    const x = paddle.x - w / 2, y = paddle.y + (paddle.h - h);
    paddleBody(save.skin.paddle, x, y, w, h, paddle.stun > 0);
    if (paddle.face) drawPaddleFace(x, y, w, Math.max(h, 10));
    ctx.save();
    if (effects.laser) { ctx.fillStyle = '#ff3cac'; ctx.fillRect(x + 2, y - 5, 5, 6); ctx.fillRect(x + w - 7, y - 5, 5, 6); }
    if (effects.sticky) { ctx.fillStyle = 'rgba(200,110,255,0.9)'; for (let i = 0; i < 5; i++) ctx.fillRect(x + 6 + i * (w - 12) / 4 - 1, y - 1, 2, 2); }
    if (effects.magnet) { ctx.strokeStyle = 'rgba(136,238,255,' + (0.3 + 0.2 * Math.sin(time * 10)) + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(paddle.x, y + 4, w / 2 + 6, Math.PI, 0); ctx.stroke(); }
    ctx.restore();
    if (shield) {
      ctx.save(); ctx.shadowColor = '#39f'; ctx.shadowBlur = 14;
      ctx.fillStyle = 'rgba(80,160,255,' + (0.6 + 0.3 * Math.sin(time * 6)) + ')';
      ctx.fillRect(0, SHIELD_Y, W, 3); ctx.restore();
    }
  }

  // One ball + its trail in the given skin. Trails reuse the stored position ring buffer; no extra state.
  function drawBallSkin(id, b, fire, dim, tint) {
    dim = dim === undefined ? 1 : dim;
    const tr = b.trail, n = tr.length / 2;
    const col = tint || (fire ? '#ff8a2a' : id === 'fire' ? '#ff6a00' : id === 'comet' ? '#9fd8ff' : id === 'ghost' ? '#c8d0ff' : th().acc);
    for (let i = 0; i < n; i++) {
      if (id === 'ghost' && i % 2) continue;
      const f = (i + 1) / n, r = b.r * f * (id === 'comet' ? 1.4 : id === 'rainbow' ? 1.2 : 1);
      ctx.globalAlpha = f * (id === 'comet' ? 0.5 : 0.35) * dim;
      ctx.fillStyle = fire || tint ? col : id === 'simya' ? ELEM['FIWEO'[i % 5]].ball : id === 'rainbow' ? 'hsl(' + ((i * 25 + time * 300) % 360) + ',100%,60%)' : id === 'fire' ? (i % 2 ? '#ffe14d' : '#ff6a00') : col;
      const px = tr[i * 2] + (id === 'ghost' ? Math.sin(time * 10 + i) * 2 : 0), py = tr[i * 2 + 1];
      if (id === 'pixel') ctx.fillRect(Math.round(px - r), Math.round(py - r), Math.ceil(r * 2), Math.ceil(r * 2));
      else { ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = (id === 'ghost' ? 0.55 + 0.25 * Math.sin(time * 6) : 1) * dim;
    ctx.save();
    ctx.translate(b.x, b.y); ctx.scale(1 + b.sq * 0.25, 1 - b.sq * 0.25);
    ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(glowSprite(col), -b.r * 3.6, -b.r * 3.6, b.r * 7.2, b.r * 7.2); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = tint ? '#fff' : fire ? '#ffe9a0' : id === 'rainbow' ? 'hsl(' + ((time * 300) % 360) + ',100%,75%)' : id === 'fire' ? '#ffd08a' : '#fff';
    if (id === 'pixel') ctx.fillRect(-b.r, -b.r, b.r * 2, b.r * 2);
    else { ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // Trail styles: star dust (twinkling crosses), lightning sparks (jagged line), ink drops (falling blots).
  function drawTrailStyle(ts, tr) {
    const n = tr.length / 2;
    ctx.save();
    if (ts === 'star') {
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1;
      for (let i = 0; i < n; i += 3) { const f = i / n, s2 = 1 + 2 * f * Math.abs(Math.sin(time * 9 + i)); ctx.globalAlpha = f; const x = tr[i * 2], y = tr[i * 2 + 1]; ctx.beginPath(); ctx.moveTo(x - s2, y); ctx.lineTo(x + s2, y); ctx.moveTo(x, y - s2); ctx.lineTo(x, y + s2); ctx.stroke(); }
    } else if (ts === 'bolt') {
      ctx.strokeStyle = '#E0AAFF'; ctx.lineWidth = 1.3; ctx.globalAlpha = 0.85; ctx.beginPath();
      for (let i = 0; i < n; i += 2) { const x = tr[i * 2] + rand(-3, 3), y = tr[i * 2 + 1] + rand(-3, 3); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    } else if (ts === 'rainbow') { // Gökkuşağı Plazma
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i += 2) { const f = i / n; ctx.globalAlpha = 0.6 * f; ctx.fillStyle = 'hsl(' + ((i * 22 + time * 400) % 360) + ',100%,60%)'; ctx.beginPath(); ctx.arc(tr[i * 2], tr[i * 2 + 1], 2 + 3 * f, 0, Math.PI * 2); ctx.fill(); }
    } else if (ts === 'moon') { // Kanlı Ay: dark red crescent sparks
      ctx.fillStyle = '#c8102e';
      for (let i = 0; i < n; i += 3) { const f = i / n, x = tr[i * 2], y = tr[i * 2 + 1], r2 = 2 + 2 * f; ctx.globalAlpha = 0.8 * f; ctx.beginPath(); ctx.arc(x, y, r2, 0.3 * Math.PI, 1.7 * Math.PI); ctx.arc(x + r2 * 0.5, y, r2 * 0.8, 1.6 * Math.PI, 0.4 * Math.PI, true); ctx.fill(); }
    } else if (ts === 'pixel') { // 8-Bit Piksel
      for (let i = 0; i < n; i += 2) { const f = i / n; ctx.globalAlpha = f; ctx.fillStyle = ['#7dff3c', '#2ef2ff', '#ffe14d'][i % 3]; const s2 = Math.round(2 + 3 * f); ctx.fillRect(Math.round(tr[i * 2] / 3) * 3 - s2 / 2, Math.round(tr[i * 2 + 1] / 3) * 3 - s2 / 2, s2, s2); }
    } else if (ts === 'ink') {
      ctx.fillStyle = '#1b2a6b';
      for (let i = 0; i < n; i += 2) { const f = i / n; ctx.globalAlpha = 0.7 * f; ctx.beginPath(); ctx.arc(tr[i * 2], tr[i * 2 + 1] + (1 - f) * 6, 1.5 + 2.5 * f, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }
  function drawBalls() {
    if (synOn.swarm && balls.length > 1) { // swarm links
      ctx.save(); ctx.globalAlpha = 0.3; ctx.strokeStyle = PW.magnet.col; ctx.lineWidth = 1;
      ctx.beginPath(); balls.forEach((b, i) => (i ? ctx.lineTo(b.x, b.y) : ctx.moveTo(b.x, b.y))); ctx.stroke(); ctx.restore();
    }
    for (const b of balls) {
      const inf = infOf(b), last = b.infHits === 1 && b.inf && b.inf.length && Math.floor(time * 10) % 2; // last touch: flicker
      if (b.iced) { ctx.save(); ctx.globalAlpha = 0.75; ctx.fillStyle = '#bff3ff'; rr(b.x - 8, b.y - 8, 16, 16, 3); ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore(); }
      drawBallSkin(save.skin.ball, b, !!effects.fire, 1, inf.length && !last ? ELEM[inf[0]].ball : (!effects.fire && cosCol('trail')) || null);
      const ts = (TRAILS.find((o) => o.id === save.cos.trail) || {}).style;
      if (ts && b.trail.length > 4) drawTrailStyle(ts, b.trail);
      if (inf.length) { // infusion halo (outer ring = second infusion with Prism)
        ctx.save(); ctx.lineWidth = 1.5;
        inf.forEach((el, i) => { ctx.strokeStyle = ELEM[el].ball; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 2.5 + i * 2.5, 0, Math.PI * 2); ctx.stroke(); });
        ctx.restore();
      }
    }
  }

  // ---------- brick-surprise art (all simple paths, centred on 0,0, about 20 px tall) ----------
  const popIn = (f) => { f = clamp(f, 0, 1) - 1; return 1 + 2.70158 * f * f * f + 1.70158 * f * f; }; // easeOutBack
  const INK = '#2a1040';
  function bubbleText(s, x, y, size, col) {
    const ch = Array.from(s);
    ctx.font = '900 ' + size + 'px ' + BUBBLY; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const ws = ch.map((c) => ctx.measureText(c).width), tot = ws.reduce((a, b) => a + b, 0);
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.3; ctx.strokeStyle = INK;
    for (let pass = 0; pass < 2; pass++) { // all outlines first so they never cut into a neighbour letter
      let cx = x - tot / 2;
      ch.forEach((c, i) => {
        const dy = reduceMotion ? 0 : Math.sin(time * 10 + i * 0.9) * size * 0.08;
        if (pass) { ctx.fillStyle = col; ctx.fillText(c, cx, y + dy); }
        else { ctx.strokeText(c, cx, y + dy + size * 0.07); ctx.strokeText(c, cx, y + dy); } // second stroke = drop shadow

        cx += ws[i];
      });
    }
  }
  const circ = (x, y, r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
  const oval = (x, y, rx, ry, col, rot) => { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); ctx.fill(); };
  const eye = (x, y, r, px, py) => { circ(x, y, r, '#fff'); circ(x + (px || 0), y + (py || 0), r * 0.5, INK); };
  function artChicken(t, run) {
    const st = run ? Math.sin(t * 25) * 3 : 0;
    ctx.strokeStyle = '#ff9a3c'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-2, 5); ctx.lineTo(-2 - st, 10); ctx.moveTo(2, 5); ctx.lineTo(2 + st, 10); ctx.stroke();
    oval(-8, -3, 3, 4, '#f0e2d0', -0.5);
    oval(0, 0, 9, 7, '#fff8ec');
    circ(6, -6, 5, '#fff8ec');
    circ(5, -11, 2, '#ff4a4a'); circ(7.5, -11.6, 2, '#ff4a4a'); circ(9.6, -10, 1.6, '#ff4a4a');
    ctx.fillStyle = '#ffb000'; ctx.beginPath(); ctx.moveTo(10.5, -7); ctx.lineTo(14.5, -5.5); ctx.lineTo(10.5, -3.8); ctx.fill();
    circ(10.2, -2.6, 1.3, '#ff4a4a'); circ(7.6, -7.2, 1.1, INK);
    oval(-1, 0, 5, 3.5, '#efdcc6', -Math.sin(t * (run ? 30 : 4)) * 0.6);
  }
  function artFace(w, h, col, t, tongue) {
    rr(-w / 2, -h / 2, w, h, 3); ctx.fillStyle = col; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, 2);
    for (const s of [-1, 1]) { circ(s * 5.5, -2, 5, INK); eye(s * 5.5, -2, 4.3, Math.sin(t * 23 + s) * 1.6, Math.cos(t * 19 + s) * 1.6); }
    oval(0, 4, 2.6, 2, INK);
    if (tongue) oval(1.2, 6.4, 1.9, 2.6, '#ff6f9a', 0.3);
  }
  function artHorn(t) {
    ctx.save(); ctx.rotate(-0.5);
    ctx.fillStyle = '#ff4fd8'; ctx.beginPath(); ctx.moveTo(-10, -3); ctx.lineTo(2, -1); ctx.lineTo(2, 1); ctx.lineTo(-10, 3); ctx.fill();
    ctx.fillStyle = '#ffe14d'; ctx.fillRect(-6, -2.4, 2, 4.8);
    const ext = clamp(Math.sin(Math.min(t, 1) * Math.PI) * 1.3, 0, 1); // blow-out unrolls then curls back
    ctx.strokeStyle = '#2ef2ff'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(2, 0);
    for (let i = 1; i <= 8; i++) ctx.lineTo(2 + i * 2.6 * ext, Math.sin(i * 1.2 + t * 20) * 1.5 * ext);
    if (ext < 0.6) ctx.arc(2 + 21 * ext, 3, 3, -Math.PI / 2, Math.PI);
    ctx.stroke(); ctx.restore();
  }
  function artFrog(sq) {
    ctx.save(); ctx.scale(1 + sq * 0.25, 1 - sq * 0.25);
    oval(-6, 5, 3.5, 2, '#33b844'); oval(6, 5, 3.5, 2, '#33b844');
    oval(0, 0, 9, 6.5, '#4dd65a'); oval(0, 2.5, 5.5, 3, '#c6f59a');
    circ(-4.5, -5, 3.2, '#4dd65a'); circ(4.5, -5, 3.2, '#4dd65a'); eye(-4.5, -5.3, 2.3, 0.4, 0.3); eye(4.5, -5.3, 2.3, -0.4, 0.3);
    ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -0.5, 4.5, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    circ(-6, 0.5, 1.2, 'rgba(255,120,150,0.6)'); circ(6, 0.5, 1.2, 'rgba(255,120,150,0.6)');
    ctx.restore();
  }
  function artGhost(t) {
    ctx.fillStyle = 'rgba(236,242,255,0.85)'; ctx.beginPath(); ctx.moveTo(-9, 8); ctx.lineTo(-9, -2); ctx.arc(0, -2, 9, Math.PI, 0); ctx.lineTo(9, 8);
    for (let i = 0; i < 3; i++) { const x0 = 9 - i * 6; ctx.quadraticCurveTo(x0 - 3, 8 + 4 * Math.sin(t * 9 + i), x0 - 6, 8); }
    ctx.fill();
    oval(-3.5, -3, 1.8, 2.6, INK); oval(3.5, -3, 1.8, 2.6, INK); oval(0, 3, 2, 2.6 + Math.sin(t * 8) * 0.6, INK);
    circ(-6, 1, 1.4, 'rgba(255,140,190,0.6)'); circ(6, 1, 1.4, 'rgba(255,140,190,0.6)');
  }
  function artPizza() {
    ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.moveTo(-9, -7); ctx.lineTo(9, -7); ctx.lineTo(0, 11); ctx.closePath(); ctx.fill();
    rr(-10.5, -10, 21, 4.5, 2.2); ctx.fillStyle = '#c8782a'; ctx.fill();
    circ(-3.5, -2.5, 2, '#e8402f'); circ(3.2, -1.5, 1.8, '#e8402f'); circ(0, 4, 1.6, '#e8402f');
    circ(-1, -4.5, 0.8, '#5aa83a'); circ(1.5, 1.5, 0.7, '#5aa83a');
  }
  function artSneeze(w, h, col, t) { // wind-up puff, then the big HAPŞU
    const k = t < 0.55 ? 1 + t * 0.5 : 1 + Math.max(0, 0.4 - (t - 0.55)) * 0.6 * Math.cos((t - 0.55) * 30);
    ctx.save(); ctx.scale(k, 1 / Math.sqrt(k) + (t < 0.55 ? 0 : 0.05));
    rr(-w / 2, -h / 2, w, h, 3); ctx.fillStyle = col; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.beginPath();
    if (t < 0.55) { ctx.arc(-5, -1.5, 2.2, Math.PI * 1.1, Math.PI * 1.9); ctx.moveTo(7.2, -1.5); ctx.arc(5, -1.5, 2.2, Math.PI * 1.1, Math.PI * 1.9); }
    else { ctx.moveTo(-7, -3.5); ctx.lineTo(-4, -1.5); ctx.lineTo(-7, 0.5); ctx.moveTo(7, -3.5); ctx.lineTo(4, -1.5); ctx.lineTo(7, 0.5); }
    ctx.stroke();
    if (t < 0.55) oval(0, 3.5, 1 + t * 2.5, 0.8 + t * 2.5, INK); else oval(0, 3.5, 4, 2.2, INK);
    ctx.restore();
  }
  function artBalloon(col, t) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 10);
    for (let i = 1; i <= 4; i++) ctx.lineTo(Math.sin(t * 6 + i) * 2, 10 + i * 3); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 9); ctx.lineTo(-2, 12); ctx.lineTo(2, 12); ctx.fill();
    oval(0, 0, 8, 10, col); oval(-3, -4, 1.8, 3, 'rgba(255,255,255,0.55)', -0.4);
    circ(-2.5, 0, 1, INK); circ(2.5, 0, 1, INK);
    ctx.strokeStyle = INK; ctx.beginPath(); ctx.arc(0, 1.5, 2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  }
  function artPoop(t) {
    const w = Math.sin(t * 8) * 0.5;
    oval(0, 5, 8, 3.8, '#8a5a2b'); oval(w, 0.5, 6, 3.3, '#9a6634'); oval(w * 2, -3.5, 4, 2.7, '#a8723c');
    ctx.fillStyle = '#a8723c'; ctx.beginPath(); ctx.moveTo(w * 2 - 2, -5); ctx.quadraticCurveTo(w * 2 + 1, -10, w * 2 + 2.5, -8); ctx.lineTo(w * 2 + 2, -5); ctx.fill();
    eye(-2.4, 0.5, 1.7, 0, 0.3); eye(2.4, 0.5, 1.7, 0, 0.3);
    ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 3.6, 2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(160,255,110,0.55)'; ctx.beginPath(); // stink lines
    for (const sx of [-5, 5]) { ctx.moveTo(sx, -6); ctx.quadraticCurveTo(sx + 2, -9 - Math.sin(t * 6 + sx), sx, -12); }
    ctx.stroke();
  }
  function artDuck(t, i) {
    const fl = Math.sin(t * 22 + i) * 0.7;
    ctx.fillStyle = '#ff9a3c'; ctx.fillRect(-2 + Math.sin(t * 14 + i) * 1.5, 4, 2, 3); ctx.fillRect(1 - Math.sin(t * 14 + i) * 1.5, 4, 2, 3);
    oval(0, 0, 7, 5, '#ffe14d'); ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.moveTo(-6, -1); ctx.lineTo(-10, -4); ctx.lineTo(-5, 2); ctx.fill();
    circ(5, -5, 3.8, '#ffe14d'); oval(9, -4.5, 2.7, 1.2, '#ff9a3c'); circ(6, -6, 0.9, INK);
    oval(-1, -1.5, 4, 2.3, '#ffc61a', -fl);
  }
  function artCat(t, paw, pa) {
    if (paw > 0) { // swatting arm toward the ball
      const d = 9 + paw * 12, px = Math.cos(pa) * d, py = Math.sin(pa) * d;
      ctx.strokeStyle = '#ff9a3c'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(px, py); ctx.stroke();
      circ(px, py, 3.6, '#ffb86b'); circ(px + Math.cos(pa) * 1.5, py + Math.sin(pa) * 1.5, 1.4, '#ff8fb0');
    }
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.moveTo(s * 8.5, -3); ctx.lineTo(s * 6.5, -13); ctx.lineTo(s * 1.5, -7.5); ctx.fill();
      ctx.fillStyle = '#ff8fb0'; ctx.beginPath(); ctx.moveTo(s * 6.8, -5); ctx.lineTo(s * 6.2, -10.5); ctx.lineTo(s * 3.5, -7.5); ctx.fill();
    }
    circ(0, 0, 9, '#ff9a3c');
    ctx.fillStyle = '#c96a1e'; ctx.fillRect(-0.7, -8.5, 1.4, 3.5); ctx.fillRect(-3.5, -8, 1.2, 2.5); ctx.fillRect(2.3, -8, 1.2, 2.5);
    const bl = Math.sin(t * 3) > 0.95 ? 0.3 : 1; // blink
    oval(-3.6, -1, 1.6, 2.4 * bl, INK); oval(3.6, -1, 1.6, 2.4 * bl, INK); circ(-3.1, -1.8, 0.6, '#fff'); circ(4.1, -1.8, 0.6, '#fff');
    ctx.fillStyle = '#ff8fb0'; ctx.beginPath(); ctx.moveTo(-1.3, 2); ctx.lineTo(1.3, 2); ctx.lineTo(0, 3.3); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.beginPath();
    ctx.arc(-1.3, 3.5, 1.3, 0, Math.PI); ctx.moveTo(2.6, 3.5); ctx.arc(1.3, 3.5, 1.3, 0, Math.PI);
    for (const s of [-1, 1]) { ctx.moveTo(s * 4, 3); ctx.lineTo(s * 11, 2); ctx.moveTo(s * 4, 4); ctx.lineTo(s * 11, 5); }
    ctx.stroke();
  }
  // One portrait/frame of a surprise character; used in play (drawFun) and on the collection screen.
  function drawCritter(id, t, a) {
    a = a || {};
    if (id === 'chicken') artChicken(t, a.run);
    else if (id === 'face') artFace(a.w || 27, a.h || 13, a.col || '#ffe14d', t, a.tongue !== false);
    else if (id === 'party') artHorn(a.horn === undefined ? (t % 1.4) : a.horn);
    else if (id === 'frog') artFrog(a.sq || Math.max(0, Math.sin(t * 3)) * 0.3);
    else if (id === 'ghost') artGhost(t);
    else if (id === 'pizza') artPizza();
    else if (id === 'sneeze') artSneeze(a.w || 27, a.h || 13, a.col || '#4dff88', a.st === undefined ? t % 1.4 : a.st);
    else if (id === 'balloon') artBalloon(a.col || '#ff4fd8', t);
    else if (id === 'poop') artPoop(t);
    else if (id === 'ducks') { ctx.save(); ctx.translate(-8, 2); artDuck(t, 0); ctx.translate(16, 3); ctx.scale(0.7, 0.7); artDuck(t, 2); ctx.restore(); }
    else if (id === 'cat') artCat(t, a.paw === undefined ? Math.max(0, Math.sin(t * 2)) : a.paw, a.pa === undefined ? -0.8 : a.pa);
    else if (id === 'egg') { oval(0, 0, 3.6, 4.6, '#fff6e0'); oval(-1.2, -1.6, 1, 1.6, 'rgba(255,255,255,0.9)'); }
  }
  function drawFun() {
    for (const a of fun) {
      const t = a.t;
      ctx.save(); ctx.translate(a.x, a.y);
      if (a.id === 'chicken') {
        const s = popIn(t / 0.25);
        ctx.translate(0, -Math.abs(Math.sin(t * 20)) * (t > 0.35 ? 3 : 0) - 6);
        ctx.scale(a.dir * s, s); drawCritter('chicken', t, { run: t > 0.35 });
      } else if (a.id === 'face') {
        ctx.rotate(a.rot); const s = t < 0.45 ? 1 + Math.sin(t * 30) * 0.12 * (1 - t / 0.45) : 1;
        ctx.scale(s, 1 / s); drawCritter('face', t, { w: a.w, h: a.h, col: a.col, tongue: t > 0.45 });
      } else if (a.id === 'party') {
        ctx.globalAlpha = clamp((1.1 - t) * 4, 0, 1); ctx.scale(popIn(t / 0.2), popIn(t / 0.2)); drawCritter('party', t, { horn: t });
      } else if (a.id === 'frog') {
        const sq = t < 0.15 ? t / 0.15 * 0.6 : t < 0.65 ? -0.3 : t < 0.8 ? 0.6 * (0.8 - t) / 0.15 : 0;
        ctx.scale(popIn(t / 0.15) * ((a.to.x > a.x0) ? 1 : -1), popIn(t / 0.15)); drawCritter('frog', t, { sq });
      } else if (a.id === 'ghost') {
        ctx.globalAlpha = clamp(Math.min(t / 0.3, (2.6 - t) / 0.7), 0, 1);
        ctx.translate(Math.sin(t * 5) * 2, Math.sin(t * 4) * 2); ctx.scale(1 + Math.sin(t * 7) * 0.05, 1 - Math.sin(t * 7) * 0.05);
        drawCritter('ghost', t);
      } else if (a.id === 'pizza' || a.id === 'poop' || a.id === 'egg') {
        ctx.rotate(Math.sin(t * 4) * 0.3); const s = popIn(t / 0.2) * (1 + Math.sin(t * 10) * 0.04); ctx.scale(s, 2 - s);
        drawCritter(a.id, t);
      } else if (a.id === 'sneeze') {
        ctx.globalAlpha = clamp((1.1 - t) * 5, 0, 1); drawCritter('sneeze', t, { w: a.w, h: a.h, col: a.kc || a.col, st: t });
      } else if (a.id === 'balloon') { // the brick rounds off into a balloon, then rises
        const f = clamp(t / 0.3, 0, 1);
        if (f < 1) { ctx.globalAlpha = 1 - f; rr(-a.w / 2, -a.h / 2, a.w, a.h, 3 + f * 6); ctx.fillStyle = a.col; ctx.fill(); ctx.globalAlpha = 1; }
        const s = popIn(f); ctx.rotate(Math.sin(t * 3) * 0.15); ctx.scale(s, s); drawCritter('balloon', t, { col: a.col });
      } else if (a.id === 'ducks') {
        for (let i = 0; i < 5; i++) {
          ctx.save(); ctx.translate(-a.dir * i * 22, -Math.abs(Math.sin(t * 10 + i)) * 3); ctx.rotate(Math.sin(t * 12 + i) * 0.12);
          const s = i ? 0.75 : 1; ctx.scale(a.dir * s, s); artDuck(t, i); ctx.restore();
        }
      } else if (a.id === 'cat') {
        const out = a.swat ? clamp(1 - (t - a.swat - 0.45) / 0.25, 0, 1) : 1, s = popIn(t / 0.25) * out;
        const paw = a.swat ? Math.sin(clamp((t - a.swat) / 0.35, 0, 1) * Math.PI) : 0;
        ctx.scale(s, s); drawCritter('cat', t, { paw, pa: a.pa || 0 });
      }
      ctx.restore();
    }
  }
  function drawPaddleFace(x, y, w, h) {
    const f = paddle.face, cx = x + w / 2, cy = y + h * 0.5, ex = Math.min(10, w * 0.16);
    ctx.save();
    if (f.k === 'ew') { rr(x, y, w, h, h / 2); ctx.fillStyle = 'rgba(130,210,60,0.45)'; ctx.fill(); }
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.beginPath();
    if (f.k === 'yum') { // happy ^ ^ eyes, open mouth
      for (const s of [-1, 1]) { ctx.moveTo(cx + s * ex - 2.5, cy - 1); ctx.lineTo(cx + s * ex, cy - 3.5); ctx.lineTo(cx + s * ex + 2.5, cy - 1); }
      ctx.stroke(); oval(cx, cy + 2, 3.2, 2.4, INK); oval(cx + 0.8, cy + 3.2, 1.8, 1.2, '#ff6f9a');
    } else { // scrunched > < eyes, wobbly mouth, stink lines
      ctx.moveTo(cx - ex - 2.5, cy - 3.5); ctx.lineTo(cx - ex + 1.5, cy - 1.5); ctx.lineTo(cx - ex - 2.5, cy + 0.5);
      ctx.moveTo(cx + ex + 2.5, cy - 3.5); ctx.lineTo(cx + ex - 1.5, cy - 1.5); ctx.lineTo(cx + ex + 2.5, cy + 0.5);
      ctx.moveTo(cx - 4, cy + 3); for (let i = 1; i <= 4; i++) ctx.lineTo(cx - 4 + i * 2, cy + 3 + (i % 2 ? -1.2 : 1.2));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(160,255,110,0.7)'; ctx.beginPath();
      for (const sx of [-12, 0, 12]) { ctx.moveTo(cx + sx, y - 2); ctx.quadraticCurveTo(cx + sx + 3, y - 6 - Math.sin(time * 8 + sx), cx + sx, y - 11); }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawObjects() {
    for (const p of pills) {
      const d = PW[p.type];
      ctx.save(); ctx.shadowColor = d.col; ctx.shadowBlur = 12;
      rr(p.x - 17, p.y - 7, 34, 14, 7); ctx.fillStyle = 'rgba(10,5,25,0.85)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = d.good ? d.col : '#ff4a4a'; ctx.stroke();
      ctx.restore();
      text(d.name, p.x, p.y + 0.5, d.name.length > 4 ? 7 : 8, d.col);
    }
    ctx.save(); ctx.shadowColor = synOn.flame ? '#ff8a2a' : '#ff3cac'; ctx.shadowBlur = 8; ctx.fillStyle = synOn.flame ? '#ffe14d' : '#ffd0f0';
    for (const l of lasers) ctx.fillRect(l.x - 1.5, l.y - 8, 3, synOn.flame ? 14 : 10);
    ctx.restore();
    for (const z of scorches) { ctx.globalAlpha = 0.45 * clamp(z.t / 4, 0, 1); ctx.fillStyle = '#1a0a02'; ctx.fillRect(0, z.y - 1, W, BH + 2); } // charred rows
    ctx.globalAlpha = 1;
    if (burns.length) { // burning rows
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const z of burns) { ctx.globalAlpha = clamp(z.t, 0, 1) * (0.18 + 0.1 * Math.sin(time * 18 + z.y)); ctx.fillStyle = '#ff6a00'; ctx.fillRect(0, z.y - 2, W, BH + 4); }
      ctx.restore();
    }
    if (arcs.length) { // chain lightning: jagged, re-randomised every frame
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
      for (const a of arcs) {
        for (const [lw, col] of [[5, 'rgba(184,41,255,0.55)'], [1.5, '#E0AAFF']]) { // plasma zigzag (electric palette)
          ctx.globalAlpha = clamp(a.t / 0.3, 0, 1); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(a.x1, a.y1);
          for (let i = 1; i < 6; i++) ctx.lineTo(a.x1 + (a.x2 - a.x1) * i / 6 + rand(-5, 5), a.y1 + (a.y2 - a.y1) * i / 6 + rand(-5, 5));
          ctx.lineTo(a.x2, a.y2); ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (mirrorLines.length) { // mirror copy: dotted chrome line to the copy point
      ctx.save(); ctx.setLineDash([3, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#e6eeff';
      for (const a of mirrorLines) { ctx.globalAlpha = clamp(a.t / 0.7, 0, 1); ctx.beginPath(); ctx.moveTo(a.x1, a.y1); ctx.lineTo(a.x2, a.y2); ctx.stroke(); }
      ctx.restore();
    }
    if (grav) { // gravity warning: big arrow + edge chevrons, blinking for 1.5 s
      const on = Math.floor(grav.t * 6) % 2 === 0, [dc, dr, ang] = grav.d;
      ctx.save(); ctx.globalAlpha = on ? 0.35 : 0.15; ctx.fillStyle = '#7dff3c';
      ctx.translate(W / 2, 250); ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(60, 0); ctx.lineTo(10, -40); ctx.lineTo(10, -16); ctx.lineTo(-55, -16); ctx.lineTo(-55, 16); ctx.lineTo(10, 16); ctx.lineTo(10, 40); ctx.closePath(); ctx.fill();
      ctx.restore();
      if (on) {
        ctx.save(); ctx.strokeStyle = '#7dff3c'; ctx.lineWidth = 3; ctx.globalAlpha = 0.8;
        for (let i = 0; i < 4; i++) {
          const ex = dc ? (dc > 0 ? W - 10 : 10) : 60 + i * 80, ey = dr ? (dr > 0 ? PY - 40 : TOP + 14) : 120 + i * 90;
          ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(-5, -7); ctx.lineTo(2, 0); ctx.lineTo(-5, 7); ctx.stroke(); ctx.restore();
        }
        ctx.restore();
      }
    }
    for (const wl of wells) { // gravity wells
      ctx.save(); ctx.globalAlpha = 0.25 * Math.min(1, wl.t); ctx.strokeStyle = '#b26bff'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(wl.x, wl.y, 20 + ((time * 40 + i * 30) % 90), 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
    drawPrismAim();
    const served = balls.find((b) => b.stuck && b.serve);
    if (served && !intro) { // ghost preview before launch
      const inf = infOf(served)[0], pulse = 0.12 + 0.12 * Math.sin(time * 6);
      ctx.save(); ctx.fillStyle = '#ffffff';
      for (const k of bricks) {
        if (k.dead || !(k === called || (inf && ELEM[k.type] && k.type !== inf && REACT[[inf, k.type].sort().join('')]))) continue;
        ctx.globalAlpha = pulse; rr(k.x - 1, k.y - 1, k.w + 2, k.h + 2, 3); ctx.fill();
      }
      ctx.restore();
    }
    if (called && !called.dead) { // Called Shot reticle
      const cx = called.x + called.w / 2, cy = called.y + called.h / 2;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(time * 2); ctx.strokeStyle = '#ff4060'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.moveTo(-16, 0); ctx.lineTo(-8, 0); ctx.moveTo(8, 0); ctx.lineTo(16, 0); ctx.moveTo(0, -16); ctx.lineTo(0, -8); ctx.moveTo(0, 8); ctx.lineTo(0, 16); ctx.stroke();
      ctx.restore();
    }
    if (zones.length) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const z of zones) { ctx.globalAlpha = clamp(z.t / 1.5, 0, 1) * (0.3 + 0.15 * Math.sin(time * 20 + z.x)); ctx.fillStyle = '#ff6a00'; ctx.beginPath(); ctx.arc(z.x, z.y, 12, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    for (const s of shots) {
      ctx.save();
      const col = s.col || '#ffb000';
      ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.fillStyle = col;
      if (s.rock) { rr(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2, 2); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(s.x, s.y, s.r + Math.sin(time * 15) * (s.homing ? 1 : 0), 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, 2, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    if (beam) {
      ctx.save();
      if (beam.t < 0.8) { ctx.globalAlpha = 0.4 + 0.4 * Math.sin(time * 40); ctx.strokeStyle = '#ff3cac'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(beam.x, BOSS_Y); ctx.lineTo(beam.x, H); ctx.stroke(); }
      else { ctx.shadowColor = '#ff3cac'; ctx.shadowBlur = 25; ctx.fillStyle = 'rgba(255,60,172,0.8)'; ctx.fillRect(beam.x - 6, BOSS_Y, 12, H); ctx.fillStyle = '#fff'; ctx.fillRect(beam.x - 2, BOSS_Y, 4, H); }
      ctx.restore();
    }
  }

  function drawFx() {
    ctx.globalCompositeOperation = 'lighter';
    const ps = save.cos.set;
    if (ps === 'default') for (let i = 0; i < parts.length && i < 160; i++) { const p = parts[i]; if (p.size < 2.5) continue; ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * 0.5; ctx.drawImage(glowSprite(p.col), p.x - p.size * 2, p.y - p.size * 2, p.size * 4, p.size * 4); }
    if (ps === 'water' || ps === 'wood') ctx.globalCompositeOperation = 'source-over';
    for (const p of parts) {
      ctx.globalAlpha = clamp(p.life / p.max * 1.4, 0, 1) * (ps === 'water' ? 0.6 : 1); ctx.fillStyle = ps === 'wood' && p.size < 3 ? '#c89a62' : p.col;
      if (p.shard) { const s2 = p.size; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot + p.vx * 0.01); ctx.beginPath(); ctx.moveTo(0, -s2); ctx.lineTo(s2 * 0.5, s2 * 0.6); ctx.lineTo(-s2 * 0.5, s2 * 0.6); ctx.fill(); ctx.restore(); }
      else if (p.puff) { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); }
      else if (ps === 'water') { ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.8, 0, Math.PI * 2); ctx.fill(); }
      else if (ps === 'crystal') { ctx.beginPath(); ctx.moveTo(p.x, p.y - p.size); ctx.lineTo(p.x + p.size * 0.7, p.y + p.size * 0.6); ctx.lineTo(p.x - p.size * 0.7, p.y + p.size * 0.6); ctx.fill(); }
      else ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const r of rings) { ctx.globalAlpha = clamp(r.life / 0.4, 0, 1); ctx.strokeStyle = r.col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.globalCompositeOperation = 'source-over';
    for (const p of pops) {
      ctx.globalAlpha = clamp(p.life * 2, 0, 1);
      if (p.bub) bubbleText(p.txt, p.x, p.y, Math.max(1, p.size * popIn((p.max - p.life) / 0.22)), p.col);
      else text(p.txt, p.x, p.y, p.size * (1 + Math.max(0, p.life - 0.75) * 2), p.col, 'center', p.col);
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    const t = th();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, W, TOP);
    ctx.globalAlpha = 0.5; ctx.fillStyle = t.acc; ctx.fillRect(0, TOP - 1, W, 1); ctx.globalAlpha = 1;
    text(T('hud.score'), 10, 13, 9, 'rgba(255,255,255,0.6)', 'left');
    if (!userLvl) { ctx.save(); ctx.translate(TOZ_HUD.x, TOZ_HUD.y); ctx.scale(1 + 0.45 * tozPunch, 1 + 0.45 * tozPunch); text(T('cur.dust_sp') + hudToz(), 0, 0, 9, '#ffd23c', 'left'); ctx.restore(); }
    text(String(score), 10, 29, 16, '#F5B700', 'left');
    const m = multiplier();
    if (m > 1) text('x' + m, 92, 29, 13, '#ffe14d', 'left', '#ffe14d');
    const name = String(level.name || '');
    text(rogueOn ? T('hud.rogue_floor') + Math.min(15, rogue.floor) + '/15' : endless ? (mut ? mut.name + ' - ' : '') + T('hud.depth') + depth : daily ? T('hud.daily') + dailyMod.name : userLvl ? (edTest ? T('hud.test_play') : T('hud.custom_level')) : T('hud.level') + (levelIdx + 1), W / 2, 13, 9, t.acc);
    ctx.font = '800 12px ' + FONT; const nw = ctx.measureText(name).width;
    text(name, W / 2, 29, nw > 150 ? Math.max(8, 12 * 150 / nw) : 12, '#fff'); // shrink to fit, never cut
    for (let i = 0; i < lives; i++) {
      ctx.save(); ctx.shadowColor = '#ff6fd8'; ctx.shadowBlur = 6; ctx.fillStyle = '#ff6fd8';
      ctx.beginPath(); ctx.arc(W - 56 - i * 11, 22, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    // pause button
    rr(PAUSE_RECT.x + 4, PAUSE_RECT.y + 3, 32, 30, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(); ctx.strokeStyle = t.acc; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(PAUSE_RECT.x + 15, PAUSE_RECT.y + 11, 4, 14); ctx.fillRect(PAUSE_RECT.x + 22, PAUSE_RECT.y + 11, 4, 14);
    // taken cards: small icons bottom-left, above the timer pills
    deck.forEach((e, i) => {
      const d = CARD[e.id], col = d.cursed ? '#b26bff' : RAR[d.r].col, x0 = 6 + i * 19, y0 = H - 44;
      rr(x0, y0, 17, 15, 4); ctx.fillStyle = e.flash > 0 ? col : 'rgba(0,0,0,0.6)'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke();
      if (e.flash > 0) e.flash -= 1 / 60;
      text(d.ab, x0 + 8.5, y0 + 8, 7, e.flash > 0 ? '#000' : col);
    });
    if (clutch && clutch.t > 0 && !clearing) { // clutch timer ring
      const cx = W - 22, cy = TOP + 24, f = clutch.t / 15;
      ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = f < 0.3 && Math.floor(time * 6) % 2 ? '#ff4060' : '#ffe14d'; ctx.beginPath(); ctx.arc(cx, cy, 13, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke(); ctx.restore();
      text(String(Math.ceil(clutch.t)), cx, cy + 1, 11, '#fff');
    }
    // timer pills
    const items = Object.keys(effects).map((k) => ({ k, f: effects[k] / PW[k].t, left: effects[k] }));
    if (shield) items.push({ k: 'shield', f: 1, left: 99 });
    const pw = 46, gap = 3;
    let x = W / 2 - (items.length * (pw + gap) - gap) / 2;
    const y = H - 24;
    for (const it of items) {
      const d = PW[it.k];
      ctx.globalAlpha = it.left < 2 && Math.floor(time * 8) % 2 ? 0.35 : 1;
      rr(x, y, pw, 14, 7); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
      ctx.strokeStyle = d.col; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.globalAlpha *= 0.45; rr(x + 2, y + 2, Math.max(0, (pw - 4) * clamp(it.f, 0, 1)), 10, 5); ctx.fillStyle = d.col; ctx.fill();
      ctx.globalAlpha = it.left < 2 && Math.floor(time * 8) % 2 ? 0.35 : 1;
      text(d.name, x + pw / 2, y + 7.5, 8, '#fff');
      ctx.globalAlpha = 1;
      x += pw + gap;
    }
  }

  // Boss climax: one expanding ring from the boss across the screen plus a short gold tint wash.
  function drawClimax() {
    climax.t += 1 / 60;
    const t = climax.t, r = t * 700, a = clamp(1 - t / 1.1, 0, 1);
    if (a <= 0) { climax = null; return; }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * 0.25; ctx.fillStyle = '#F5B700'; ctx.fillRect(0, 0, W, H); // tint wash
    ctx.globalAlpha = a; ctx.strokeStyle = '#FFD166'; ctx.lineWidth = 10 * a + 2; ctx.beginPath(); ctx.arc(climax.x, climax.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // ---------- phase F: finishers (cosmetic) ----------
  function triggerFinisher() {
    if (save.cos.fin === 'none' || finisher || finCd > 0 || reduceMotion) return;
    finisher = { id: save.cos.fin, t: 0 }; finCd = 8;
    lanePop(W / 2, H * 0.3, FINS.find((f) => f.id === save.cos.fin).name + '!', '#F5B700', 20, true); sfx('nuke');
    if (finisher.id === 'kiyamet') for (let i = 0; i < 40 && parts.length < 800; i++) parts.push({ x: rand(0, W), y: TOP + rand(-40, 0), vx: rand(-20, 20), vy: rand(80, 200), life: rand(1, 1.6), max: 1.6, col: i % 2 ? '#e6f9ff' : '#00E5FF', size: rand(3, 6), g: 400, shard: true, rot: rand(0, 6) });
  }
  // Boss finishers (2 s, visual only): Kara Delik pulls ghost copies of the bricks into a black hole, Göktaşı rains meteors,
  // Şimşek Kıyameti chains lightning across the board.
  function drawBossFin(dt, f) {
    f = f || bossFin; f.t += dt;
    const t = f.t, a = clamp(2 - t, 0, 1);
    if (t > 2) { if (f === bossFin) bossFin = null; return; }
    ctx.save();
    if (f.id === 'bh') {
      const cx = W / 2, cy = 260, e = Math.min(1, t / 1.4), r = 10 + 50 * Math.sin(Math.min(1, t) * Math.PI / 2);
      for (const g of f.ghosts || []) { const x = g.x + (cx - g.x) * e * e, y = g.y + (cy - g.y) * e * e, s = 1 - e; if (s <= 0.02) continue; ctx.globalAlpha = a * 0.8; ctx.fillStyle = g.col; ctx.fillRect(x, y, BW * s, BH * s); }
      ctx.globalAlpha = a; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#b26bff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, r + 4, t * 6, t * 6 + 4); ctx.stroke();
    } else if (f.id === 'meteor') {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 12; i++) { const p = (t * 1.3 + i * 0.13) % 1, x = (i * 53) % W + p * 120 - 60, y = TOP + p * (H - TOP); ctx.globalAlpha = a; const gr = ctx.createLinearGradient(x - 40, y - 60, x, y); gr.addColorStop(0, 'rgba(255,77,45,0)'); gr.addColorStop(1, '#FFD166'); ctx.strokeStyle = gr; ctx.lineWidth = f === bossFin ? 3 : 14; ctx.beginPath(); ctx.moveTo(x - 40, y - 60); ctx.lineTo(x, y); ctx.stroke(); }
    } else {
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#E0AAFF'; ctx.lineWidth = 2; ctx.globalAlpha = a;
      let x = rand(0, W), y = TOP + 10;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let i = 0; i < 14; i++) { x = clamp(x + rand(-60, 60), 0, W); y += (H - TOP) / 16; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawFinisher(dt) {
    finisher.t += dt;
    const t = finisher.t, a = clamp(1.5 - t, 0, 1);
    if (t > 1.5) { finisher = null; return; }
    ctx.save();
    if (finisher.id === 'karadelik') { // a dark disc swallowing a gold spiral
      const r = 20 + 60 * Math.sin(Math.min(1, t / 0.8) * Math.PI / 2);
      ctx.globalAlpha = 0.85 * a; ctx.fillStyle = '#05060a'; ctx.beginPath(); ctx.arc(W / 2, 250, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#F5B700'; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i < 60; i++) { const ang = i * 0.35 - t * 8, rad = r + 90 - i * 1.4; ctx.lineTo(W / 2 + Math.cos(ang) * rad, 250 + Math.sin(ang) * rad * 0.6); }
      ctx.stroke();
    } else if (finisher.id === 'ejderha') { // a fire breath sweeping across the board
      const x = -120 + t * 420, g = ctx.createLinearGradient(x - 160, 0, x + 40, 0);
      g.addColorStop(0, 'rgba(255,77,45,0)'); g.addColorStop(0.7, 'rgba(255,120,40,0.55)'); g.addColorStop(1, 'rgba(255,209,102,0.85)');
      ctx.globalAlpha = a; ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x - 160, 230); ctx.lineTo(x + 40, 150); ctx.lineTo(x + 40, 330); ctx.closePath(); ctx.fill();
    } else { ctx.globalAlpha = 0.3 * a; ctx.fillStyle = '#e6f9ff'; ctx.fillRect(0, 0, W, H); } // kiyamet: shards were spawned, plus a white wash
    ctx.restore();
  }

  // Card trigger feedback: the deck icon flashes and a thin light beam runs from it to the affected spot.
  function cardFx(id, x, y) {
    const i = deck.findIndex((e) => e.id === id);
    if (i < 0) return;
    const e = deck[i]; e.flash = 0.35;
    if (cardBeams.length < 12) cardBeams.push({ x1: 6 + i * 19 + 8.5, y1: H - 44, x2: x, y2: y, t: 0.3, col: RAR[CARD[id].r].col });
  }
  function drawCardBeams() {
    if (!cardBeams.length) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 1.2;
    for (const b of cardBeams) { b.t -= 1 / 60; ctx.globalAlpha = clamp(b.t / 0.3, 0, 1); ctx.strokeStyle = b.col; ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke(); }
    ctx.restore();
    cardBeams = cardBeams.filter((b) => b.t > 0);
  }
  // ---------- juice ----------
  function setDanger(on) { dangerOn = on; try { if (window.SFX && SFX.setDanger) SFX.setDanger(on); } catch (e) { /* ignore */ } }
  const hudToz = () => (userLvl ? 0 : Math.min(RUN_TOZ_CAP, runToz + Math.floor(Math.max(0, score - paidScore) / 1000 * 15)));
  const TOZ_HUD = { x: 70, y: 13 };
  // New Toz (reactions or score) sends up to 3 gold sparks per frame from the last broken brick to the HUD counter.
  function spawnSparks() {
    const t = hudToz();
    if (t <= tozSeen) { tozSeen = Math.min(tozSeen, t); return; }
    const from = tozFrom || { x: paddle.x, y: PY };
    for (let i = 0; i < Math.min(3, t - tozSeen) && sparks.length < 24; i++) {
      sparks.push({ x0: from.x + rand(-6, 6), y0: from.y, cx: (from.x + TOZ_HUD.x) / 2 + rand(-60, 60), cy: Math.min(from.y, TOZ_HUD.y) - rand(20, 80), t: -i * 0.06, dur: rand(0.5, 0.7) });
    }
    tozSeen = t;
  }
  function drawSparks() {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#ffd23c'; ctx.shadowColor = '#ffb000'; ctx.shadowBlur = 8;
    for (const k of sparks) {
      if (k.t < 0) continue;
      const u = 1 - k.t, x = u * u * k.x0 + 2 * u * k.t * k.cx + k.t * k.t * TOZ_HUD.x, y = u * u * k.y0 + 2 * u * k.t * k.cy + k.t * k.t * TOZ_HUD.y; // quadratic Bezier
      ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // Steam heat haze: 0.5 s of sine-shifted horizontal slices of the canvas around the reaction (about 15 self-copies a frame).
  function drawHeat() {
    const k = dpr * scale, sh = Math.max(2, Math.round(6 * k));
    const x0 = Math.max(0, Math.round(dpr * (ox + (heat.x - 70) * scale))), y0 = Math.max(0, Math.round(dpr * (oy + (heat.y - 45) * scale)));
    const w = Math.min(cv.width - x0, Math.round(140 * k)), h = Math.min(cv.height - y0, Math.round(90 * k));
    if (w <= 0 || h <= 0) return;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let y = 0; y + sh <= h; y += sh) ctx.drawImage(cv, x0, y0 + y, w, sh, x0 + Math.sin(time * 30 + y / (8 * k)) * 3 * k * heat.t / 0.5, y0 + y, w, sh);
    ctx.restore();
  }
  // Nuke: brief chromatic fringe at the screen edges (red and cyan offset strips, additive).
  function drawFringe() {
    const a = Math.min(1, nukeFlash * 2) * 0.35;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [x, col] of [[-3, '#ff2040'], [3, '#20e0ff']]) { ctx.globalAlpha = a; ctx.fillStyle = col; ctx.fillRect(x, 0, 18, H); ctx.fillRect(W - 18 + x, 0, 18, H); }
    ctx.restore();
  }

  // Beat pulse (field border + paddle glow; also the on-screen metronome when muted) and the charge pill.
  function drawBeatAndCharge() {
    const ph = beatPhase();
    if (ph >= 0 && !reduceMotion && screen === 'play') {
      const k = Math.pow(1 - ph, 3);
      ctx.save(); ctx.globalAlpha = 0.12 + 0.3 * k; ctx.strokeStyle = th().acc; ctx.lineWidth = 2 + 2 * k; ctx.strokeRect(1, TOP, W - 2, H - TOP - 1);
      ctx.globalAlpha = 0.25 * k; ctx.fillStyle = th().acc; rr(paddle.x - paddle.w / 2 - 4, paddle.y - 4, paddle.w + 8, paddle.h + 8, 8); ctx.fill(); ctx.restore();
      if (save.muted) { // silent metronome dot so rhythm stays fair without sound
        ctx.globalAlpha = 0.3 + 0.7 * k; ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(PILL.x + PILL.w / 2, PILL.y - 10, 3 + 2 * k, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
      }
    }
    if (perfT > 0) { ctx.globalAlpha = perfT / 0.35; ctx.fillStyle = '#ffd23c'; rr(paddle.x - paddle.w / 2, paddle.y, paddle.w, paddle.h, paddle.h / 2); ctx.fill(); ctx.globalAlpha = 1; }
    if (nukeFlash > 0) { ctx.fillStyle = reduceMotion ? th().acc : '#ffffff'; ctx.globalAlpha = Math.min(1, nukeFlash * (reduceMotion ? 0.6 : 1.6)); ctx.fillRect(-20, -20, W + 40, H + 40); ctx.globalAlpha = 1; }
    if (!chargeOn() || screen !== 'play') return;
    const cx = PILL.x + PILL.w / 2, cy = PILL.y + PILL.h / 2, lk = charge.locked, need = nukeNeed();
    const f = lk ? charge.stacks / 4 : Math.min(1, combo / 10), ready = lk && charge.stacks >= need;
    ctx.save();
    ctx.globalAlpha = 0.85; ctx.fillStyle = 'rgba(10,6,28,0.85)'; ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.stroke();
    const col = lk ? (Math.floor(time * (ready ? 8 : 3)) % 2 ? '#ff4060' : '#ff8a8a') : combo >= 5 ? '#ffe14d' : '#7dc8ff';
    ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = lk ? 14 : 6;
    ctx.beginPath(); ctx.arc(cx, cy, 20, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke(); ctx.shadowBlur = 0;
    if (!lk) { // 5-combo lock threshold tick
      const a = -Math.PI / 2 + 0.5 * Math.PI * 2; ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16); ctx.lineTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24); ctx.stroke();
    }
    ctx.restore();
    if (lk) {
      text(ready ? T('hud.nuke') : T('hud.lock'), cx, cy - 4, ready ? 10 : 9, ready ? '#ffe14d' : '#ff8a8a');
      for (let i = 0; i < 4; i++) { ctx.fillStyle = i < charge.stacks ? '#ff4060' : 'rgba(255,255,255,0.2)'; ctx.beginPath(); ctx.arc(cx - 9 + i * 6, cy + 8, 2.2, 0, Math.PI * 2); ctx.fill(); }
    } else {
      text(String(combo), cx, cy - 3, 12, '#fff');
      text(combo >= 5 ? T('hud.tap') : T('hud.chg'), cx, cy + 9, 7, combo >= 5 ? '#ffe14d' : 'rgba(255,255,255,0.5)');
    }
  }

  function drawScene() {
    const s = shake > 0.2 ? shake : 0, a = time * 55;
    if (shakeDir === 'x') gameTransform(rand(-s, s), rand(-s, s) * 0.15);
    else if (shakeDir === 'y') gameTransform(rand(-s, s) * 0.15, rand(-s, s));
    else if (shakeDir === 'c') gameTransform(Math.cos(a) * s, Math.sin(a) * s);
    else gameTransform(rand(-s, s), rand(-s, s));
    drawGrid();
    if (endless) { // danger line: brighter as the lowest brick gets close
      const low = bricks.reduce((m, k) => (k.dead ? m : Math.max(m, k.y + k.h)), 0);
      const near = clamp(1 - (DANGER_Y - low) / 120, 0, 1);
      ctx.save();
      ctx.globalAlpha = 0.35 + near * 0.5 * (0.6 + 0.4 * Math.sin(time * 10));
      ctx.strokeStyle = '#ff4060'; ctx.shadowColor = '#ff4060'; ctx.shadowBlur = 8 + near * 12; ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]); ctx.lineDashOffset = -time * 20;
      ctx.beginPath(); ctx.moveTo(0, DANGER_Y); ctx.lineTo(W, DANGER_Y); ctx.stroke();
      ctx.restore();
    }
    for (const k of bricks) if (!k.dead) drawBrick(k);
    for (const b of bosses) if (!b.dead) drawBoss(b);
    drawObjects();
    drawPaddle();
    drawBalls();
    drawLauncherAim(); // above paddle + ball so the effect is visible
    drawFun();
    drawFx();
    if (finisher) drawFinisher(1 / 60);
    if (bossFin) drawBossFin(1 / 60);
    if (heat) drawHeat();
    gameTransform(0, 0);
    drawBossBar();
    drawHUD();
    drawSparks();
    drawCardBeams();
    drawBeatAndCharge();
    if (nukeFlash > 0 && !reduceMotion) drawFringe();
    if (screen === 'play' && !intro && balls.some((b) => b.stuck && b.serve) && !ended && !clearing) {
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(time * 5);
      const touch = lastPtrType !== 'mouse';
      const hint = touch ? (levelIdx === 0 ? T('hint.drag_tap') : T('hint.tap')) : T('hint.click');
      text(hint, W / 2, PY - 40, 13, '#fff', 'center', th().acc);
      ctx.globalAlpha = 1;
    }
    if (screen === 'play' && !intro && levelTime < 1.8) {
      ctx.globalAlpha = clamp(1.8 - levelTime, 0, 1);
      text(rogueOn ? T('intro.run') + rogue.code + T('intro.act') + Math.ceil(rogue.floor / 5) : endless ? T('intro.how_deep') : daily ? dailyMod.name : userLvl ? T('hud.custom_level') : T('hud.level') + (levelIdx + 1), W / 2, H * 0.52, 14, th().acc);
      text(String(level.name || ''), W / 2, H * 0.52 + 26, 22, '#fff', 'center', th().acc);
      ctx.globalAlpha = 1;
    }
    if (banner) {
      const a = clamp(banner.t * 2, 0, 1), k = 1 + Math.max(0, banner.t - 1.7) * 2;
      ctx.globalAlpha = a;
      ctx.save(); ctx.translate(W / 2, H * 0.36); ctx.scale(k, k);
      text(T('hud.combo_power'), 0, 0, 24, '#ffe14d', 'center', '#ff8a2a');
      text(banner.name, 0, 26, 16, '#fff', 'center', '#ffe14d');
      ctx.restore(); ctx.globalAlpha = 1;
    }
    if (flashRed > 0) { ctx.fillStyle = 'rgba(255,30,60,' + flashRed * 0.4 + ')'; ctx.fillRect(-20, -20, W + 40, H + 40); }
  }

  function drawIntro() {
    const t = intro.t, a = clamp(Math.min(t / 0.25, (intro.dur - t) / 0.3), 0, 1), info = BOSS_INFO[intro.kind];
    ctx.globalAlpha = a * 0.6; ctx.fillStyle = '#000'; ctx.fillRect(-20, -20, W + 40, H + 40);
    ctx.globalAlpha = a;
    [212, 350].forEach((y, i) => { // hazard stripes, scrolling in opposite directions
      ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, 16); ctx.clip();
      ctx.fillStyle = '#ffd000'; ctx.fillRect(0, y, W, 16); ctx.fillStyle = '#111';
      const off = ((i ? -1 : 1) * time * 60) % 24;
      for (let x = -48; x < W + 48; x += 24) { const sx = x + off; ctx.beginPath(); ctx.moveTo(sx, y + 16); ctx.lineTo(sx + 12, y + 16); ctx.lineTo(sx + 28, y); ctx.lineTo(sx + 16, y); ctx.fill(); }
      ctx.restore();
    });
    if (Math.floor(t * 6) % 2 === 0) text(T('intro.warning'), W / 2, 262, 36, '#ff2040', 'center', '#ff2040');
    text((intro.mini ? T('intro.miniboss') : '') + info.name, W / 2, 302, intro.mini ? 15 : 18, '#fff', 'center', info.c1);
    text(info.sub, W / 2, 326, 11, info.c1);
    text(T('intro.skip'), W / 2, 392, 10, 'rgba(255,255,255,0.5)');
    ctx.globalAlpha = 1;
    for (const b of bosses) if (!b.dead) drawBoss(b); // above the dim
    drawHUD(); drawBossBar(); // HUD title + boss name stay above the dim and the sliding sprite
  }

  function drawNotes() {
    if (notice) { // short economy notices (DONMA KULLANILDI, purchases, ...)
      ctx.globalAlpha = clamp(notice.t * 2, 0, 1);
      const ny = screen === 'play' || screen === 'pause' ? 46 : tabTop() - 34; // outside play: above the tab bar, clear of screen titles
      rr(50, ny, W - 100, 26, 10); ctx.fillStyle = 'rgba(10,6,30,0.92)'; ctx.fill(); ctx.strokeStyle = '#7dff3c'; ctx.lineWidth = 1.5; ctx.stroke();
      text(notice.txt, W / 2, ny + 13, 11, '#fff'); ctx.globalAlpha = 1;
    }
    if (tip && screen === 'play' && !intro) {
      const a = clamp(Math.min((3 - tip.t) * 4, tip.t * 2), 0, 1), y = DANGER_Y - 56;
      ctx.globalAlpha = a;
      rr(20, y, W - 40, 34, 10); ctx.fillStyle = 'rgba(10,6,30,0.88)'; ctx.fill();
      ctx.strokeStyle = th().acc2; ctx.lineWidth = 1.5; ctx.stroke();
      text(T('tip.new'), 34, y + 17, 8, th().acc2, 'left');
      ctx.font = '800 10px ' + FONT;
      if (ctx.measureText(TIPS[tip.key]).width <= W - 100) text(TIPS[tip.key], W / 2 + 10, y + 17, 10, '#fff');
      else { const tx = TIPS[tip.key]; let n = Math.ceil(tx.length / 2); while (wrapText(tx, n).length > 2) n++; wrapText(tx, n).forEach((ln, i) => text(ln, W / 2 + 10, y + 11 + i * 12, 9, '#fff')); } // two lines inside the pill
      ctx.globalAlpha = 1;
    }
    if (toasts.length && toasts[0].on && screen !== 'card' && screen !== 'deck') {
      // during boss fights sit below the HP bar instead of on top of it
      const o = toasts[0], a = clamp(Math.min((2.8 - o.t) * 5, o.t * 3), 0, 1), y = TOP + (screen === 'play' && bosses.length ? 26 : 8) - (1 - a) * 30;
      ctx.globalAlpha = a;
      ctx.save(); rr(36, y, W - 72, 42, 12); ctx.fillStyle = 'rgba(20,12,40,0.92)'; ctx.fill();
      ctx.shadowColor = '#ffe14d'; ctx.shadowBlur = 16; ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
      starShape(56, y + 21, 9, true, '#ffe14d');
      text(T('ach.unlocked'), W / 2 + 10, y + 13, 9, '#ffe14d');
      text(o.name + T('ach.plus_star') + (o.k ? '  +' + o.k + T('cur.crystal_sp') : ''), W / 2 + 10, y + 29, o.k ? 11 : 13, '#fff');
      ctx.globalAlpha = 1;
    }
  }

  // ---------- menus ----------
  function panel(y, h) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(-40, -40, W + 80, H + 80);
    ctx.save(); rr(28, y, W - 56, h, 20); ctx.fillStyle = 'rgba(12,8,32,0.9)'; ctx.fill();
    ctx.shadowColor = th().acc; ctx.shadowBlur = 20; ctx.strokeStyle = th().acc; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }
  const soundLabel = () => (save.muted ? T('profile.sound_off') : T('profile.sound_on'));
  const playLevel = (i) => go(() => { newRun(i); setScreen('play'); });

  function drawTitle(dt) {
    gameTransform(0, 0);
    drawGrid();
    // attract-mode ball
    demo.x += demo.vx * dt; demo.y += demo.vy * dt;
    if (demo.x < demo.r || demo.x > W - demo.r) demo.vx = -demo.vx;
    if (demo.y < 220 || demo.y > H - 20) demo.vy = -demo.vy;
    demo.trail.push(demo.x, demo.y); if (demo.trail.length > 30) demo.trail.splice(0, 2);
    for (let i = 0; i < demo.trail.length / 2; i++) { ctx.globalAlpha = i / 15 * 0.3; ctx.fillStyle = th().acc; ctx.beginPath(); ctx.arc(demo.trail[i * 2], demo.trail[i * 2 + 1], demo.r * i / 15, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // waving brick row
    for (let i = 0; i < 10; i++) {
      const x = 22 + i * 32, y = 58 + Math.sin(time * 3 + i * 0.6) * 5;
      ctx.globalAlpha = 0.9; rr(x, y, 28, 12, 3); ctx.fillStyle = HP_COL[i % 5]; ctx.fill();
    }
    ctx.globalAlpha = 1;
    const pulse = 1 + Math.sin(time * 2.5) * 0.03;
    ctx.save(); ctx.translate(W / 2, 104); ctx.scale(pulse, pulse);
    text('BRICKBLAST', 0, 0, 38, '#fff', 'center', th().acc);
    ctx.restore();
    text(T('menu.tagline'), W / 2, 136, 11, th().acc2);
    const list = LV(), cont = clamp(save.unlocked, 0, list.length - 1);
    btn(cont > 0 ? T('menu.play_l') + (cont + 1) + ')' : T('menu.play'), 40, 166, 280, 56, () => playLevel(cont), { size: 22, col: '#F5B700' });
    btn(T('menu.endless'), 12, 236, 104, 46, () => go(() => { startEndless(); setScreen('play'); }), { size: 14, col: '#ff4060' });
    btn(T('menu.rogue'), 128, 236, 104, 46, () => go(startRogue), { size: 13, col: '#b26bff' });
    btn(T('menu.daily'), 244, 236, 104, 46, () => go(() => setScreen('daily')), { size: 14, col: '#00e5ff' });
    if (save.daily.date !== String(todayKey())) { ctx.fillStyle = '#ff4060'; ctx.beginPath(); ctx.arc(338, 242, 5, 0, Math.PI * 2); ctx.fill(); } // DAILY •
    text(T('menu.best') + save.best, W / 2, 318, 12, 'rgba(255,255,255,0.75)');
    text(T('menu.endless_sp') + save.endlessBest + T('menu.dash_depth') + save.endlessDepth, W / 2, 338, 11, 'rgba(255,120,140,0.85)');
    text(T('menu.rogue_sp') + save.rogue.best + T('menu.dash_best_floor') + save.rogue.bestFloor + '/15', W / 2, 357, 11, '#c9a3ff');
    text(T('menu.stars') + totalStars() + T('menu.daily_streak') + streakNow(), W / 2, 376, 11, '#ffe14d');
    btn(T('menu.cards'), 12, 396, 104, 40, () => go(() => setScreen('cards')), { size: 13, col: '#c9a3ff' });
    if (weekendOn()) {
      const l = mutLeft(), m = curMut();
      btn('', 128, 396, 220, 40, () => go(() => setScreen('mut')), { col: '#7dff3c' });
      text(T('menu.weekend') + Math.floor(l / 86400000) + T('time.d') + Math.floor(l / 3600000) % 24 + T('time.h').trim(), 238, 409, 11, '#7dff3c');
      text(m.name, 238, 425, 9, '#fff');
    }
    drawCurrency(); drawTabs();
    if (!save.loginSeen) { setScreen('login'); return; } // first launch only
    if (calDue() && calSeen !== String(todayKey())) { calSeen = String(todayKey()); calPopup = calClaim(); if (calPopup) setScreen('cal'); } // once per day, hub only
  }

  // ---------- hub chrome: currency bar + tab bar ----------
  function drawCurrency() {
    rwQuote('reroll'); // refreshes the daily tokens / price on a new local day
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(0, 0, W, 40);
    btn('', 6, 5, 34, 30, () => { calPopup = null; setScreen('cal'); }, { col: '#ffd23c' }); // gift = calendar
    ctx.fillStyle = '#ffd23c'; ctx.fillRect(15, 15, 16, 12); ctx.fillStyle = '#ff4060'; ctx.fillRect(21, 15, 4, 12); ctx.fillRect(15, 19, 16, 3);
    if (calDue()) { ctx.fillStyle = '#ff4060'; ctx.beginPath(); ctx.arc(37, 8, 4, 0, Math.PI * 2); ctx.fill(); }
    text(T('cur.dust_sp') + save.toz, 52, 20, 12, '#c9a3ff', 'left');
    text(T('cur.crystal') + save.kristal, 150, 20, 12, '#7df0ff', 'left');
    text(T('cur.token') + save.tokens.n, 268, 20, 12, '#ffd23c', 'left');
  }
  const TABS = [['title', 'HOME'], ['kazan', 'KAZAN'], ['sezon', 'SEZON'], ['shop', 'MAĞAZA'], ['profil', 'PROFİL']];
  // Top of the tab bar: moved up so at least 16 px sit between it and the screen bottom (letterbox + safe-area bottom count).
  const tabTop = () => { const gap = vh - (oy + H * scale); return H - 44 - clamp((16 - gap) / scale, 0, 20); };
  function drawTabs() {
    const y = tabTop(), m = 8, w = (W - 2 * m) / TABS.length; // 8-unit side margin
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, y, W, H - y);
    TABS.forEach(([id, label], i) => {
      const on = screen === id, x0 = m + i * w;
      btn('', x0 + 2, y + 3, w - 4, 38, () => { if (!on) go(() => setScreen(id)); }, { col: on ? '#ffe14d' : 'rgba(255,255,255,0.25)' });
      text(T('tab.' + id, null, label), x0 + w / 2, y + 22, 10, on ? '#ffe14d' : '#fff');
      if (id === 'kazan' && kazanState().st === 'ready') { text(T('tab.ready'), x0 + w / 2, y + 8, 7, '#7dff3c'); }
      if (id === 'sezon' && sezonClaimable()) { ctx.fillStyle = '#ff4060'; ctx.beginPath(); ctx.arc(x0 + w - 10, y + 10, 4, 0, Math.PI * 2); ctx.fill(); }
    });
  }
  function drawKazan() {
    gameTransform(0, 0); drawCurrency();
    text(T('kazan.title'), W / 2, 64, 24, '#fff', 'center', '#b26bff');
    const st = kazanState(), z = save.kazan, cx = W / 2, cy = 150;
    ctx.save(); ctx.fillStyle = '#2a1040'; ctx.beginPath(); ctx.ellipse(cx, cy, 70, 44, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a1028'; rr(cx - 78, cy - 46, 156, 12, 5); ctx.fill();
    const brew = st.st === 'fill' ? '#6a4a8a' : ELEM['FIWEO'[Math.floor(time * 1.5) % 5]].ball;
    ctx.fillStyle = brew; ctx.beginPath(); ctx.ellipse(cx, cy - 40, 66, 7, 0, 0, Math.PI * 2); ctx.fill();
    if (st.st !== 'fill') for (let i = 0; i < 4; i++) { ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(cx + Math.sin(time * 2 + i * 2) * 40, cy - 48 - ((time * 24 + i * 9) % 22), 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    rr(40, 210, W - 80, 14, 7); ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill();
    rr(40, 210, (W - 80) * z.ess / 100, 14, 7); ctx.fillStyle = '#b26bff'; ctx.fill();
    text(T('kazan.essence') + Math.floor(z.ess) + ' / 100', W / 2, 217, 9, '#fff');
    if (st.st === 'fill') text(T('kazan.fill_hint'), W / 2, 244, 11, 'rgba(255,255,255,0.7)');
    else if (st.st === 'brew') {
      const h = Math.floor(st.left / 3600000), m = Math.floor(st.left / 60000) % 60;
      text(T('kazan.brewing') + h + T('time.h') + m + T('time.m'), W / 2, 244, 14, '#ffd23c');
      const c = kazanSpeedCost();
      btn(speedArm > 0 ? T('btn.sure_sp') + c + T('cur.crystal_sp') : T('kazan.speed') + c + T('cur.crystal_sp'), 60, 262, 240, 40, () => { if (speedArm > 0) { speedArm = 0; kazanSpeed(); } else speedArm = 3; }, { size: 13, disabled: save.kristal < c, col: '#7df0ff' });
    } else btn(T('kazan.open'), 60, 262, 240, 44, kazanOpen, { size: 18, col: '#7dff3c' });
    if (kazanResult) kazanResult.forEach((l, i) => text(l, W / 2, 322 + i * 18, 12, '#7dff3c'));
    // drop odds are always visible (randomised contents can be sped up with Kristal)
    const oy = 400;
    text(T('kazan.odds'), W / 2, oy, 11, 'rgba(255,255,255,0.6)');
    [[T('kazan.odds1'), T('kazan.always')], [T('kazan.odds2'), '70%'], [T('kazan.odds3'), '30%']].forEach((r, i) => {
      text(r[0], 30, oy + 22 + i * 20, 10, '#fff', 'left'); text(r[1], W - 30, oy + 22 + i * 20, 10, '#ffd23c', 'right');
    });
    text(T('kazan.speed_rule') + save.shards, W / 2, oy + 92, 9, 'rgba(255,255,255,0.5)');
    btn(T('fuse.title'), 18, 506, 158, 36, () => go(() => setScreen('fuse')), { size: 12, col: '#F5B700' });
    btn(T('craft.btn') + save.frags + '/100', 184, 506, 158, 36, () => go(() => setScreen('craft')), { size: 12, col: '#7df0ff' });
    drawTabs();
  }
  function drawCards() {
    gameTransform(0, 0); drawCurrency();
    text(T('menu.cards'), W / 2, 60, 22, '#fff', 'center', '#b26bff');
    text(T('cards.levels_hint'), W / 2, 80, 9, 'rgba(255,255,255,0.6)');
    if (save.slot2) text(T('cards.slot2_open'), W / 2, 104, 10, '#7dff3c');
    else btn(slot2Arm > 0 ? T('cards.slot2_sure') : T('cards.slot2_buy'), 40, 90, 280, 30, () => { if (slot2Arm > 0) { slot2Arm = 0; buySlot2(); } else slot2Arm = 3; },
      { size: 11, disabled: save.kristal < 500, col: '#7df0ff' });
    const per = 7, pages = Math.ceil(CARDS.length / per);
    cardPage = clamp(cardPage, 0, pages - 1);
    CARDS.slice(cardPage * per, cardPage * per + per).forEach((d, i) => {
      const y = 128 + i * 56, lv = cardLevel(d.id), col = d.cursed ? '#b26bff' : RAR[d.r].col;
      rr(10, y, W - 20, 50, 10); ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
      rr(10, y, 5, 50, 2); ctx.fillStyle = col; ctx.fill();
      text(d.name, 22, y + 12, 11, '#fff', 'left');
      for (let j = 0; j < MAXLV; j++) { ctx.fillStyle = j < lv ? col : 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(26 + j * 9 + ctx.measureText(d.name).width + 6, y + 12, 3, 0, Math.PI * 2); ctx.fill(); } // pips after the name
      wrapText(d.desc, 32).slice(0, 3).forEach((ln, j) => text(ln, 22, y + 25 + j * 10, 8, 'rgba(255,255,255,0.7)', 'left'));
      if (lv >= MAXLV) { text(T('btn.max'), W - 56, y + 25, 13, '#ffd23c'); return; }
      const c = upgCost(d.id, lv);
      if (save.toz >= c) btn('L' + (lv + 1) + '  ' + c + T('cur.dust_suf'), 214, y + 8, 124, 34, () => upgradeCard(d.id), { size: 11, col: '#c9a3ff' });
      else { // inline top-up, never a popup
        const k = topUpKr(c - save.toz);
        btn('', 200, y + 6, 138, 38, () => topUpAndUpgrade(d.id), { disabled: save.kristal < k, col: '#7df0ff' });
        text(T('cards.topup1') + k + T('cur.crystal_suf'), 269, y + 19, 9, save.kristal < k ? '#888' : '#fff');
        text(T('cards.topup2') + c + T('cur.dust_close'), 269, y + 31, 8, save.kristal < k ? '#888' : 'rgba(255,255,255,0.7)');
      }
    });
    btn('<', 12, 540, 60, 34, () => { cardPage = (cardPage - 1 + pages) % pages; }, { size: 16 });
    text((cardPage + 1) + ' / ' + pages, W / 2, 557, 11, 'rgba(255,255,255,0.6)');
    btn('>', W - 72, 540, 60, 34, () => { cardPage = (cardPage + 1) % pages; }, { size: 16 });
    drawTabs();
  }
  function drawShop() {
    gameTransform(0, 0); drawCurrency(); shopRefresh();
    text(T('shop.title'), W / 2, 62, 22, '#fff', 'center', '#ffd23c');
    // Real-money sections (hero card, Kristal packs, bundles) are not drawn at all while IAP.available === false.
    const n = new Date(nowMs()), left = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n;
    text(T('shop.deals'), 14, 92, 12, '#ffd23c', 'left');
    text(T('shop.refresh') + Math.floor(left / 3600000) + T('time.h') + Math.floor(left / 60000) % 60 + T('time.m'), W - 14, 92, 9, 'rgba(255,255,255,0.6)', 'right');
    save.shop.offers.forEach((o, i) => {
      const f = offerInfo(o), y = 104 + i * 66, done = save.shop.bought.includes(i);
      rr(12, y, W - 24, 58, 12); ctx.fillStyle = o.kind === 'free' ? 'rgba(125,255,60,0.1)' : 'rgba(255,255,255,0.05)'; ctx.fill();
      text(f.title, 24, y + 20, 12, '#fff', 'left');
      if (f.real) { text(f.real + T('cur.dust_suf'), 24, y + 40, 9, 'rgba(255,255,255,0.45)', 'left'); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(24, y + 40, ctx.measureText(f.real + ' TOZ').width, 1); } // strike-through real price
      const label = done ? T('shop.bought') : f.max ? T('btn.max') : f.cap ? T('shop.full') : o.kind === 'free' ? T('shop.get') : f.cost + (f.cur === 'kr' ? T('cur.crystal_sp') : T('cur.dust_suf'));
      btn(label, 222, y + 12, 116, 34, () => buyOffer(i), { size: 11, disabled: done || !f.ok, col: o.kind === 'free' ? '#7dff3c' : '#ffd23c' });
    });
    text(T('shop.converter'), 14, 318, 12, '#7df0ff', 'left');
    text(T('shop.convert_rate'), 14, 340, 10, '#fff', 'left');
    btn(convArm > 0 ? T('btn.sure') : T('shop.convert'), 222, 324, 116, 34, () => { if (convArm > 0) { convArm = 0; convert(); } else convArm = 3; }, { size: 12, disabled: save.kristal < 100, col: '#7df0ff' });
    seasonCheck(); // season bar: tier, XP and the next free reward; opens SEZON
    const st = seasonTier(), nx = Math.min(30, st + 1);
    btn('', 12, 368, W - 24, 40, () => go(() => setScreen('sezon')), { col: '#7dff3c' });
    rr(22, 394, W - 44, 6, 3); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
    rr(22, 394, (W - 44) * (st >= 30 ? 1 : (save.season.xp % STIER) / STIER), 6, 3); ctx.fillStyle = '#7dff3c'; ctx.fill();
    text(T('shop.season_tier') + st + '/30', 22, 381, 11, '#7dff3c', 'left');
    text(T('shop.next') + tierReward(nx).label, W - 22, 381, 9, '#fff', 'right');
    drawShardShop(424);
    drawTabs();
  }
  // ---------- phase D3 screens ----------
  const sezonClaimable = () => { seasonCheck(); for (let t = 1; t <= seasonTier(); t++) if (!save.season.claimed.includes(t)) return true; return false; };
  function drawSezon() {
    gameTransform(0, 0); drawCurrency(); seasonCheck();
    text(T('season.title'), W / 2, 60, 20, '#fff', 'center', '#7dff3c');
    const t = seasonTier(), xp = save.season.xp;
    text(T('season.tier') + t + ' / 30   -   ' + seasonLeft() + T('season.days_left'), W / 2, 84, 11, '#ffd23c');
    rr(30, 96, W - 60, 12, 6); ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fill();
    rr(30, 96, (W - 60) * (t >= 30 ? 1 : (xp % STIER) / STIER), 12, 6); ctx.fillStyle = '#7dff3c'; ctx.fill();
    text(t >= 30 ? T('season.complete') : (xp % STIER) + ' / ' + STIER + ' XP', W / 2, 102.5, 8, '#fff');
    text(T('season.xp_rules'), W / 2, 120, 7.5, 'rgba(255,255,255,0.55)');
    // Free track only. A premium lane would be drawn here only when IAP.available is true; there is none today.
    if (sezonPage < 0) sezonPage = Math.min(2, Math.floor(Math.max(0, t - 1) / 10));
    for (let i = 0; i < 10; i++) {
      const n = sezonPage * 10 + i + 1, y = 132 + i * 40, r = tierReward(n), got = save.season.claimed.includes(n), ok = n <= t;
      rr(12, y, W - 24, 34, 8); ctx.fillStyle = ok && !got ? 'rgba(125,255,60,0.12)' : 'rgba(255,255,255,0.05)'; ctx.fill();
      text(String(n), 30, y + 17, 12, ok ? '#7dff3c' : 'rgba(255,255,255,0.4)');
      text(r.label, 50, y + 17, 11, r.k === 'toz' ? '#c9a3ff' : r.k === 'perk' ? '#ff9a3c' : '#ffd23c', 'left');
      if (got) text(T('season.claimed'), W - 52, y + 17, 10, '#7dff3c');
      else btn(ok ? T('season.claim') : T('season.locked'), W - 96, y + 4, 80, 26, () => { if (claimTier(n)) { sfx('powerup'); note(T('toast.got') + r.label); } }, { size: 10, disabled: !ok, col: '#7dff3c' });
    }
    btn('<', 12, 536, 60, 30, () => { sezonPage = (sezonPage + 2) % 3; }, { size: 14 });
    text((sezonPage + 1) + ' / 3', W / 2, 551, 11, 'rgba(255,255,255,0.6)');
    btn('>', W - 72, 536, 60, 30, () => { sezonPage = (sezonPage + 1) % 3; }, { size: 14 });
    drawTabs();
  }
  function drawMut() {
    gameTransform(0, 0);
    const m = curMut(), wk = isoWeek(todayKey()), z = save.mut.week === wk ? save.mut : { best: 0, tiers: 0 };
    text(T('mut.title'), W / 2, 74, 18, '#fff', 'center', '#7dff3c');
    ctx.save(); rr(40, 100, W - 80, 100, 16); ctx.fillStyle = 'rgba(12,8,32,0.85)'; ctx.fill();
    ctx.shadowColor = '#7dff3c'; ctx.shadowBlur = 14; ctx.strokeStyle = '#7dff3c'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    text(m.name, W / 2, 136, 22, '#7dff3c', 'center', '#7dff3c');
    text(m.desc, W / 2, 168, 11, '#fff');
    text(T('mut.rules'), W / 2, 220, 10, 'rgba(255,255,255,0.6)');
    text(T('mut.best_week') + fmtPts(z.best), W / 2, 252, 15, '#fff');
    MUT_TIERS.forEach(([pts, kr], i) => {
      const got = !!(z.tiers & (1 << i)), y = 280 + i * 30;
      text([T('tier.bronze'), T('tier.silver'), T('tier.gold')][i] + '  ' + fmtPts(pts), 70, y, 12, got ? '#7dff3c' : '#fff', 'left');
      text(got ? T('season.claimed') : '+' + kr + T('cur.crystal_sp'), W - 70, y, 11, got ? '#7dff3c' : '#7df0ff', 'right');
    });
    const l = mutLeft();
    text(T('mut.ends') + Math.floor(l / 86400000) + T('time.d') + Math.floor(l / 3600000) % 24 + T('time.h') + Math.floor(l / 60000) % 60 + T('time.m'), W / 2, 384, 11, 'rgba(255,255,255,0.6)');
    btn(T('btn.start'), 70, 410, 220, 50, () => go(() => { if (weekendOn()) { startMutation(); setScreen('play'); } else setScreen('title'); }), { size: 20, col: '#7dff3c', disabled: !weekendOn() });
    btn(T('btn.back'), 100, 480, 160, 42, () => go(() => setScreen('title')), { col: th().acc2 });
  }
  // Trails and frames for shards (30 each), plus the season items once earned.
  // Recipes: 3 owned shard cosmetics -> GÜL VİTRAY (500 Toz); 3 owned Kristal cosmetics -> GECE VİTRAY (1500 Toz).
  // Ingredients are the first 3 eligible owned items in list order, shown before the confirm. Nothing random.
  const RECIPES = [
    { out: 'gul', toz: 500, tier: 'PARÇA', kinds: ['trail', 'frame'] },
    { out: 'gece', toz: 1500, tier: 'KRİSTAL', kinds: ['set', 'music', 'pack', 'fin'] },
  ];
  const fuseIngr = (rc) => rc.kinds.flatMap((k) => COS[k].filter((o) => o.cost && !o.season && !o.fuse && save.cos.owned[k + ':' + o.id]).map((o) => [k, o])).slice(0, 3);
  const fuseOk = (rc) => fuseIngr(rc).length === 3 && save.toz >= rc.toz && !save.cos.owned['set:' + rc.out] && save.fuseDay !== String(todayKey());
  function fuse(i) {
    const rc = RECIPES[i];
    if (!rc || !fuseOk(rc)) return false;
    for (const [k, o] of fuseIngr(rc)) { delete save.cos.owned[k + ':' + o.id]; if (save.cos[k] === o.id) save.cos[k] = COS[k][0].id; }
    save.toz -= rc.toz; save.cos.owned['set:' + rc.out] = true; save.cos.set = rc.out; save.fuseDay = String(todayKey());
    applyMusic(); try { if (window.SFX && SFX.setPack) SFX.setPack(save.cos.pack); } catch (e) { /* ignore */ }
    writeSave(); sfx('levelClear'); note(T('toast.fused') + SETS.find((o) => o.id === rc.out).name);
    return true;
  }
  function drawFuse() {
    gameTransform(0, 0); drawCurrency();
    text(T('fuse.title'), W / 2, 62, 20, '#fff', 'center', '#F5B700');
    text(T('fuse.rule'), W / 2, 84, 8.5, 'rgba(255,255,255,0.65)');
    const done = save.fuseDay === String(todayKey());
    RECIPES.forEach((rc, i) => {
      const y = 100 + i * 210, ing = fuseIngr(rc), out = SETS.find((o) => o.id === rc.out), have = save.cos.owned['set:' + rc.out];
      rr(10, y, W - 20, 200, 12); ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
      text(T(rc.tier === T('cur.shards_word') ? 'cur.shards_word' : 'cur.crystal_word') + T('fuse.tier_x3') + rc.toz + T('cur.dust_suf'), 22, y + 16, 11, '#ffd23c', 'left');
      for (let j = 0; j < 3; j++) text(ing[j] ? '- ' + ing[j][1].name : T('fuse.missing'), 30, y + 38 + j * 16, 10, ing[j] ? '#fff' : 'rgba(255,255,255,0.35)', 'left');
      text(T('fuse.result') + out.name, 22, y + 98, 12, '#7dff3c', 'left');
      PREVIEW.forEach((ch, j) => { const k = makeBrick(ch, 0, y + 112, 0); k.x = 16 + j * 24; k.w = 22; k.h = 12; drawBrick(k, rc.out); });
      const armed = fuseArm > 0 && fuseSel === i, label = have ? T('fuse.owned') : done ? T('fuse.tomorrow') : armed ? T('fuse.sure') : T('fuse.do');
      btn(label, 40, y + 140, W - 80, 40, () => { if (armed) { fuseArm = 0; fuse(i); } else { fuseArm = 3; fuseSel = i; } }, { size: 12, disabled: !fuseOk(rc), col: '#F5B700' });
    });
    drawTabs();
  }

  // Crafting: 100 Kristal Parçası -> the player picks one item from the list (no random roll).
  // Missing fragments can be completed with 3 Kristal each; the total is shown before the two-tap confirm.
  let craftSel = -1, craftArm = 0;
  const craftList = () => CRAFT_POOL.filter(([k, id]) => !owns(k, id));
  const craftKr = () => Math.max(0, 100 - save.frags) * 3;
  function craft(i) {
    const it = craftList()[i];
    if (!it || save.kristal < craftKr()) return false;
    save.kristal -= craftKr(); save.frags = Math.max(0, save.frags - 100);
    save.cos.owned[it[0] + ':' + it[1]] = true; save.cos[it[0]] = it[1];
    writeSave(); sfx('levelClear'); note(T('toast.crafted') + COS[it[0]].find((o) => o.id === it[1]).name); craftSel = -1;
    return true;
  }
  function drawCraft() {
    gameTransform(0, 0); drawCurrency();
    text(T('craft.title'), W / 2, 62, 20, '#fff', 'center', '#7df0ff');
    text(T('craft.frags') + save.frags + T('craft.frags_rule'), W / 2, 84, 9.5, 'rgba(255,255,255,0.7)');
    const list = craftList();
    if (!list.length) text(T('craft.all_owned'), W / 2, 140, 12, '#7dff3c');
    list.forEach(([k, id], i) => {
      const o = COS[k].find((x) => x.id === id), y = 100 + i * 46;
      btn('', 18, y, W - 36, 40, () => { craftSel = i; craftArm = 0; }, { col: craftSel === i ? '#ffe14d' : 'rgba(255,255,255,0.3)' });
      text(o.name, 32, y + 14, 11, craftSel === i ? '#ffe14d' : '#fff', 'left');
      text(k === 'launcher' ? T('cos.launcher') : T('cos.bossfin'), 32, y + 29, 8, 'rgba(255,255,255,0.5)', 'left');
    });
    if (craftSel >= 0 && craftSel < list.length) {
      const kr = craftKr(), ok = save.kristal >= kr;
      const label = craftArm > 0 ? T('btn.sure') : T('craft.make') + Math.min(100, save.frags) + T('cur.shards_suf') + (kr ? ' + ' + kr + T('cur.crystal_sp') : '');
      btn(label, 30, 392, W - 60, 46, () => { if (craftArm > 0) { craftArm = 0; craft(craftSel); } else craftArm = 3; }, { size: 12, disabled: !ok, col: '#7df0ff' });
      if (kr) text(T('craft.missing') + (100 - save.frags) + T('craft.missing_rule') + kr + T('cur.crystal_suf'), W / 2, 452, 9, 'rgba(255,255,255,0.65)');
    }
    drawTabs();
  }

  function drawShardShop(y0) {
    text(T('shop.shard_shop') + save.shards + T('cur.shards_suf'), 14, y0, 12, '#ff9a3c', 'left');
    const items = [['trail', TRAILS], ['frame', FRAMES]].flatMap(([k, list]) => list.filter((o) => o.id !== 'none' && (!o.season || owns(k, o.id))).map((o) => [k, o]));
    items.slice(0, 16).forEach(([k, o], i) => {
      const x = 8 + (i % 4) * 87, y = y0 + 10 + Math.floor(i / 4) * 40, own = owns(k, o.id), on = save.cos[k] === o.id;
      btn('', x, y, 83, 36, () => useCos(k, o.id), { disabled: !own && save.shards < o.cost, col: on ? '#ffe14d' : o.col });
      ctx.fillStyle = o.col; if (k === 'trail') { ctx.beginPath(); ctx.arc(x + 9, y + 19, 3.5, 0, Math.PI * 2); ctx.fill(); } else { ctx.strokeStyle = o.col; ctx.lineWidth = 2; ctx.strokeRect(x + 5, y + 14, 9, 10); }
      ctx.font = '800 7.5px ' + FONT; const lw = ctx.measureText(o.name).width;
      text(o.name, x + 47, y + 13, lw > 66 ? 7.5 * 66 / lw : 7.5, '#fff'); // fits the cell
      text(on ? T('cos.equipped_short') : own ? T('cos.equip') : o.cost + T('cur.shards_suf'), x + 47, y + 27, 7.5, on ? '#ffe14d' : own ? '#7dff3c' : '#ff9a3c');
    });
  }

  // ---------- login screen (v1.12): providers shown but inactive until a Backend exists ----------
  const LOGIN_STYLE = { google: ['#ffffff', '#1a73e8'], email: ['#2b2f3a', '#e8eaf0'] }; // user decision: only Google and e-mail
  const loginProviders = () => { try { return (window.Auth && Auth.providers) || []; } catch (e) { return []; } };
  function leaveLogin() { save.loginSeen = true; writeSave(); go(() => setScreen('title')); }
  function drawLogin() {
    gameTransform(0, 0);
    text(T('login.title'), W / 2, 56, 22, '#fff', 'center', '#F5B700');
    I18N_LANGS().forEach((l, i) => btn(l.name, 4 + i * 62, 4, 58, 26, () => setLanguage(l.code), { size: 9, col: save.lang === l.code ? '#ffe14d' : 'rgba(255,255,255,0.3)' })); // language links
    btn(T('login.not_now'), W - 110, 4, 92, 50, leaveLogin, { size: 11, col: 'rgba(255,255,255,0.4)' }); // skip
    loginProviders().forEach((p, i) => { // drawn only: no hit area, so a tap does nothing
      const y = 84 + i * 58, [bg, fg] = LOGIN_STYLE[p.id] || LOGIN_STYLE.email;
      rr(18, y, W - 36, 50, 12); ctx.fillStyle = bg; ctx.fill();
      ctx.fillStyle = 'rgba(60,60,70,0.22)'; ctx.fill(); // grey veil: disabled
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.stroke();
      text(T('auth.' + p.id, null, p.label), 34, y + 25, 14, fg, 'left');
      rr(W - 96, y + 15, 64, 20, 10); ctx.fillStyle = 'rgba(120,120,130,0.85)'; ctx.fill();
      text(T('login.soon'), W - 64, y + 25.5, 10, '#ffffff');
    });
    btn(T('login.guest'), 18, 384, W - 36, 54, leaveLogin, { size: 15, col: '#F5B700' });
    text(T('login.note1'), W / 2, 462, 11, 'rgba(255,255,255,0.75)');
    text(T('login.note2'), W / 2, 480, 11, 'rgba(255,255,255,0.75)');
    text(save.name + T('login.guest_id') + save.guestId.slice(0, 13), W / 2, 512, 8.5, 'rgba(255,255,255,0.45)');
  }
  // Screen readers can't see the canvas: a visually hidden DOM copy of the login screen (disabled providers announce "Yakında").
  let a11yEl = null;
  function loginA11y(on) {
    if (!on) { if (a11yEl) a11yEl.style.display = 'none'; return; }
    if (!a11yEl) {
      a11yEl = document.createElement('div');
      a11yEl.setAttribute('role', 'dialog'); a11yEl.setAttribute('aria-label', T('login.title'));
      a11yEl.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
      const add = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (fn) b.addEventListener('click', fn); else { b.disabled = true; b.setAttribute('aria-disabled', 'true'); } a11yEl.appendChild(b); };
      loginProviders().forEach((p) => add(T('auth.' + p.id, null, p.label) + ' (' + T('login.soon') + ')', null));
      add(T('login.guest'), leaveLogin);
      add(T('login.not_now'), leaveLogin);
      document.body.appendChild(a11yEl);
    }
    a11yEl.style.display = '';
  }

  // Leaderboard screen: top 20 + your rank for the chosen board; an offline message while js/config.js is empty.
  const BOARDS = ['campaign', 'endless', 'daily', 'mutation'];
  function drawBoard() {
    gameTransform(0, 0);
    text(T('board.title'), W / 2, 40, 20, '#fff', 'center', '#7df0ff');
    BOARDS.forEach((m, i) => btn(T('board.' + m), 8 + i * 87, 58, 83, 34, () => { boardMode = m; board = null; }, { size: 9, col: boardMode === m ? '#ffe14d' : 'rgba(255,255,255,0.3)' }));
    if (!lbOn()) {
      text(T('board.offline1'), W / 2, 220, 13, '#fff');
      text(T('board.offline2'), W / 2, 244, 10, 'rgba(255,255,255,0.65)');
      const own = boardMode === 'campaign' ? totalStars() : boardMode === 'endless' ? save.endlessBest : boardMode === 'daily' ? dailyBestToday() : (save.mut.week === isoWeek(todayKey()) ? save.mut.best : 0);
      text(T('board.local_best') + fmtPts(own), W / 2, 290, 14, '#ffe14d');
    } else {
      if (!board || board.mode !== boardMode) {
        board = { mode: boardMode, rows: null, rank: null };
        const b = board, period = lbPeriod(boardMode);
        try {
          Backend.top({ mode: boardMode, period, limit: 20 }).then((r) => { b.rows = r; });
          Backend.myRank({ mode: boardMode, period, guestId: save.guestId }).then((r) => { b.rank = r; });
        } catch (e) { b.rows = []; }
      }
      if (!board.rows) text(T('board.loading'), W / 2, 220, 12, 'rgba(255,255,255,0.7)');
      else if (!board.rows.length) text(T('board.empty'), W / 2, 220, 12, 'rgba(255,255,255,0.7)');
      else board.rows.slice(0, 20).forEach((r, i) => {
        const y = 110 + i * 21;
        text(String(r.rank || i + 1), 24, y, 10, '#ffe14d', 'left');
        text(String(r.name || '?').slice(0, 16), 54, y, 10, '#fff', 'left');
        text(fmtPts(r.score || 0), W - 24, y, 10, '#7df0ff', 'right');
      });
      text(board.rank ? T('board.your_rank', { n: board.rank.rank }) : T('board.no_rank'), W / 2, 540, 11, '#7dff3c');
    }
    btn(T('btn.back'), 100, 560, 160, 34, () => go(() => setScreen('profil')), { col: th().acc2 });
  }

  function drawProfil() {
    gameTransform(0, 0); drawCurrency();
    text(T('profile.title'), W / 2, 62, 22, '#fff', 'center', th().acc);
    const cont = clamp(save.unlocked, 0, LV().length - 1);
    const b2 = (label, i, fn, o) => btn(label, i % 2 ? 185 : 30, 84 + Math.floor(i / 2) * 50, 145, 42, fn, Object.assign({ size: 12 }, o));
    b2(T('profile.levels'), 0, () => go(() => { setScreen('select'); selPage = Math.floor(cont / 20); focus = cont % 20; }));
    b2(T('profile.achievements'), 1, () => go(() => setScreen('ach')), { col: '#7dff3c', size: 11 });
    b2(T('profile.skins'), 2, () => go(() => setScreen('skins')), { col: '#ffe14d' });
    b2(T('profile.collection_sp') + count(save.seenSurprises) + '/' + FUN.length, 3, () => go(() => setScreen('fun')), { col: '#ff4fd8', size: 11 });
    b2(T('profile.editor'), 4, () => go(() => { if (!ed) newEditor(); setScreen('editor'); }), { col: '#ff9a3c' });
    b2(T('profile.my_levels'), 5, () => go(() => setScreen('mylevels')), { col: '#ff9a3c' });
    b2(save.muted ? T('profile.sound_off') : T('profile.sound_on'), 6, toggleMute, { col: th().acc2 });
    b2(T('profile.reset_tips'), 7, resetTips, { col: th().acc2 });
    b2(T('profile.save_export'), 8, exportSave, { col: '#7df0ff', size: 11 });
    b2(importArm > 0 ? T('btn.sure') : T('profile.save_import'), 9, () => { if (importArm > 0) { importArm = 0; importSave(); } else importArm = 3; }, { col: '#ff4060', size: 11 });
    const fc = cosCol('frame');
    if (fc) { ctx.save(); rr(40, 338, W - 80, 44, 10); ctx.shadowColor = fc; ctx.shadowBlur = 12; ctx.strokeStyle = fc; ctx.lineWidth = 3; ctx.stroke(); ctx.restore(); } // profile frame
    btn('', 40, 334, W - 80, 52, editName, { col: fc || 'rgba(255,255,255,0.3)' });
    text(save.name + '  ✎', W / 2, 350, 14, '#fff');
    text(nameMsg || 'ID ' + save.guestId, W / 2, 372, nameMsg ? 9 : 7.5, nameMsg ? '#ff8a8a' : 'rgba(255,255,255,0.55)');
    text(T('lang.title'), W / 2, 456, 10, 'rgba(255,255,255,0.6)');
    I18N_LANGS().forEach((l, i) => btn(l.name, 30 + i * 76, 466, 70, 44, () => setLanguage(l.code), { size: 11, col: save.lang === l.code ? '#ffe14d' : 'rgba(255,255,255,0.35)' }));
    btn(T('board.title'), 30, 518, 300, 44, () => go(() => { board = null; setScreen('board'); }), { size: 14, col: '#7df0ff' });
    btn(save.account ? T('profile.account') + save.account.provider.toUpperCase() : T('profile.sign_in'), 30, 394, 300, 46, () => go(() => setScreen('login')), { size: 14, col: '#F5B700' });
    drawTabs();
  }
  let nameMsg = '';
  function editName() { // prompt() input; a rejected name is never stored
    let v = null;
    try { v = window.prompt(T('prompt.player_name'), save.name); } catch (e) { /* ignore */ }
    if (v === null) return;
    const c = nameCheck(String(v).trim());
    if (!c.ok) { const why = T('nf:' + c.reason, null, c.reason); nameMsg = why; note(why); sfx('powerdown'); return; } // filter reasons are Turkish; shown in the UI language
    save.name = c.name; nameMsg = ''; writeSave(); sfx('powerup'); note(T('toast.name_saved'));
  }
  // Offline backup: "BBS1:" + base64(JSON). Import goes through the normal type-checked loader on reload.
  function exportSave() {
    writeSave();
    const code = 'BBS1:' + btoa(unescape(encodeURIComponent(JSON.stringify(save))));
    const fb = () => { try { window.prompt(T('prompt.copy_save'), code); } catch (e) { /* ignore */ } };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(() => note(T('toast.save_copied')), fb); else fb(); } catch (e) { fb(); }
  }
  function importSave() {
    let code = null;
    try { code = window.prompt(T('prompt.paste_save')); } catch (e) { /* ignore */ }
    if (!code) return;
    try {
      code = code.trim();
      if (code.slice(0, 5) !== 'BBS1:' || code.length > 200000) throw new Error('bad');
      const o = JSON.parse(decodeURIComponent(escape(atob(code.slice(5)))));
      if (!isObj(o)) throw new Error('bad');
      localStorage.setItem(SAVE_KEY, JSON.stringify(o)); location.reload();
    } catch (e) { note(T('toast.invalid_code')); }
  }
  function drawCal() {
    gameTransform(0, 0); drawCurrency();
    panel(70, 470);
    text(T('cal.title'), W / 2, 104, 20, '#fff', 'center', '#ffd23c');
    for (let d = 1; d <= 7; d++) {
      const x = 40 + ((d - 1) % 4) * 72, y = 128 + Math.floor((d - 1) / 4) * 86, got = d <= save.cal.day, today = calPopup && calPopup.day === d;
      rr(x, y, 64, 76, 10); ctx.fillStyle = today ? 'rgba(255,210,60,0.3)' : got ? 'rgba(125,255,60,0.12)' : 'rgba(255,255,255,0.05)'; ctx.fill();
      ctx.strokeStyle = today ? '#ffd23c' : 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1.5; ctx.stroke();
      text(T('cal.day') + d, x + 32, y + 14, 10, '#fff');
      wrapText(calLabel(CAL[d]) + (d === 7 ? ' + ' + T('w.ball') : ''), 9).forEach((l, i) => text(l, x + 32, y + 36 + i * 13, 9, d === 3 || d === 7 ? '#7df0ff' : '#ffd23c'));
      if (got) text('OK', x + 32, y + 66, 9, '#7dff3c');
    }
    if (calPopup) text(T('cal.today') + calPopup.reward, W / 2, 324, 13, '#7dff3c');
    else text(calDue() ? T('cal.claim_home') : T('cal.claimed'), W / 2, 324, 11, 'rgba(255,255,255,0.65)');
    text(T('cal.rule1'), W / 2, 346, 11, 'rgba(255,255,255,0.7)');
    text(T('cal.rule2'), W / 2, 362, 11, 'rgba(255,255,255,0.7)');
    btn(T('cal.buy_freeze') + save.freezes + '/2)', 50, 382, 260, 40, () => { if (save.kristal >= 30 && save.freezes < 2) { save.kristal -= 30; save.freezes++; writeSave(); sfx('powerup'); } },
      { size: 12, disabled: save.kristal < 30 || save.freezes >= 2, col: '#7df0ff' });
    btn(T('btn.ok'), 100, 470, 160, 44, () => { calPopup = null; setScreen('title'); }, { size: 16, col: '#7dff3c' });
  }

  function drawEdMsg() {
    if (edMsg) text(edMsg.txt, W / 2, screen === 'editor' ? 634 : 620, 12, edMsg.col, 'center', edMsg.col);
  }

  function drawEditor() {
    gameTransform(0, 0);
    btn(ed.name, 60, 8, 240, 34, edRename, { size: 15, col: th().acc2 }); // tap the name to rename
    // grid
    for (let r = 0; r < 14; r++) for (let c = 0; c < COLS; c++) {
      const x = GX + c * CW, y = EY + r * CH, ch = ed.rows[r][c];
      ctx.fillStyle = (r + c) % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.09)'; ctx.fillRect(x, y, BW, CH - 2);
      const k = makeBrick(ch, c, y, r);
      if (k) { k.h = CH - 2; drawBrick(k); }
    }
    ctx.globalAlpha = 0.25; ctx.fillStyle = '#fff'; ctx.fillRect(W / 2 - 0.5, EY, 1, 14 * CH - 2); ctx.globalAlpha = 1; // mirror axis
    // palette: the real bricks
    ED_CHARS.forEach((ch, i) => { // row 1: classic bricks, row 2 (y 396): elements
      const x = 4 + (i < 11 ? i : i - 11) * 32, y = i < 11 ? 362 : 396;
      btn('', x, y, 30, 30, () => { ed.brush = ch; }, { col: ed.brush === ch ? '#ffe14d' : 'rgba(255,255,255,0.35)' });
      const k = makeBrick(ch, 0, y + 8, 0);
      if (k) { k.x = x + 3; k.w = 24; k.h = 14; drawBrick(k); }
      else { ctx.strokeStyle = '#ff4060'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 9, y + 9); ctx.lineTo(x + 21, y + 21); ctx.moveTo(x + 21, y + 9); ctx.lineTo(x + 9, y + 21); ctx.stroke(); }
    });
    const b4 = (label, i, y, fn, o) => btn(label, 12 + i * 85, y, 80, 38, fn, Object.assign({ size: 12 }, o));
    const b5 = (label, i, fn, o) => btn(label, 12 + i * 68, 436, 64, 38, fn, Object.assign({ size: 10 }, o));
    b5(T('ed.theme') + ed.theme, 0, () => { ed.theme = (ed.theme + 1) % 5; });
    b5(T('ed.speed') + ed.speed.toFixed(1), 1, () => { const i = ED_SPEEDS.indexOf(ed.speed); ed.speed = ED_SPEEDS[(i + 1) % ED_SPEEDS.length]; });
    b5(T('ed.mirror'), 2, edMirror);
    b5(ed.extra && ed.extra.gravity ? T('ed.grav_on') : T('ed.grav_off'), 3, () => { ed.extra = Object.assign({}, ed.extra, { gravity: !(ed.extra && ed.extra.gravity) }); }, { col: '#7dff3c' });
    b5(T('ed.undo') + ed.undo.length, 4, edUndo, { disabled: !ed.undo.length });
    b4(T('ed.clear'), 0, 482, edClear, { col: '#ff4060' });
    b4(T('ed.test'), 1, 482, edTestPlay, { col: '#7dff3c' });
    b4(T('ed.save'), 2, 482, edSave, { col: '#ffe14d' });
    b4(T('profile.my_levels'), 3, 482, () => go(() => setScreen('mylevels')), { size: 10 });
    btn(T('ed.copy_code'), 12, 528, 165, 38, edCopy, { size: 13, col: '#00e5ff' });
    btn(T('ed.import_code'), 183, 528, 165, 38, edImport, { size: 13, col: '#00e5ff' });
    btn(T('tip.new'), 12, 574, 80, 38, () => { newEditor(); edMsgSet(T('ed.new_level')); }, { size: 12, col: th().acc2 });
    btn(T('btn.back'), 100, 574, 248, 38, () => go(() => setScreen('profil')), { size: 14, col: th().acc2 });
    text(ed.idx !== null ? T('ed.editing') + (ed.idx + 1) : T('ed.unsaved'), W / 2, 621, 9, 'rgba(255,255,255,0.5)');
    drawEdMsg();
  }

  function drawMyLevels() {
    gameTransform(0, 0);
    text(T('profile.my_levels'), W / 2, 50, 24, '#fff', 'center', th().acc);
    text(save.custom.length + T('my.saved'), W / 2, 76, 11, 'rgba(255,255,255,0.6)');
    if (!save.custom.length) text(T('my.empty'), W / 2, 200, 12, 'rgba(255,255,255,0.6)');
    save.custom.forEach((l, i) => {
      const y = 92 + i * 46;
      rr(12, y, W - 24, 40, 10); ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
      text(l.name, 22, y + 14, 12, '#fff', 'left');
      text(T('ed.theme') + l.theme + T('my.dash_speed') + l.speed.toFixed(1), 22, y + 29, 8, 'rgba(255,255,255,0.55)', 'left');
      btn(T('menu.play'), 168, y + 5, 52, 30, () => go(() => { playUser(l, false); setScreen('play'); }), { size: 11, col: '#7dff3c' });
      btn(T('my.edit'), 224, y + 5, 52, 30, () => go(() => { newEditor(l, i); setScreen('editor'); }), { size: 11 });
      const armed = delArm && delArm.i === i; // first tap arms, second tap within 3 s deletes
      btn(armed ? T('btn.sure') : T('my.del'), 280, y + 5, 58, 30, () => {
        if (!armed) { delArm = { i, t: 3 }; return; }
        save.custom.splice(i, 1); writeSave(); delArm = null; edMsgSet(T('ed.deleted'), '#ff4060');
        if (ed && ed.idx !== null) ed.idx = ed.idx === i ? null : ed.idx > i ? ed.idx - 1 : ed.idx;
      }, { size: 11, col: '#ff4060' });
    });
    btn(T('profile.editor'), 30, 568, 140, 40, () => go(() => { if (!ed) newEditor(); setScreen('editor'); }), { size: 14, col: '#ff9a3c' });
    btn(T('btn.back'), 190, 568, 140, 40, () => go(() => setScreen('profil')), { size: 14, col: th().acc2 });
    drawEdMsg();
  }

  function drawDaily() {
    gameTransform(0, 0);
    const key = todayKey(), d = dailyLevel(key);
    text(T('daily.title'), W / 2, 74, 24, '#fff', 'center', th().acc);
    text(fmtKey(key), W / 2, 102, 14, th().acc2);
    ctx.save(); rr(40, 124, W - 80, 108, 16); ctx.fillStyle = 'rgba(12,8,32,0.85)'; ctx.fill();
    ctx.shadowColor = '#ff8a2a'; ctx.shadowBlur = 14; ctx.strokeStyle = '#ff8a2a'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    text(T('daily.modifier'), W / 2, 146, 10, 'rgba(255,255,255,0.6)');
    text(d.mod.name, W / 2, 180, 24, '#ffe14d', 'center', '#ff8a2a');
    text(d.mod.desc, W / 2, 210, 12, '#fff');
    d.level.rows.forEach((row, r) => { // layout preview
      for (let c = 0; c < COLS; c++) {
        const k = makeBrick(row[c], c, 0, 0);
        if (k) { ctx.fillStyle = brickColor(k); ctx.fillRect(72 + c * 18, 252 + r * 12, 16, 10); }
      }
    });
    text(T('daily.cards') + dailyCards(key).map((id) => CARD[id].name).join('  -  '), W / 2, 398, 9, '#c9a3ff');
    text(T('daily.best') + dailyBestToday(), W / 2, 420, 15, '#fff');
    const st = streakNow();
    text(T('daily.streak') + st + (st === 1 ? T('daily.day') : T('daily.days')), W / 2, 442, 13, '#ff6fd8');
    btn(T('btn.start'), 70, 470, 220, 50, () => go(() => { startDaily(); setScreen('play'); }), { size: 20, col: '#00e5ff' });
    if (dailyBestToday() > 0) btn(T('btn.share'), 30, 540, 140, 42, shareDaily, { col: '#7dff3c' });
    btn(T('btn.back'), dailyBestToday() > 0 ? 190 : 100, 540, dailyBestToday() > 0 ? 140 : 160, 42, () => go(() => setScreen('title')), { col: th().acc2 });
  }

  function drawAch() {
    gameTransform(0, 0);
    const got = ACH.filter((a) => save.ach[a.id]).length;
    text(T('profile.achievements'), W / 2, 54, 22, '#fff', 'center', th().acc);
    text(got + ' / ' + ACH.length + T('ach.star_rule'), W / 2, 76, 10, '#ffe14d');
    const per = 20, pages = Math.ceil(ACH.length / per);
    achPage = clamp(achPage, 0, pages - 1);
    ACH.slice(achPage * per, achPage * per + per).forEach((a, i) => {
      const y = 88 + i * 23, on = !!save.ach[a.id]; // 23 px rows, 20 per page
      ctx.globalAlpha = on ? 1 : 0.6;
      rr(14, y, W - 28, 21, 6); ctx.fillStyle = on ? 'rgba(255,225,77,0.14)' : 'rgba(255,255,255,0.05)'; ctx.fill();
      starShape(27, y + 10.5, 6, on, '#ffe14d');
      text(a.name, 40, y + 6.5, 10, on ? '#fff' : '#ccc', 'left');
      text(a.desc, 40, y + 15.5, 8, 'rgba(255,255,255,0.65)', 'left');
      if (on) text(T('ach.done'), W - 22, y + 11, 9, '#ffe14d', 'right');
      else if (a.prog) { const pr = a.prog(); text(Math.min(pr[0], pr[1]) + '/' + pr[1], W - 22, y + 11, 10, th().acc2, 'right'); }
      ctx.globalAlpha = 1;
    });
    if (pages > 1) {
      btn('<', 20, 556, 60, 34, () => { achPage = (achPage - 1 + pages) % pages; }, { size: 16 });
      text((achPage + 1) + ' / ' + pages, W / 2, 573, 11, 'rgba(255,255,255,0.6)');
      btn('>', W - 80, 556, 60, 34, () => { achPage = (achPage + 1) % pages; }, { size: 16 });
    }
    btn(T('btn.back'), 100, 600, 160, 34, () => go(() => setScreen('profil')), { col: th().acc2 });
  }

  function drawCollection() {
    gameTransform(0, 0);
    const got = count(save.seenSurprises);
    bubbleText(T('fun.title'), W / 2, 52, 26, '#ff4fd8');
    text(got + ' / ' + FUN.length + T('fun.found'), W / 2, 82, 11, '#ffe14d');
    FUN.forEach((f, i) => {
      const x = 16 + (i % 3) * 112, y = 100 + Math.floor(i / 3) * 112, w = 104, h = 104, on = !!save.seenSurprises[f.id];
      ctx.save(); rr(x, y, w, h, 14); ctx.fillStyle = on ? 'rgba(255,79,216,0.12)' : 'rgba(255,255,255,0.04)'; ctx.fill();
      ctx.strokeStyle = on ? '#ff4fd8' : 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
      if (on) {
        ctx.save(); ctx.translate(x + w / 2, y + 42); const b = 1 + Math.sin(time * 4 + i) * 0.04; ctx.scale(1.9 * b, 1.9 / b);
        drawCritter(f.id, time + i * 0.37); ctx.restore();
        text(f.name, x + w / 2, y + 78, 11, '#fff');
        text(f.cap, x + w / 2, y + 93, 9, '#ffe14d');
      } else {
        ctx.save(); rr(x + w / 2 - 22, y + 18, 44, 44, 12); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill(); ctx.restore();
        bubbleText('?', x + w / 2, y + 41, 30, 'rgba(255,255,255,0.35)');
        text('???', x + w / 2, y + 80, 11, 'rgba(255,255,255,0.35)');
      }
    });
    text(T('fun.hint'), W / 2, 562, 10, 'rgba(255,255,255,0.6)');
    btn(T('btn.back'), 100, 580, 160, 40, () => go(() => setScreen('profil')), { col: th().acc2 });
  }

  function drawSkins() {
    gameTransform(0, 0);
    btn([T('skins.themes_btn'), T('skins.sound_btn'), T('skins.launcher_btn'), T('skins.ball_btn')][skinsPage], W - 118, 8, 110, 30, () => { skinsPage = (skinsPage + 1) % 4; }, { size: 10, col: '#7df0ff' });
    if (skinsPage === 3) { drawLaunchers(); return; }
    if (skinsPage === 1) { drawSets(); return; }
    if (skinsPage === 2) { drawSounds(); return; }
    text(T('profile.skins'), W / 2, 60, 26, '#fff', 'center', th().acc);
    const stars = totalStars();
    starShape(W / 2 - 30, 90, 7, true, '#ffe14d'); text(stars + T('skins.stars'), W / 2 - 18, 90, 13, '#ffe14d', 'left');
    const grid = (list, key, y0, preview, cols) => {
      cols = cols || 3;
      text(key === 'ball' ? T('skins.ball') : T('skins.paddle'), 24, y0 - 14, 12, th().acc2, 'left');
      list.forEach((s, i) => {
        const x = cols === 4 ? 8 + (i % 4) * 87 : 22 + (i % 3) * 108, y = y0 + Math.floor(i / cols) * 84, w = cols === 4 ? 82 : 100, h = 76;
        const locked = s.special ? !save.cal.got7 : stars < s.cost, sel = save.skin[key] === s.id;
        btn('', x, y, w, h, () => { save.skin[key] = s.id; writeSave(); }, { disabled: locked, col: sel ? '#ffe14d' : th().acc });
        ctx.globalAlpha = locked ? 0.35 : 1; preview(s.id, x + w / 2, y + 26, locked ? 0.35 : 1); ctx.globalAlpha = 1;
        text(s.name, x + w / 2, y + 50, 10, locked ? '#888' : '#fff');
        if (locked && s.special) text(T('skins.day7'), x + w / 2, y + 65, 9, '#b26bff');
        else if (locked) { starShape(x + w / 2 - 10, y + 65, 5, true, '#ffe14d'); text(String(s.cost), x + w / 2 - 2, y + 65, 10, '#ffe14d', 'left'); }
        else if (sel) text(T('skins.equipped'), x + w / 2, y + 65, 8, '#ffe14d');
      });
    };
    grid(BALL_SKINS, 'ball', 130, (id, cx, cy, dim) => {
      const tr = [];
      for (let i = 11; i >= 0; i--) { const a = time * 3 - i * 0.22; tr.push(cx + Math.cos(a) * 26, cy + Math.sin(a) * 9); }
      const hx = tr[tr.length - 2], hy = tr[tr.length - 1];
      drawBallSkin(id, { x: hx, y: hy, r: 5, sq: 0, trail: tr }, false, dim);
    }, 4);
    grid(PADDLE_SKINS, 'paddle', 330, (id, cx, cy) => paddleBody(id, cx - 32, cy - 5, 64, 10, false));
    btn(T('btn.back'), 100, 560, 160, 44, () => go(() => setScreen('profil')), { col: th().acc2 });
  }

  const PREVIEW = ['1', '3', '5', 'X', 'P', 'F', 'I', 'E', 'V', 'Y']; // glyph bricks included so readability is visible per set
  function drawSets() {
    text(T('skins.theme_sets'), 14, 56, 16, '#fff', 'left', th().acc);
    text(T('cur.crystal') + save.kristal, W - 14, 56, 11, '#7df0ff', 'right');
    SETS.forEach((st, i) => {
      const y = 66 + i * 58, own = owns('set', st.id), on = save.cos.set === st.id;
      rr(8, y, W - 16, 54, 10); ctx.fillStyle = on ? 'rgba(255,225,77,0.12)' : 'rgba(255,255,255,0.04)'; ctx.fill();
      text(st.name, 18, y + 12, 11, on ? '#ffe14d' : '#fff', 'left');
      PREVIEW.forEach((ch, j) => { const k = makeBrick(ch, 0, y + 24, 0); k.x = 16 + j * 24; k.w = 22; k.h = 12; drawBrick(k, st.id); });
      btn(on ? T('btn.selected') : own ? T('btn.use') : st.fuse ? T('btn.fusion') : st.cost + T('cur.crystal_sp'), W - 104, y + 4, 92, 22, () => useCos('set', st.id), { size: 9, disabled: on || (!own && (st.fuse || save.kristal < st.cost)), col: on ? '#ffe14d' : '#7df0ff' });
    });
    btn(T('btn.back'), 100, 584, 160, 34, () => go(() => setScreen('profil')), { col: th().acc2 });
  }
  // Launchers + boss finishers (Kristal or crafted) and the two Kristal bundles.
  let bundleArm = 0;
  const bundleInfo = (bd) => {
    const missing = bd.items.filter(([k, id]) => !owns(k, id)), sum = missing.reduce((s2, [k, id]) => s2 + COS[k].find((o) => o.id === id).cost, 0);
    return { missing, sum, pct: sum > bd.price ? Math.floor((1 - bd.price / sum) * 100) : 0 };
  };
  function buyBundle(bd) {
    const f = bundleInfo(bd);
    if (!f.missing.length || f.pct <= 0 || save.kristal < bd.price) return false;
    save.kristal -= bd.price; for (const [k, id] of f.missing) save.cos.owned[k + ':' + id] = true;
    writeSave(); sfx('powerup'); note(T('toast.got') + bd.name); return true;
  }
  function drawLaunchers() {
    let y = 56;
    for (const [title, kind, list] of [[T('cos.launcher'), 'launcher', LAUNCHERS], [T('cos.bossfin'), 'bossfin', BOSSFINS]]) {
      text(title, 14, y, 14, '#fff', 'left', th().acc); y += 12;
      for (const m of list) {
        const own = owns(kind, m.id), on = save.cos[kind] === m.id;
        rr(8, y, W - 16, 30, 8); ctx.fillStyle = on ? 'rgba(255,225,77,0.12)' : 'rgba(255,255,255,0.04)'; ctx.fill();
        text(m.name, 18, y + 15, 10, on ? '#ffe14d' : '#fff', 'left');
        btn(on ? T('btn.selected') : own ? T('btn.use') : m.cost + T('cur.crystal_sp'), W - 104, y + 4, 92, 22, () => useCos(kind, m.id), { size: 9, disabled: on || (!own && save.kristal < m.cost), col: on ? '#ffe14d' : '#7df0ff' });
        y += 33;
      }
      y += 10;
    }
    text(T('skins.ball_cap_note'), W / 2, y - 2, 8, 'rgba(255,255,255,0.5)');
    text(T('skins.bundles'), 14, y + 14, 14, '#fff', 'left', th().acc); y += 26;
    for (const bd of BUNDLES) {
      const f = bundleInfo(bd), names = bd.items.map(([k, id]) => COS[k].find((o) => o.id === id).name).join(' + ');
      rr(8, y, W - 16, 44, 8); ctx.fillStyle = 'rgba(255,255,255,0.04)'; ctx.fill();
      text(bd.name + (f.pct > 0 ? '  -%' + f.pct : ''), 18, y + 13, 10, '#F5B700', 'left');
      text(names.length > 46 ? names.slice(0, 45) + '…' : names, 18, y + 30, 7.5, 'rgba(255,255,255,0.65)', 'left');
      const armed = bundleArm > 0 && bundleSel === bd.id;
      btn(!f.missing.length ? T('btn.owned') : armed ? T('btn.sure') : bd.price + T('cur.crystal_sp'), W - 104, y + 10, 92, 24, () => { if (armed) { bundleArm = 0; buyBundle(bd); } else { bundleArm = 3; bundleSel = bd.id; } },
        { size: 9, disabled: !f.missing.length || f.pct <= 0 || save.kristal < bd.price, col: '#F5B700' });
      y += 48;
    }
    btn(T('btn.back'), 100, 590, 160, 34, () => go(() => setScreen('profil')), { col: th().acc2 });
  }
  let bundleSel = '';
  // Music styles, ASMR brick-sound packs and finishers: one row each, Kristal-bought like themes.
  function drawSounds() {
    const rows = [[T('snd.music'), 'music', MUSIC], [T('snd.pack'), 'pack', PACKS], [T('snd.fin'), 'fin', FINS]];
    let y = 56;
    for (const [title, kind, list] of rows) {
      text(title, 14, y, 14, '#fff', 'left', th().acc); y += 12;
      for (const m of list) {
        const own = owns(kind, m.id), on = save.cos[kind] === m.id;
        rr(8, y, W - 16, 32, 8); ctx.fillStyle = on ? 'rgba(255,225,77,0.12)' : 'rgba(255,255,255,0.04)'; ctx.fill();
        text(m.name, 18, y + 16, 11, on ? '#ffe14d' : '#fff', 'left');
        btn(on ? T('btn.selected') : own ? T('btn.use') : m.cost + T('cur.crystal_sp'), W - 104, y + 5, 92, 22, () => { useCos(kind, m.id); if (kind === 'pack') sfx('brick'); }, { size: 9, disabled: on || (!own && save.kristal < m.cost), col: on ? '#ffe14d' : '#7df0ff' });
        y += 36;
      }
      y += 14;
    }
    btn(T('btn.back'), 100, 584, 160, 34, () => go(() => setScreen('profil')), { col: th().acc2 });
  }

  function drawSelect() {
    gameTransform(0, 0);
    text(T('select.title'), W / 2, 70, 24, '#fff', 'center', th().acc);
    const list = LV(), pages = Math.ceil(list.length / 20);
    selPage = clamp(selPage, 0, pages - 1);
    for (let j = 0; j < 20; j++) {
      const i = selPage * 20 + j;
      if (i >= list.length) break;
      const x = 22 + (j % 4) * 82, y = 112 + Math.floor(j / 4) * 84;
      const locked = i > save.unlocked, boss = !!(list[i] && list[i].boss);
      btn('', x, y, 70, 72, () => playLevel(i), { disabled: locked, col: boss ? '#ff4060' : th().acc });
      if (locked) {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        rr(x + 27, y + 32, 16, 13, 3); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(x + 35, y + 31, 5, Math.PI, 0); ctx.stroke();
      } else {
        text(String(i + 1), x + 35, y + 28, 22, '#fff');
        if (boss) text(T('select.boss'), x + 35, y + 10, 8, '#ff4060');
        const st = save.stars[i] || 0;
        for (let s = 0; s < 3; s++) starShape(x + 19 + s * 16, y + 54, 6, s < st, '#ffe14d');
      }
    }
    if (pages > 1) {
      btn('<', 22, 540, 50, 44, () => { selPage = (selPage - 1 + pages) % pages; });
      btn('>', W - 72, 540, 50, 44, () => { selPage = (selPage + 1) % pages; });
    }
    btn(T('btn.back'), 100, 540, 160, 44, () => go(() => setScreen('profil')), { col: th().acc2 });
  }

  function drawPause() {
    panel(150, 362);
    text(T('pause.title'), W / 2, 200, 30, '#fff', 'center', th().acc);
    btn(T('pause.resume'), 70, 240, 220, 50, () => setScreen('play'), { size: 20 });
    btn(endless || daily || rogueOn ? T('pause.restart_run') : T('pause.restart_level'), 70, 302, 220, 44, () => go(() => { if (rogueOn) startRogue(); else if (endless) startEndless(mut); else if (daily) startDaily(); else if (userLvl) playUser(level, edTest); else { lives = 3; score = levelStartScore; startLevel(levelIdx); } if (screen !== 'card') setScreen('play'); }), { size: 16 }); // same as RETRY after game over
    btn(soundLabel(), 70, 358, 220, 44, toggleMute, { size: 15, col: th().acc2 });
    btn(userLvl ? (edTest ? T('profile.editor') : T('profile.my_levels')) : T('btn.menu'), 70, 414, 220, 44, () => { payRun(); go(() => setScreen(userLvl ? (edTest ? 'editor' : 'mylevels') : 'title')); }, { size: 16 });
    if (deck.length) btn(T('pause.deck') + deck.length, 50, 468, 120, 30, () => setScreen('deck'), { size: 11, col: '#b26bff' });
    btn(T('profile.reset_tips'), deck.length ? 190 : 120, 468, 120, 30, resetTips, { size: 11, col: th().acc2 });
  }

  // ---------- cards UI ----------
  function wrapText(str, n) {
    const out = [];
    let line = '';
    for (const w of str.split(' ')) { if ((line + ' ' + w).trim().length > n) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); }
    if (line) out.push(line);
    return out;
  }
  function drawCardFace(d, lv, x, y, w, h) {
    const col = d.cursed ? '#b26bff' : RAR[d.r].col;
    ctx.save(); rr(x, y, w, h, 12); ctx.fillStyle = d.cursed ? 'rgba(30,8,44,0.96)' : 'rgba(14,9,34,0.96)'; ctx.fill(); ctx.restore();
    rr(x, y, 7, h, 3); ctx.fillStyle = col; ctx.fill();
    text(d.name, x + 18, y + 18, 15, '#fff', 'left');
    text((d.cursed ? T('card.cursed') : '') + RAR[d.r].name + (d.tag ? '  -  ' + T('tag.' + d.tag, null, d.tag.toUpperCase()) : ''), x + 18, y + 36, 8, col, 'left');
    wrapText(d.desc, 44).slice(0, 3).forEach((ln, i) => text(ln, x + 18, y + 55 + i * 13, 10, 'rgba(255,255,255,0.88)', 'left'));
    for (let i = 0; i < MAXLV; i++) { ctx.fillStyle = i < lv ? col : 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(x + w - 50 + i * 9, y + 16, 3, 0, Math.PI * 2); ctx.fill(); } // level pips
    if (d.el) d.el.split('').forEach((e, i) => { const ex = x + w - 22 - (d.el.length - 1 - i) * 16, ey = y + 36; rr(ex - 7, ey - 6, 14, 12, 3); ctx.fillStyle = ELEM[e].col; ctx.fill(); drawElemGlyph(e, ex - 7, ey - 6, 14, 12); }); // element icons
  }
  function drawCardPick(dt) {
    if (!offer) return;
    offer.t += dt;
    ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(-40, -40, W + 80, H + 80);
    text(offer.title, W / 2, 96, 22, '#fff', 'center', '#b26bff');
    text(offer.take === 2 ? T('pick.two') + (offer.from === 'start' ? T('pick.slot2') : '') : T('pick.one'), W / 2, 120, 11, 'rgba(255,255,255,0.65)');
    offer.cards.forEach((id, i) => { // cards slide up one after another
      const d = CARD[id], f = clamp((offer.t - i * 0.08) / 0.35, 0, 1), y = 142 + i * 106 + (1 - (1 - Math.pow(1 - f, 3))) * 260;
      drawCardFace(d, offer.from !== 'endless' ? cardLevel(id) : 1, 24, y, 312, 96);
      btn('', 24, y, 312, 96, () => pickCard(id), { col: d.cursed ? '#b26bff' : RAR[d.r].col });
    });
    if (offer.from === 'start') { // season perk (max 1 per run), no rerolls on the opening pick
      if (Object.keys(save.perks).length) btn(T('pick.perk') + (save.perk ? PERKS[save.perk].name + '  -  ' + PERKS[save.perk].desc : T('pick.none')), 24, 470, 312, 40, cyclePerk, { size: 11, col: '#ff9a3c' });
      btn(T('btn.skip'), 110, 520, 140, 36, () => pickCard(null), { size: 13, col: th().acc2 });
      return;
    }
    const act = rogue ? Math.ceil(rogue.floor / 5) : 0, paidOk = offer.from === 'rogue'; // paid actions: Rogue card screen only
    if (runRerolls > 0 || !paidOk) btn(T('pick.reroll_n') + runRerolls + ')', 24, 470, 150, 40, rerollOffer, { size: 13, disabled: !runRerolls, col: '#2ef2ff' });
    else { const q = rwQuote('reroll'); btn(T('pick.reroll') + rwLabel(q), 24, 470, 150, 40, () => rwGrant('reroll', () => { offer.cards = makeOffer(); offer.t = 0; sfx('cardOpen'); }), { size: 11, disabled: !q.ok, col: '#2ef2ff' }); }
    if (paidOk && offer.take !== 2 && offer.cards.length === 3 && rogue.take2Act !== act) {
      const q = rwQuote('take2');
      btn(T('pick.take2') + rwLabel(q), 24, 518, 312, 34, () => rwGrant('take2', () => { offer.take = 2; rogue.take2Act = act; sfx('cardOpen'); }), { size: 12, disabled: !q.ok, col: '#ffd23c' });
    }
    if (offer.take === 2) text(T('pick.pick2'), W / 2, 535, 12, '#ffd23c');
    btn(T('btn.skip'), 186, 470, 150, 40, () => pickCard(null), { size: 13, col: th().acc2 });
    if (rogue && offer.from === 'rogue') text(T('intro.run') + rogue.code + T('pick.next_floor') + rogue.floor + '/15', W / 2, 568, 10, 'rgba(255,255,255,0.55)');
  }
  function drawDeck() {
    panel(64, 512);
    text(T('deck.title'), W / 2, 92, 22, '#fff', 'center', '#b26bff');
    if (rogueOn && rogue) text(T('intro.run') + rogue.code, W / 2, 114, 10, 'rgba(255,255,255,0.55)');
    deck.forEach((e, i) => {
      const d = CARD[e.id], col = d.cursed ? '#b26bff' : RAR[d.r].col, y = 126 + i * 26;
      rr(40, y, 22, 20, 5); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke();
      text(d.ab, 51, y + 10.5, 8, col);
      text(d.name, 70, y + 6, 10, '#fff', 'left');
      text(d.desc, 70, y + 16, 7.5, 'rgba(255,255,255,0.65)', 'left');
    });
    btn(T('btn.back'), 100, 520, 160, 40, () => setScreen('pause'), { size: 15 });
  }

  function drawClear(dt) {
    clearT += dt;
    panel(140, 392);
    if (!userLvl) { // Simya İksiri: bar + data only. Its purchase button would appear only with IAP.available and a real product price.
      text(T('clear.elixir') + save.piggy + ' / ' + PIGGY_CAP + (piggyGain ? '  (+' + piggyGain + ')' : ''), W / 2, 500, 10, '#7df0ff');
      rr(60, 510, W - 120, 8, 4); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
      rr(60, 510, (W - 120) * save.piggy / PIGGY_CAP, 8, 4); ctx.fillStyle = '#7df0ff'; ctx.fill();
    }
    let videoOk = false; try { videoOk = !!(window.Rewards && Rewards.videoAvailable && Rewards.videoAvailable()); } catch (e) { /* ignore */ }
    if (videoOk && runToz > 0 && !clearInfo.doubled) btn(T('clear.video2x'), 230, 274, 100, 22, () => rwGrant('video', () => { clearInfo.doubled = true; tozGain(runToz); writeSave(); }), { size: 9, col: '#F5B700' });
    const info = clearInfo || { stars: 1, bonus: 0, last: false };
    text(rogueOn ? T('clear.run_complete') : daily ? T('clear.daily') : userLvl ? T('clear.level') : info.last ? T('clear.win') : T('clear.level'), W / 2, 186, 28, '#fff', 'center', th().acc);
    for (let s = 0; s < 3; s++) {
      const appear = clearT - 0.35 - s * 0.3, on = s < info.stars && appear > 0;
      if (on && starsShown <= s) {
        starsShown = s + 1; sfx('combo', { pitch: 1 + s * 0.3 });
        burst(W / 2 + (s - 1) * 60, 250, '#ffe14d', 24, 220);
      }
      const k = on ? 1 + Math.max(0, 0.3 - appear) * 3 : 1;
      starShape(W / 2 + (s - 1) * 60, 250, 22 * k, on, '#ffe14d');
    }
    text(T('clear.bonus') + info.bonus, W / 2, 304, 14, th().acc2);
    if (level.boss && !BOSSFINS.some((o) => o.id !== 'none' && owns('bossfin', o.id)) && clearT < 3.6 && clearT > 0.6) { // preview only, no pop-up or button
      if (!clearInfo.prev) clearInfo.prev = { id: 'meteor', t: 0 };
      ctx.save(); rr(262, 214, 64, 56, 8); ctx.fillStyle = '#0D0F14'; ctx.fill(); ctx.strokeStyle = 'rgba(245,183,0,0.5)'; ctx.lineWidth = 1; ctx.stroke(); ctx.clip();
      ctx.translate(262, 214); ctx.scale(64 / W, 56 / H); ctx.lineWidth = 8; drawBossFin(1 / 60, clearInfo.prev); ctx.restore();
      text(T('clear.preview'), 294, 278, 7, 'rgba(255,255,255,0.6)');
    }
    if (!userLvl) text('+' + runToz + T('clear.dust_run') + RUN_TOZ_CAP + ')', W / 2, 284, 9, '#c9a3ff');
    text(T('clear.score') + score, W / 2, 330, 18, '#fff');
    if (rogueOn) {
      text(T('clear.floors15') + deck.length + T('clear.cards_run') + rogue.code, W / 2, 356, 11, '#c9a3ff');
      btn(T('btn.new_run'), 70, 380, 220, 50, () => go(startRogue), { size: 18, col: '#b26bff' });
      btn(T('btn.menu'), 70, 440, 220, 44, () => go(() => setScreen('title')), { size: 16 });
    } else if (userLvl) {
      btn(T('btn.play_again'), 70, 370, 220, 50, () => go(() => { playUser(level, edTest); setScreen('play'); }), { size: 18 });
      btn(edTest ? T('btn.back_editor') : T('profile.my_levels'), 70, 430, 220, 44, () => go(() => setScreen(edTest ? 'editor' : 'mylevels')), { size: 16 });
    } else if (daily) {
      text(T('daily.best') + dailyBestToday() + T('clear.streak') + streakNow(), W / 2, 356, 12, '#ffe14d');
      btn(T('btn.play_again'), 70, 380, 145, 50, () => go(() => { startDaily(); setScreen('play'); }), { size: 16 });
      btn(T('btn.share'), 225, 380, 65, 50, shareDaily, { size: 11, col: '#7dff3c' });
      btn(T('btn.menu'), 70, 440, 220, 44, () => go(() => setScreen('title')), { size: 16 });
    } else if (info.last) {
      text(T('clear.all_levels'), W / 2, 360, 13, '#ffe14d');
      btn(T('btn.menu'), 70, 400, 220, 52, () => go(() => setScreen('title')), { size: 20 });
    } else {
      btn(T('btn.next_level'), 70, 370, 220, 52, () => go(() => { startLevel(levelIdx + 1); setScreen('play'); }), { size: 20 });
      btn(T('btn.menu'), 70, 434, 220, 44, () => go(() => setScreen('title')), { size: 16 });
    }
    if (clearT < 1.2 && Math.random() < 0.3) burst(rand(40, W - 40), rand(120, 200), HP_COL[(Math.random() * 5) | 0], 6, 200); // confetti
  }

  function drawOver() {
    panel(160, 350);
    text(T('over.title'), W / 2, 210, 32, '#ff4060', 'center', '#ff4060');
    text(T('clear.score') + score, W / 2, 248, 20, '#fff');
    if (!userLvl) text('+' + runToz + T('over.dust_run') + runToz + '/' + RUN_TOZ_CAP + ')', W / 2, 310, 10, '#c9a3ff');
    if (canRevive()) { const q = rwQuote('revive'); btn(T('over.last_chance') + rwLabel(q), 70, 452, 220, 40, () => rwGrant('revive', () => go(doRevive)), { size: 14, disabled: !q.ok, col: '#7dff3c' }); }
    if (rogueOn) {
      text(T('over.floor') + rogue.floor + T('over.best_floor') + save.rogue.bestFloor, W / 2, 290, 12, 'rgba(255,255,255,0.7)');
      btn(T('btn.new_run'), 70, 330, 220, 52, () => go(startRogue), { size: 18, col: '#b26bff' });
    } else if (userLvl) {
      btn(T('btn.try_again'), 70, 330, 220, 52, () => go(() => { playUser(level, edTest); setScreen('play'); }), { size: 18 });
    } else if (daily) {
      text(T('daily.best') + dailyBestToday() + T('clear.streak') + streakNow(), W / 2, 290, 12, 'rgba(255,255,255,0.7)');
      btn(T('btn.try_again'), 70, 330, 220, 52, () => go(() => { startDaily(); setScreen('play'); }), { size: 18 });
      if (dailyBestToday() > 0) btn(T('btn.share'), 70, 452, 220, 40, shareDaily, { size: 14, col: '#7dff3c' });
    } else if (endless) {
      text(mut ? mut.name + T('over.week_best') + save.mut.best : T('hud.depth') + depth + T('over.best') + save.endlessBest + T('over.slash_depth') + save.endlessDepth, W / 2, 290, 11, 'rgba(255,255,255,0.7)');
      btn(T('btn.new_run'), 70, 330, 220, 52, () => go(() => { if (mut && !weekendOn()) setScreen('title'); else { startEndless(mut); if (mut && mut.id === 'cam') { lives = 1; nextLife = LIFE_AT.length; } setScreen('play'); } }), { size: 18 });
    } else {
      text(T('menu.best') + save.best, W / 2, 290, 14, 'rgba(255,255,255,0.7)');
      btn(T('btn.retry_level') + (levelIdx + 1), 70, 330, 220, 52, () => go(() => { lives = 3; score = levelStartScore; startLevel(levelIdx); setScreen('play'); }), { size: 18 });
    }
    btn(userLvl ? (edTest ? T('btn.back_editor') : T('profile.my_levels')) : T('btn.menu'), 70, 396, 220, 46, () => go(() => setScreen(userLvl ? (edTest ? 'editor' : 'mylevels') : 'title')), { size: 16 });
  }

  // ---------- loop ----------
  let last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    time += dt;
    if (fadeDir === 1) { fade += dt * 4; if (fade >= 1) { fade = 1; const f = fadeFn; fadeFn = null; fadeDir = -1; if (f) f(); } }
    else if (fadeDir === -1) { fade -= dt * 4; if (fade <= 0) { fade = 0; fadeDir = 0; } }

    let fxDt = screen === 'pause' ? 0 : dt;
    if (screen === 'play') {
      for (const t of timers) { t.t -= dt; if (t.t <= 0) { t.done = true; t.fn(); } }
      timers = timers.filter((t) => !t.done);
      if (intro) updateIntro(dt);
      else if (hitstop > 0) { hitstop -= dt; fxDt = 0; }
      else {
        const ts = slowmo > 0 ? 0.2 : bulletT > 0 ? 0.5 : 1; // Bullet Time card: x0.5
        if (slowmo > 0) slowmo -= dt;
        if (bulletT > 0) bulletT -= dt;
        fxDt = dt * ts;
        acc += dt * ts;
        while (acc >= STEP) { update(STEP); acc -= STEP; }
      }
      if (offerPending && !ended && !intro && !clearing) { offerPending = false; openOffer('endless'); } // Endless card thresholds
    } else acc = 0;
    updateFx(fxDt);
    updateNotes(dt);
    shake *= Math.exp(-dt * 12); flashRed = Math.max(0, flashRed - dt); nukeFlash = Math.max(0, nukeFlash - dt);
    if (dangerOn && (screen !== 'play' || ended)) setDanger(false);
    if (musicInt && screen !== 'play' && screen !== 'pause' && screen !== 'card' && screen !== 'deck') { musicInt = 0; try { if (window.SFX && SFX.setIntensity) SFX.setIntensity(0); } catch (e) { /* ignore */ } }

    ui = [];
    if (['title', 'select', 'skins', 'daily', 'ach', 'mylevels', 'fun', 'kazan', 'cards', 'shop', 'profil', 'cal', 'sezon', 'mut', 'fuse', 'login', 'craft', 'board'].includes(screen)) themeIdx = 0;
    loginA11y(screen === 'login');
    if (screen === 'editor' && ed) themeIdx = ed.theme;
    drawBackground();
    if (screen === 'title') drawTitle(dt);
    else if (screen === 'select') drawSelect();
    else if (screen === 'skins') drawSkins();
    else if (screen === 'daily') drawDaily();
    else if (screen === 'ach') drawAch();
    else if (screen === 'fun') drawCollection();
    else if (screen === 'editor') drawEditor();
    else if (screen === 'mylevels') drawMyLevels();
    else if (screen === 'kazan') drawKazan();
    else if (screen === 'cards') drawCards();
    else if (screen === 'shop') drawShop();
    else if (screen === 'profil') drawProfil();
    else if (screen === 'cal') drawCal();
    else if (screen === 'sezon') drawSezon();
    else if (screen === 'mut') drawMut();
    else if (screen === 'fuse') drawFuse();
    else if (screen === 'craft') drawCraft();
    else if (screen === 'board') drawBoard();
    else if (screen === 'login') drawLogin();
    else {
      drawScene();
      gameTransform(0, 0);
      if (screen === 'pause') drawPause();
      else if (screen === 'clear') drawClear(dt);
      else if (screen === 'over') drawOver();
      else if (screen === 'card') drawCardPick(dt);
      else if (screen === 'deck') drawDeck();
      if (screen !== 'play' && screen !== 'card') drawFx(); // toasts never cover a card title
      else if (intro) drawIntro();
    }
    gameTransform(0, 0);
    drawNotes();
    if (fade > 0) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = 'rgba(5,3,15,' + fade + ')'; ctx.fillRect(0, 0, vw, vh); }
  }
  requestAnimationFrame(frame);

  // Test hook, only with ?debug in the URL: lets QA grant power-ups and drive endless from the console.
  if (/[?&]debug\b/.test(location.search)) {
    window.BB_DEBUG = {
      power: (t) => applyPower(t, paddle.x),
      descend: () => descend(),
      launch: () => launch(),
      state: () => ({ screen, endless, depth, lives, score, bricks: bricks.filter((k) => !k.dead).length, bosses: bosses.length,
        balls: balls.length, stuck: balls.filter((b) => b.stuck).length, zones: zones.length, shield, shieldRegen, shieldRegenT,
        synOn: Object.assign({}, synOn), synSeen: Object.assign({}, synSeen), banner: banner && banner.name, skin: save.skin }),
      catchAll: () => balls.forEach((b) => { b.stuck = true; b.serve = false; b.off = 0; b.stuckT = 0; }),
      velocities: () => balls.map((b) => Math.round(Math.atan2(b.vx, -b.vy) * 57)),
      setDate: (k) => { debugDate = k; },
      unlock: (id) => unlock(id),
      ed: () => ed && { name: ed.name, theme: ed.theme, speed: ed.speed, rows: ed.rows.map((r) => r.join('')), undo: ed.undo.length, idx: ed.idx, msg: edMsg && edMsg.txt },
      encode: () => { const v = validateLevel(edLevel()); return typeof v === 'string' ? v : encodeLevel(v); },
      decode: (c) => decodeLevel(c),
      custom: () => save.custom.map((l) => l.name),
      notes: () => ({ intro: intro && +intro.t.toFixed(2), tip: tip && tip.key, tipQueue: tipQueue.slice(), toasts: toasts.map((o) => o.name), ach: Object.keys(save.ach), tips: Object.keys(save.tips), daily: save.daily, mod: daily && dailyMod.id, level: level.name, rows: level.rows }),
      // Force a brick surprise: breaks a live brick that suits it and plays that surprise. Returns true if it started.
      surprise: (id) => {
        if (!FUN.some((f) => f.id === id) || screen !== 'play') return false;
        const k = bricks.find((o) => !o.dead && o.type !== 'S' && canFun(id, o));
        if (!k) return false;
        funForce = id; destroyBrick(k);
        return fun.some((a) => a.id === id);
      },
      fun: () => ({ active: fun.map((a) => a.id + '@' + Math.round(a.x) + ',' + Math.round(a.y)), cd: +funCd.toFixed(2), count: funCount, seen: Object.keys(save.seenSurprises), face: paddle.face && paddle.face.k, balls: balls.map((b) => [Math.round(b.x), Math.round(b.y)]) }),
      // Phase A: force a reaction, e.g. react('FI'). Uses a live brick of the 2nd element if one exists, else makes one.
      react: (pair) => {
        if (screen !== 'play' || !balls.length || !ELEM[pair[0]] || !ELEM[pair[1]]) return null;
        let k = bricks.find((o) => !o.dead && o.type === pair[1]);
        if (!k) { k = makeBrick(pair[1], 5, BRICK_TOP + 9 * (BH + GAP), 9); bricks.push(k); }
        return react(pair[0], pair[1], k, balls[0], 0);
      },
      card: (id) => { if (!CARD[id]) return false; takeCard(id); return deck.map((e) => e.id); },
      offer: () => { if (screen !== 'play') return null; openOffer(rogueOn ? 'rogue' : 'endless'); return offer.cards; },
      pick: (i) => { if (!offer) return null; const id = i === null ? null : offer.cards[i]; pickCard(id); return id; },
      win: () => { for (const o of bricks) if (!o.dead && o.type !== 'S') destroyBrick(o); for (const o of bosses) if (!o.dead) damageBoss(o, 999); },
      level: (i) => { newRun(i); setScreen('play'); return level.name; },
      rogue: () => ({ on: rogueOn, floor: rogue && rogue.floor, code: rogue && rogue.code, deck: deck.map((e) => e.id), rerolls: runRerolls, offer: offer && offer.cards, lives,
        boss: bosses.map((b) => b.kind + ':' + b.hp + '/' + b.max + '@' + Math.round(b.x)), best: save.rogue }),
      infuse: (el) => { balls.forEach((b) => infuse(b, el)); return balls.map((b) => infOf(b).join('')); },
      dropBalls: () => { balls.forEach((b) => { b.stuck = false; b.y = H + 20; b.vy = 300; }); },
      auto: (on) => { autoPilot = !!on; return autoPilot; },
      name: () => ({ name: save.name, msg: nameMsg }),
      setName: (v) => { const p = window.prompt; window.prompt = () => v; try { editName(); } finally { window.prompt = p; } return { name: save.name, msg: nameMsg }; },
      screen: (sc) => { if (sc === 'skins2' || sc === 'skins3' || sc === 'skins4') { skinsPage = +sc.slice(-1) - 1; sc = 'skins'; } else if (sc === 'skins') skinsPage = 0; setScreen(sc); return screen; },
      lang: (c) => { setLanguage(c); return I18N.lang; },
      lb: () => ({ on: lbOn(), nonce: runNonce, bricks: runBricks, board: boardMode, cfg: window.BB_CONFIG }),
      login: () => ({ screen, seen: save.loginSeen, account: save.account, auth: window.Auth ? { available: Auth.available, n: Auth.providers.length } : null, a11y: a11yEl ? [...a11yEl.querySelectorAll('button')].map((b) => b.textContent + (b.disabled ? ' [disabled]' : '')) : null }),
      i: () => ({ launcher: save.cos.launcher, bossfin: save.cos.bossfin, trail: save.cos.trail, frags: save.frags, bossFin: bossFin && bossFin.id, owned: Object.keys(save.cos.owned),
        bundles: BUNDLES.map((bd) => Object.assign({ id: bd.id, price: bd.price }, bundleInfo(bd), { missing: bundleInfo(bd).missing.length })), ballCap: BALL_CAP }),
      frags: (n) => { save.frags = n; writeSave(); return save.frags; },
      hitBrick: (c, r) => { const k = brickRC(c, r); if (!k) return null; damageBrick(k, 1); return { combo, crack: frostCrack }; },
      arc: (kind) => { if (screen !== 'play') return null; if (kind !== undefined) arcIdx = kind - 6; spawnArcBoss(); return bosses.map((o) => o.kind + ':' + o.hp); },
      turn: () => { const b = balls.find((o) => !o.dead) || balls[0]; if (b) paddleHit(b); return { turnN, boss: bosses.filter((o) => !o.dead).map((o) => o.kind), cocoons: bricks.filter((k) => !k.dead && k.type === 'K').length,
        armour: bricks.filter((k) => !k.dead && k.type === 'n' && k.max === 50).length, iced: balls.filter((o) => o.iced).length, crack: frostCrack }; },
      g: () => ({ balls: balls.map((b) => ({ x: Math.round(b.x), y: Math.round(b.y), sp: Math.round(Math.hypot(b.vx, b.vy)), boost: !!b.boost, pierce: !!b.pierce, portalN: b.portalN || 0, inf: (b.inf || []).join('') })),
        base: Math.round(ballSpeed()), turnN, boomLeft, wells: wells.length, prisms: bricks.filter((k) => !k.dead && k.type === 'Q').map((k) => k.passes), portals: bricks.filter((k) => !k.dead && isGate(k) && k.type !== 'Q').map((k) => k.type + colOf(k) + ',' + rowOf(k)) }),
      cardLv: (id, lv) => { if (!CARD[id]) return null; save.cards[id] = clamp(lv, 1, MAXLV); return { lv: cardLevel(id), next: lv < MAXLV ? upgCost(id, lv) : null }; },
      costs: () => ({ C: [1, 2, 3, 4].map((l) => upgCost('hot', l)), R: [1, 2, 3, 4].map((l) => upgCost('rod', l)), L: [1, 2, 3, 4].map((l) => upgCost('stone', l)) }),
      cardState: () => ({ gravBlock, thermalMult, thermalKeep, runReacts, tozBoost, beams: cardBeams.length, deck: deck.map((e) => e.id + ':' + e.lv) }),
      // Phase F helpers
      f: () => ({ biome: biome(), bgKey: bgCache && bgCache.key, mastery: save.mastery, mlv: { F: masteryLv('F'), I: masteryLv('I'), E: masteryLv('E') }, cols: { F: brickColor({ type: 'F' }), I: brickColor({ type: 'I', hp: 2 }), E: brickColor({ type: 'E' }) },
        climax: !!climax, climaxBiome, finisher: finisher && finisher.id, fin: save.cos.fin, pack: save.cos.pack, trail: save.cos.trail, set: save.cos.set, piggy: save.piggy, fuseDay: save.fuseDay, owned: Object.keys(save.cos.owned) }),
      mastery: (k, n) => { save.mastery[k] = n; return save.mastery; },
      masteryAdd: (t) => { masteryAdd(t); return masteryLv(t); },
      finisher: () => { finCd = 0; triggerFinisher(); return finisher && finisher.id; },
      fuse: (i) => fuse(i),
      shareCard: () => { const c = shareCard(); return { w: c.width, h: c.height, png: c.toDataURL('image/png').length }; },
      cardUrl: () => shareCard().toDataURL('image/png'),
      // Juice helpers
      juice: () => ({ shards: parts.filter((p) => p.shard).length, puffs: parts.filter((p) => p.puff).length, sparks: sparks.length, hudToz: hudToz(), tozSeen, scorches: scorches.length,
        heat: heat && +heat.t.toFixed(2), shakeDir, shake: +shake.toFixed(1), hitstop: +hitstop.toFixed(3), danger: dangerOn, swell: bricks.filter((k) => k.swell > 0).length, music: window.SFX && SFX.debugMusic ? SFX.debugMusic() : null }),
      setLives: (n) => { lives = n; return lives; },
      // Phase D3 helpers
      d3: () => ({ season: Object.assign({ cur: seasonId(), tier: seasonTier(), left: seasonLeft() }, save.season), cos: save.cos, slot2: save.slot2, perks: save.perks, perk: save.perk, runPerk,
        mut: mut && mut.id, weekend: weekendOn(), week: isoWeek(todayKey()), curMut: curMut().id, mutSave: save.mut, deck: deck.map((e) => e.id + ':' + e.lv), lives, music: window.SFX && SFX.debugMusic ? SFX.debugMusic() : null }),
      xp: (n) => { seasonXp(n); return save.season; },
      claim: (t) => claimTier(t),
      cos: (k, id) => useCos(k, id),
      dailyCards: (k) => dailyCards(k || todayKey()),
      shareText: () => shareText(),
      share: () => shareDaily(),
      mutation: () => { startMutation(); setScreen('play'); return mut && mut.id; },
      endRun: () => { if (screen === 'play' && !ended) lives = 1; loseLife(); return { score, mut: save.mut }; },
      // Phase D helpers
      econ: () => ({ toz: save.toz, kristal: save.kristal, shards: save.shards, tokens: save.tokens, rr: save.rr, runToz, cards: save.cards, kazan: Object.assign({ st: kazanState().st, left: kazanState().left }, save.kazan),
        cal: save.cal, freezes: save.freezes, frozen: save.frozen.slice(-5), shop: save.shop, daily: save.daily, today: todayKey(), achK: Object.keys(save.achK).length, iap: !!(window.IAP && IAP.available) }),
      give: (toz, kr) => { save.toz += toz | 0; save.kristal += kr | 0; writeSave(); return [save.toz, save.kristal]; },
      clock: (hours) => { clockOffset += hours * 3600000; return new Date(nowMs()).toString(); },
      essence: (n) => { kazanAdd(n); return save.kazan; },
      score: (n) => { addScore(n); return score; },
      quote: (k) => rwQuote(k),
      // Phase C helpers
      combo: (n) => { combo = n; return multiplier(); },
      tapCharge: () => chargeTap(),
      chg: () => ({ on: chargeOn(), locked: charge.locked, stacks: charge.stacks, need: nukeNeed(), combo, sinceTouch, perfStreak, musicInt, score }),
      stacks: (n) => { charge.locked = true; charge.stacks = n; return charge; },
      touch: (bricksBroken) => { sinceTouch = bricksBroken; const b = balls[0]; if (b) paddleHit(b); return { locked: charge.locked, stacks: charge.stacks, combo }; },
      beat: () => ({ phase: beatPhase(), bpm: bpm(), log: beatLog.slice(), music: window.SFX && SFX.debugMusic ? SFX.debugMusic() : null }),
      // Phase B helpers
      grid: () => { const g = Array.from({ length: 14 }, () => '.'.repeat(COLS).split('')); for (const k of bricks) if (!k.dead && rowOf(k) >= 0 && rowOf(k) < 14) g[rowOf(k)][colOf(k)] = k.type === 'n' ? String(k.hp) : k.type; return g.map((r) => r.join('')); },
      unreachable: () => { const g = BB_DEBUG.grid(), d = dropSealed(g.slice()); return g.join('').replace(/[.S]/g, '').length - d.join('').replace(/[.S]/g, '').length; },
      play: (rows, gravity) => { playUser({ name: 'DEBUG', theme: 0, speed: 1, rows, gravity: !!gravity }, true); setScreen('play'); return level.name; },
      hitBoss: (d) => { const b = bosses.find((o) => !o.dead); if (!b) return null; const h = b.hp; damageBoss(b, d); return +(h - b.hp).toFixed(2); },
      shift: (i) => { const d = GRAV_DIRS[i === undefined ? gravIdx++ % 4 : i]; doShift(d, 1); return d[0] + ',' + d[1]; },
      warn: () => { queueShift(); return !!grav; },
      spread: () => { virusT = 5; },
      kill: (c, r) => { const k = brickRC(c, r); if (!k) return null; destroyBrick(k); return k.type; },
      enemy: () => ({ virus: virusCount(), cap: virusCap(), capped: virusCapped, sterile: sterileDone, magnets: magnetList.length, grav: grav && +grav.t.toFixed(2), gravHits, mirrors: mirrorLines.length,
        boss: bosses.map((b) => b.kind + ':' + Math.round(b.hp * 10) / 10 + '/' + b.max) }),
      ball: (x, y, vx, vy) => { const b = balls[0]; if (!b) return; b.stuck = false; b.serve = false; b.x = x; b.y = y; b.vx = vx; b.vy = vy; },
      ballV: () => balls.map((b) => [Math.round(b.x), Math.round(b.y), Math.round(b.vx), Math.round(b.vy)]),
      paddle: () => ({ w: Math.round(paddle.w), speed: Math.round(ballSpeed()), shield, pills: pills.length }),
      elem: () => ({ inf: balls.map((b) => infOf(b).join('') + '/' + (b.infHits || 0)), frozen: bricks.filter((k) => !k.dead && k.frozen > 0).length, burns: burns.length, arcs: arcs.length,
        clutch: clutch && +clutch.t.toFixed(1), called: !!called, fire: effects.fire, react: Object.keys(save.stats.react),
        types: bricks.filter((k) => !k.dead).reduce((m, k) => { m[k.type] = (m[k.type] || 0) + 1; return m; }, {}) }),
      breakShield: () => { const b = balls[0]; if (b) { b.stuck = false; b.x = paddle.x < W / 2 ? W - 20 : 20; b.y = SHIELD_Y - 20; b.vx = 0; b.vy = 300; } },
    };
  }
})();
