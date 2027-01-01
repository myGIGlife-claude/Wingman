// Bundles the Worker with the shared logic from backend/src.
import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// --node: a Node build for the tests and scripts/cpu.mjs, with cloudflare:workers replaced by a shim.
const node = process.argv.includes('--node');
await build({
  entryPoints: [resolve(here, 'src/index.ts')],
  outfile: resolve(here, node ? 'dist/node.mjs' : 'dist/index.js'),
  bundle: true, format: 'esm', target: 'es2024', platform: node ? 'node' : 'neutral', logLevel: 'warning',
  external: ['node:*', ...(node ? [] : ['cloudflare:*'])],
  ...(node ? { alias: { 'cloudflare:workers': resolve(here, 'scripts/workers-shim.mjs') } } : {}),
});
