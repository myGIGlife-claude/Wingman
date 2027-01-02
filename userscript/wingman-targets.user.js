// ==UserScript==
// @name         Wingman Targets
// @namespace    ocrp.torn
// @version      1.4.0
// @description  Torn PDA: fair fight numbers next to player names, a bounty finder with a watch list for people leaving hospital, and hospital countdowns, sorting and filters on the war page. Never attacks for you.
// @match        https://www.torn.com/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com (bounties, player status, faction members) with your Torn PDA key.
 * Fair fight numbers and stat estimates come from ffscouter.com. It gets the key you choose in Settings and the IDs of the players shown, nothing else.
 * It only reads the page you are viewing. It never clicks or attacks. The Attack buttons are plain links.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-targets.test.mjs) ---- */

  const LEVELS = [[1, 'Very easy', 'easy'], [2, 'Easy', 'easy'], [3, 'Fair', 'fair'], [4, 'Hard', 'hard'], [Infinity, 'Too hard', 'no']];
  const levelOf = ff => { const [, text, mark] = LEVELS.find(l => ff <= l[0]); return { text, mark }; };

  // FF Scouter's reply, as { id: { ff, bs, at } }. Players it knows nothing about get ff null.
  function readStats(rows, ids) {
    const out = Object.fromEntries(ids.map(id => [id, { ff: null, bs: '', at: 0 }]));
    for (const r of rows) {
      if (out[r.player_id] && Number(r.fair_fight) > 0) out[r.player_id] = { ff: Number(r.fair_fight), bs: String(r.bs_estimate_human || ''), at: Number(r.last_updated) || 0 };
    }
    return out;
  }

  function ageText(seconds) {
    const days = Math.floor(seconds / 86400);
    if (days < 14) return '';
    return days < 60 ? `${days} days old` : days < 730 ? `${Math.round(days / 30.4)} months old` : `${Math.round(days / 365)} years old`;
  }

  function clock(seconds) {
    const s = Math.max(0, Math.floor(seconds)), two = n => String(n).padStart(2, '0');
    return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
  }

  // "1.5m" -> 1500000
  function readMoney(text) {
    const m = String(text).replace(/[$,\s]/g, '').match(/^(\d+(?:\.\d+)?)([kmb]?)$/i);
    return m ? Math.round(m[1] * { '': 1, k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()]) : null;
  }
  const money = n => `$${n >= 1e9 ? `${+(n / 1e9).toFixed(2)}b` : n >= 1e6 ? `${+(n / 1e6).toFixed(2)}m` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : n}`;

  // Name, short name, and how Torn names a hospital there.
  const PLACES = [
    ['Mexico', 'MEX', 'mexican'], ['Cayman Islands', 'CAY', 'cayman'], ['Canada', 'CAN', 'canadian'], ['Hawaii', 'HAW', 'hawaiian'], ['United Kingdom', 'UK', 'british'],
    ['Argentina', 'ARG', 'argentin'], ['Switzerland', 'SWI', 'swiss'], ['Japan', 'JPN', 'japanese'], ['China', 'CHN', 'chinese'], ['UAE', 'UAE', 'emirati'], ['South Africa', 'SAF', 'south african'],
  ];
  const placeIn = text => PLACES.find(p => text.toLowerCase().includes(p[0].toLowerCase())) || (/united arab emirates/i.test(text) ? PLACES[9] : null);

  // Where a player can be attacked: a country, "Torn", or null while flying or unknown.
  function placeOf(status) {
    const text = status.description || '';
    if (status.state === 'Traveling') return null;
    if (status.state === 'Abroad') return (placeIn(text) || [null])[0];
    if (status.state !== 'Hospital') return 'Torn';
    const m = text.match(/^in an? (.+?) hospital/i);
    if (!m) return /^in hospital/i.test(text) ? 'Torn' : null;
    return (PLACES.find(p => m[1].toLowerCase().includes(p[2])) || [null])[0];
  }

  function travelText(status) {
    const text = status.description || '';
    const short = (placeIn(text) || [null, '?'])[1];
    if (status.state === 'Abroad') return `In ${short}`;
    return /returning|\bto torn\b/i.test(text) ? `← ${short}` : `→ ${short}`;
  }

  // What the war page shows, and its place in the "Ready first" order.
  function memberState(status, now) {
    const left = (status.until || 0) - now;
    if (status.state === 'Okay') return { kind: 'okay', until: 0, text: '', order: 0 };
    if (status.state === 'Hospital' || status.state === 'Jail') {
      return left > 0 ? { kind: status.state.toLowerCase(), until: status.until, text: '', order: left } : { kind: 'okay', until: 0, text: 'Out', order: 0 };
    }
    if (status.state === 'Abroad' || status.state === 'Traveling') return { kind: 'travel', until: 0, text: travelText(status), order: 1e8 };
    return { kind: 'gone', until: 0, text: '', order: 1e9 };
  }

  // One entry per player: their highest bounty, and how many there are at that price.
  function groupBounties(list) {
    const by = new Map();
    for (const b of list) {
      const old = by.get(b.target_id);
      if (!old || b.reward > old.reward) by.set(b.target_id, { id: b.target_id, name: b.target_name, level: b.target_level, reward: b.reward, count: b.quantity || 1 });
      else if (b.reward === old.reward) old.count += b.quantity || 1;
    }
    return [...by.values()].sort((a, b) => b.reward - a.reward);
  }

  // Players without a fair fight number stay in the list; it says so next to them.
  const affordable = (list, stats, cfg, me) => list.filter(b => b.id !== me && b.reward >= cfg.minReward && !(stats[b.id] && stats[b.id].ff > cfg.maxFF));

  // Can this bounty be claimed now or soon? Returns null to leave it out.
  function judge(bounty, reply, cfg, myPlace, now) {
    const p = reply.profile;
    if (!p || !p.status) return null;
    if (p.age != null && p.age < 14) return null; // Torn protects new players
    let b = bounty;
    if (Array.isArray(reply.bounties)) { // the board is a few minutes behind the player's own list
      const own = groupBounties(reply.bounties.filter(x => x.target_id === bounty.id))[0];
      if (!own || own.reward < cfg.minReward) return null;
      b = { ...bounty, reward: own.reward, count: own.count };
    }
    const place = placeOf(p.status);
    let state = memberState(p.status, now);
    if (state.kind === 'travel' && place && place === myPlace) state = { ...state, kind: 'okay' }; // abroad, in the same country as you
    if (state.kind !== 'okay' && !(state.kind === 'hospital' && state.until - now <= cfg.hospital * 60) && !(state.kind === 'travel' && !cfg.here)) return null;
    if (cfg.here && myPlace && place && place !== myPlace) return null;
    return { ...b, state, place };
  }

  if (typeof document === 'undefined') {
    module.exports = { levelOf, readStats, ageText, clock, readMoney, money, placeOf, travelText, memberState, groupBounties, affordable, judge };
    return;
  }
  if (window.wingmanTargets) return;
  window.wingmanTargets = true;

  /* ---- data ---- */

  const now = () => Math.floor(Date.now() / 1000);
  const load = (name, empty) => { try { return JSON.parse(localStorage.getItem(`wmtg:${name}`)) ?? empty; } catch { return empty; } };
  const save = (name, value) => { try { localStorage.setItem(`wmtg:${name}`, JSON.stringify(value)); } catch (err) { console.warn('Wingman Targets:', err); } };

  // ffKey: '' = not set up, 'pda' = the Torn PDA key, anything else is a key typed in Settings.
  const cfg = { ffKey: '', show: 'ff', minReward: 500000, maxFF: 3, hospital: 5, here: true, warSort: 'torn', warMaxFF: 0, warAway: false, ...load('cfg', {}) };
  const set = change => { Object.assign(cfg, change); save('cfg', cfg); };
  if (window.WingmanFF && !cfg.ffKey && !cfg.ffOff) cfg.ffKey = 'pda'; // the Wingman app has an FF Scouter key saved and fills it in

  async function getJSON(url) {
    if (typeof window.PDA_httpGet !== 'function') throw new Error('This script needs Torn PDA');
    const r = await Promise.race([
      window.PDA_httpGet(url),
      new Promise((_, rej) => setTimeout(() => rej(new Error('No answer in 15 seconds')), 15000)),
    ]);
    try { return JSON.parse(r.responseText); } catch { throw new Error('Unexpected answer'); }
  }

  async function torn(path) {
    const d = await getJSON(`https://api.torn.com/v2/${path}${path.includes('?') ? '&' : '?'}key=${PDA_KEY}&comment=Wingman`);
    if (d.error) throw new Error(`Torn: ${d.error.error}`);
    return d;
  }

  const KEEP = 6 * 3600;
  const stats = Object.fromEntries(Object.entries(load('ff', {})).filter(([, s]) => s.got > now() - KEEP));
  let ffError = '';
  let ffPause = 0;
  let ffBusy = null;
  const wanted = new Set();

  // Collects the players on the page for a moment, then asks for all of them at once.
  function needStats(ids) {
    for (const id of ids) if (!stats[id]) wanted.add(id);
    if (!cfg.ffKey || !wanted.size || Date.now() < ffPause) return ffBusy || Promise.resolve();
    ffBusy ||= (async () => {
      await new Promise(r => setTimeout(r, 200));
      try {
        while (wanted.size) {
          const batch = [...wanted].slice(0, 200);
          const d = await getJSON(`https://ffscouter.com/api/v1/get-stats?key=${cfg.ffKey === 'pda' ? PDA_KEY : cfg.ffKey}&targets=${batch.join(',')}`);
          if (!Array.isArray(d)) throw new Error((d && d.error) || 'Unexpected answer');
          for (const [id, s] of Object.entries(readStats(d, batch))) stats[id] = { ...s, got: now() };
          batch.forEach(id => wanted.delete(id));
        }
        ffError = '';
        save('ff', Object.fromEntries(Object.entries(stats).sort((a, b) => b[1].got - a[1].got).slice(0, 2000)));
      } catch (err) {
        ffError = `FF Scouter: ${err.message}`;
        ffPause = Date.now() + 60000;
        wanted.clear();
      }
      ffBusy = null;
      later();
    })();
    return ffBusy;
  }

  /* ---- page helpers ---- */

  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null && k !== '')); return e; };
  const button = (text, onclick, props) => el('button', { type: 'button', textContent: text, onclick, ...props });
  const attackLink = id => el('a', { className: 'wmtg-go', href: `https://www.torn.com/page.php?sid=attack&user2ID=${id}`, textContent: 'Attack' });
  const profileLink = (id, name) => el('a', { href: `https://www.torn.com/profiles.php?XID=${id}`, textContent: name });

  // Marks are attributes drawn by CSS, so the page's own elements and text stay as they are.
  function mark(e, name, value) {
    if (value == null) e.removeAttribute(name);
    else if (e.getAttribute(name) !== String(value)) e.setAttribute(name, value);
  }
  const idIn = a => { const m = a && a.href.match(/profiles\.php\?XID=(\d+)/); return m ? Number(m[1]) : null; };

  // A countdown that the one-second timer keeps current.
  function countdown(until) {
    const e = el('span', { textContent: clock(until - now()) });
    e.dataset.wmtgUntil = until;
    return e;
  }

  function ffChip(id) {
    const s = stats[id];
    if (!s || !s.ff) return el('span', { className: 'wmtg-chip', textContent: cfg.ffKey ? 'FF ?' : 'FF off' });
    const e = el('span', { className: 'wmtg-chip', textContent: `FF ${s.ff.toFixed(2)}${s.bs ? ` · ${s.bs}` : ''}` });
    e.dataset.wmtgLevel = levelOf(s.ff).mark;
    return e;
  }

  /* ---- settings ---- */

  function field(label, input) { return el('label', {}, el('span', { textContent: label }), input); }
  function choice(value, options, onpick) {
    const s = el('select', { onchange: () => onpick(s.value) }, ...options.map(([v, t]) => el('option', { value: v, textContent: t })));
    s.value = value;
    return s;
  }

  function openSettings() {
    const typed = el('input', { type: 'password', autocomplete: 'off', placeholder: '16 letters and numbers', value: cfg.ffKey === 'pda' ? '' : cfg.ffKey });
    const message = el('p', { textContent: cfg.ffKey === 'pda' ? 'Using the key saved in the app.' : cfg.ffKey ? 'Using the key below.' : 'Not set up yet.' });
    message.setAttribute('role', 'status');
    const use = key => {
      set({ ffKey: key, ffOff: !key });
      ffError = ''; ffPause = 0;
      message.textContent = key ? 'Saved. Fair fight numbers appear in a moment.' : 'Turned off. No key is sent to FF Scouter.';
      later();
    };
    const box = el('dialog', { className: 'wmtg wmtg-dialog', onclose: () => box.remove() },
      el('h2', { textContent: 'Wingman Targets settings' }),
      el('p', { textContent: 'Fair fight numbers come from ffscouter.com. It needs a Torn key that you registered there. The key you choose is sent to that site.' }),
      message,
      button('Use the key saved in the app', () => use('pda')),
      field('Or paste the key you registered', typed),
      button('Save this key', () => { const k = typed.value.trim(); if (/^[A-Za-z0-9]{16}$/.test(k)) use(k); else message.textContent = 'A Torn key is exactly 16 letters and numbers.'; }),
      button('Turn off', () => { typed.value = ''; use(''); }, { className: 'wmtg-quiet' }),
      field('Next to names, show', choice(cfg.show, [['ff', 'Fair fight'], ['bs', 'Estimated stats']], v => { set({ show: v }); later(); })),
      button('Close', () => box.close(), { className: 'wmtg-quiet' }));
    document.body.append(box);
    box.showModal();
  }

  /* ---- names ---- */

  const page = location.pathname.slice(1).replace('.php', '');
  const sid = new URLSearchParams(location.search).get('sid') || '';
  const NAMES_ON = /^(factions|bounties|hospitalview|jailview|index|companies|joblist|forums)$/.test(page) || /^(UserList|attackLog|hof|list|competition|elimination)$/.test(sid);

  function markNames() {
    if (!NAMES_ON || !cfg.ffKey) {
      document.querySelectorAll('[data-wmtg-ff]').forEach(e => { mark(e, 'data-wmtg-ff', null); mark(e, 'data-wmtg-level', null); });
      return;
    }
    const found = [];
    for (const a of (document.querySelector('.content-wrapper') || document.body).querySelectorAll('a[href*="profiles.php?XID="]')) {
      if (a.closest('.wmtg')) continue;
      const spot = a.querySelector('.honor-text-wrap') || (a.textContent.trim() ? a : null);
      if (spot) found.push([idIn(a), spot]);
    }
    for (const [id, spot] of found) {
      const s = stats[id];
      const known = s && s.ff;
      if (known && spot.matches('.honor-text-wrap') && getComputedStyle(spot).position === 'static') spot.style.position = 'relative';
      mark(spot, 'data-wmtg-ff', known ? (cfg.show === 'bs' && s.bs) || s.ff.toFixed(2) : null);
      mark(spot, 'data-wmtg-level', known ? levelOf(s.ff).mark : null);
    }
    needStats(found.map(f => f[0]));
  }

  /* ---- profile and attack page ---- */

  const line = el('div', { className: 'wmtg wmtg-line' });
  let lineDrawn = '';
  function drawLine() {
    const q = new URLSearchParams(location.search);
    const id = Number(page === 'profiles' ? q.get('XID') : sid === 'attack' ? q.get('user2ID') : 0);
    // A list of people says why it has no numbers, instead of staying silent.
    const silent = !id && NAMES_ON && (!cfg.ffKey || ffError) && document.querySelector('.content-wrapper :is(.users-list, .user-info-list-wrap) a[href*="profiles.php?XID="]');
    const title = (id || silent) && document.querySelector('.content-wrapper h4, h4');
    if (!title) { line.remove(); return; }
    if (id) needStats([id]);
    const s = stats[id];
    const words = !cfg.ffKey ? 'Fair fight numbers are off.' : s && s.ff ? [levelOf(s.ff).text, s.at && ageText(now() - s.at)].filter(Boolean).join(' · ') : s ? 'FF Scouter has no numbers for this player.' : ffError || 'Loading fair fight…';
    const state = JSON.stringify([id, words, s, cfg.ffKey !== '']);
    // The attack page's title bar has one fixed line: below it, not in it.
    const after = title.closest('[class*="appHeaderWrapper___"]') || title.parentNode.querySelector('.links-top-wrap') || title;
    if (line.previousSibling !== after) after.after(line);
    if (state === lineDrawn) return;
    lineDrawn = state;
    line.replaceChildren(...(s && s.ff && cfg.ffKey ? [ffChip(id)] : []), el('span', { textContent: words }), button(cfg.ffKey ? 'Settings' : 'Set up', openSettings, { className: 'wmtg-quiet' }));
  }

  /* ---- bounties ---- */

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
  const board = el('section', { className: 'wmtg wmtg-board' });
  board.setAttribute('aria-label', 'Wingman bounties');
  const results = el('ul');
  const boardNote = el('p');
  boardNote.setAttribute('role', 'status');
  let boardBusy = false;
  let boardAt = 0;

  async function pool(items, size, work) {
    const queue = [...items];
    await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await work(queue.shift()); }));
  }

  // shortcut: checks the 20 highest rewards that fit, to stay well under Torn's 100 calls a minute. Raise it if good ones are missed.
  const CHECK = 20;
  async function findBounties() {
    if (boardBusy) return;
    boardBusy = true;
    if (!boardAt) boardNote.textContent = 'Looking for bounties…';
    try {
      const me = (await torn('user/basic')).profile;
      const all = [];
      for (let offset = 0; offset < 1000; offset += 100) { // highest reward first
        const part = (await torn(`torn/bounties?limit=100&offset=${offset}`)).bounties || [];
        all.push(...part);
        if (part.length < 100 || part[part.length - 1].reward < cfg.minReward) break;
      }
      const list = groupBounties(all).filter(b => b.reward >= cfg.minReward);
      await needStats(list.map(b => b.id));
      const fits = affordable(list, stats, cfg, me.id);
      const good = [];
      let failed = '';
      await pool(fits.slice(0, CHECK), 3, async b => {
        try {
          const hit = judge(b, await torn(`user/${b.id}?selections=profile,bounties`), cfg, placeOf(me.status), now());
          if (hit) good.push(hit);
        } catch (err) { failed = err.message; }
      });
      good.sort((a, b) => b.reward - a.reward);
      boardAt = Date.now();
      results.replaceChildren(...good.map(bountyRow));
      boardNote.textContent = [
        failed && `Some players could not be checked (${failed}).`,
        good.length ? `${good.length} you can try, from the ${Math.min(CHECK, fits.length)} highest that fit.` : `Nothing to attack right now. ${fits.length} bounties fit your reward and fair fight limits${fits.length > CHECK ? `; the ${CHECK} highest were checked` : ''}.`,
        !cfg.ffKey ? 'Fair fight is not set up, so targets may be too strong.' : ffError,
      ].filter(Boolean).join(' ');
    } catch (err) {
      boardNote.textContent = `Bounties did not load (${err.message}).`;
    }
    boardBusy = false;
  }

  function bountyRow(b) {
    const watched = watch.some(w => w.id === b.id);
    const state = b.state.kind === 'hospital' ? el('span', {}, 'Hospital ', countdown(b.state.until)) : el('span', { textContent: b.state.kind === 'travel' ? b.state.text : 'Ready' });
    const toggle = button(watched ? 'Watching' : 'Watch', () => {
      const on = watch.some(w => w.id === b.id);
      if (on) unwatch(b.id);
      else if (!addWatch(b)) { boardNote.textContent = `You can watch ${MAX_WATCH} players at a time.`; return; }
      toggle.textContent = on ? 'Watch' : 'Watching';
      toggle.setAttribute('aria-pressed', String(!on));
    }, { className: 'wmtg-quiet' });
    toggle.setAttribute('aria-pressed', String(watched));
    return el('li', {},
      el('div', {}, el('b', {}, profileLink(b.id, b.name)), ` Lv ${b.level}`),
      el('div', {}, el('b', { className: 'wmtg-pay', textContent: `${money(b.reward)}${b.count > 1 ? ` ×${b.count}` : ''}` }), ' ', ffChip(b.id), ' ', state, b.place && b.place !== 'Torn' ? ` in ${b.place}` : ''),
      el('div', { className: 'wmtg-acts' }, attackLink(b.id), toggle));
  }

  function numberField(label, value, read, onsave) {
    const input = el('input', { value, inputMode: 'text', onchange: () => {
      const n = read(input.value);
      input.setAttribute('aria-invalid', String(n == null));
      if (n == null) { boardNote.textContent = `"${input.value}" is not a number I can read.`; return; }
      onsave(n);
      findBounties();
    } });
    return field(label, input);
  }
  const plain = text => (/^\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : null);

  function drawBoard() {
    const spot = page === 'bounties' && document.querySelector('.content-wrapper');
    if (!spot) return;
    if (!board.firstChild) {
      const here = el('input', { type: 'checkbox', checked: cfg.here, onchange: () => { set({ here: here.checked }); findBounties(); } });
      board.append(
        el('header', {}, foldable(board, 'Wingman bounties', 'bounties'), button('Refresh', findBounties), button('Settings', openSettings, { className: 'wmtg-quiet' })),
        el('div', { className: 'wmtg-form' },
          numberField('Lowest reward', money(cfg.minReward).slice(1), readMoney, n => set({ minReward: n })),
          numberField('Highest fair fight', cfg.maxFF, plain, n => set({ maxFF: n })),
          numberField('Hospital, minutes left', cfg.hospital, plain, n => set({ hospital: n })),
          el('label', { className: 'wmtg-check' }, here, el('span', { textContent: 'Only where I am' }))),
        boardNote, results);
      findBounties();
    }
    if (!board.isConnected) spot.prepend(board);
  }

  /* ---- watch list: tells you on any page when someone is out of hospital ---- */

  const MAX_WATCH = 5;
  let watch = load('watch', []);
  const saveWatch = () => { save('watch', watch); drawWatch(); };
  const unwatch = id => { watch = load('watch', []).filter(w => w.id !== id); saveWatch(); };
  function addWatch(b) {
    watch = load('watch', []);
    if (watch.length >= MAX_WATCH) return false;
    watch.push({ id: b.id, name: b.name, reward: b.reward, until: b.state.until, ready: b.state.kind === 'okay', gone: false });
    saveWatch();
    return true;
  }

  // Tabs share one check every 20 seconds through storage.
  async function checkWatch() {
    watch = load('watch', []);
    if (!watch.length || document.hidden || Date.now() - load('watchAt', 0) < 20000) { drawWatch(); return; }
    save('watchAt', Date.now());
    const news = {};
    await pool(watch.filter(w => !w.gone), 3, async w => {
      try {
        const d = await torn(`user/${w.id}?selections=profile,bounties`);
        const state = memberState(d.profile.status, now());
        news[w.id] = { until: state.until, ready: state.kind === 'okay', text: state.kind === 'travel' ? state.text : '', gone: Array.isArray(d.bounties) && !d.bounties.some(b => b.target_id === w.id) };
      } catch (err) { console.warn('Wingman Targets:', err); }
    });
    watch = load('watch', []).map(w => ({ ...w, ...news[w.id] })); // read again: it may have changed during the check
    saveWatch();
  }

  const bar = el('aside', { className: 'wmtg wmtg-watch' });
  bar.setAttribute('aria-label', 'Watched bounties');
  bar.setAttribute('aria-live', 'polite');
  let barDrawn = '', barTitle;
  function drawWatch() {
    if (!watch.length) { bar.remove(); barDrawn = ''; return; }
    const spot = document.querySelector('.content-wrapper');
    if (!spot) return;
    if (!spot.contains(bar)) spot.prepend(bar);
    const state = JSON.stringify(watch);
    if (state === barDrawn) return;
    barDrawn = state;
    barTitle ||= foldable(bar, '', 'watch');
    const ready = watch.filter(w => w.ready && !w.gone).length;
    barTitle.textContent = `Watched bounties${ready ? `, ${ready} ready` : ''}`;
    bar.replaceChildren(barTitle, ...watch.map(w => {
      const close = button('×', () => unwatch(w.id), { className: 'wmtg-quiet' });
      close.setAttribute('aria-label', `Stop watching ${w.name}`);
      return el('div', { className: w.ready && !w.gone ? 'wmtg-ready' : '' },
        el('span', {}, profileLink(w.id, w.name), ` ${money(w.reward)} `, w.gone ? 'Bounty is gone' : w.ready ? 'Ready' : w.until ? countdown(w.until) : w.text || 'Away'),
        w.ready && !w.gone ? attackLink(w.id) : '', close);
    }));
  }

  /* ---- war and faction member lists ---- */

  const members = {}; // player ID -> status from Torn
  let membersAt = 0;
  let warError = '';
  const warBar = el('div', { className: 'wmtg wmtg-war' });
  const warNote = el('p');
  warNote.setAttribute('role', 'status');

  function warLists() {
    if (page !== 'factions') return [];
    return [...document.querySelectorAll('.faction-war ul.members-list, ul.members-list')].map(list => {
      const a = list.querySelector('a[href*="factions.php"][href*="ID="]');
      return { list, faction: a && Number((a.href.match(/[?&]ID=(\d+)/) || [])[1]), rows: [...list.querySelectorAll('li.enemy, li.your')] };
    }).filter(l => l.rows.length);
  }

  async function loadMembers() {
    const ids = [...new Set(warLists().map(l => l.faction).filter(Boolean))];
    if (!ids.length || document.hidden || Date.now() - membersAt < 20000) return;
    membersAt = Date.now();
    try {
      for (const d of await Promise.all(ids.map(id => torn(`faction/${id}/members`)))) for (const m of d.members) members[m.id] = m.status;
      warError = '';
    } catch (err) { warError = `Hospital times did not load (${err.message}).`; }
    later();
  }

  function drawWar() {
    const lists = warLists();
    if (!lists.length) { warBar.remove(); return; }
    loadMembers();
    if (!warBar.firstChild) {
      const away = el('input', { type: 'checkbox', checked: cfg.warAway, onchange: () => { set({ warAway: away.checked }); later(); } });
      warBar.append(foldable(warBar, 'War list', 'war'),
        field('Order', choice(cfg.warSort, [['torn', 'Torn\'s own'], ['ready', 'Ready first'], ['ff', 'Easiest first']], v => { set({ warSort: v }); later(); })),
        field('Fair fight up to', choice(String(cfg.warMaxFF), [['0', 'Any'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], v => { set({ warMaxFF: Number(v) }); later(); })),
        el('label', { className: 'wmtg-check' }, away, el('span', { textContent: 'Hide travelers' })),
        button('Settings', openSettings, { className: 'wmtg-quiet' }), warNote);
    }
    const spot = lists[0].list.closest('.faction-war') || lists[0].list;
    if (warBar.nextSibling !== spot) spot.before(warBar);
    const t = now();
    let hidden = 0;
    for (const { list, rows } of lists) {
      mark(list, 'data-wmtg-sorted', cfg.warSort === 'torn' ? null : '');
      for (const row of rows) {
        const id = idIn(row.querySelector('a[href*="profiles.php?XID="]'));
        const state = members[id] && memberState(members[id], t);
        const cell = row.querySelector('div.status, .status');
        if (cell) {
          mark(cell, 'data-wmtg-out', state && state.until ? state.until : null);
          mark(cell, 'data-wmtg-state', state ? (state.until ? clock(state.until - t) : state.text || null) : null);
          mark(cell, 'data-wmtg-soon', state && state.until && state.until - t < 300 ? '' : null);
        }
        const ff = stats[id] && stats[id].ff;
        const hide = row.matches('.enemy') && ((cfg.warMaxFF && ff > cfg.warMaxFF) || (cfg.warAway && state && state.kind === 'travel'));
        if (hide) hidden++;
        mark(row, 'data-wmtg-hide', hide ? '' : null);
        const order = cfg.warSort === 'torn' ? '' : cfg.warSort === 'ff' ? String(Math.round((ff || 999) * 100)) : String(Math.round(state ? state.order : 1e9));
        if (row.style.order !== order) row.style.order = order;
      }
    }
    const note = [warError, cfg.ffKey ? ffError : 'Fair fight is off. Open Settings to set it up.', hidden && `${hidden} enemies hidden.`].filter(Boolean).join(' ');
    if (warNote.textContent !== note) warNote.textContent = note;
  }

  /* ---- start ---- */

  let timer = 0;
  function later() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      for (const step of [markNames, drawLine, drawBoard, drawWar]) try { step(); } catch (err) { console.warn('Wingman Targets:', err); }
    }, 150);
  }

  function tick() {
    if (document.hidden) return;
    const t = now();
    for (const e of document.querySelectorAll('[data-wmtg-until]')) {
      const text = clock(e.dataset.wmtgUntil - t);
      if (e.firstChild.data !== text) e.firstChild.data = text; // changing the text node does not count as a page change
    }
    for (const e of document.querySelectorAll('[data-wmtg-out]')) mark(e, 'data-wmtg-state', clock(e.dataset.wmtgOut - t));
    if (t % 5) return;
    checkWatch();
    if (page === 'factions') later();
    if (boardAt && board.isConnected && Date.now() - boardAt > 60000 && !board.contains(document.activeElement)) findBounties();
  }

  document.head.append(el('style', { textContent: `
@media (max-width:600px){.wmtg-board .wm-fold{flex:0 0 100%!important}}
.wmtg{font:14px/1.4 Arial,sans-serif;color:#ede7d3;background:#17160f;box-sizing:border-box;text-align:left}
.wmtg *{box-sizing:border-box}
.wmtg a{color:#ede7d3;text-decoration:underline}
.wmtg p{margin:6px 0;color:#b5ae98}
.wmtg p:empty{display:none}
.wmtg button,.wmtg .wmtg-go{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 14px;font:bold 14px Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;text-decoration:none;cursor:pointer}
.wmtg .wmtg-quiet{color:#ede7d3;background:#2d2b22}
.wmtg :focus-visible{outline:2px solid #fff;outline-offset:2px}
.wmtg input:not([type=checkbox]),.wmtg select{width:100%;min-height:40px;padding:0 8px;font:16px Arial,sans-serif;color:#ede7d3;background:#2d2b22;border:1px solid #6d6750;border-radius:4px}
.wmtg [aria-invalid=true]{border-color:#ff7a62}
.wmtg input[type=checkbox]{width:22px;height:22px;margin:0;accent-color:#ffb627}
.wmtg label>span{display:block;font-size:12px;color:#b5ae98}
.wmtg .wmtg-check{display:flex;align-items:center;gap:8px;min-height:40px}
.wmtg .wmtg-check>span{font-size:14px;color:#ede7d3}
.wmtg-chip{display:inline-block;padding:1px 6px;font-weight:bold;font-size:12px;color:#ede7d3;background:#2d2b22;border-radius:3px;white-space:nowrap}
.wmtg-line{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0;padding:6px 10px;border-left:4px solid #ffb627;border-radius:4px;clear:both}
.wmtg-line button{margin-left:auto}
/* Attack page: thin, so every weapon stays on the screen. */
[class*="appHeaderWrapper___"]+.wmtg-line{margin:0 0 6px;padding:2px 10px}
[class*="appHeaderWrapper___"]+.wmtg-line button{min-height:30px!important;padding-top:2px!important;padding-bottom:2px!important}
.wmtg-board{margin:0 0 10px;padding:10px 12px;border-left:4px solid #ffb627;border-radius:4px}
.wmtg-board header{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.wmtg-form{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0;align-items:end}
.wmtg-board ul{margin:0;padding:0;list-style:none}
.wmtg-board li{padding:10px 0;border-top:1px solid #2d2b22}
.wmtg-board li>div+div{margin-top:4px}
.wmtg-pay{color:#ffb627}
.wmtg .wmtg-acts{display:flex;gap:8px;margin-top:8px}
.wmtg-acts>*{flex:1}
.wmtg-war{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:8px 0;padding:8px 10px;border-left:4px solid #ffb627;border-radius:4px}
.wmtg-war>label:not(.wmtg-check){flex:1 1 120px}
.wmtg-war p{flex-basis:100%;margin:0}
.wmtg-war>.wm-fold{flex:0 0 100%!important}
.wmtg-watch{clear:both;margin:8px 0;border:1px solid #6d6750;border-left:4px solid #ffb627;border-radius:4px;overflow:hidden}
.wmtg-watch>div{display:flex;align-items:center;gap:8px;padding:4px 4px 4px 10px}
.wmtg-watch>.wm-fold{padding-left:10px!important}
.wmtg-watch>div{border-top:1px solid #2d2b22}
.wmtg-watch>div>span{flex:1;min-width:0}
.wmtg-watch .wmtg-ready{background:#1f3a17}
.wmtg-dialog{width:min(420px,calc(100vw - 24px));max-height:calc(100vh - 48px);overflow:auto;padding:16px;border:1px solid #6d6750;border-radius:8px}
.wmtg-dialog::backdrop{background:rgba(0,0,0,.6)}
.wmtg-dialog h2{margin:0;font:bold 17px Arial,sans-serif;color:#ffb627}
.wmtg-dialog>button,.wmtg-dialog>label{display:flex;width:100%;margin-top:10px}
.wmtg-dialog>label{flex-direction:column;gap:4px}
[data-wmtg-ff]::after{content:attr(data-wmtg-ff);margin-left:4px;padding:0 3px;font:bold 10px/13px Arial,sans-serif;color:#ede7d3;background:#2d2b22;border-radius:2px;white-space:nowrap}
.honor-text-wrap[data-wmtg-ff]::after{position:absolute;right:0;bottom:0;z-index:5;margin:0;pointer-events:none}
/* Narrow columns: a long name gets the dots, the number stays whole. */
.bounties-list :is(.target,.listed) a[data-wmtg-ff]{display:inline-block;box-sizing:border-box;position:relative;max-width:100%;padding-right:46px;overflow:hidden;text-overflow:ellipsis;vertical-align:top}
.bounties-list :is(.target,.listed) a[data-wmtg-ff]::after{position:absolute;right:0;top:50%;transform:translateY(-50%)}
[data-wmtg-level=easy]:not([data-wmtg-ff]),[data-wmtg-level=easy]::after{color:#10240a;background:#8fd07c}
[data-wmtg-level=fair]:not([data-wmtg-ff]),[data-wmtg-level=fair]::after{color:#2a1d00;background:#ffd166}
[data-wmtg-level=hard]:not([data-wmtg-ff]),[data-wmtg-level=hard]::after{color:#2b1000;background:#ff9f5a}
[data-wmtg-level=no]:not([data-wmtg-ff]),[data-wmtg-level=no]::after{color:#fff;background:#b3261e}
[data-wmtg-state]{font-size:0!important}
[data-wmtg-state]>*{display:none!important}
[data-wmtg-state]::after{content:attr(data-wmtg-state);font:bold 12px Arial,sans-serif;font-variant-numeric:tabular-nums}
[data-wmtg-soon]::after{color:#17160f;background:#ffb627;padding:1px 3px;border-radius:2px}
[data-wmtg-hide]{display:none!important}
[data-wmtg-sorted]{display:flex!important;flex-direction:column}` }));
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  setInterval(tick, 1000);
  drawWatch();
  later();
})();
