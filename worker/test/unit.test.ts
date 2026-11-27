import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { signJwt } from '../src/jwt.ts';
import { TornError, isKeyProblem, isTransient } from '../src/torn.ts';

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
  assert.equal(isKeyProblem(new TornError(2, 'bad key')), true);
  assert.equal(isTransient(new TornError(24, 'unavailable')), true);
  assert.equal(isTransient(new TornError(18, 'paused')), false);
  assert.equal(isTransient(new Error('network')), true);
});
