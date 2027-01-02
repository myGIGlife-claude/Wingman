// The whole Worker (dist/node.mjs, built by `node build.mjs --node`) against a fake Torn, FF Scouter and FCM, with the real schema in memory.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';

let clock = Math.floor(Date.now() / 1000);
Date.now = () => clock * 1000;
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const statement = sql => {
  let args = [];
  const s = { bind: (...a) => { args = a.map(x => x === undefined ? null : x); return s; }, first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) };
  return s;
};

let torn, calls, pushed;
const reply = (o, status = 200) => new Response(JSON.stringify(o), { status });
const okay = { status: { state: 'Okay' }, last_action: { timestamp: 0 } };
globalThis.fetch = async (input, init) => {
  const u = String(input); calls.push(u);
  if (u.includes('oauth2')) return reply({ access_token: 'x', expires_in: 3600 });
  if (u.includes('fcm.')) {
    const { token, data } = JSON.parse(init.body).message, part = data.alert ?? 'widget';
    if (torn.pushFails(part)) return reply({}, 500);
    pushed.push(part); return reply({});
  }
  if (u.includes('ffscouter')) return reply({ targets: Array.from({ length: 30 }, (_, i) => ({ player_id: calls.length * 1000 + i, name: 'n', level: 5, last_action: clock - 9000, fair_fight: 2 })) });
  if (u.includes('yata')) return reply({ stocks: {} });
  if (u.includes('torn/?selections=stocks')) return reply({ stocks: { 3: { stock_id: 3, acronym: 'MCS', current_price: 800, benefit: { type: 'active', requirement: 1, description: '100 energy' } }, 4: { stock_id: 4, acronym: 'SYS', current_price: 600, benefit: { type: 'passive', requirement: 1, description: 'an Advanced firewall' } } } });
  if (u.includes('user/?selections=stocks')) return reply({ stocks: { 3: { stock_id: 3, total_shares: 1, benefit: { ready: torn.ready } }, 4: { stock_id: 4, total_shares: 1, benefit: { ready: 1 } } } });
  if (u.includes('organizedcrime')) return torn.ocError ? reply({ error: { code: torn.ocError, error: 'no' } }) : reply({ organizedCrime: null });
  if (/user\/\d+\?/.test(u)) return reply({ name: 't', level: 5, ...okay });
  if (u.includes('selections=basic')) {
    await torn.during?.();
    return reply({ player_id: 1, name: 'Ann', level: 10, timestamp: clock, energy: { current: 1, maximum: 100 }, nerve: { current: 1, maximum: 10 }, life: { current: 1, maximum: 10 }, cooldowns: { drug: 9e5, booster: 9e5, medical: 9e5 }, travel: {}, money_onhand: 5, ...okay });
  }
  if (u.includes('battlestats')) return reply({ battlestats: { strength: { value: 1, modifiers: [{ type: 'Addiction', value: torn.addiction }] } } });
  if (u.includes('faction/?selections=chain')) return reply({ chain: { current: 50, max: 100, timeout: 250, start: clock - 900 } });
  return reply({});
};

const env = (globalThis.__wingmanEnv = {});
const app = (await import('../dist/node.mjs')).default;
const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const full = { DB: { prepare: statement, batch: async l => Promise.all(l.map(s => s.run())) }, RELEASES: { list: async () => ({ objects: [] }) }, TORN_KEY: 'k'.repeat(16), FFSCOUTER_KEY: 'f',
  TICK_SECRET: 'tick-secret', APP_SECRET: 'app-secret', KEY_ENC_SECRET: 'enc', INVITE_CODE: 'inv', FCM_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'a', project_id: 'p', private_key: pem }) };
for (const k of ['log', 'warn', 'error']) console[k] = () => {};

