// Name filter: checks player names for profanity in TR, EN, ES, DE, FR.
// Plain script, exposes window.NameFilter. Works offline.
// Limit: word lists are a starting point; real moderation of public names needs a backend
// (reports, review). Russian, Arabic, Chinese and others are NOT covered yet.
(function () {
  // Substring blocks: only long, distinctive stems, to avoid "class"/"assist"-style false hits.
  var STEMS = [
    // TR
    'orospu', 'amcik', 'amina', 'amina', 'sikik', 'yarrak', 'gotveren', 'gotunu', 'pezevenk', 'kahpe', 'ibne', 'serefsiz',
    // EN
    'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'dickhead', 'motherfucker', 'faggot', 'nigger', 'nigga', 'retard',
    // ES
    'puta', 'pendejo', 'chingar', 'cabron', 'mierda', 'joder', 'coño', 'gilipollas',
    // DE
    'scheiss', 'arschloch', 'wichser', 'fotze', 'hurensohn', 'schwuchtel',
    // FR
    'connard', 'salope', 'enculé', 'encule', 'putain', 'merde', 'bordel', 'enfoiré'
  ];

  // Exact-word blocks: short words that would false-positive as substrings.
  var WORDS = [
    // TR
    'am', 'amk', 'aq', 'mk', 'sik', 'göt', 'got', 'piç', 'pic', 'yarak',
    // EN
    'ass', 'cum', 'dick', 'sex', 'porn', 'nazi', 'rape', 'slut', 'whore', 'cock', 'tits', 'fag', 'kike',
    // ES
    'culo', 'polla', 'coño', 'zorra', 'puto', 'puta',
    // DE
    'arsch', 'hure', 'fick', 'fick',
    // FR
    'cul', 'bite', 'pute', 'con', 'chier'
  ];

  // Names that look official or are used to impersonate.
  var RESERVED = ['admin', 'moderator', 'mod', 'support', 'brickblast', 'official', 'system', 'guest', 'null', 'undefined'];

  // Allowed names that contain a stem by accident. Keep this list short.
  var ALLOW = ['class', 'classic', 'assistant', 'glass', 'grass', 'bass', 'passion', 'scunthorpe', 'merdeka', 'shitake'];

  var FOLD = { 'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ğ': 'g', 'Ğ': 'g', 'ç': 'c', 'Ç': 'c',
    'ö': 'o', 'Ö': 'o', 'ü': 'u', 'Ü': 'u', 'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a', 'ã': 'a', 'å': 'a',
    'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
    'ó': 'o', 'ò': 'o', 'ô': 'o', 'õ': 'o', 'ú': 'u', 'ù': 'u', 'û': 'u', 'ñ': 'n', 'ß': 'ss' };

  var LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '+': 't' };

  // Turns "F.u_c-k", "pu+a", "Ş1ŞT" into a comparable form: lowercase, folded accents, leet undone,
  // only letters kept, repeated letters collapsed (fuuuck -> fuck).
  function normalize(raw) {
    var s = String(raw || '').toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (FOLD[ch]) ch = FOLD[ch];
      if (LEET[ch]) ch = LEET[ch];
      if (/[a-z]/.test(ch) || ch === 'ğ' || ch === 'ş') out += ch;
    }
    return out.replace(/(.)\1+/g, '$1');
  }

  function check(name) {
    var n = String(name || '').trim();
    if (n.length < 3 || n.length > 16) return { ok: false, reason: '3–16 karakter olmalı.' };
    if (!/^[\p{L}\p{N}_ .-]+$/u.test(n)) return { ok: false, reason: 'Sadece harf, rakam, _ , - ve boşluk kullanabilirsin.' };
    var key = normalize(n);
    if (key.length < 3) return { ok: false, reason: 'Bu isim kabul edilmiyor.' };
    if (ALLOW.indexOf(key) !== -1) return { ok: true, name: n };
    if (RESERVED.indexOf(key) !== -1) return { ok: false, reason: 'Bu isim ayrılmış. Başka bir isim dene.' };
    for (var i = 0; i < STEMS.length; i++) {
      if (key.indexOf(normalize(STEMS[i])) !== -1) return { ok: false, reason: 'Bu isim uygun değil.' };
    }
    // Exact words are checked against every word part, so "am" alone is blocked but "amazing" is not.
    var parts = String(n).toLowerCase().split(/[^\p{L}\p{N}]+/u).map(normalize);
    for (var j = 0; j < parts.length; j++) {
      if (WORDS.indexOf(parts[j]) !== -1) return { ok: false, reason: 'Bu isim uygun değil.' };
    }
    return { ok: true, name: n };
  }

  window.NameFilter = { check: check, normalize: normalize };
})();
