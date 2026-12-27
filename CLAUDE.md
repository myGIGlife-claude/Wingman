# Wingman

Torn OC run helper: Cloudflare Workers backend + Android widget + PDA userscript. Spec: `uploads/wingman-build-spec.md`. Plan: `PLAN.md`.

## Project notes
- PUBLIC repo. Never commit keys, `google-services.json`, org names, emails or addresses.
- Torn ToS rule: API data (`api.torn.com`, read-only) and pages the player is viewing only. Never automate game actions, never call torn.com pages, never `.click()`/`.submit()`. Player taps every action.
- Backend: `cd backend && npm test` (Node 24 runs the `.ts` tests directly; no deps needed for `plan.ts`). Build target Node 22 via `tsc`. The new server (2026-11) only has Node 22 without TypeScript support (ERR_NO_TYPESCRIPT): run tests in CI or via a Node 24 binary.
- `userscript/wingman-bazaar.user.js` (bazaar Fill button) is standalone and Torn PDA only; test with `node --test userscript/wingman-bazaar.test.mjs`. PDA installs it from the raw GitHub URL on main, so raise `@version` with every change (PDA checks at most hourly, on app open/resume, and only for scripts installed by Remote URL and not edited). Torn's item market API is cached for up to an hour; bazaar prices come from weav3r.dev.
- `userscript/wingman-auction.user.js` (Wingman Gear Compare: auction house + item market vs equipped gear; keep the old file name, installed copies update from that URL) is a separate PDA script, same rules; test with `node --test userscript/wingman-auction.test.mjs`. Page selectors come from public scripts (TornTools), not yet confirmed on the real page. weav3r `ranked-weapons` ignores armor names, returns 20 at most and has no paging, so armor uses `marketplace/{id}` uids + Torn `itemdetails`.
- App display name is Wingman; Android package is `com.wingman.app`.
- Multi-user: `accounts.ts` fans /tick out over users; `store.ts` keeps the owner on legacy paths (`config/settings`, `state/current`, `devices`) and everyone else under `users/{uid}/...`. Keys are AES-GCM encrypted (`crypto.ts`, secret KEY_ENC_SECRET). YATA and restock history are shared (`shared.ts`). Sign-up is invite-only (`INVITE_CODE`).
- Backend runs on Cloudflare Workers (`worker/`, reuses `backend/src` via `build.mjs`): `cd worker && npx wrangler deploy`. Secrets live in `~/.config/wingman/worker-secrets.json` (never print). The old Cloud Run deploy scripts were removed 2026-12-20.
- Android release builds need `android/app/google-services.json` (gitignored): `cd infra; GOOGLE_APPLICATION_CREDENTIALS=$CLAUDERC_GOOGLE_ACCOUNT PROJECT=wingman-oc TOK=$(node token.mjs) node firebase.mjs`, then move it into `android/app/`.
- The website and its legal pages (business name and address) live outside this public repo, in `~/projects/wingman-site`.
- Releases: permanent signing key in `~/.config/wingman/` (never in the repo). Raise versionCode, `assembleRelease`, then `infra/release.mjs` publishes to the private bucket; the app checks `GET /update`. Debug-signed installs must be reinstalled once to move to the release key.