const call = (method, path, headers = {}, body) => app.fetch(new Request(`http://w${path}`, { method, headers, body: body && JSON.stringify(body) }), env);
const status = async (...a) => (await call(...a)).status;
const owner = { 'x-wingman-key': 'app-secret' }, KEY = 'a'.repeat(16);
const tick = async uid => { calls = []; pushed = []; return (await call('POST', '/internal/tick', { 'x-tick-key': 'tick-secret' }, { uid })).json(); };
const state = uid => JSON.parse(db.prepare('SELECT json FROM state WHERE uid = ?').get(uid)?.json ?? 'null');
const signUp = async () => ({ 'x-wingman-key': (await (await call('POST', '/signup', { 'x-invite-code': 'inv' }, { tornKey: KEY })).json()).token });
const phone = (who, letter = 'd') => call('POST', '/register', who, { fcmToken: letter.repeat(40) });

beforeEach(() => {
  for (const t of ['users', 'settings', 'state', 'devices', 'ratelimit']) db.exec(`DELETE FROM ${t}`);
  Object.assign(env, full); calls = []; pushed = []; clock += 86400;
  torn = { addiction: -1, pushFails: () => false };
});

test('routes reject requests without the right secret', async () => {
  for (const [m, p, h] of [['GET', '/state'], ['GET', '/update'], ['GET', '/update/apk'], ['GET', '/update/apk', { 'x-wingman-key': 'wrong' }], ['PUT', '/settings', { 'x-wingman-key': 'wrong' }], ['POST', '/tick', owner],
    ['POST', '/bought', { 'x-tick-key': 'tick-secret' }], ['DELETE', '/account'], ['PUT', '/key'], ['POST', '/ffcheck'], ['POST', '/shot'], ['POST', '/layout']]) assert.equal(await status(m, p, h), 401, `${m} ${p}`);
});

test('sign-up needs the invite code and both server secrets, and is limited per address', async () => {
  assert.equal(await status('POST', '/signup', { 'x-invite-code': 'nope' }, { tornKey: KEY }), 403);
  assert.equal(await status('POST', '/signup', { 'x-invite-code': 'inv' }, { tornKey: 'short' }), 400);
  for (const k of ['INVITE_CODE', 'KEY_ENC_SECRET']) { env[k] = ''; assert.equal(await status('POST', '/signup', { 'x-invite-code': 'inv' }, { tornKey: KEY }), 403); env[k] = full[k]; }
  let last; for (let i = 0; i < 10; i++) last = await status('POST', '/signup', { 'x-invite-code': 'bad' }, {});
  assert.equal(last, 429);
});

test('a player can sign up, read their account, and the key is stored encrypted', async () => {
  const me = await signUp();
  assert.equal((await (await call('GET', '/me', me)).json()).id, 'p1');
  assert.ok(!db.prepare('SELECT torn_key_enc k FROM users').get().k.includes(KEY));
});

test('key check before sign-up needs the invite code', async () => {
  assert.equal(await status('POST', '/keycheck', {}, { tornKey: KEY }), 403);
  assert.equal(await status('POST', '/keycheck', { 'x-invite-code': 'inv' }, { tornKey: 'short' }), 400);
  env.INVITE_CODE = '';
  assert.equal(await status('POST', '/keycheck', { 'x-invite-code': '' }, { tornKey: KEY }), 403);
});

test('the owner key cannot be replaced, and a missing FF Scouter key is reported plainly', async () => {
  assert.equal(await status('PUT', '/key', owner, { tornKey: KEY }), 400);
  env.FFSCOUTER_KEY = '';
  assert.equal((await (await call('POST', '/ffcheck', owner, {})).json()).reason, 'none');
});

test('tester form rejects bad addresses, silently drops bots, and answers CORS for the site only', async () => {
  const pre = await call('OPTIONS', '/testers');
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'https://wingman.mygig.life');
  assert.equal(await status('POST', '/testers', {}, { email: 'nope' }), 400);
  assert.equal(await status('POST', '/testers', {}, { email: 'bot@example.com', website: 'x' }), 200);
  assert.equal(db.prepare('SELECT count(*) n FROM testers').get().n, 0);
});

