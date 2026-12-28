// Run: node --test userscript/wingman-company.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mod = { exports: {} };
const source = readFileSync(new URL('./wingman-company.user.js', import.meta.url), 'utf8');
new Function('module', 'document', source)(mod, undefined);
const { lastNumber, fillPlan, away } = mod.exports;

test('the script never presses anything and holds the key text once', () => {
  assert.doesNotMatch(source, /\.click\(|\.submit\(|requestSubmit|MouseEvent|'click'|'submit'/);
  assert.equal(source.split('PDA-APIKEY').length, 2);
});

test('numbers are read with and without the phone label', () => {
  assert.equal(lastNumber('Sold daily: 1,234'), 1234);
  assert.equal(lastNumber('12,000,000'), 12000000);
  assert.equal(lastNumber('0'), 0);
  assert.ok(Number.isNaN(lastNumber('')));
  assert.ok(Number.isNaN(lastNumber(undefined)));
});

test('empty shelves are split by sales', () => {
  assert.deepEqual(fillPlan([{ stock: 0, sold: 300 }, { stock: 0, sold: 100 }], 1000), { days: 2.5, amounts: [750, 250] });
});

test('what is in stock counts, and an overstocked item gets none', () => {
  const p = fillPlan([{ stock: 100, sold: 100 }, { stock: 0, sold: 100 }, { stock: 5000, sold: 10 }], 300);
  assert.deepEqual(p, { days: 2, amounts: [100, 200, 0] });
});

test('never more than the free storage', () => {
  const items = [7, 13, 29, 101, 3].map((sold, i) => ({ sold, stock: i * 17 }));
  for (const free of [1, 10, 999, 123457]) {
    const sum = fillPlan(items, free).amounts.reduce((a, b) => a + b, 0);
    assert.ok(sum <= free && sum > free - items.length, `${sum} of ${free}`);
  }
});

test('full storage or no sales fills nothing', () => {
  assert.deepEqual(fillPlan([{ stock: 1, sold: 5 }], 0).amounts, [0]);
  assert.deepEqual(fillPlan([{ stock: 1, sold: 0 }], 50).amounts, [0]);
});

test('time away', () => {
  assert.deepEqual(away(20), { text: '', level: 'easy' });
  assert.deepEqual(away(3700), { text: '1 hour', level: 'easy' });
  assert.deepEqual(away(86400), { text: '1 day', level: 'fair' });
  assert.deepEqual(away(5 * 86400 + 9), { text: '5 days', level: 'no' });
});
