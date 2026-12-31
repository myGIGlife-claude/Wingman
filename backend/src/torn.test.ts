import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchChain, fetchOC, fetchTargets } from './torn.ts';

const reply = (j: unknown) => { globalThis.fetch = (async () => ({ json: async () => j })) as any; };

test('fetchChain reads the timeout as an epoch or as seconds left, and returns null with no chain', async () => {
  reply({ chain: { current: 40, max: 50, timeout: 1_793_000_090 } });
  assert.deepEqual(await fetchChain('k', 1_793_000_000), { current: 40, max: 50, left: 90, start: 0 });
  reply({ chain: { current: 40, max: 50, timeout: 75 } });
  assert.deepEqual(await fetchChain('k', 1_793_000_000), { current: 40, max: 50, left: 75, start: 0 });
  reply({ chain: { current: 0, max: 10, timeout: 0 } });
  assert.equal(await fetchChain('k', 1_793_000_000), null);
  reply({});
  assert.equal(await fetchChain('k', 1_793_000_000), null);
});

test('fetchChain surfaces a Torn error so the caller can back off', async () => {
  reply({ error: { code: 7, error: 'Incorrect ID-entity relation' } });
  await assert.rejects(() => fetchChain('k', 1));
});

test('fetchTargets reads every page of 50 and stops when Torn gives no next link', async () => {
  const asked: string[] = [];
  globalThis.fetch = (async (u: string) => {
    asked.push(u);
    const offset = Number(new URL(u).searchParams.get('offset'));
    return { json: async () => ({ playerlists: Array.from({ length: 50 }, (_, i) => ({ id: offset + i })), _metadata: { links: { next: offset < 50 ? 'more' : null } } }) };
  }) as any;
  assert.deepEqual((await fetchTargets('k')).map(x => x.id), Array.from({ length: 100 }, (_, i) => i));
  assert.equal(asked.length, 2);
  assert.match(asked[0], /user\/playerlists\?cat=targets&limit=50&offset=0&/);
});

test('fetchOC treats the error Torn puts inside organizedCrime as no crime', async () => {
  reply({ organizedCrime: { code: 27, error: 'x' } });
  assert.equal(await fetchOC('k'), null);
  reply({ organizedCrime: { id: 5, ready_at: 9 } });
  assert.deepEqual(await fetchOC('k'), { id: 5, ready_at: 9 });
});
