import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { signJwt } from '../src/jwt.ts';
import { layoutKey, shotKey } from '../src/layout.ts';
import { TornError, isKeyProblem, isTransient } from '../../backend/src/torn.ts';

test('service-account JWT is RS256-signed with the right claims', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const jwt = await signJwt({ client_email: 'sa@example.iam.gserviceaccount.com', private_key: pem }, 'scope-x', 1000);
  const [h, c, s] = jwt.split('.');
  const dec = (x: string) => JSON.parse(Buffer.from(x, 'base64url').toString());
  assert.deepEqual(dec(h), { alg: 'RS256', typ: 'JWT' });
  assert.deepEqual(dec(c), { iss: 'sa@example.iam.gserviceaccount.com', scope: 'scope-x', aud: 'https://oauth2.googleapis.com/token', iat: 1000, exp: 4600 });
  assert.ok(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url')));
});

test('Torn error 18 is a key problem and 24 is transient', () => {
  assert.equal(isKeyProblem(new TornError(18, 'paused')), true);
  assert.equal(isKeyProblem(new TornError(16, 'access level too low')), true);
  assert.equal(isKeyProblem(new TornError(2, 'bad key')), true);
  assert.equal(isTransient(new TornError(24, 'unavailable')), true);
  assert.equal(isTransient(new TornError(18, 'paused')), false);
  assert.equal(isTransient(new Error('network')), true);
});

test('a page layout is stored by page and width, anything else is refused', () => {
  const l = (o: object) => layoutKey(JSON.stringify({ page: 'page-crimes', width: 'fold', tree: {}, ...o }));
  assert.equal(l({}), 'layouts/page-crimes-fold.json');
  assert.equal(l({ page: '../wingman-51.apk' }), null);
  assert.equal(l({ width: '../x' }), null);
  assert.equal(l({ tree: 'x' }), null);
  assert.equal(layoutKey('not json'), null);
  assert.equal(layoutKey('null'), null);
});

test('a screenshot is stored under its player, anything that is not a JPEG is refused', () => {
  const pic = new Uint8Array([0xff, 0xd8, 0xff]), q = (s: string) => new URLSearchParams(s);
  assert.equal(shotKey('p1', q('page=gym&width=830'), pic, 5), 'shots/p1/5-gym-830.jpg');
  assert.equal(shotKey('p1', q('page=../x&width=830'), pic, 5), null);
  assert.equal(shotKey('p1', q('page=gym&width=x'), pic, 5), null);
  assert.equal(shotKey('p1', q('page=gym&width=830'), new Uint8Array([1, 2]), 5), null);
});
