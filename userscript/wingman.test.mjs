import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const m = { exports: {} };
new Function('module', readFileSync(new URL('./wingman.user.js', import.meta.url), 'utf8'))(m);
const { tripCheck, flightTime, computePlan, DEFAULTS } = m.exports;
const H = 3600, M = 60;

test('travel: 3 hours abroad and 30 minutes to spare must fit before the OC', () => {
  const there = 2 * H + 29 * M, need = there * 2 + 3 * H;
  assert.equal(tripCheck(there, 0, need - 1).state, 'no');
  assert.equal(tripCheck(there, 0, need + 30 * M - 1).state, 'no');
  assert.equal(tripCheck(there, 0, need + 30 * M).state, 'tight');
  assert.equal(tripCheck(there, 0, need + 60 * M).state, 'ok');
  assert.equal(tripCheck(there, 0, need + 30 * M).back, need);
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
