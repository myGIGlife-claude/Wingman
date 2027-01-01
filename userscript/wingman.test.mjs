import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const m = { exports: {} };
new Function('module', readFileSync(new URL('./wingman.user.js', import.meta.url), 'utf8'))(m);
const { tripCheck, stayWords, flightTime, computePlan, DEFAULTS } = m.exports;
const H = 3600, M = 60;

test('travel: 3 hours abroad and 30 minutes to spare must fit before the OC', () => {
  const there = 2 * H + 29 * M, need = there * 2 + 3 * H;
  assert.equal(tripCheck(there, 0, need - 1).state, 'no');
  assert.equal(tripCheck(there, 0, need + 30 * M - 1).state, 'no');
  assert.equal(tripCheck(there, 0, need + 30 * M).state, 'tight');
  assert.equal(tripCheck(there, 0, need + 60 * M).state, 'ok');
  assert.equal(tripCheck(there, 0, need + 30 * M).back, need);
});

test('travel: the stay picked in the app moves the lock', () => {
  const there = 2 * H;
  for (const stay of [30 * M, 5 * H]) {
    assert.equal(tripCheck(there, 0, there * 2 + stay + 30 * M - 1, stay).state, 'no');
    assert.equal(tripCheck(there, 0, there * 2 + stay + 30 * M, stay).state, 'tight');
  }
  assert.deepEqual([30 * M, H, 90 * M, 5 * H].map(stayWords), ['30 minutes', '1 hour', '1 hour 30 minutes', '5 hours']);
});

test('travel: the flight time is read from Torn\'s own sentence', () => {
  assert.equal(flightTime('Are you sure?\n You will reach your destination in around 2 hours and 29 minutes. TRAVEL'), 2 * H + 29 * M);
  assert.equal(flightTime('You will reach your destination in around 1 hour.'), H);
  assert.equal(flightTime('You will reach your destination in around 18 minutes.'), 18 * M);
  assert.equal(flightTime('Where do you want to go?'), null);
});

test('the plan says fly only when the same rule allows it', () => {
  const plan = ready => computePlan({ user: { status: { state: 'Okay' } }, oc: { status: 'Planning', ready_at: ready }, cfg: { ...DEFAULTS, item: 'x', flyBufferMin: 0 }, t: 1000 });
  const need = plan(1e9).fly * 2 + 3.5 * H;
  assert.equal(plan(1000 + need).flyOk, true);
  assert.equal(plan(1000 + need - 1).flyOk, false);
});

test('abroad: the time you want to stay is counted down, unless the OC needs you sooner', () => {
  const at = 1e6, here = (ready, t, travel) => computePlan({ user: { status: { state: 'Abroad', description: 'In Japan' }, travel: { destination: 'Japan', ...travel } }, oc: ready ? { status: 'Planning', ready_at: ready } : null, cfg: { ...DEFAULTS }, t });
  assert.equal(here(at + 100 * H, at + 60, { timestamp: at }).stayEnd, at + 3 * H);
  assert.equal(here(null, at + 60, { timestamp: at }).stayEnd, at + 3 * H);
  const soon = here(at + 4 * H, at + 60, { timestamp: at });
  assert.equal(soon.stayEnd, undefined);
  assert.ok(soon.leaveBy < at + 3 * H);
  const guess = here(at + 100 * H, at + 60, { departed: at - 9000 });
  assert.equal(guess.stayEnd, at - 9000 + guess.flyBack + 3 * H);
  assert.equal(here(at + 100 * H, at, {}).stayEnd, undefined); // landing time unknown: the OC's clock
});
