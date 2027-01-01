Last updated: 2027-01-01 00:06

## Goal
Wingman (Torn OC run helper): GCP backend (tick every minute) + Android widget/FCM app + PDA userscript v1.1. Spec: `uploads/wingman-build-spec.md`. Hard rule: API-only, never automate game actions.

## Current task
v1.23: our own Torn app, replacing Torn PDA (Jonathan, 2026-12-31: he only uses PDA to run the scripts). `TornActivity` = Torn's own pages in a WebView, bottom bar on phones, side bar from 600 dp (open Fold), text size, Wingman scripts packed from /userscript, Torn key encrypted on the phone (pages only see a stand-in), widgets and alerts open here. Developer mode (Jonathan's request) sends a screenshot of each opened page to R2 `shots/<uid>/<time>-<page>-<width>.jpg`; login, settings and password pages are never sent. Checked on fold35 at open and phone width with a stand-in page: bars, fold without reload, scripts, uploads, key storage, alert link. NOT checked: real Torn login and Torn's Cloudflare "are you human" check inside our app (the test phone stayed on it; never bypass it).
v1.23 (code 52) published and worker deployed 2026-12-31 with Jonathan's OK. Works on Jonathan's phone: Torn loads, Google login accepted, and he is logged in. Screenshots and layouts arrive (first real page: travel). Seen there: the OC RUN board and Torn's chat buttons cover page content on a phone; fix in the new look. Waiting for more pages and for him to add his key in Menu > Torn key. In the code, for 1.24: developer mode skips that two-factor page (not tested on a phone yet). Next step: he picks Developer mode and plays; read the screenshots and layouts and start the new look.
Google login: Torn PDA's public docs (docs/webview/remote-debugging.md) show it runs inside its in-app browser with the normal web view name plus its own suffix, no disguise found. Ours now lets accounts.google.com load, with its pop-up window, and shows the set-a-password help only if Google refuses. Checked on small35: Google's sign-in page opens in the pop-up, Back closes it, Torn new-window links open in the app, refusal message shows. NOT checked with a real login; Google may still refuse the step after the email. Third-party apps are read for behavior only: never copy their code or keys, never push them here.

