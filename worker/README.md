# Wingman backend on Cloudflare Workers

A port of `backend/` (Cloud Run + Firestore + FCM + Cloud Scheduler) to one Cloudflare Worker on the **free plan**:
D1 replaces Firestore, R2 holds release APKs, FCM is called over HTTP v1, and a cron trigger replaces Cloud Scheduler.

Routes, headers (`x-wingman-key`, `x-tick-key`, `x-invite-code`), status codes and JSON bodies match `backend/src/app.ts`,
so the Android app and the userscript need only the new base URL. New: a public `GET /health`.

## How it is built

`build.mjs` bundles `src/index.ts` with esbuild. Backend files import `./store.ts`, `./shared.ts`, `./fcm.ts` and `./torn.ts`
by relative path. The build swaps those for the versions in `src/`, so `tick.ts`, `plan.ts`, `model.ts`, `events.ts`,
`more*.ts`, `ff*.ts`, `chain*.ts`, `keycheck.ts`, `crypto.ts` and the rest of `backend/src` run unchanged.

| File | Replaces | Notes |
|---|---|---|
| `src/index.ts` | `app.ts`, `server.ts`, `accounts.ts` | Plain fetch router (no framework), cron handler, per-player tick |
| `src/store.ts` | `store.ts` (Firestore) | D1. Owner is uid `owner`; settings/state are JSON text |
| `src/shared.ts` | `shared.ts` (Firestore) | Shared YATA, restock history, NPC loot, gyms, calendar, bounties, stocks in the `shared` table |
| `src/fcm.ts`, `src/jwt.ts` | `fcm.ts`, `firebase.ts` | FCM HTTP v1, OAuth token from an RS256 JWT signed with Web Crypto, cached in memory and D1 |
| `src/torn.ts` | `torn.ts` (re-exports it) | Torn error 18 is a key problem, 24 is transient |

`crypto.ts` runs as is through `nodejs_compat` (`node:crypto` AES-256-GCM), so keys encrypted by the Cloud Run backend
decrypt with the same `KEY_ENC_SECRET`.

### The tick

Every minute the cron handler:
1. takes a lease in D1 (`shared.tickLease`, expires on its own after 50 s; one write a minute),
2. refreshes the shared data once (YATA, loot, gyms, calendar, bounties, stocks),
3. lists due players (`active = 1 AND has_device = 1 AND backoff_until <= now`, plus the owner),
4. calls `POST /internal/tick` once per player through the `SELF` service binding. Each call is its own Worker invocation,
   so each player's tick gets its own CPU and subrequest budget.

The free plan allows 32 Worker invocations per request, so one cron reaches at most 30 players. Beyond that a rotating
window of 30 is ticked each minute, so every player is still ticked, just less often (every `ceil(N/30)` minutes).

Inside a player's tick, outside calls (Torn, YATA, FF Scouter) stop at 40 per invocation, so the FCM calls at the end
always fit under the 50-subrequest limit. When the budget runs out, the optional parts (for example FF Scouter profile
lookups) are skipped for that minute, just like a network error.

### Changes from the Cloud Run version (audit fixes)

- `/keycheck` without a signed-in player counts the attempt in the same per-IP bucket as `/signup` (10 an hour) **before**
  it compares the invite code. The client IP comes from `CF-Connecting-IP`.
- Rate limits live in D1 (`ratelimit` table), so they hold across isolates. Cloud Run kept them in memory.
- `POST /register` checks the FCM token (string, 32 to 4096 URL-safe characters or `:`), and keeps at most 5 devices per
  player (oldest dropped).
- `POST /test` allows 1 test notification per 30 s per player (429 otherwise).
- A key problem (Torn errors 2, 10, 13, 18) backs the player off for 10 minutes instead of switching the account off for
  good. `PUT /key` and signing up again clear it.
- Fewer D1 writes: `lastTickAt` is no longer written each tick, state is saved only when it changed (as before), shared rows
  are written only when their content changed, the tick lease is never released (it expires), and players whose last FCM
  token died stop being ticked (`has_device = 0`) until the app registers again.

## Free-plan limits this design is sized for

Checked 2026-11-27 against the pages linked.

