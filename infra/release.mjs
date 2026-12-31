// Publishes a signed APK as the newest app update: uploads it to the private R2 bucket and records the version in D1.
// Players get it through the app (signed-in only). Usage:
//   node release.mjs <apk> <versionCode> <versionName> "<notes>" [--local]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
const args = process.argv.slice(2), where = args.includes('--local') ? '--local' : '--remote';
const [apk, code, name, notes = ''] = args.filter(a => a !== '--local');
if (!apk || !/^\d+$/.test(code ?? '') || !name) { console.error('Usage: node release.mjs <apk> <versionCode> <versionName> "<notes>" [--local]'); process.exit(1); }
const bytes = readFileSync(apk), object = `wingman-${code}.apk`;
const row = JSON.stringify({ code: Number(code), name, size: bytes.length, sha: createHash('sha256').update(bytes).digest('hex'), object, notes });
const wrangler = (...a) => execFileSync('npx', ['wrangler', ...a, where], { cwd: resolve(import.meta.dirname, '../worker'), stdio: 'inherit' });

// The file goes up first, so the version is only announced once it can be downloaded.
wrangler('r2', 'object', 'put', `wingman-releases/${object}`, '--file', resolve(apk));
wrangler('d1', 'execute', 'wingman', '--command', `INSERT INTO shared (k, json, at) VALUES ('release', '${row.replaceAll("'", "''")}', unixepoch()) ON CONFLICT(k) DO UPDATE SET json = excluded.json, at = excluded.at`);
