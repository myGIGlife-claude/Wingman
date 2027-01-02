// ==UserScript==
// @name         Wingman Health & Gym
// @namespace    ocrp.torn
// @version      1.5.0
// @description  Torn PDA: addiction, rehab cost, cooldowns and a hospital med plan on your items page, an education warning, and how much you can train each stat before you lose a specialist gym. Never uses items or trains for you.
// @match        https://www.torn.com/item.php*
// @match        https://www.torn.com/gym.php*
// @match        https://www.torn.com/rehab.php*
// @match        https://www.torn.com/education.php*
// @match        https://www.torn.com/hospitalview.php*
// @match        https://www.torn.com/index.php*
// @match        https://www.torn.com/page.php*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*
 * Reads api.torn.com (your status, cooldowns, drug counts, perks, stats) with your Torn PDA key. Your key goes nowhere else.
 * The overdose insurance plans come from ffscouter.com's public list; nothing about you is sent there.
 * It only reads the page you are viewing. It never clicks, trains or uses an item.
 * Addiction points are hidden in Torn. The point figures here are players' estimates, and the panel says so.
 */

(function () {
  'use strict';

  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA swaps this for your key. Keep it the only copy of that text in the file.

  /* ---- rules (tested in wingman-health.test.mjs) ---- */

  const STATS = ['strength', 'defense', 'speed', 'dexterity'];
  const SHORT = { strength: 'Str', defense: 'Def', speed: 'Spd', dexterity: 'Dex' };
  const PAIRS = { balboas: ['Balboas Gym', ['defense', 'dexterity']], frontline: ['Frontline Fitness', ['strength', 'speed']] };
  const SOLOS = { gym3000: ['Gym 3000', 'strength'], isoyamas: ['Mr. Isoyamas', 'defense'], rebound: ['Total Rebound', 'speed'], elites: ['Elites', 'dexterity'] };

  const short = n => { const a = Math.abs(n), [div, unit] = a >= 1e12 ? [1e12, 't'] : a >= 1e9 ? [1e9, 'b'] : a >= 1e6 ? [1e6, 'm'] : a >= 1e3 ? [1e3, 'k'] : [1, '']; return `${+(n / div).toFixed(unit ? 2 : 0)}${unit}`; };

  // For each stat: how far it is from opening the chosen gyms, and how much it can grow before one closes.
  // A pair gym needs its two stats 25% above the other two together, a solo gym its stat 25% above the next highest.
  function gymPlan(stats, pair, solo) {
    const out = Object.fromEntries(STATS.map(s => [s, { need: 0, needFor: '', room: Infinity, roomFor: '' }]));
    const need = (stat, amount, gym) => { if (amount > out[stat].need) Object.assign(out[stat], { need: amount, needFor: gym }); };
    const room = (stat, amount, gym) => { if (amount < out[stat].room) Object.assign(out[stat], { room: amount, roomFor: gym }); };
    if (PAIRS[pair]) {
      const [gym, mine] = PAIRS[pair];
      const sum = list => list.reduce((n, s) => n + stats[s], 0);
      const others = STATS.filter(s => !mine.includes(s));
      mine.forEach(s => need(s, sum(others) * 1.25 - sum(mine), gym));
      others.forEach(s => room(s, sum(mine) / 1.25 - sum(others), gym));
    }
    if (SOLOS[solo]) {
      const [gym, mine] = SOLOS[solo];
      const others = STATS.filter(s => s !== mine);
      need(mine, Math.max(...others.map(s => stats[s])) * 1.25 - stats[mine], gym);
      others.forEach(s => room(s, stats[mine] / 1.25 - stats[s], gym));
    }
    return out;
  }

  // One line per stat. Close means under 2% of the stat is left.
  function gymWords(p, stat) {
    if (p.room < 0) return { mark: 'no', text: `Don't train: already ${short(Math.ceil(-p.room))} too high for ${p.roomFor}` };
    const parts = [];
    if (p.need > 0) parts.push(`Train ${short(Math.ceil(p.need))} more for ${p.needFor}`);
    if (p.room < Infinity) parts.push(`${p.need > 0 ? 'stop' : 'Stop'} after ${short(Math.floor(p.room))} more to keep ${p.roomFor}`);
    if (!parts.length) return { mark: 'easy', text: 'Train freely' };
    return { mark: p.room < stat * 0.02 ? 'fair' : p.need > 0 ? 'need' : 'easy', text: parts.join(', ') };
  }

  // Players' estimates (from the MIT script Torn Addiction Watch): stat loss % = 12 * ln(points / 143).
  const pointsAt = pct => 143 * Math.exp(pct / 12);
  const lossAt = points => (points > 143 ? 12 * Math.log(points / 143) : 0);
  const REHAB_COST = 250000;
  const rehabPoints = done => REHAB_COST / Math.min(REHAB_COST, 2857 + 12.85 * done);
  const DECAY = 20; // points a day, at 03:30 Torn time

  function rehabPlan(pct, target, done) {
    let points = pointsAt(pct), count = 0;
    while (lossAt(points) > target && count < 500) points -= rehabPoints(done + count++);
    return { count, cost: count * REHAB_COST };
  }

  const nextDecay = now => { const at = Math.floor(now / 86400) * 86400 + 3.5 * 3600; return at > now ? at : at + 86400; };
  // When waiting alone gets you to the target, if you take nothing.
  function waitUntil(pct, target, now) {
    const days = Math.ceil((pointsAt(pct) - pointsAt(target)) / DECAY);
    return days > 0 ? nextDecay(now) + (days - 1) * 86400 : now;
  }

  const xanaxLeft = (pct, risk, cut) => Math.max(0, Math.floor((pointsAt(risk) - pointsAt(pct)) / (35 * (1 - cut / 100))));

  // Your own overdose rate. Every dose is a new roll in Torn, so this is the chance, never a forecast of the next one.
  function odds(taken, ods) {
    if (!(taken > 0)) return null;
    if (!ods) return { value: 'None so far', text: `No overdose in ${taken.toLocaleString('en-US')} drugs.` };
    const each = ods / taken;
    return { value: `About 1 in ${Math.round(1 / each).toLocaleString('en-US')}`, text: `From your record: ${ods} overdose${ods === 1 ? '' : 's'} in ${taken.toLocaleString('en-US')} drugs. Chance of one in your next 10: ${Math.round((1 - (1 - each) ** 10) * 100)}%.${ods < 5 ? ' Few overdoses yet, so this is rough.' : ''}` };
  }

  // Stat loss from the addiction icon. 0 when the icons were read and there is none, null when unknown.
  function lossFrom(icons) {
    if (!Array.isArray(icons)) return null;
    const icon = icons.find(i => /addict/i.test(i.title || ''));
    if (!icon) return 0;
    const m = String(icon.description || '').match(/(\d+(?:\.\d+)?)\s*%/);
    return m ? Number(m[1]) : null;
  }

  function perksFrom(perks) {
    const out = { cut: 0, effect: 0, room: 360 }; // % less addiction, % better medical items, longest medical cooldown in minutes
    for (const text of Object.values(perks || {}).flat().map(String)) {
      const n = Number((text.match(/\d+(?:\.\d+)?/) || [0])[0]);
      if (/addiction (gain reduction|mitigation)/i.test(text) && !/side effects/i.test(text)) out.cut = Math.min(50, out.cut + n);
      else if (/medical/i.test(text) && /effectiveness/i.test(text)) out.effect += n;
      else if (/medical cooldown/i.test(text)) out.room += /hour/i.test(text) ? n * 60 : n;
    }
    return out;
  }

  // Name, plural, minutes off hospital, minutes of cooldown (from Torn's own item list).
  const MEDS = [['blood bag', 'blood bags', 120, 30], ['Morphine', 'Morphine', 70, 20], ['First Aid Kit', 'First Aid Kits', 40, 15], ['Small First Aid Kit', 'Small First Aid Kits', 20, 10]];

  // The items that get you out with the least cooldown, then the fewest items. If nothing does, the most time off.
  // An item can be used while any cooldown room is left, so the last one may run over the limit.
  function medPlan(hospital, cooldown, perks, blood) {
    const room = perks.room - cooldown;
    let best = null;
    const better = (a, b) => !b || (a.out !== b.out ? a.out : !a.out && a.off !== b.off ? a.off > b.off : a.cool !== b.cool ? a.cool < b.cool : a.items < b.items);
    const counts = [0, 0, 0, 0];
    (function add(i, off, cool, largest, items) {
      if (items && cool - largest < room) {
        const plan = { out: off >= hospital, off, cool, items, counts: [...counts] };
        if (better(plan, best)) best = plan;
      }
      if (i === MEDS.length || off >= hospital) return;
      const each = MEDS[i][2] * (1 + perks.effect / 100), wait = MEDS[i][3];
      for (let n = i === 0 && !blood ? 0 : Math.ceil((hospital - off) / each); n >= 0; n--) {
        const big = n ? Math.max(largest, wait) : largest;
        if (n && cool + n * wait - big >= room) continue;
        counts[i] = n;
        if (n || i + 1 < MEDS.length) add(i + 1, off + n * each, cool + n * wait, big, items + n);
      }
      counts[i] = 0;
    })(0, 0, 0, 0, 0);
    return best;
  }
  const medWords = plan => plan.counts.map((n, i) => n && `${n} ${MEDS[i][n > 1 ? 1 : 0]}`).filter(Boolean).join(' + ');

  function span(seconds) {
    const m = Math.max(0, Math.ceil(seconds / 60)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
    return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
  }

  // FF Scouter's overdose insurance: the plans it sells for one item. Anything incomplete is left out, so a wrong name or code is never shown.
  const whole = n => Number.isInteger(n) && n > 0;
  const odPlans = (reply, item) => (Array.isArray(reply && reply.plans) ? reply.plans : []).filter(p => p && p.covered_item && p.covered_item.item_id === item && p.payment
    && [p.payment.recipient_player_id, p.payment.xanax_quantity, p.max_multiplier, p.standard_payout_xanax, p.overdose_payout_xanax].every(whole)
    && [p.name, p.duration_label, p.payment.recipient_name].every(t => typeof t === 'string' && t) && /^[\w:-]{3,60}$/.test(p.payment.message))
    .map(p => ({ name: p.name, lasts: p.duration_label, most: p.max_multiplier, pays: p.standard_payout_xanax, paysMore: p.overdose_payout_xanax, cost: p.payment.xanax_quantity, to: p.payment.recipient_name, toId: p.payment.recipient_player_id, message: p.payment.message }));

  if (typeof document === 'undefined') {
    module.exports = { short, gymPlan, gymWords, pointsAt, lossAt, rehabPlan, nextDecay, waitUntil, xanaxLeft, lossFrom, perksFrom, medPlan, medWords, span, odPlans, odds };
    return;
  }
  if (window.wingmanHealth) return;
  window.wingmanHealth = true;

  /* ---- data ---- */

  const now = () => Math.floor(Date.now() / 1000);
  const load = (name, empty) => { try { return JSON.parse(localStorage.getItem(`wmhg:${name}`)) ?? empty; } catch { return empty; } };
  const save = (name, value) => { try { localStorage.setItem(`wmhg:${name}`, JSON.stringify(value)); } catch (err) { console.warn('Wingman Health:', err); } };
  const cfg = { pair: '', solo: '', risk: 8, target: 4, blood: false, ...load('cfg', {}) };
  const set = change => { Object.assign(cfg, change); save('cfg', cfg); };

  async function torn(path) {
    if (typeof window.PDA_httpGet !== 'function') throw new Error('This script needs Torn PDA');
    const r = await Promise.race([
      window.PDA_httpGet(`https://api.torn.com/v2/${path}${path.includes('?') ? '&' : '?'}key=${PDA_KEY}&comment=Wingman`),
      new Promise((_, rej) => setTimeout(() => rej(new Error('No answer in 15 seconds')), 15000)),
    ]);
    let d;
    try { d = JSON.parse(r.responseText); } catch { throw new Error('Unexpected answer'); }
    if (d.error) throw new Error(`Torn: ${d.error.error}`);
    return d;
  }

  /* ---- page helpers ---- */

  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null && k !== '')); return e; };
  const button = (text, onclick, props) => el('button', { type: 'button', textContent: text, onclick, ...props });
  function mark(e, name, value) {
    if (value == null) e.removeAttribute(name);
    else if (e.getAttribute(name) !== String(value)) e.setAttribute(name, value);
  }
  function choice(label, value, options, onpick) {
    const s = el('select', { onchange: () => onpick(s.value) }, ...options.map(([v, t]) => el('option', { value: v, textContent: t })));
    s.value = value;
    return el('label', {}, el('span', { textContent: label }), s);
  }
  function panel(name) {
    const box = el('section', { className: 'wmhg' });
    box.setAttribute('aria-label', name);
    return box;
  }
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
  const row = (name, value, note, level) => {
    const e = el('li', {}, el('span', { textContent: name }), el('b', {}, value), note ? el('small', { textContent: note }) : '');
    if (level) e.dataset.level = level;
    return e;
  };

  const page = location.pathname.slice(1).replace('.php', '');
  const query = new URLSearchParams(location.search);
  const place = page === 'gym' || query.get('sid') === 'gym' ? 'gym'
    : page === 'education' || query.get('sid') === 'education' ? 'education'
      : page === 'item' || page === 'rehab' || page === 'hospitalview' || query.get('page') === 'rehab' ? 'health' : '';
  if (!place) return;

  /* ---- gym ---- */

  const gymBox = panel('Wingman gym ratios');
  const gymList = el('ul');
  const gymNote = el('p');
  gymNote.setAttribute('role', 'status');
  let apiStats = null;
  let gymDrawn = '';

  function pageStats() {
    const out = {};
    for (const h of document.querySelectorAll('h3')) {
      const stat = h.textContent.trim().toLowerCase();
      const value = STATS.includes(stat) && [...h.parentNode.querySelectorAll('span')].map(s => s.textContent.trim()).find(t => /^\d[\d,]*(\.\d+)?$/.test(t));
      if (value) out[stat] = { value: Number(value.replace(/,/g, '')), box: h.closest('li') };
    }
    return STATS.every(s => out[s]) ? out : null;
  }

  function drawGym() {
    const found = pageStats();
    const stats = found ? Object.fromEntries(STATS.map(s => [s, found[s].value])) : apiStats;
    const spot = document.querySelector('#gymroot') || document.querySelector('.content-wrapper');
    if (!spot) return;
    if (!gymBox.firstChild) {
      gymBox.append(el('header', {}, foldable(gymBox, 'Wingman gym ratios', 'gym')),
        el('div', { className: 'wmhg-form wmhg-wide' },
          choice('Two-stat gym', cfg.pair, [['', 'None'], ...Object.entries(PAIRS).map(([k, [name, s]]) => [k, `${name} (${s.map(x => SHORT[x]).join(' + ')})`])], v => { set({ pair: v }); later(); }),
          choice('One-stat gym', cfg.solo, [['', 'None'], ...Object.entries(SOLOS).map(([k, [name, s]]) => [k, `${name} (${SHORT[s]})`])], v => { set({ solo: v }); later(); })),
        gymNote, gymList);
    }
    if (!gymBox.isConnected) spot.after(gymBox);
    const state = JSON.stringify([stats, cfg.pair, cfg.solo, !!found]);
    const plan = stats && (cfg.pair || cfg.solo) && gymPlan(stats, cfg.pair, cfg.solo);
    if (found) for (const s of STATS) {
      const words = plan && gymWords(plan[s], stats[s]);
      const box = found[s].box;
      if (!box) continue;
      mark(box, 'data-wmhg-gym', words ? words.text : null);
      mark(box, 'data-wmhg-level', words ? words.mark : null);
    }
    if (state === gymDrawn) return;
    gymDrawn = state;
    gymNote.textContent = !stats ? 'Reading your stats…' : !plan ? 'Pick the gyms you want to keep.' : found ? '' : 'Stats come from Torn\'s API and can be a minute old. Reload after training.';
    gymList.replaceChildren(...(plan ? STATS.map(s => { const w = gymWords(plan[s], stats[s]); return row(s[0].toUpperCase() + s.slice(1), short(stats[s]), w.text, w.mark); }) : []));
  }

  function startGym() {
    let timer = 0;
    later = () => { timer ||= setTimeout(() => { timer = 0; try { drawGym(); } catch (err) { console.warn('Wingman Health:', err); } }, 200); };
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
    later();
    setTimeout(async () => { // only when the page itself could not be read
      if (pageStats()) return;
      try {
        const d = (await torn('user/battlestats')).battlestats;
        apiStats = Object.fromEntries(STATS.map(s => [s, d[s].value]));
      } catch (err) { gymNote.textContent = `Your stats did not load (${err.message}).`; return; }
      later();
    }, 4000);
  }
  let later = () => {};

  /* ---- health ---- */

  const box = panel('Wingman health');
  const list = el('ul');
  const note = el('p');
  note.setAttribute('role', 'status');
  let data = load('data', null);
  let busy = false;
  let failed = '';

  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const d = await torn('user?selections=profile,icons,cooldowns,personalstats,perks,job&cat=drugs');
      const at = now();
      const status = d.profile.status;
      const drugs = d.personalstats.drugs;
      const next = {
        at, loss: lossFrom(d.icons), perks: perksFrom(d.perks),
        until: status.state === 'Hospital' ? status.until : 0,
        cools: Object.fromEntries(Object.entries(d.cooldowns).map(([k, s]) => [k, s > 0 ? at + s : 0])),
        xanax: drugs.xanax, taken: drugs.total, overdoses: drugs.overdoses, rehabs: drugs.rehabilitations.amount,
        week: data && data.week, company: data && data.company,
      };
      if (!next.week || at - next.week.at > 6 * 3600) {
        const old = (await torn(`user/personalstats?stat=xantaken&timestamp=${at - 7 * 86400}`)).personalstats;
        next.week = { at, had: old[0].value };
      }
      if (d.job && d.job.type === 'company') {
        if (!next.company || at - next.company.at > 3600) {
          const me = (await torn('company/employees')).employees.find(e => e.id === d.profile.id);
          next.company = { at, loss: me && me.effectiveness ? Math.abs(me.effectiveness.addiction) : null };
        }
      } else next.company = null;
      data = next;
      save('data', data);
      failed = '';
    } catch (err) { failed = `Could not update (${err.message}).`; }
    busy = false;
    drawHealth();
  }

  const timeOf = at => new Date(at * 1000).toLocaleString([], { weekday: at - now() > 86400 ? 'short' : undefined, hour: 'numeric', minute: '2-digit' });

  let planFor = '';
  let plan = null;
  function medRows(t) {
    const left = Math.ceil((data.until - t) / 60);
    if (left <= 0) return [];
    const cool = Math.max(0, Math.ceil((data.cools.medical - t) / 60));
    const key = [left, cool, cfg.blood, data.perks.room, data.perks.effect].join();
    if (key !== planFor) { planFor = key; plan = medPlan(left, cool, data.perks, cfg.blood); }
    if (!plan) return [row('Hospital', span(left * 60), `Medical cooldown is full. Room again in ${span((cool - data.perks.room + 1) * 60)}.`, 'no')];
    return [
      row('Hospital', span(left * 60), `Out at ${timeOf(data.until)}`, 'fair'),
      row(plan.out ? 'To get out now' : 'Best you can use', medWords(plan), `${plan.out ? '' : `Leaves ${span((left - plan.off) * 60)}. `}Adds ${span(plan.cool * 60)} of medical cooldown${plan.counts.filter(Boolean).length > 1 && plan.cool >= data.perks.room - cool ? '. Use the strongest item last' : ''}`, plan.out ? 'easy' : 'fair'),
    ];
  }

  function addictionRows(t) {
    const { loss, rehabs, perks } = data;
    if (loss == null) return [row('Addiction', 'Unknown', 'Torn did not say how much.')];
    const risky = loss >= cfg.risk;
    const doses = xanaxLeft(loss, cfg.risk, perks.cut);
    const rows = [row('Addiction', loss ? `−${loss}% stats` : 'No stat loss', risky ? 'Your education course is at risk.' : `Education should be safe for about ${doses} more Xanax`, risky ? 'no' : doses < 2 ? 'fair' : 'easy')];
    if (loss > cfg.target) {
      const r = rehabPlan(loss, cfg.target, rehabs), free = waitUntil(loss, cfg.target, t);
      rows.push(row(`Down to −${cfg.target}%`, `About ${r.count} rehab${r.count === 1 ? '' : 's'}, $${short(r.cost)}`, `Or free by waiting ${span(free - t)} without drugs`));
    }
    return rows;
  }

  function overdoseRow() {
    const o = odds(data.taken, data.overdoses);
    return o ? [row('Overdose chance per drug', o.value, `${o.text} Every dose is a new roll, so nobody can see the next one coming.`)] : [];
  }

  let healthDrawn = '';
  function drawHealth() {
    if (place === 'education') { drawEducation(); return; }
    const spot = document.querySelector('.content-wrapper');
    if (!spot) return;
    if (!box.firstChild) {
      const number = (label, name) => el('label', {}, el('span', { textContent: label }), el('input', { value: cfg[name], inputMode: 'decimal', onchange: e => {
        const n = Number(e.target.value), ok = n > 0 && n <= 50;
        e.target.setAttribute('aria-invalid', String(!ok));
        if (ok) { set({ [name]: n }); drawHealth(); }
      } }));
      const blood = el('input', { type: 'checkbox', checked: cfg.blood, onchange: () => { set({ blood: blood.checked }); drawHealth(); } });
      const fold = button('Wingman health', () => { set({ open: !cfg.open }); showFold(); }, { className: 'wmhg-fold' });
      fold.append(el('small'));
      const showFold = () => { fold.setAttribute('aria-expanded', String(!!cfg.open)); box.classList.toggle('wmhg-closed', !cfg.open); };
      showFold();
      box.append(el('header', {}, fold, button('Refresh', refresh)), note, list,
        el('details', {}, el('summary', { textContent: 'Settings' }),
          el('label', { className: 'wmhg-check' }, blood, el('span', { textContent: 'I can use blood bags' })),
          el('div', { className: 'wmhg-form' }, number('Education at risk from, %', 'risk'), number('Rehab down to, %', 'target')),
          el('p', { textContent: 'Torn hides addiction points. Rehab, waiting and Xanax figures are estimates worked out by players.' })));
    }
    if (!box.isConnected) spot.prepend(box);
    const t = now();
    const words = failed ? `${failed}${data ? ` Showing numbers from ${span(t - data.at)} ago.` : ''}` : data ? '' : 'Loading…';
    if (note.textContent !== words) note.textContent = words;
    const line = box.querySelector('.wmhg-fold small'); // all you see while it is folded
    if (!data) { line.textContent = words; return; }
    const state = JSON.stringify([Math.floor(t / 60), data, cfg]);
    if (state === healthDrawn) return;
    healthDrawn = state;
    const cool = (name, key) => { const at = data.cools[key]; return at > t ? row(name, span(at - t), `Ready at ${timeOf(at)}`) : row(name, 'Ready', '', 'easy'); };
    line.textContent = data.loss >= cfg.risk ? 'Education at risk' : data.cools.drug > t ? `Drugs in ${span(data.cools.drug - t)}` : 'Drugs ready';
    list.replaceChildren(...medRows(t), ...addictionRows(t),
      data.company && data.company.loss != null ? row('Company', data.company.loss ? `−${data.company.loss} effectiveness` : 'No loss', 'From addiction, as of the last company update', data.company.loss > 10 ? 'no' : data.company.loss ? 'fair' : 'easy') : '',
      cool('Drug cooldown', 'drug'), cool('Booster cooldown', 'booster'), cool('Medical cooldown', 'medical'),
      row('Xanax', `${data.xanax - data.week.had} in 7 days`, `${data.xanax.toLocaleString()} in all, ${data.overdoses} overdoses, ${data.rehabs} rehabs`), ...overdoseRow());
  }

  function drawEducation() {
    const spot = document.querySelector('.content-wrapper');
    if (!spot || !data || !(data.loss >= cfg.risk)) { box.remove(); return; }
    box.replaceChildren(el('p', { className: 'wmhg-warn', textContent: `Your addiction is at −${data.loss}% stats. Torn can remove you from a course at high addiction, and you would start it over. Go to rehab first.` }));
    if (!box.isConnected) spot.prepend(box);
  }

  /* ---- overdose insurance (sold by ffscouter.com, not by Wingman) ---- */

  const insureBox = el('dialog', { className: 'wmhg wmhg-insure', ariaLabel: 'Overdose insurance' }); // a window of its own: Torn's item list restyles everything put inside it
  async function copy(text, b) {
    const was = b.textContent, t = el('textarea', { value: text });
    (b.closest('dialog') || document.body).append(t); t.select(); // behind an open dialog nothing can be selected
    let ok = document.execCommand('copy'); // the newer clipboard call is refused inside some apps
    t.remove();
    if (!ok) try { await navigator.clipboard.writeText(text); ok = true; } catch { /* the text can still be selected by hand */ }
    b.textContent = ok ? 'Copied' : 'Hold the text to copy';
    setTimeout(() => { b.textContent = was; }, 2000);
  }
  function planCard(p) {
    const send = el('b'), pays = el('span'), times = el('select', {}, ...Array.from({ length: p.most }, (_, i) => el('option', { value: i + 1, textContent: `${i + 1}x` })));
    const count = () => { const n = Number(times.value); send.textContent = `Send ${p.cost * n} Xanax`; pays.textContent = `Pays ${p.pays * n} Xanax per overdose, or ${p.paysMore * n} if your faction has Overdosing X.`; };
    times.onchange = count; count();
    return el('li', {}, el('span', { textContent: p.name.split(' / ')[0] }), send,
      el('small', {}, `Covers ${p.lasts} from when you send it. `, pays),
      p.most > 1 ? el('label', {}, el('span', { textContent: 'How much cover' }), times) : '',
      el('div', { className: 'wmhg-copy' }, el('span', {}, 'To ', el('a', { href: `https://www.torn.com/profiles.php?XID=${p.toId}`, textContent: `${p.to} [${p.toId}]` })), button('Copy name', e => copy(`${p.to} [${p.toId}]`, e.target))),
      el('div', { className: 'wmhg-copy' }, el('span', {}, 'Message ', el('code', { textContent: p.message })), button('Copy message', e => copy(p.message, e.target))));
  }
  async function openInsurance(item, name) {
    const head = el('header', {}, el('b', { textContent: `${name} overdose insurance` }), button('Close', () => insureBox.close()));
    const say = (...kids) => insureBox.replaceChildren(head, ...kids);
    say(el('p', { textContent: 'Loading plans…' }));
    document.body.append(insureBox);
    if (!insureBox.open) insureBox.showModal();
    try {
      const plans = odPlans(JSON.parse((await window.PDA_httpGet('https://ffscouter.com/api/v1/od-insurance/plans')).responseText), item); // public list: no key is sent
      if (!plans.length) { say(el('p', { textContent: 'FF Scouter is not selling this cover right now.' })); return; }
      say(el('p', { textContent: 'Sold by FF Scouter, a player-run service. Torn and Wingman do not guarantee it. In the Xanax row tap Send, then enter the name, the amount and this exact message. Do it before you take the drug.' }),
        el('ul', {}, ...plans.map(planCard)),
        el('p', {}, 'If you overdose, forward that event to the same player within 48 hours after the cover ends, unless FF Scouter detects it for you. ', el('a', { href: 'https://ffscouter.com/guides/od-insurance', target: '_blank', textContent: 'How it works' })));
    } catch { say(el('p', { textContent: 'FF Scouter did not answer.' }), button('Try again', () => openInsurance(item, name))); }
  }
  function drawInsurance() {
    for (const [item, name] of [[206, 'Xanax'], [197, 'Ecstasy']]) for (const row of document.querySelectorAll(`ul.items-cont > li[data-item="${item}"]`)) {
      const spot = row.querySelector('.title .name-wrap');
      if (!spot || row.querySelector('.wmhg-od')) continue;
      spot.append(button('Insure', e => { e.preventDefault(); e.stopPropagation(); openInsurance(item, name); }, { className: 'wmhg-od', ariaLabel: `Overdose insurance for ${name}` }));
    }
  }

  /* ---- start ---- */

  document.head.append(el('style', { textContent: `
.wmhg{font:14px/1.4 Arial,sans-serif;color:#ede7d3;background:#17160f;box-sizing:border-box;text-align:left;margin:0 0 10px;padding:10px 12px;border-left:4px solid #ffb627;border-radius:4px;clear:both}
#gymroot+.wmhg{margin-top:10px}
.wmhg *{box-sizing:border-box}
.wmhg p{margin:6px 0;color:#b5ae98}
.wmhg p:empty{display:none}
.wmhg .wmhg-warn{margin:0;color:#ede7d3}
.wmhg header{display:flex;align-items:center;gap:8px}
.wmhg header b{flex:1;font-size:16px;color:#ffb627}
.wmhg button{min-height:40px;padding:0 14px;font:bold 14px Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer}
.wmhg .wmhg-fold{flex:1;padding:0;font-size:16px;text-align:left;color:#ffb627;background:none}
.wmhg-fold::before{content:'\\25BE';display:inline-block;width:20px}
.wmhg-fold[aria-expanded=false]::before{content:'\\25B8'}
.wmhg-closed{padding-top:0;padding-bottom:0}
.wmhg-closed .wmhg-fold{display:flex;align-items:center;font-size:14px}
.wmhg-fold small{margin-left:auto;font:14px Arial,sans-serif;color:#ede7d3}
.wmhg:not(.wmhg-closed) .wmhg-fold small{display:none}
.wmhg-closed>p,.wmhg-closed>ul,.wmhg-closed>details,.wmhg-closed .wmhg-fold+button{display:none}
.wmhg :focus-visible{outline:2px solid #fff;outline-offset:2px}
.wmhg input:not([type=checkbox]),.wmhg select{width:100%;min-height:40px;padding:0 8px;font:16px Arial,sans-serif;color:#ede7d3;background:#2d2b22;border:1px solid #6d6750;border-radius:4px}
.wmhg [aria-invalid=true]{border-color:#ff7a62!important}
.wmhg input[type=checkbox]{width:22px;height:22px;margin:0;accent-color:#ffb627}
.wmhg label>span{display:block;font-size:12px;color:#b5ae98}
.wmhg .wmhg-check{display:flex;align-items:center;gap:8px;min-height:40px}
.wmhg .wmhg-check>span{font-size:14px;color:#ede7d3}
.wmhg-form{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0;align-items:end}
.wmhg-wide{grid-template-columns:1fr}
.wmhg ul{margin:8px 0 0;padding:0;list-style:none}
.wmhg li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 12px;padding:8px 0;border-top:1px solid #2d2b22}
.wmhg li b{text-align:right}
.wmhg li small{flex-basis:100%;font-size:12px;color:#b5ae98}
.wmhg li[data-level=easy] b{color:#8fd07c}
.wmhg li[data-level=fair] b,.wmhg li[data-level=need] b{color:#ffd166}
.wmhg li[data-level=no] b{color:#ff9f8a}
.wmhg summary{min-height:40px;line-height:40px;color:#ede7d3;cursor:pointer}
.wmhg-od{margin-left:8px;padding:4px 10px;font:bold 12px/18px Arial,sans-serif;color:#17160f;background:#ffb627;border:0;border-radius:4px;cursor:pointer;vertical-align:middle}
.wmhg label{flex-basis:100%;margin-top:8px}
.wmhg a{color:#74c0fc}
.wmhg-insure{width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 48px);margin:auto;padding:20px 24px;overflow:auto;border:0;border-radius:12px;box-shadow:0 16px 48px rgba(0,0,0,.6)}
.wmhg-insure::backdrop{background:rgba(0,0,0,.65)}
.wmhg-insure header b{font-size:20px;color:#ede7d3}
.wmhg-insure li{align-items:baseline;padding:18px 0;font-size:17px}
.wmhg-insure li>span{font-weight:bold}
.wmhg-insure li>b{font-size:17px;color:#ffb627}
.wmhg-insure li small,.wmhg-insure label>span{font-size:14px}
.wmhg-insure label{display:flex;align-items:center;justify-content:space-between;margin-top:12px}
.wmhg-insure select{width:96px!important;border-color:transparent!important}
.wmhg-insure button{color:#ffb627;background:#2d2b22;border-radius:8px}
.wmhg-insure .wmhg-copy{font-size:15px}
.wmhg-copy{display:flex;flex-basis:100%;align-items:center;justify-content:space-between;gap:8px;margin-top:8px}
.wmhg-copy button{flex:none;white-space:nowrap}
.wmhg-copy code{font:bold 14px monospace;color:#ffb627;user-select:all;-webkit-user-select:all}
[data-wmhg-gym]::after{content:attr(data-wmhg-gym);display:block;margin:4px 6px;padding:3px 6px;font:bold 12px/1.3 Arial,sans-serif;border-radius:3px;color:#10240a;background:#8fd07c}
[data-wmhg-level=fair]::after,[data-wmhg-level=need]::after{color:#2a1d00;background:#ffd166}
[data-wmhg-level=no]::after{color:#fff;background:#b3261e}` }));

  if (place === 'gym') { startGym(); return; }
  const stale = age => !data || now() - data.at >= age;
  drawHealth();
  if (page === 'item') { drawInsurance(); setInterval(() => { if (!document.hidden) drawInsurance(); }, 1000); } // the Drugs list loads when its tab is tapped
  if (stale(60)) refresh();
  setInterval(() => {
    if (document.hidden) return;
    drawHealth();
    if (!failed && stale(place === 'education' ? 600 : 60)) refresh();
    else if (failed && now() % 60 < 5) refresh();
  }, 5000);
})();
