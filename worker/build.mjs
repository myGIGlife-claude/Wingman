// Bundles the Worker. Backend files import ./store.ts, ./shared.ts, ./fcm.ts and ./torn.ts by relative path;
// those four are swapped for the Workers versions in src/ so the rest of backend/src runs unchanged.
import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const backend = resolve(here, '../backend/src');
const swap = { './store.ts': 'store.ts', './shared.ts': 'shared.ts', './fcm.ts': 'fcm.ts', './torn.ts': 'torn.ts', './firebase.ts': 'empty.ts' };

// --node: a Node build for scripts/cpu.mjs, with cloudflare:workers replaced by a shim.
const node = process.argv.includes('--node');
await build({
  entryPoints: [resolve(here, 'src/index.ts')],
  outfile: resolve(here, node ? 'dist/node.mjs' : 'dist/index.js'),
  bundle: true, format: 'esm', target: 'es2024', platform: node ? 'node' : 'neutral', logLevel: 'warning',
  external: ['node:*', ...(node ? [] : ['cloudflare:*'])],
  ...(node ? { alias: { 'cloudflare:workers': resolve(here, 'scripts/workers-shim.mjs') } } : {}),
  plugins: [{
    name: 'workers-swap',
    setup(b) {
      b.onResolve({ filter: /^\.\/(store|shared|fcm|torn|firebase)\.ts$/ }, a =>
        resolve(a.resolveDir) === backend ? { path: resolve(here, 'src', swap[a.path]) } : undefined);
    },
  }],
});