## Tasks
- [x] Backend: plan.ts + tests (11 pass)
- [x] Backend: clients, model, events, tick, routes, Dockerfile (tsc + 15 tests pass; not run live)
- [x] Userscript v1.1 written (syntax-checked only; shop-page selectors unverified)
- [x] Android app builds locally (debug APK). CI workflow added; needs GOOGLE_SERVICES_JSON_B64 secret
- [x] infra: backend deployed (Cloud Run wingman-backend, scheduler wingman-tick every min, secrets). Verified live: /tick 200, phase=home
- [x] Firebase app registered (google-services.json kept local, gitignored)
- [x] README
- [x] Backend multi-user (accounts, per-user tokens, encrypted keys, per-user data, fan-out tick, shared YATA/restock)
- [x] Public tester sign-up endpoint (/testers) + website (private repo ~/projects/wingman-site, Cloudflare Pages)
- [x] v1.15.0: Dashboard builder tabs (Layout, Travel, Bars, Cooldowns, OC, Status, Shortcuts); new optional alerts: medical/booster under 6h, abroad too long, new medal/honor, chain about to break (award/chain Torn reply shapes UNVERIFIED, no alert on missing data)
- [ ] Next from feature research: NPC loot timers (YATA /api/v1/loot reachable), stock exchange helper, faction OC readiness, trains available, inventory worth, rental filter
- [ ] Website download link: parked until launch (Jonathan, 2026-10-28). Options were Play test link / direct APK / emailed link.
- [x] v1.17.0 Account screen: invite sign-up, Torn key check (what works, Full-access warning), change key, delete account, sign out. Backend: POST /keycheck, PUT /key, GET /me. Secrets now exist; Torn key-info reply shape unverified (level shows unknown if absent)
- [ ] Web deletion link for Google Play (a page on the site that explains how to delete an account)
- [x] Own FF estimate from your attack history (ffestimate.ts): target rows show the FF you last got and a stats floor. Verified against the real API 2026-10-28 (probe-shapes.mjs): attacks (modifiers.fair_fight), battlestats (+total), key info (access_level), faction chain, medals/honors arrays.
- [x] v1.18.0 NPC attack times from Loot Rangers (api.lzpt.io/loot, live data): tile in Single/Dashboard (Loot tab) and optional alerts. Credit shown in the tile; site privacy page must list lzpt.io.
- [x] v1.18.1 chain tile shows your own hits and respect in the running chain (from your attack log). Live faction rank is NOT possible (faction/attacks returns error 7 for the owner key). v1.18.2: after a chain ends, chain tile shows LAST CHAIN rank from v2 faction/{id}/chainreport (attackers[].respect/attacks nested field names read defensively; re-run probe-shapes.mjs for the deeper shape).
- [x] v1.18.4: separate Single/Dashboard options for My chain hits, My chain respect and Last chain rank (Faction section), next to Chain watch.
- [x] v1.19.0: permanent release signing key (~/.config/wingman, backup script infra/backup-keystore.mjs, Jonathan to run), in-app updater (banner, download, install), backend GET /update and /update/apk (signed-in only, private bucket), infra/release.mjs.
- [x] v1.20.3 + site: all 15 findings from the interface review fixed (feedback toasts, named controls and labels, 44/48 px targets, plain errors, tabs keyboard pattern, pause control, contrast, wrapping menu, text sizes, heading order, wording). Not verified on a device (no emulator).
- [ ] Skipped, with reasons: YATA's own loot feed (April timestamps, stale); stock exchange benefit alerts (was: no benefit-ready info; since seen 2026-12-31, v1 user/stocks returns `benefit` {ready, increment, progress, frequency}, so this is possible now); faction OC readiness (v2 faction/crimes returns error 7 for the owner key); inventory worth (v1 inventory selection is gone, v2 shape unknown); trains available, rental filter (no verified source)
- [ ] Cloudflare Workers port in `worker/` (D1 + cron + R2 + FCM HTTP v1). Done when: local tests pass, deployed worker ticks for the owner key, Jonathan OKs pointing the app at it.
- [x] 2026-12-20 GitHub cleanup: 0 Dependabot alerts (backend lockfile refresh, wrangler 4.176.0), Android deps AGP 9.5.3 / BoM 35.3.0 / core-ktx 1.20.0 (emulator + CI green)
- [x] 2026-12-31 Ported infra/release.mjs to R2 + D1 release row (tested with --local; first real publish = 1.22, needs Jonathan's OK)
- [x] 2026-12-31 v1.22 (code 51) published to R2 + D1 and worker deployed (version 1b9e62fb, Jonathan OK; rollback: 9184ff33): Torn retired loader.php, so attack/crimes/travel links use page.php (app, alerts, userscript 1.1.5). Waiting for Jonathan to confirm on his phone
- [ ] Jonathan re-enters his FF Scouter key and settings in the app (his 2026-12-20 sign-up on the new backend started with defaults, so the attack list only uses his 10-player Torn list)
- [x] 2026-12-31 Torn API review (spec 6.29.2, 34 calls checked live): targets moved from `user/list` (removed 2027-06-01) to `user/playerlists`; error 27 inside `organizedCrime` handled (Wingman userscript 1.1.4). Nothing else Wingman uses is deprecated.
- [x] 2026-12-31 Worker deployed with that change (version 9184ff33, Jonathan OK; rollback: f691fc87)
- [ ] v1.23 Torn screen (see Current task). Done when: tests pass, seen on a small phone and the fold, Jonathan logs in and plays with it.
- [ ] New look, page by page: read saved layouts from R2 (`layouts/<page>-<phone|fold|wide>.json`, text blanked on the phone), then one stylesheet per page. Order: home, items, gym, crimes, then what Jonathan uses most. Done when: each page checked at phone and fold width and Jonathan likes it.
- [ ] App hardening (ship as v1.24): updater sha check fail-closed, drop unused REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, R8 minify, WorkManager network constraint
- [x] 2026-12-20 Removed the retired Cloud Run deploy scripts from infra/ (Jonathan OK)
- [x] 2026-12-27 Bazaar Fill userscript v1.0.0 (lowest of item market and bazaars, undercut $ or %, keep N). Buttons confirmed on Jonathan's real page. v1.1.0: settings link in the title bar, bigger movable message, choice of price sources, All button (ignores keep), long names no longer hide the buttons. v1.2.0: says when a Torn City shop pays more (v2 torn/items value.shops, checked against the real API). v1.3.0: links in that message to the shop and to a listing below the shop price (links only: Torn bans scripted buying/selling). v1.4.0: Shop deals list (weav3r /api/marketplace lowest_price + torn/items). v1.5.0: Sell to shops list (v2 user/inventory, one call per category, vs the undercut lowest bazaar price). v1.5.1: items whose shop link was tapped are hidden until inventory.timestamp is newer (Torn caches inventory 15 min; the timestamp parameter does NOT bypass it). v1.6.0: also runs on shops.php and bigalgunshop.php: Sell here panel (saved list, Sold button, auto cross-off via `.sell-items-list li[data-item]`, UNVERIFIED on the real page) and Back to my list reopens the list. v1.7.0: the panel shows on every city shop page and makes its own list if there is none from the last hour (before, it silently showed nothing); shop links from the list open in the same tab so going back returns to the list. Torn PDA's X always leaves its browser (`_exitBrowserToApp`), a script can't change that. v1.8.0: Update prices button on Manage your Bazaar (one item a second, old and new price list, leaves risky ones alone, Torn's Save Changes stays manual). Tested on a mock page only; selectors `[class*="price___"] input` and the title bar come from public scripts, UNVERIFIED on the real page. v1.9.0 (Jonathan chose it): the price to beat skips a single item more than 5% below the next listing; Torn's green/red % is against market value, not the lowest price.
- [x] 2026-12-27 Wingman Auction Item Compare userscript v1.0.0 (separate script, amarket.php): closest bazaar/item market/past auction matches vs the bid. Tested on a mock page with live API data; needs Jonathan's screenshot of the real auction page.
- [x] 2026-12-27 v2.0.0, renamed Wingman Gear Compare: vs equipped gear (user/equipment, slot from torn/{ids}/items), better/worse/lacks on every match, other running auctions, VS button on item market tiles. Tested on mock pages with live API data; real page layouts (both) still need Jonathan's screenshot.
- [x] 2026-12-27 Gear Compare v2.1.0: Jonathan found the better/worse lists confusing; now two questions (better than yours? price good?) with side-by-side tables. Auction page button and reading confirmed on his real page; item market page still needs a screenshot.
- [x] 2026-12-27 Gear Compare v2.2.0: tap a bonus for a popup with what it does, next to this item's and the equipped item's bonuses (text comes with each item from Torn; torn/itembonuses lists all).
- [x] 2026-12-27 Gear Compare v2.3.0: item market VS button (covered the picture and the eye button) is now a Compare bar under the price. Item market button and tile reading confirmed on Jonathan's real page; the new spot is tested on a mock tile only.
- [x] 2026-12-27 Gear Compare v2.4.0: "Cheaper and as good as yours" (weav3r ranked-weapons takes weaponType/minDamage/minAccuracy, sorted by price; plus Torn market and bazaars for the worn item). Plain weapons and armor only cover the worn and the tapped item.
- [x] 2026-12-27 Wingman Christmas Town userscript v1.0.0: compared the Christmas Town scripts on Greasy Fork; globe guides that follow you, mini map with chest memory, chest codes (485/504), mini-game helpers, daily tracker, finds value. Tested on a mock page at phone width; needs Jonathan's screenshot of the real page.
- [x] 2026-12-27 Wingman Christmas Town 1.1.0: big arrow to the closest thing or tapped item, seen ground on the mini map, nearby list closest first. Still needs a real-page screenshot.
- [ ] Replace Jonathan's 13 third-party PDA scripts with our own (scan 2026-12-28; write from scratch, copy no code: Merit Hunter+ is CC BY-NC-ND, FF Scouter, Bounty Hunter and Custom Gym Ratios are GPL/GNU). Each done when: tests pass, mock page checked at phone width, Jonathan confirms on the real page, then he removes the old one. Jonathan said yes to all 13 plus the popular ones (items 7-9).
  - [x] 1. Wingman Crimes 1.0.0 (2026-12-28): Pickpocket J.A.R.V.I.S. (477842) + torn-crime-crack-helper (482828) + profit per nerve. Mock page only; needs Jonathan's screenshots of Pickpocketing and Cracking.
  - [x] 2. Wingman Targets 1.0.0 (2026-12-28): FF Scouter V2 (535292) + Bounty Hunter (574289); FF numbers still come from ffscouter.com. Left out: overdose insurance (its script presses Torn's buttons), flight tracking, FF Scouter's own paid bounties, blacklist, sounds. Mock page only; needs Jonathan's screenshots of a profile, the bounties page and a war page.
  - [x] 3. Wingman Health & Gym 1.0.0 (2026-12-28): Addiction Watch (566464) + Custom Gym Ratios (544362). Left out: trend chart, company addiction forecast (Jonathan isn't in a company now; the current penalty shows if he joins one), date of last overdose, Hot Turkey/Milk Sober book advice, pop-up alerts. Items page confirmed on Jonathan's real page. 1.1.0: tap the title to fold the health panel. Still needs a screenshot of the gym.
  - [x] 4. Wingman Company 1.0.0 (2026-12-28): Company Activity (430257) + auto-stock-fill (github.com/Kwack-Kwack/pda-userscripts). Fill also counts what is in stock, so everything runs out on the same day. Mock page only; can't be confirmed until Jonathan is in a company (stock page: director only).
  - [ ] 5. Small ones: item locker (513784) into Wingman Bazaar; NPC times (486869, api.lzpt.io/loot); race presets (393632); OC role minimums (549404, reads the FORGE Google Sheet)
  - [ ] 6. Wingman Merits: Merit Hunter+ (584036)
  - [ ] 7. Jail bust odds and arson helper (arson goes into Wingman Crimes)
  - [x] 8. War page hospital timers: in Wingman Targets 1.0.0
  - [ ] 9. Stock advisor

## Decisions
- 2026-10-24: No workers attached, no gcloud/firebase CLI on server; building code myself. GCP work goes through the clauderc service account (cannot grant roles or link billing).
- 2026-10-24: GCP project `wingman-oc` created under the org via API. `wingman` was taken. Blocked on billing link by Jonathan before enabling APIs.

- 2026-10-24: Widget is tile-based and customizable (v1.2.0): backend sends `facts`, app composes tiles from Prefs layout.

- 2026-10-24: Figma designs for widget states and app screens: https://www.figma.com/design/FmUYycRA0WJanbNAgYNtxB (Wingman UI). Next: apply the look in code.

- 2026-10-28: Multi-user on Cloud Run + Firestore. Owner keeps legacy doc paths (no migration). Sign-up closed until INVITE_CODE secret exists; KEY_ENC_SECRET secret must exist first (creating secrets was blocked in auto mode; Jonathan or an allowed session creates it).

- 2026-11-27: Audit done (2 medium: /keycheck invite brute force, unbounded /register). GCP billing unlinked; Jonathan asked for the free Cloudflare backend.

- 2026-12-31: Own app = Torn's real pages in our WebView plus our own look, not rebuilt screens: the API is read-only, so playing needs Torn's pages. Claude never logs in or loads Torn pages itself; layouts are saved while Jonathan plays. Google sign-in does not work inside app web views: he logs in with email and password.

## Known issues
- Sign-up is open to anyone with the invite code (secrets created 2026-10-28; auto mode blocks secret writes from Claude, now in worker secrets). Real end-to-end sign-up with a Torn key not yet tested.
- Torn per-IP API limit with many users unverified; tick budget 22s, 6 workers (about 30-60 users per tick).
- Need from Jonathan: link billing to `wingman-oc` in console; Torn API key (Limited) via cLaudeRC. Region assumed us-east1.
