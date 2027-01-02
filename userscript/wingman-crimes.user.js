// ==UserScript==
// @name         Wingman Crimes
// @namespace    ocrp.torn
// @version      1.2.0
// @description  Torn PDA helper for the crimes page: shows which pickpocket targets fit your skill, suggests the next letter when cracking, helps with arson jobs, and shows the profit per nerve.
// @match        https://www.torn.com/page.php?sid=crimes*
// @match        https://www.torn.com/loader.php?sid=crimes*
// @grant        none
// @run-at       document-start
// @license      MIT
// ==/UserScript==

/*
 * Reads the crimes page you are viewing and what Torn already sends to it. Marks are drawn with CSS only.
 * It never clicks, types or commits a crime for you, sends no requests to torn.com and doesn't use your API key.
 *
 * Downloads two public files: common passwords (Pwdb-Public by Ata Hakçıl, MIT) and Emforus' profit per nerve sheet.
 * Arson facts (time until firefighters, skill for one-time jobs, what materials do) come from Torn Arson Helper by PedroXimenez (MIT).
 * Pickpocket skill levels, builds and activities to avoid come from Emforus' crime guide on the Torn forums.
 */

(function () {
  'use strict';

  /* ---- rules (tested in wingman-crimes.test.mjs) ---- */

  // Skill where each group of targets becomes a fair try.
  const GROUPS = [
    [1, ['drunk man', 'drunk woman', 'elderly man', 'elderly woman', 'homeless person', 'junkie']],
    [10, ['laborer', 'postal worker', 'student', 'young man', 'young woman']],
    [35, ['classy lady', 'rich kid', 'sex worker']],
    [65, ['businessman', 'businesswoman', 'gang member', 'jogger', 'thug']],
    [90, ['cyclist']],
    [100, ['mobster', 'police officer']],
  ];
  const AVOID = {
    businessman: ['skinny', 'walking'],
    'drunk man': ['muscular', 'distracted'],
    'drunk woman': ['distracted'],
    'gang member': ['muscular'],
    'homeless person': ['loitering'],
    junkie: ['loitering'],
    laborer: ['distracted'],
    'police officer': ['walking'],
    'sex worker': ['muscular', 'distracted'],
    student: ['athletic'],
    thug: ['muscular', 'loitering', 'walking'],
  };

  // On a phone the title also holds the time left: "Police officer 5m 10s".
  function readTarget(title) {
    const t = title.trim().toLowerCase();
    return GROUPS.flatMap(g => g[1]).find(n => t.startsWith(n)) || null;
  }

  // details is the build and activity text, e.g. `Skinny 5'10" 150 lbs Walking 12s`.
  function rateTarget(name, skill, details) {
    const at = GROUPS.findIndex(g => g[1].includes(name));
    const top = GROUPS.filter(g => skill >= g[0]).length - 1;
    if (at < 0 || !(skill >= 1)) return null;
    if (at > top) return { level: 'hard', text: 'Too hard' };
    const bad = (AVOID[name] || []).find(w => new RegExp(`\\b${w}`, 'i').test(details));
    if (bad) return { level: 'hard', text: `Avoid: ${bad}` };
    return at === top ? { level: 'best', text: 'Best' } : { level: 'easy', text: at === top - 1 ? 'Easy' : 'Very easy' };
  }

  // Torn draws a zero as "ø" on this page. Anything that isn't a password character counts as unknown.
  function letterOf(raw) {
    const c = String(raw == null ? '' : raw).trim().toLowerCase().replace('ø', '0');
    return /^[a-z0-9_.]$/.test(c) ? c : null;
  }

  function wordsByLength(text) {
    const by = new Map();
    for (const w of new Set(text.toLowerCase().split(/\r?\n/))) {
      if (!/^[a-z0-9_.]{4,16}$/.test(w)) continue;
      if (!by.has(w.length)) by.set(w.length, []);
      by.get(w.length).push(w);
    }
    return by;
  }

  // known: a letter or null for each slot. wrong: "slot:letter" guesses that failed.
  // If no word fits every known letter, the words that fit the most of them are used.
  function suggest(by, known, wrong) {
    const bad = known.map((_, i) => new Set([...wrong].filter(x => x.startsWith(`${i}:`)).map(x => x.slice(-1))));
    const have = known.filter(Boolean).length;
    if (have === known.length) return null;
    let best = 0;
    let fits = [];
    for (const w of by.get(known.length) || []) {
      let score = 0;
      for (let i = 0; i < w.length && score >= 0; i++) {
        if (known[i] ? known[i] === w[i] : bad[i].has(w[i])) score = known[i] ? score + 1 : -1;
      }
      if (score < best) continue;
      if (score > best) { best = score; fits = []; }
      fits.push(w);
    }
    if (!fits.length) return null;
    const slots = known.map((k, i) => {
      if (k) return null;
      const n = {};
      for (const w of fits) n[w[i]] = (n[w[i]] || 0) + 1;
      const letter = Object.keys(n).reduce((a, b) => (n[b] > n[a] ? b : a));
      return { slot: i, letter, chance: n[letter] / fits.length };
    });
    const next = slots.filter(Boolean).reduce((a, b) => (b.chance > a.chance ? b : a));
    return { slots, next, exact: best === have, count: fits.length, words: fits.slice(0, 5) };
  }

  // Finds each row's target. The page draws only the rows near the screen, in the same order as Torn's list.
  function matchRows(rows, targets) {
    let t = 0;
    return rows.map(known => {
      for (let i = t; i < targets.length; i++) {
        const k = targets[i].known;
        if (k.length === known.length && known.every((c, n) => c === k[n])) { t = i + 1; return targets[i].id; }
      }
      return null;
    });
  }

  const readCsv = text => text.trim().split(/\r?\n/).map(l => [...l.matchAll(/"((?:[^"]|"")*)"/g)].map(m => m[1].replace(/""/g, '"').trim()));
  const slug = s => s.toLowerCase().replace(/[^a-z]/g, '');
  const dollars = s => (/^-?\$[\d,]+$/.test(s || '') ? Number(s.replace(/[$,]/g, '')) : null);

  // { "crime|name": { value, how } }. Disposal has a row per method ("Dead Body : Burn"), so the best paid one is kept.
  function readProfits(csv) {
    const out = {};
    for (const [crime, target, perNerve] of readCsv(csv).slice(1)) {
      const value = dollars(perNerve);
      if (!crime || !target || value === null) continue;
      const [name, how = ''] = target.replace(' (Focused)', '').split(' : ');
      const key = `${slug(crime)}|${name.toLowerCase()}`;
      if (!out[key] || value > out[key].value) out[key] = { value, how };
    }
    return out;
  }

  // Brute force strength changes the pay: column 6 is strength 6, column 7 is strength 7.
  function readCracking(csv) {
    const out = {};
    for (const r of readCsv(csv).slice(1)) if (dollars(r[6]) !== null) out[`${r[0]}|${r[1]}`.toLowerCase()] = [dollars(r[6]), dollars(r[7])];
    return out;
  }

  const money = n => `${n < 0 ? '-' : ''}$${Math.abs(n) >= 1000 ? `${(Math.abs(n) / 1000).toFixed(1)}k` : Math.abs(n)}`;

  // Arson. Place -> [seconds until the firefighters come, how urgent 1-6]. One-time job -> [skill, what works].
  const PLACES = { "bazaar": [60, 4], "beach hut": [120, 1], "firework store": [60, 0], "fishing hut": [480, 1], "forgery workshop": [480, 1], "hunting lodge": [480, 1], "lifeguard hut": [120, 2], "mobile home": [120, 2], "restroom": [120, 6], "self storage container": [240, 1], "shack": [240, 1], "tool shed": [120, 1], "yurt": [120, 1], "adult store": [60, 5], "apartment": [30, 5], "arcade": [60, 4], "barbershop": [60, 6], "bookies": [30, 5], "bordello": [120, 2], "bungalow": [120, 2], "cafe": [120, 2], "candle shop": [60, 3], "chiropractors office": [60, 6], "cleaning agency": [120, 2], "clock tower": [30, 5], "clothing store": [30, 5], "community center": [30, 5], "cottage": [240, 1], "cyber cafe": [30, 6], "dental surgery": [60, 0], "detective agency": [60, 5], "diner": [240, 1], "drugs lab": [120, 2], "flower shop": [60, 5], "funeral parlor": [120, 2], "game shop": [60, 6], "gas station": [60, 3], "hair salon": [60, 6], "hardware store": [120, 2], "homeless camp": [60, 4], "jewelry store": [60, 5], "lingerie store": [60, 5], "liquor store": [60, 4], "loanshark office": [60, 5], "mechanic shop": [120, 2], "music store": [60, 5], "pharmacy": [60, 5], "police safehouse": [60, 5], "printing store": [60, 3], "suburban home": [120, 2], "tattoo parlor": [60, 4], "toy shop": [60, 4], "travel agent": [30, 5], "art gallery": [60, 4], "bank": [30, 6], "barn": [0, 0], "bowling alley": [30, 5], "car showroom": [60, 4], "car wash": [120, 4], "cinema": [30, 5], "distillery": [240, 1], "farmhouse": [480, 1], "fire station": [60, 6], "furniture store": [120, 1], "grocery store": [60, 5], "gym": [30, 6], "laboratory": [480, 1], "lakehouse": [240, 1], "law firm": [60, 5], "library": [120, 1], "medical center": [60, 5], "motorcycle club": [240, 1], "newspaper office": [30, 5], "nightclub": [30, 5], "office block": [30, 5], "penthouse": [30, 5], "pest control hub": [60, 4], "police station": [30, 5], "private security": [60, 6], "pub": [60, 4], "recording studio": [240, 1], "restaurant": [30, 5], "strip club": [30, 5], "subway": [60, 5], "townhouse": [60, 5], "ad agency": [30, 5], "arms warehouse": [240, 1], "bus terminal": [30, 6], "chemical plant": [480, 1], "church": [120, 2], "college": [60, 5], "fertilizer plant": [480, 1], "hotel": [60, 4], "luxury villa": [240, 1], "manor house": [240, 1], "paper mill": [240, 1], "post office": [60, 4], "raceway": [60, 3], "ranch": [480, 1], "recycling facility": [240, 1], "slaughterhouse": [240, 1], "supermarket": [60, 4], "theater": [60, 3], "warehouse": [240, 1], "aircraft hangar": [480, 1], "casino": [30, 5], "castle": [480, 1], "cruise line": [30, 5], "data center": [480, 1], "electrical substation": [240, 4], "factory": [240, 1], "foundry": [240, 1], "hospital": [30, 5], "palace": [480, 1], "shopping mall": [30, 5], "sports arena": [30, 5], "tv studio": [60, 5], "waste facility": [480, 1] };
  const JOBS = {
    "cut to the chase": [1, "Easy: a few Gasoline."],
    "hell fire": [5, "3 or 4 Gasoline."],
    "improving the odds": [48, "Start with Diesel and Magnesium, stoke with Diesel."],
    "cooking time": [50, "Start with Diesel and Magnesium, stoke with Diesel."],
    "a bitter taste": [5, "Plenty of Gasoline."],
    "the bolted horse": [10, "A lot of Oxygen, to start and to stoke."],
    "blown to high heaven": [15, "Hard: start with Oxygen and dampen right away."],
    "sky high prices": [20, "Gasoline and Saltpetre, more Saltpetre to stoke. Needs a Glitter Bomb."],
    "shit happens": [25, "Can hardly go wrong."],
    "roast beef": [30, "4 Diesel, then dampen near the end."],
    "plane and simple": [40, "Start with Diesel and Methane, then some Oxygen."],
    "hot under the collar": [50, "Burns slowly, but you have time."],
    "finish line": [60, "A little Kerosene and 1 Saltpetre, stoke with Methane."],
    "bummed out": [70, "3 Kerosene, stoke with Methane near the end."],
    "bugging me": [80, "A lot of Oxygen: 2 or 3 to start, more near the end."],
  };
  const ASKS = {
    'insurance claim': 'keep suspicion low: Kerosene, Oxygen or Saltpetre', 'accidental cause': 'keep suspicion low: Kerosene, Oxygen or Saltpetre', 'total destruction': 'burn it to 100%',
    'minimum damage': 'burn at least the amount shown', 'maximum damage': "don't burn more than the amount shown", 'damage range': 'end between the two amounts', 'plant evidence': 'place the item first',
    'specific accelerant': 'use only the accelerant shown', 'highly suspicious': 'make it suspicious: Gasoline or Magnesium', 'high visibility': 'make it easy to see: Magnesium or Diesel',
  };
  const MATERIALS = [['Kerosene', 'Best starter, low suspicion'], ['Gasoline', 'Cheap, spreads well, risky to stoke, suspicious'], ['Diesel', 'Safe starter, easy to see'], ['Saltpetre', 'Strong in one area, low suspicion'],
    ['Magnesium', 'Strong, slows the firefighters, suspicious'], ['Thermite', 'For total destruction, risky to stoke'], ['Oxygen', 'Best for stoking big places, lowest suspicion'], ['Methane', 'Spreads the fire, takes suspicion away']];
  // place and job: the names in a row; asks: the labels of its icons.
  function arsonTip(place, job, asks) {
    const at = PLACES[place.toLowerCase()], once = JOBS[job.toLowerCase()];
    return [
      once && `${once[1]}${once[0] > 1 ? ` Skill ${once[0]} or more.` : ''}`,
      ...asks.map(a => ASKS[a.toLowerCase().replace(/ (required|requested)$/, '')]).filter(Boolean).map(t => `${t[0].toUpperCase()}${t.slice(1)}.`),
      at && `Firefighters after ${at[0] % 60 ? `${at[0]} seconds` : `${at[0] / 60} minute${at[0] === 60 ? '' : 's'}`}${at[1] >= 5 ? ', so be quick' : ''}.`,
    ].filter(Boolean).join(' ');
  }

  if (typeof document === 'undefined') {
    module.exports = { readTarget, rateTarget, letterOf, wordsByLength, suggest, matchRows, readProfits, readCracking, money, arsonTip };
    return;
  }

  /* ---- Torn's own answers: which guesses were wrong ---- */

  const WRONG = 'wmcr:wrong';
  let targets = [];
  let wrong = {};
  try { wrong = JSON.parse(localStorage.getItem(WRONG)) || {}; } catch { /* start fresh */ }

  function readAnswer(url, body, d) {
    const list = d && d.DB && d.DB.crimesByType && d.DB.crimesByType.targets;
    if (!Array.isArray(list) || !list.some(t => Array.isArray(t.password))) return;
    targets = list.filter(t => Array.isArray(t.password)).map(t => ({ id: String(t.ID), known: t.password.map(p => letterOf(p && p.char)) }));

    const q = new URL(url, location.origin).searchParams;
    if (body instanceof FormData || body instanceof URLSearchParams) for (const [k, v] of body) q.set(k, v);
    const guess = letterOf(q.get('value2'));
    const target = targets.find(t => t.id === q.get('value1'));
    if (q.get('step') === 'prepare' && guess && target && q.get('value3') && target.known[q.get('value3')] !== guess) {
      wrong[target.id] = [...new Set([...(wrong[target.id] || []), `${Number(q.get('value3'))}:${guess}`])];
    }
    wrong = Object.fromEntries(targets.filter(t => wrong[t.id]).map(t => [t.id, wrong[t.id]]));
    localStorage.setItem(WRONG, JSON.stringify(wrong));
    later();
  }

  // Look at a copy of each answer. The page gets its own untouched, and an error here never reaches it.
  const pageFetch = window.fetch;
  window.fetch = function (input, init) {
    const answer = pageFetch.apply(window, arguments);
    const url = String((input && input.url) || input);
    if (url.includes('sid=crimesData')) {
      answer.then(r => r.clone().json()).then(d => readAnswer(url, init && init.body, d)).catch(err => console.warn('Wingman Crimes:', err));
    }
    return answer;
  };

  /* ---- downloads ---- */

  const WORDS = 'https://raw.githubusercontent.com/ignis-sec/Pwdb-Public/master/wordlists/ignis-';
  const SHEET = 'https://docs.google.com/spreadsheets/d/13wUFhhssuPdAONI_OmRJi6l_Bs7KRZXDgVFCn7uJJNQ/gviz/tq?tqx=out:csv&gid=';
  const DAY = 86400e3;

  // Kept on the phone for `days`. An old copy is better than none when the download fails.
  async function download(url, days, looksRight) {
    const box = await caches.open('wingman-crimes').catch(() => null);
    const old = box && await box.match(url);
    if (old && Date.now() - Number(old.headers.get('x-saved')) < days * DAY) return old.text();
    try {
      if (typeof window.PDA_httpGet !== 'function') throw new Error('This script needs Torn PDA');
      const text = (await Promise.race([
        window.PDA_httpGet(url),
        new Promise((_, rej) => setTimeout(() => rej(new Error('No answer in 60 seconds')), 60000)),
      ])).responseText;
      if (!looksRight(text)) throw new Error('Unexpected answer');
      if (box) await box.put(url, new Response(text, { headers: { 'x-saved': String(Date.now()) } })).catch(() => {});
      return text;
    } catch (err) {
      if (old) return old.text();
      throw err;
    }
  }

  let words = null;
  let wordState = '';
  async function loadWords() {
    if (wordState) return;
    wordState = 'Loading the word list…';
    // The short list is ready quickly. The long one (9 MB) replaces it and is then kept for a month.
    for (const size of ['100K', '1M']) {
      try {
        words = wordsByLength(await download(`${WORDS}${size}.txt`, 30, t => t.startsWith('123456')));
        advice.clear();
        wordState = size === '1M' ? 'ok' : 'Loading the long word list…';
      } catch (err) {
        console.warn('Wingman Crimes:', err);
        wordState = words ? 'Using the short word list: the long one did not load.' : `Word list did not load (${err.message}). Reload the page to try again.`;
      }
      later();
    }
  }

  let profits = {};
  let cracking = {};
  let profitState = '';
  async function loadProfits() {
    try {
      const [a, b] = await Promise.all(['560321570', '1626436424'].map(gid => download(SHEET + gid, 1, t => t.startsWith('"'))));
      profits = readProfits(a);
      cracking = readCracking(b);
    } catch (err) { profitState = `Profit figures did not load (${err.message}).`; }
    later();
  }

  /* ---- page ---- */

  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const cls = name => `[class*="${name}___"]`;
  const text = e => (e ? e.textContent.trim() : '');

  // Marks are attributes drawn by CSS, so the page's own elements and text stay as they are.
  function mark(e, name, value) {
    if (!e) return;
    if (value == null) e.removeAttribute(name);
    else if (e.getAttribute(name) !== value) e.setAttribute(name, value);
  }

  const advice = new Map();
  function adviceFor(known, bad) {
    const key = `${known.map(k => k || '*').join('')}|${bad}`;
    if (!advice.has(key)) {
      if (advice.size > 200) advice.clear();
      advice.set(key, suggest(words, known, bad));
    }
    return advice.get(key);
  }

  function showCracking(list) {
    loadWords();
    const rows = [...list.querySelectorAll('.crime-option')].map(row => {
      const slots = [...row.querySelectorAll('[class*="charSlot___"]')];
      return { row, slots, known: slots.map(s => letterOf(text(s))) };
    }).filter(r => r.slots.length);
    const ids = matchRows(rows.map(r => r.known), targets);
    const strength = parseFloat(text(document.querySelector(`${cls('strength')} ${cls('value')}`)));
    const lines = [];
    rows.forEach(({ row, slots, known }, n) => {
      const type = row.querySelector(cls('type'));
      const service = row.querySelector(cls('service'));
      const pay = cracking[`${text(type)}|${text(service)}`.toLowerCase()];
      const who = `${text(service) || `Row ${n + 1}`}${pay ? ` · ${money(pay[strength >= 7 ? 1 : 0])}` : ''}`;
      const tip = words && adviceFor(known, wrong[ids[n]] || []);
      slots.forEach((s, i) => {
        const g = tip && tip.slots[i];
        if (g && getComputedStyle(s).position === 'static') s.style.position = 'relative';
        mark(s, 'data-wmcr-letter', g ? g.letter.toUpperCase() : null);
        mark(s, 'data-wmcr-next', g && g.slot === tip.next.slot ? '' : null);
      });
      if (!tip) { if (words && known.includes(null)) lines.push([who, 'No word of this length in the list.']); return; }
      const sure = Math.round(tip.next.chance * 100);
      lines.push([who, `Try ${tip.next.letter.toUpperCase()} in slot ${tip.next.slot + 1} (${sure}% of ${tip.count.toLocaleString('en-US')} ${tip.exact ? 'matching' : 'similar'} words). ${tip.count <= 5 ? tip.words.join(', ').toUpperCase() : ''}`]);
    });
    return { note: wordState === 'ok' ? 'The gold slot is the best one to try next.' : wordState, lines };
  }

  function showPickpocketing(list) {
    const skill = parseFloat(text(document.querySelector(`#crime-stats-panel [class*="value___"][class*="copyTrigger___"]`)));
    for (const row of list.querySelectorAll('.crime-option')) {
      const title = row.querySelector(`${cls('titleAndProps')} > *`);
      const name = readTarget(text(title));
      const rate = name && rateTarget(name, skill, `${text(row.querySelector(`${cls('titleAndProps')} > :nth-child(2)`))} ${text(row.querySelector(cls('activity')))}`);
      const pay = name && profits[`pickpocketing|${name}`];
      mark(row, 'data-wmcr-level', rate ? rate.level : null);
      mark(title, 'data-wmcr-note', [rate && rate.text, pay && money(pay.value)].filter(Boolean).join(' · ') || null);
    }
    return { note: skill >= 1 ? `Matched to your skill, ${Math.floor(skill)}. "Best" is the hardest group you can fairly try.` : 'Your skill was not found on this page, so targets are not rated.', lines: [] };
  }

  // Other crimes: any text in a row that is a name in the sheet gets its figure.
  function showProfits(list, crime) {
    let found = 0;
    for (const old of list.querySelectorAll('[data-wmcr-note]')) if (!profits[`${crime}|${ownText(old)}`]) mark(old, 'data-wmcr-note', null);
    for (const e of list.querySelectorAll('.crime-option *')) {
      const pay = e.childNodes.length && profits[`${crime}|${ownText(e)}`];
      if (!pay) continue;
      found++;
      mark(e, 'data-wmcr-note', `${pay.how} ${money(pay.value)}`.trim());
    }
    return found ? { note: '', lines: [] } : null;
  }
  function showArson(list) {
    const pay = showProfits(list, 'arson');
    const lines = [...list.querySelectorAll('[class*="scenario___"]')].flatMap(s => {
      const place = text(s.previousElementSibling), job = text(s), row = s.closest('.crime-option') || s.parentElement.parentElement;
      const tip = arsonTip(place, job, [...row.querySelectorAll('[role="img"][aria-label]')].map(i => i.getAttribute('aria-label')));
      return tip ? [[`${place}: ${job}`, tip]] : [];
    });
    return lines.length || pay ? { note: '', lines: [...lines, ...MATERIALS] } : null;
  }
  const ownText = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim().toLowerCase();

  // Every panel folds: tap its title and only that line stays. The choice is kept. Same code in each script, since each one installs alone.
  function foldable(box, name, key) {
    if (!document.getElementById('wm-fold-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'wm-fold-css', textContent: `
.wm-fold{flex:1!important;width:100%;min-width:max-content;min-height:44px!important;margin:0!important;padding:0!important;font:bold 16px/1.3 Arial,sans-serif!important;justify-content:flex-start!important;text-align:left!important;color:#ffb627!important;background:none!important;border:0!important;box-shadow:none!important;cursor:pointer}
.wm-fold::before{content:'\\25BE';display:inline-block;width:20px}
.wm-shut .wm-fold::before{content:'\\25B8'}
.wm-shut{padding-top:0!important;padding-bottom:0!important}
.wm-shut>:not(.wm-fold,:has(>.wm-fold)),.wm-shut>*>.wm-fold~*{display:none!important}` }));
    const title = Object.assign(document.createElement('button'), { type: 'button', className: 'wm-fold', textContent: name });
    const show = shut => { box.classList.toggle('wm-shut', shut); title.setAttribute('aria-expanded', String(!shut)); };
    title.onclick = () => {
      const shut = !box.classList.contains('wm-shut');
      try { localStorage.setItem(`wmfold:${key}`, shut ? '1' : ''); } catch { /* private mode: folds for now only */ }
      show(shut);
    };
    let shut = false;
    try { shut = localStorage.getItem(`wmfold:${key}`) === '1'; } catch { /* starts open */ }
    show(shut);
    return title;
  }
  const panel = el('section', { id: 'wmcr' });
  panel.setAttribute('aria-label', 'Wingman Crimes');
  let drawn = '', title;

  function draw() {
    const page = document.querySelector('[class*="currentCrime___"]');
    const list = page && page.querySelector('[class*="virtualList___"]');
    if (!list) { panel.remove(); return; }
    const crime = slug(location.hash);
    const got = crime === 'cracking' ? showCracking(list) : crime === 'pickpocketing' ? showPickpocketing(list) : crime === 'arson' ? showArson(list) : showProfits(list, crime);
    if (!got) { panel.remove(); return; }
    if (panel.nextSibling !== page) page.before(panel);
    const money = profitState || '$ is the average profit per nerve, from Emforus\' sheet.';
    const now = JSON.stringify([got, money]);
    if (now === drawn) return;
    drawn = now;
    panel.replaceChildren(title ||= foldable(panel, 'Wingman Crimes', 'crimes'), ...[got.note, money].filter(Boolean).map(t => el('p', { textContent: t })),
      ...(got.lines.length ? [el('ul', {}, ...got.lines.map(([who, what]) => el('li', {}, el('b', { textContent: who }), ` ${what}`)))] : []));
  }

  let timer = 0;
  function later() {
    if (timer || !document.body) return;
    timer = setTimeout(() => { timer = 0; try { draw(); } catch (err) { console.warn('Wingman Crimes:', err); } }, 150);
  }

  function start() {
    document.head.append(el('style', { textContent: `
#wmcr{margin:8px 0;padding:10px 12px;font:14px/1.4 Arial,sans-serif;color:#ede7d3;background:#17160f;border-left:4px solid #ffb627;border-radius:4px}
#wmcr p{margin:4px 0 0;color:#b5ae98}
#wmcr ul{margin:8px 0 0;padding:0;list-style:none;max-height:180px;overflow:auto}
#wmcr li{padding:6px 0;border-top:1px solid #2d2b22}
[data-wmcr-note]::after{content:" " attr(data-wmcr-note);margin-left:4px;padding:1px 4px;font:bold 11px/1.3 Arial,sans-serif;color:#ffb627;background:#17160f;border-radius:3px;white-space:nowrap}
[data-wmcr-level=best]{box-shadow:inset 5px 0 #40ab24}
[data-wmcr-level=easy]{box-shadow:inset 5px 0 #a4d497}
[data-wmcr-level=hard]{box-shadow:inset 5px 0 #e0563f;opacity:.55}
[data-wmcr-letter]::after{content:attr(data-wmcr-letter);position:absolute;right:1px;bottom:0;padding:0 2px;font:bold 11px/1.2 Arial,sans-serif;color:#ede7d3;background:#17160f;border-radius:2px;pointer-events:none}
[data-wmcr-next]{outline:2px solid #ffb627;outline-offset:-2px}
[data-wmcr-next]::after{color:#17160f;background:#ffb627}` }));
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
    loadProfits();
    later();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
