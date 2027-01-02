# Wingman

**A home-screen widget and alert system for Torn City travel runs around your Organized Crime (OC).**

Wingman watches your status, your OC timer and foreign shop stock. It tells you the next step on a widget, and pings you when something needs doing: your item is in stock, it's time to fly home, or your OC is ready. You do every action yourself.

```
┌──────────────────────────────────────┐
│ THE ZOO - NIGHT SHIFT     ● HOME     │
│ CrombieCrunch                        │
│ HEALTH ████████████  ENERGY ████████ │
│ ● JAIL · FREE   ● HOSPITAL · OK      │
│ ┌──────────────────────────────────┐ │
│ │ OC READY IN      ● FLY WINDOW OPEN│ │
│ │  [ 62:14:07 ]   [ 3d 04h ]       │ │
│ │  OC READY IN     FLY LOCKS IN    │ │
│ └──────────────────────────────────┘ │
│  [ FLY ]  [ GYM ]  [CRIMES]  [ITEMS] │
└──────────────────────────────────────┘
```

## Contents
- [What it does](#what-it-does)
- [The rules it follows](#the-rules-it-follows)
- [How it works](#how-it-works)
- [What you need](#what-you-need)
- [Setup, step by step](#setup-step-by-step)
- [Using it](#using-it)
- [Troubleshooting](#troubleshooting)
- [Cost](#cost)
- [Security](#security)
- [Develop](#develop)
- [Credits and disclaimer](#credits-and-disclaimer)

## What it does

- **Live widget** with your name, faction, health, energy, jail and hospital status.
- **OC timer** that turns green, yellow, then red as your fly window closes.
- **Fly lock.** The Fly button greys out when a round trip plus a safety buffer (90 minutes by default) no longer fits before your OC. You can't open the travel page from the widget and miss your OC by accident.
- **Quick buttons** for Fly, Gym, Crimes and Items. Each one opens the right Torn page.
- **Abroad view** with a leave-by timer next to the OC timer, your item's stock and price, how many you can buy (limited by cash, carry capacity and shelf stock), and a **BOUGHT** button.
- **Restock estimate.** When your item is sold out, Wingman shows a countdown to the likely restock. It learns each item's restock rhythm from the stock changes it sees, so the estimate improves over time.
- **In-flight view** with a landing countdown and progress bar.
- **Alerts you can switch on and off one by one:** ready to fly, landed in stock or sold out, back in stock, leave within 5 minutes, leave now, back home, OC ready, out of hospital or jail, and optionally health, energy and nerve full and drug, booster and medical cooldowns over. Find them under **Alerts** in the app.
- **Customizable layout.** Choose which bars, chips, panels and tiles show, and which quick buttons appear.
- **Torn PDA userscript** (optional) that pre-fills the buy quantity on the shop page.

## The rules it follows

Torn's scripting rules allow software to use only API data, or a page you loaded yourself and are viewing. Wingman is built around that:

- It **never travels, buys, trains, uses items or does crimes for you.** Every widget and notification button only opens a Torn page. You tap Torn's own button.
- The backend talks to Torn only through the **read-only API** (`api.torn.com`). It never calls Torn pages, never logs in, never stores cookies or sessions.
- The only other data source is the public stock export from [YATA](https://yata.yt).
- The userscript may only change what a page you're viewing shows: highlight things, scroll, and set the quantity box value. It never clicks or submits anything.

The code is written to follow these rules, but you are responsible for your own account. If you are unsure about a feature, ask Torn staff before using it.

## How it works

```
Cloudflare cron (every minute) ──► Worker "wingman" ──► api.torn.com  (your key, read-only)
                                        │  │         └► yata.yt       (public stock data)
                                        │  └─ D1 database (settings, state, devices), R2 (app updates)
                                        └─ Firebase Cloud Messaging ──► your phone (widget + alerts)

Widget / notification button ──► opens a Torn page in Wingman (or Torn PDA) ──► you tap Torn's own button
```

- **worker/** is the server, on Cloudflare Workers. Every minute it reads your Torn data, works out the next step, and pushes updates only when something changed.
- **backend/** holds the logic the server uses (planning, alerts, parsers), with its tests.
- **android/** is the widget, alerts and settings screen.
- **userscript/** is the optional Torn PDA script.
- **infra/** has helper scripts for the setup steps below.

## What you need

- A free **Cloudflare account** for the server, and a free **Google account** for Firebase (it delivers the notifications). No billing account is needed.
- A computer or cloud terminal with **Node.js 22+** and **git**, once, to deploy the server.
- A **Torn API key** with *Limited Access* (create one at Torn → Settings → API Keys).
- An **Android phone** (Android 8+).
- A **GitHub account**, to build the app.
- Optional: [Torn PDA](https://www.tornpda.com) for the userscript.

## Setup, step by step

### 1. Fork the repository
On GitHub, tap **Fork** on this repository. You will build your own copy of the app from your fork.

### 2. Create the Firebase app (for notifications)
1. Open the [Firebase console](https://console.firebase.google.com) and tap **Add project**.
2. Tap **Add app → Android**. The package name must be exactly `com.wingman.app`. Skip the other steps.
3. In **Project settings → Your apps**, download **google-services.json**.
4. In **Project settings → Service accounts**, tap **Generate new private key**. Keep this file secret: it lets the server send notifications.

### 3. Deploy the server

```bash
git clone https://github.com/YOUR-GITHUB-NAME/Wingman.git && cd Wingman/worker && npm ci
npx wrangler login
npx wrangler d1 create wingman                      # put the printed id into wrangler.jsonc (database_id)
npx wrangler d1 execute wingman --remote --file schema.sql
npx wrangler r2 bucket create wingman-releases      # turn on R2 once in the Cloudflare dashboard first
npx wrangler deploy                                 # prints the server's address
```

Then set the secrets. Each command asks for the value:

```bash
for s in TORN_KEY APP_SECRET TICK_SECRET KEY_ENC_SECRET FCM_SERVICE_ACCOUNT; do npx wrangler secret put $s; done
```

- `TORN_KEY`: your Limited Access key. It stays on the server.
- `APP_SECRET`: what the app uses to talk to your server. Make one with `openssl rand -hex 32`.
- `TICK_SECRET` and `KEY_ENC_SECRET`: two more random values, made the same way. Keep `KEY_ENC_SECRET`: it encrypts other players' keys.
- `FCM_SERVICE_ACCOUNT`: the private key file from step 2, as one line.
- Optional: `INVITE_CODE` lets other players sign up with that code. `FFSCOUTER_KEY` is for [the attack list](#the-attack-list).

Open the server's address with `/health` behind it. It should show `{"ok":true}`. More detail is in [worker/README.md](worker/README.md).

### 4. Build the app on GitHub
1. In your fork, open **Settings → Secrets and variables → Actions → New repository secret**.
2. Name it `GOOGLE_SERVICES_JSON_B64`. For the value, run `base64 -w0 google-services.json` and paste the output.
3. Put your server's address in `android/app/build.gradle.kts` (`DEFAULT_BACKEND`), or type it in the app in step 5.
4. Open **Actions → Android → Run workflow**.
5. When it turns green, open the run, scroll to **Artifacts**, and download **wingman-debug-apk**. Unzip it and install the `.apk` (allow installs from your browser if Android asks).

### 5. Connect the app
1. Open Wingman and allow notifications.
2. Tap the version number seven times to show the connection settings. Enter your server's address and your **APP_SECRET**, then tap **Connect and load**. The status line should say "Connected."
3. Open the **Trip** section and pick your **destination** and **item**. The item list shows each item's current stock and price.
4. Open **Timing** and set how long you stay abroad, shopping and safety minutes, and how many items you can carry, then tap **Save settings**. Open **Alerts** to choose which alerts you want.
5. Open **Tools** and tap **Test notification (this phone)**. If nothing appears, see [Troubleshooting](#troubleshooting).
6. In **Tools**, tap **Battery: set Unrestricted** and set Wingman to **Unrestricted**. On Samsung, also add it to **Never sleeping apps**. Otherwise Android may stop background updates.

### 6. Add the widgets
Long-press your home screen, tap **Widgets** and find **Wingman**. There are nine, so use only the ones you want:

| Widget | Shows | Good size |
|---|---|---|
| **Wingman** (all-in-one) | Everything, in a layout you choose | tall, 4 wide |
| **Wingman · Status** | Name, faction, health, energy, nerve, jail and hospital | 4×3 |
| **Wingman · OC** | OC timer and when the fly window closes | 4×3 |
| **Wingman · Trip** | Landing, leave-by and OC timers, the next trip, and the Fly or Buy button | 4×4 |
| **Wingman · Stock** | Your item's stock, price and restock estimate | 4×3 |
| **Wingman · Actions** | Buttons you choose for each widget (Fly, Gym, Crimes, Items, Spin the wheel, your own). A row when wide; stretch it to one column and the buttons stack vertically | 1×2 up to 4×1 |
| **Wingman · Targets** | Scrollable attack list: offline players you can beat, with difficulty badges, plus your energy and hospital status on top | 3×5 |
| **Wingman · Single** | One thing per widget, chosen when you add it: your location (in Torn, abroad or flying, with landing ETA), OC countdown, Xanax, addiction, energy, nerve, health, hospital, jail, cooldowns, cash, or a shortcut button (Gym, Fly, Crimes, Items, Spin the wheel, your own). Add as many as you like | 2×2 and up |
| **Wingman · Dashboard** | Build your own: OC countdown, bars, Xanax cooldown, addiction watch, hospital and shortcut buttons (Gym, Fly, Crimes, Items, Spin the wheel, your own Torn pages) | 3×4 |

**Foldable phones:** the focused widgets can be as narrow as three columns, so on a Fold's inner screen you can put the Dashboard on one side and the Targets list on the other.

The all-in-one and Dashboard widgets open an editor when you add them (reopen it any time from the app's **Widget layout** button).

### 7. Optional: the Torn PDA userscript
In Torn PDA, add `userscript/wingman.user.js` as a user script. It pre-fills the quantity box on the foreign shop. It never presses Buy. In its ⚙ panel you can enter your service URL and app secret to keep settings in sync with the app.

`userscript/wingman-bazaar.user.js` is a separate script for selling. On Torn's "Add items to your bazaar" page it puts **Fill** and **All** buttons on each item. Both find the lowest price in the places you pick (other players' bazaars from weav3r.dev, the item market, the item value) and take off your undercut in $ or %. A single item listed more than 5% below the next listing is skipped, so one cheap sale doesn't drag your price down. Fill enters every copy except the number you keep; All enters every copy. If a shop in Torn City pays more than that price, it names the shop and what it pays, and needs a second tap to fill anyway. The message links to that shop and, when someone is selling below the shop's price, to that listing. **Shop deals** in the title bar lists every item selling in bazaars for less than a Torn City shop pays; tap one to see the sellers. **Sell to shops** checks your own inventory (Torn's API) and lists what a Torn City shop pays more for than your bazaar would, best total first; tap one to check the live price and get the shop link. Every city shop page has a panel that lists everything to sell there, however you got to the shop, and crosses items off as they go; **Back to my list** (or going back) reopens the full list. Torn PDA's own ✕ always closes its whole browser. On "Manage your Bazaar", **Update prices** reprices everything already listed the same way (about one item a second), shows each old and new price, and leaves alone anything risky: special bonuses, a city shop that pays more, or a price under half of yours or the market value. Nothing is saved until you tap Torn's Save Changes. You do the buying and selling yourself. Change this with the ⚙ Settings link in the page's title bar. You still tap Torn's own button to add the items.

`userscript/wingman-auction.user.js` (Wingman Gear Compare) puts a **Compare** button on each weapon and armor piece in the auction house and on the item market. It has three parts. "Is it better than yours?" shows the item side by side with what you have equipped in that slot, with the higher number marked. Tap any bonus to see what it does next to the other item's bonus. "Cheaper and as good as yours" lists weapons in the same slot that cost less than this one and match or beat your equipped one (for armor, only the piece you wear and the one you tapped are searched). "Is the price good?" shows what the closest matches (same item and bonus) cost in bazaars and on the item market, in other auctions running now, and in past auction sales. It never bids or buys.

`userscript/wingman-christmas.user.js` (Wingman Christmas Town) adds a panel above the Christmas Town map. On a snow globe map it shows the steps to the globe, with directions, and moves on as you walk. A big arrow points at the closest thing you can use, or the next globe step; tap anything in the nearby list to point it there instead. The arrow is a straight line and doesn't know about walls. A mini map shows the ground you have seen, chests you passed and the way to go. It works out combination chest codes from your guesses (485 of the 504 codes open within the four tries), helps with the mini-games, and counts your steps, wins and finds with their market value. It reads what Torn already sends to the page. It never moves, clicks, types or guesses for you. Turn off other Christmas Town helpers so they don't draw over each other.

`userscript/wingman-crimes.user.js` (Wingman Crimes) helps on the crimes page. Pickpocketing: each target is marked Best, Easy, Too hard or Avoid for your skill. Cracking: every empty slot shows the most likely letter from a public list of common passwords, the best slot to try is gold, and wrong guesses are remembered. Most crimes also show the average profit per nerve from Emforus' public sheet. The first visit to Cracking downloads about 10 MB, which is then kept for a month. It never clicks or types for you.

`userscript/wingman-targets.user.js` (Wingman Targets) helps you pick fights. Player names show a fair fight number or a stat estimate from ffscouter.com, once you choose a key for that site in its Settings. The bounties page gets a list of bounties you can claim now or soon, and a watch list that tells you on any Torn page when a target leaves hospital. The war page gets hospital countdowns, travel destinations, sorting and filters. The Attack buttons are plain links; it never attacks for you.

`userscript/wingman-health.user.js` (Wingman Health & Gym) adds a panel to your items, hospital and rehab pages: stat loss from addiction, about how many rehabs (and dollars) or days of waiting bring it down, about how much more Xanax is safe for your education course, the three cooldowns, Xanax taken this week, and in hospital the med items that get you out with the least cooldown. Tap the panel's title to fold it; it stays that way. The education page shows a warning when addiction is high. On the gym page you pick the specialist gyms you want, and every stat says how much you can still train before you lose one, or how much you need to open it. Torn hides addiction points, so rehab, waiting and Xanax figures are players' estimates. It never trains or uses an item for you.

`userscript/wingman-company.user.js` (Wingman Company) adds a Fill button to your company's stock page. One tap types the order amounts so the free storage is used up and everything you sell runs out on the same day, going by yesterday's sales and what is in stock. You check the amounts and order yourself. On the employees page, every row says how long ago that person was active (yellow after a day, red after two), with the ones away listed at the top.

`userscript/wingman-city.user.js` (Wingman City Items) highlights the items lying on your city map and shows how many there are and what they are worth together. **Show list** names each one with its market value. You pick them up yourself.

`userscript/wingman-lock.user.js` (Wingman Item Lock) puts a lock on every item you can add to the item market or your bazaar. A locked item can't get an amount or a price there until you unlock it. All copies of an item share one lock.

`userscript/wingman-race.user.js` (Wingman Race Presets) saves the custom race form and fills it in again with one tap. You start the race yourself.

`userscript/wingman-merits.user.js` (Wingman Merits) lists the honors and medals you are closest to on your awards page, with how much is left for each. Tap the title to fold it; it stays that way.

`userscript/wingman-jail.user.js` (Wingman Jail) shows how hard each player in jail is to bust and can put the easiest first. The number is level x (hours left + 3), a formula from players; Torn doesn't show the real odds. You press Bust yourself.

`userscript/wingman-stocks.user.js` (Wingman Stocks) shows which stock benefits are ready, when the next ones come, and which benefit pays itself back soonest for the money you want to spend. It never buys or sells.

`userscript/wingman-oc.user.js` (Wingman OC Roles) shows the lowest success chance each organized crime role asks for, from the public FORGE sheet, next to the chance on Torn's page. You join a role yourself.

In arson, Wingman Crimes says what each job asks for, which materials fit and how long you have until the firefighters come. Wingman Health & Gym shows your own overdose rate; nobody can see the next overdose coming, because every dose is a new roll.

Every Wingman panel on a Torn page folds to one line with a tap on its title, and stays that way.

## Using it

| You see | It means | What you do |
|---|---|---|
| Green OC timer, FLY enabled | Plenty of time | Tap **FLY** to open the travel page, then tap Torn's Travel button |
| Yellow, FLY WINDOW CLOSING | Last chance for a round trip | Go now or skip this run |
| Red, **FLY ✕** | A round trip no longer fits | Stay in Torn. The button won't open the travel page |
| ABROAD panel | You've landed | Check stock, tap **BUY MAX** to open the shop, buy in Torn, then tap **BOUGHT** |
| RESTOCK ETA | Item is sold out | Wait, or watch the countdown. It is an estimate |
| Leave-by timer red | You must leave to make the OC | Tap **FLY HOME** |

**Layout.** In **Widget layout** you can turn health, energy, nerve, jail, hospital and the OC panel on or off, add extra tiles (trip, stock, buy max, next step, cash, cooldowns), and pick which quick buttons appear.

**Restock estimates.** Torn doesn't publish restock times. Wingman records stock changes for every foreign item and estimates the next restock from the usual gap between past ones. It needs two restocks of an item before it can estimate, and it is only as accurate as the player-reported data it sees.

## The attack list

The **Wingman · Targets** widget reads your in-game **Target list** (add players there in Torn as usual) and shows the ones worth hitting:

- **Offline** for at least the time you choose (default 60 minutes).
- **Not too strong.** Other players' battle stats are private, so strength is judged by **level**: their level must be at most yours plus a margin you set (default 0, meaning your level or lower; use a negative number to be stricter). Level is only a rough guide, so check a target before you attack.
- Only players you can attack right now (**Okay**). Players in hospital, jail, abroad or in federal jail are left out.
- Most recently active first, so long-abandoned accounts sink to the bottom.

### Optional: all offline players, with difficulty (FF Scouter)

Your Target list is short. For **every offline player ranked by difficulty**, Wingman can use [FF Scouter](https://ffscouter.com), a community service that estimates each player's strength and gives a fair-fight (FF) score. Each row then shows a badge: **green is easy, yellow is fair, red is hard**, plus the estimated stats.

**This sends a key to a third-party site.** Only turn it on if you are happy with that:

1. In Torn, create a **separate API key with Public access only**. Do not use your main key.
2. Register that key at [ffscouter.com](https://ffscouter.com) (follow their sign-up).
3. Store it on the server: `cd worker && npx wrangler secret put FFSCOUTER_KEY`. Players who signed up with an invite code enter theirs in the app instead.
4. In the app, open **Targets**, switch **Use FF Scouter** on and choose the difficulty to show (fair-fight score) (default 2.0; lower means weaker targets).

Wingman asks FF Scouter every two minutes for players at your chosen difficulty and the two steps below it (so you see a mix, easiest first), keeps the ones offline long enough, then looks up each one's public profile through the Torn API to check they can be attacked. The widget list scrolls, so every match is reachable. FF Scouter has its own rate limits and terms. If it is off or the key is missing, the widget falls back to your Target list.

Tap a row to open that player's attack page. **You press Torn's own Attack button**: Wingman never attacks for you. Set the filters in the app under **Targets**.

## Troubleshooting

- **"Could not reach backend" in the app.** Check the server's address and that the secret is exactly the `APP_SECRET`. Open the address with `/health` behind it in a browser; `{"ok":true}` means the server is reachable.
- **Widget says SET UP.** The app isn't connected yet, or the first update hasn't arrived. Tap ⟳ on the widget.
- **No notifications.** Tap **Test notification (this phone)**. If it says notifications are blocked, enable them in Android settings. If the local test works but pushes don't, check the Firebase package name is exactly `com.wingman.app` and your `GOOGLE_SERVICES_JSON_B64` secret is correct, then rebuild the app.
- **Stock shows "seen 40m ago".** Nobody has reported that shop recently. The data is player-reported, and refresh can't make it newer than the last report.
- **Torn API key problem alert.** Your key was rejected or has too little access. Create a new Limited key and run `npx wrangler secret put TORN_KEY` in `worker/`.
- **Changed the code.** Run `npx wrangler deploy` in `worker/`.
- **Nothing updates.** In `worker/`, run `npx wrangler tail` and watch a minute go by: each check logs one line.

## Cost

The server is sized for Cloudflare's free plan, for up to about 30 players (see [worker/README.md](worker/README.md)). Notifications through Firebase are free. Free limits change, so check the current pricing pages.

## Security

- Your Torn API key is a secret on the server. The app can also keep a key for its scripts, encrypted on your phone. No key is ever in this repository.
- The app and the userscript send `APP_SECRET` in a header. With it, someone could change your Wingman settings or send test pushes, but not touch your Torn account.
- The userscript stores the secret in the page's local storage on torn.com, where other userscripts can read it. Only install userscripts you trust, or skip syncing from the script.
- To change a secret: run `npx wrangler secret put <NAME>` in `worker/` and update the app.
- Never commit `google-services.json` or any key. This repository's `.gitignore` already excludes them.

## Develop

```bash
(cd backend && npm ci && npm test)      # Node 24
(cd worker && npm ci && npm test)       # the whole server against a fake Torn
cd android && ./gradlew :app:testDebugUnitTest :app:assembleDebug
```

- Planning logic is in `backend/src/plan.ts`, with tests in `plan.test.ts`. The fly lock and OC colors on the phone are tested in `android/app/src/test`.
- Releases are tagged (`v1.5.1` and so on). The app shows its version on the settings screen.
- `infra/` holds the few remaining helper scripts that call Google's APIs (Firebase config, key backup), and the ones that publish a release.

## Credits and disclaimer

Foreign stock data comes from [YATA](https://yata.yt), a community project. Restock estimates are learned from the stock changes Wingman sees.

Wingman is an unofficial community tool. It is **not affiliated with or endorsed by Torn**. You use it at your own risk and are responsible for following Torn's rules.

## Release signing and in-app updates

- The permanent release key lives outside the repo, in `~/.config/wingman/` (`wingman-release.jks` and `signing.properties`, mode 600). Back it up with `infra/backup-keystore.mjs`. If it is lost, no update can be installed over an existing install.
- GitHub Actions builds every push: a debug APK and an unsigned release APK. Raise `versionCode` first, every release.
- Publish main's newest green build for the app's "Update available" banner: `infra/ship.sh "<notes>"`. It downloads the unsigned APK, signs it with the key above and runs `infra/release.mjs` (needs `gh` and `wrangler` signed in). Updates are served only to signed-in players, from a private bucket through the backend.
- Android always asks the player to tap Install. A debug-signed install cannot be updated by a release-signed APK, so move to the release key once with an uninstall and reinstall.