| Limit (Workers Free) | Value | Source |
|---|---|---|
| CPU time per HTTP request | 10 ms | https://developers.cloudflare.com/workers/platform/limits/ |
| CPU time per Cron Trigger | 10 ms ("occasional overruns" tolerated, sustained overruns end with error 1102) | same |
| Cron Trigger wall time | 15 min | same |
| Subrequests per invocation | 50 external; 1,000 to Cloudflare services (D1, R2, KV) | same |
| Simultaneous outgoing connections | 6 per request (service binding calls do not count) | same; https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/ |
| Worker invocations per request | 32 (each service binding call counts) | https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/ |
| Requests per day | 100,000 (resets 00:00 UTC). Service binding calls "do not incur additional request fees" | https://developers.cloudflare.com/workers/platform/pricing/ |
| Cron Triggers per account | 5 | https://developers.cloudflare.com/workers/platform/limits/ |
| Memory | 128 MB per isolate | same |
| D1 rows read | 5,000,000 / day (scanned rows) | https://developers.cloudflare.com/d1/platform/pricing/ |
| D1 rows written | 100,000 / day (an index on a written column adds a write) | same |
| D1 storage | 5 GB total, 10 databases | same; https://developers.cloudflare.com/workers/platform/pricing/ |
| D1 over the daily limit | queries fail until 00:00 UTC | https://developers.cloudflare.com/d1/platform/pricing/ |
| Queues | on Free: 10,000 operations/day, 24 h retention | https://developers.cloudflare.com/queues/platform/pricing/ |
| R2 | 10 GB-month storage, 1 M Class A, 10 M Class B ops/month, free egress | https://developers.cloudflare.com/r2/pricing/ |

Why not Queues: one message per player per minute is at least 3 operations (write, read, delete), so 10,000 a day covers
only about 2 players. Service bindings cost nothing extra.