// The addiction reading is refreshed every 10 minutes.
const worse = async to => { clock += 660; torn.addiction = to; return tick('owner'); };
const rose = () => pushed.filter(p => p.startsWith('Addiction rose'));

test('an alert and the widget are sent again after a failed push, once', async () => {
  await phone(owner); await tick('owner');
  torn.pushFails = () => true;
  assert.equal((await worse(-5)).note, 'push failed');
  torn.pushFails = () => false; clock += 60; await tick('owner');
  assert.equal(rose().length, 1); assert.ok(pushed.includes('widget'));
  clock += 60; await tick('owner');
  assert.equal(rose().length, 0);
});

test('an alert that fails alone, next to a delivered widget, is sent again', async () => {
  await phone(owner); await tick('owner');
  torn.pushFails = part => part !== 'widget';
  await worse(-5); assert.deepEqual(pushed, ['widget']);
  torn.pushFails = () => false; clock += 60; await tick('owner');
  assert.equal(rose().length, 1);
});

test('an undelivered alert is dropped after 10 minutes', async () => {
  await phone(owner); await tick('owner');
  torn.pushFails = () => true; await worse(-5);
  torn.pushFails = () => false; clock += 660; await tick('owner');
  assert.equal(rose().length, 0);
});

test('addiction that rises to the same level again alerts again', async () => {
  await phone(owner); await tick('owner');
  await worse(-5); assert.equal(rose().length, 1);
  await worse(-1); assert.equal(rose().length, 0);
  await worse(-5); assert.equal(rose().length, 1);
});

test('the FF Scouter lookups never cost the chain its read', async () => {
  await phone(owner); await call('PUT', '/settings', owner, { ffEnabled: true });
  for (let i = 0; i < 6; i++) {
    await tick('owner'); clock += 60;
    assert.ok(calls.some(u => u.includes('selections=chain')), `chain not read in tick ${i}`);
  }
  assert.ok(state('owner').ff.list.length > 0);
});

test('a key whose access level became too low warns the player, again if the warning got lost', async () => {
  await phone(owner); torn.ocError = 16;
  torn.pushFails = () => true; await tick('owner');
  torn.pushFails = () => false;
  assert.equal((await tick('owner')).note, 'key problem');
  assert.equal(pushed.filter(p => p.includes('key problem')).length, 1);
  await tick('owner'); assert.equal(pushed.length, 0); // once a day
});

test('deleting an account during its tick leaves nothing behind', async () => {
  for (const broken of [undefined, 2]) { // a normal tick, and one that ends in a key-problem pause
    const me = await signUp(); await phone(me);
    torn.during = async () => { torn.during = null; assert.equal(await status('DELETE', '/account', me), 200); torn.ocError = broken; };
    await tick('p1');
    for (const t of ['users', 'settings', 'state', 'devices']) assert.equal(db.prepare(`SELECT count(*) n FROM ${t} WHERE uid = 'p1'`).get().n, 0, t);
  }
});

test('a phone gets alerts only for the account that signed in on it last', async () => {
  const me = await signUp(); await phone(me); await phone(owner);
  assert.deepEqual(db.prepare('SELECT uid FROM devices').all().map(r => r.uid), ['owner']);
  assert.equal(db.prepare('SELECT has_device h FROM users').get().h, 0);
  await phone(me, 'e');
  assert.equal(db.prepare('SELECT has_device h FROM users').get().h, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM devices').get().n, 2);
});

test('a stock benefit is told once per payout, and passive ones never', async () => {
  const who = await signUp(); await phone(who);
  const uid = db.prepare('SELECT uid FROM users').get().uid;
  const told = async ready => { torn.ready = ready; clock += 700; await tick(uid); return pushed.filter(p => p === 'MCS benefit is ready to collect: 100 energy' || p.includes('SYS')).length; };
  assert.deepEqual([await told(0), await told(1), await told(1), await told(0)], [0, 1, 0, 0]);
  clock += 86400;
  assert.equal(await told(1), 1);
});
