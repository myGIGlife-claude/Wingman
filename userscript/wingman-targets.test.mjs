// Run: node --test userscript/wingman-targets.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-targets.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { levelOf, readStats, ageText, clock, readMoney, money, placeOf, travelText, memberState, groupBounties, affordable, judge } = mod.exports;

test('the script never presses anything and holds the key text once', () => {
  assert.doesNotMatch(source, /\.click\(|\.submit\(|dispatchEvent/);
  assert.equal(source.split('PDA-APIKEY').length, 2);
});

test('fair fight levels', () => {
  assert.deepEqual([1, 1.5, 3, 3.01, 9].map(f => levelOf(f).text), ['Very easy', 'Easy', 'Fair', 'Hard', 'Too hard']);
});

test('stats reply: unknown players are kept as unknown, strangers are dropped', () => {
  const s = readStats([{ player_id: 1, fair_fight: 2.5, bs_estimate_human: '1.2b', last_updated: 9 }, { player_id: 2, fair_fight: null }, { player_id: 7, fair_fight: 2 }], [1, 2, 3]);
  assert.deepEqual(s, { 1: { ff: 2.5, bs: '1.2b', at: 9 }, 2: { ff: null, bs: '', at: 0 }, 3: { ff: null, bs: '', at: 0 } });
});

test('times and money', () => {
  assert.deepEqual([ageText(86400), ageText(86400 * 20), ageText(86400 * 91), ageText(86400 * 800)], ['', '20 days old', '3 months old', '2 years old']);
  assert.deepEqual([-5, 65, 3725].map(clock), ['0:00', '1:05', '1:02:05']);
  assert.deepEqual(['1.5m', '$500,000', '2B', '', 'abc'].map(readMoney), [1500000, 500000, 2e9, null, null]);
  assert.deepEqual([500000, 1500000, 2e9].map(money), ['$500k', '$1.5m', '$2b']);
});

test('where a player is', () => {
  const at = (state, description) => placeOf({ state, description });
  assert.equal(at('Okay', 'Okay'), 'Torn');
  assert.equal(at('Abroad', 'In Japan'), 'Japan');
  assert.equal(at('Hospital', 'In hospital for 12 mins'), 'Torn');
  assert.equal(at('Hospital', 'In a South African hospital for 1 hrs'), 'South Africa');
  assert.equal(at('Hospital', 'In an Emirati hospital for 1 hrs'), 'UAE');
  assert.equal(at('Traveling', 'Traveling to Japan'), null);
});

test('travel text', () => {
  const t = (state, description) => travelText({ state, description });
  assert.equal(t('Traveling', 'Traveling to Japan'), '→ JPN');
  assert.equal(t('Traveling', 'Traveling from Torn to Mexico'), '→ MEX');
  assert.equal(t('Traveling', 'Traveling from Mexico to Torn'), '← MEX');
  assert.equal(t('Traveling', 'Returning to Torn from Cayman Islands'), '← CAY');
  assert.equal(t('Abroad', 'In United Kingdom'), 'In UK');
});

test('war order: ready, then out soonest, then travelers', () => {
  const list = [{ state: 'Traveling', description: '' }, { state: 'Hospital', until: 400 }, { state: 'Okay', until: null }, { state: 'Hospital', until: 200 }, { state: 'Fallen' }, { state: 'Hospital', until: 50 }];
  assert.deepEqual(list.map(s => memberState(s, 100)).sort((a, b) => a.order - b.order).map(s => s.kind + s.until), ['okay0', 'okay0', 'hospital200', 'hospital400', 'travel0', 'gone0']);
});

const bounty = (id, reward, quantity = 1) => ({ target_id: id, target_name: `P${id}`, target_level: 10, reward, quantity });
const cfg = { minReward: 500, maxFF: 3, hospital: 5, here: true };

test('bounties are grouped by player and filtered', () => {
  const list = groupBounties([bounty(1, 600), bounty(2, 900), bounty(1, 600, 2), bounty(1, 550), bounty(3, 100), bounty(4, 800)]);
  assert.deepEqual(list.map(b => [b.id, b.reward, b.count]), [[2, 900, 1], [4, 800, 1], [1, 600, 3], [3, 100, 1]]);
  assert.deepEqual(affordable(list, { 2: { ff: 3.5 }, 1: { ff: 2 }, 4: { ff: null } }, cfg, 99).map(b => b.id), [4, 1]);
  assert.deepEqual(affordable(list, {}, cfg, 2).map(b => b.id), [4, 1]);
});

test('a bounty is kept only when it can be claimed now or soon', () => {
  const b = { id: 1, name: 'P1', level: 10, reward: 600, count: 1 };
  const see = (status, extra = {}, c = cfg, place = 'Torn') => judge(b, { profile: { age: 100, status }, bounties: [bounty(1, 600)], ...extra }, c, place, 1000);
  const okay = { state: 'Okay', description: 'Okay', until: null };
  assert.equal(see(okay).state.kind, 'okay');
  assert.equal(see({ state: 'Hospital', description: 'In hospital for 4 mins', until: 1240 }).state.until, 1240);
  assert.equal(see({ state: 'Hospital', description: 'In hospital for 10 mins', until: 1600 }), null);
  assert.equal(see({ state: 'Jail', until: 1100 }), null);
  assert.equal(see(okay, { bounties: [] }), null);
  assert.equal(see(okay, { bounties: [bounty(1, 700, 2)] }).reward, 700);
  assert.equal(see(okay, { profile: { age: 5, status: okay } }), null);
  assert.equal(see(okay, {}, cfg, 'Japan'), null);
  assert.equal(see(okay, {}, { ...cfg, here: false }, 'Japan').place, 'Torn');
  assert.equal(see({ state: 'Abroad', description: 'In Japan' }, {}, { ...cfg, here: false }).place, 'Japan');
  assert.equal(see({ state: 'Abroad', description: 'In Japan' }, {}, cfg, 'Japan').state.kind, 'okay');
});