Not stated on those pages (check after the first deploy in the dashboard's Workers Logs, outcome `exceededCpu`):
whether a service-binding callee gets its own 10 ms and 50 subrequests (the pages say limits are "per invocation" and that
each binding call is an invocation), and whether binding calls count toward the 100,000 requests a day.

## Estimated fit (measured locally, see "Testing")

Per player ticked every minute:

| Resource | Per player per day | Fixed per day | Free limit | Players |
|---|---|---|---|---|
| D1 writes | ~1,440 (state changes almost every tick) | ~4,700 (YATA, history, lease, bounties, stocks, FCM token) | 100,000 | ~65 |
| D1 reads | ~10,000 to 20,000 (5 to 12 rows a tick, plus the due-player scan) | small | 5,000,000 | 250+ |
| Requests | 1,440 if binding calls count, else 0 (cron: 1,440 fixed) | 1,440 + app traffic | 100,000 | ~65 if they count |
| CPU per tick | ~7 to 8 ms warm, ~80 ms in a cold isolate (Node estimate) | | 10 ms | tight |
| Invocations per cron | 1 | 1 | 32 | 30 per minute |

So: **up to 30 players get a true once-a-minute tick**. From 31 to about 60 the rotation slows each player to every 2
to 3 minutes, and around 65 the D1 write limit runs out. CPU is the real risk: a warm tick sits just under 10 ms, so
a busy tick (FF Scouter list, many alerts) can exceed it. If the dashboard shows `exceededCpu` often, the smallest fixes
are, in order: Workers Paid ($5/month: 30 s CPU, 10,000 subrequests, far larger D1 quotas), or a 2-minute tick on the
free plan (`"crons": ["*/2 * * * *"]`), which halves writes and requests.

## Secrets

Set each with `npx wrangler secret put <NAME>` (it prompts for the value; never put values in files or arguments).

| Name | Needed | What |
|---|---|---|
| `TICK_SECRET` | yes | Protects `POST /tick` and the internal per-player tick |
| `APP_SECRET` | for the owner | The owner's shared app key |
| `KEY_ENC_SECRET` | for accounts | AES-GCM secret for stored Torn / FF Scouter keys; use the same value as on Cloud Run to keep existing encrypted keys |
| `INVITE_CODE` | for sign-up | Invite code; sign-up is closed without it |
| `TORN_KEY` | yes | Owner's Torn key; also used for shared data (gyms, calendar, bounties, stocks) |
| `FFSCOUTER_KEY` | optional | Owner's FF Scouter key |
| `FCM_SERVICE_ACCOUNT` | for push | The Firebase service-account JSON (one line). Without it pushes are skipped with a log line |

`FCM_VALIDATE_ONLY` (local only, in `.dev.vars`): FCM validates messages without delivering them.

## Local development

```sh
cd worker
npm ci
npm run db:local                      # creates the tables in the local D1
cp .dev.vars.example .dev.vars        # then fill in; .dev.vars is gitignored
npm run dev                           # wrangler dev --local --test-scheduled on :8787
curl "http://localhost:8787/__scheduled?cron=*+*+*+*+*"   # runs the cron handler once
npm test                              # unit tests (runs Node 24 through npx)
```

## Deploy (not done yet)

```sh
cd worker && npm ci
npx wrangler login
npx wrangler d1 create wingman                      # put the printed id into wrangler.jsonc (database_id)
npx wrangler d1 execute wingman --remote --file schema.sql
npx wrangler r2 bucket create wingman-releases      # R2 must be enabled once in the dashboard
for s in TICK_SECRET APP_SECRET KEY_ENC_SECRET INVITE_CODE TORN_KEY FFSCOUTER_KEY FCM_SERVICE_ACCOUNT; do npx wrangler secret put $s; done
npx wrangler deploy
```

Then point the app and the userscript at the `workers.dev` URL (or a custom domain), and turn off Cloud Scheduler.

### Publishing a release

`infra/release.mjs` still writes Firestore and GCS. On Workers, upload the APK to R2 and record it in D1:

```sh
npx wrangler r2 object put wingman-releases/wingman-<code>.apk --file app-release.apk --remote
npx wrangler d1 execute wingman --remote --command "INSERT INTO shared (k, json, at) VALUES ('release', json('{\"code\":<code>,\"name\":\"<name>\",\"size\":<bytes>,\"sha\":\"<sha256>\",\"object\":\"wingman-<code>.apk\",\"notes\":\"<notes>\"}'), unixepoch()) ON CONFLICT(k) DO UPDATE SET json = excluded.json, at = excluded.at"
```

## Testing

What was run locally on 2026-11-27 (wrangler 4.160.1, `wrangler dev --local`, real Torn key, local D1/R2):

- Every route: health, sign-up (bad invite 403, good invite returns a token), `/me`, `/settings` (unknown fields dropped,
  partial `alerts` merged), `/register` (bad token 400; 7 tokens leave the newest 5), `/state` (full widget model),
  `/items`, `/test` (second call within 30 s is 429), `/update` and `/update/apk` (bytes and headers from local R2, 401
  without a key), signed-in `/keycheck`, `PUT /key`, `DELETE /account`, unknown route 404, bad JSON 400.
- `/keycheck` without a key: attempts 9 and 10 return 429 (shared bucket with the 2 sign-ups before them), and `/signup`
  from that address is then 429 too.
- Cron (`/__scheduled`): shared data warmed, owner and player ticked through `SELF`, each state row gets a `model`.
- Key problem: a broken stored key gives `{"ok":false,"note":"key problem"}` and a 10-minute `backoff_until`; `PUT /key`
  clears it and the next tick is ok.
- FCM with a real service account and `FCM_VALIDATE_ONLY=1`: token minted (cached 3,599 s), FCM answered
  `404 UNREGISTERED` for the dummy tokens, those devices were deleted and the player stopped being ticked.

CPU estimate (`scripts/cpu.mjs`): records one real tick's responses, then replays them under Node against a copy of the
local D1 file, with the database restored before each run.

```sh
node build.mjs --node
node scripts/cpu.mjs record <uid> /path/to/d1-copy.sqlite   # needs network once
RUNS=4 node scripts/cpu.mjs replay <uid> /path/to/d1-copy.sqlite
```

Result for a real player: ~80 ms on the first run (cold JIT), then 7 to 8 ms per tick (wall time of a single-threaded
run; process CPU shows up to 15 ms including Node's background threads). This includes node:sqlite work that is I/O
time on Workers, so the Workers figure should be a little lower. The local `wrangler dev` inspector cannot measure this:
it counts network waits as time in `fetch`. Hot spot worth fixing in `backend/src/settings.ts`: `validTz` builds an
`Intl.DateTimeFormat` on every `getSettings`, about 1 ms per tick.
