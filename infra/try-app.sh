#!/usr/bin/env bash
# Walks through the app on a running emulator (GitHub Actions job "phone"): menu, adding a Greasy Fork script, its details, and the page bridge.
# Usage: infra/try-app.sh <apk> <folder for the pictures>
set -uo pipefail
apk=$1 out=$2; mkdir -p "$out"; fails=0
dump() { adb shell uiautomator dump /data/local/tmp/w.xml >/dev/null 2>&1; adb shell cat /data/local/tmp/w.xml 2>/dev/null; }
shot() { adb exec-out screencap -p > "$out/$1.png"; }
fail() { echo "FAIL: $1"; fails=$((fails + 1)); shot "fail-$fails"; dump | grep -oE ' text="[^"]+"' | head -30; }
spot() { dump | python3 -I -c '
import re, sys
for n in re.findall(r"<node[^>]*>", sys.stdin.read()):
    g = lambda k: (re.search(" " + k + "=\"([^\"]*)\"", n) or [0, ""])[1]
    if sys.argv[1] in (g("text"), g("content-desc")):
        a = list(map(int, re.findall(r"\d+", g("bounds")))); print((a[0] + a[2]) // 2, (a[1] + a[3]) // 2); break' "$1"; }
tap() { for _ in $(seq 12); do at=$(spot "$1"); [ -n "$at" ] && { adb shell input tap $at; echo "ok: tapped $1"; return; }; adb shell input swipe 300 900 300 500; sleep 1; done; fail "no button: $1"; }
see() { for _ in $(seq 20); do dump | grep -qF "$1" && { echo "ok: saw $1"; return; }; sleep 1; done; fail "never saw: $1"; }

adb shell settings put global hide_error_dialogs 1 # another app freezing on the emulator must not cover ours; a freeze of Wingman is caught at the end
# The emulator sometimes boots without internet: switch its networks off and on until it has one (grep -c reads to the end; -q would break the pipe).
online() { adb shell dumpsys connectivity | grep -cE '^Active default network: [0-9]' >/dev/null; }
for n in $(seq 40); do online && break; [ $((n % 8)) = 0 ] && { echo "no internet yet, switching it off and on"; adb shell "svc wifi disable; svc data disable"; sleep 2; adb shell "svc wifi enable; svc data enable"; }; sleep 2; done
online || { echo "the emulator has no internet: nothing was tested"; exit 1; }
adb install -r "$apk" >/dev/null || { echo "install failed"; exit 1; }
adb shell am start -W -n com.wingman.app/.TornActivity >/dev/null
see "Help shape the new look?"; tap No
tap "Add a button"; see "The page I'm on now"; tap City; see City; shot 0-bar
tap Menu; see "Text size"; shot 1-menu
tap Scripts; see "Scripts you added"; shot 2-scripts
tap "Add a script from a link"; see "Open Greasy Fork"
adb shell input text "https://greasyfork.org/en/scripts/566464-torn-addiction-watch-rehab-advisor"
tap Next; see "Someone else made this script"; shot 3-confirm
tap Add; see "Tap for more"; shot 4-added
tap "Check for updates"; sleep 4; shot 5-checked
tap "Torn Addiction Watch + Rehab Advisor"; see "Torn key for this script"; shot 6-details
tap Close; adb shell am start -W -n com.wingman.app/.TornActivity --activity-clear-top >/dev/null; sleep 6
[ -n "$(spot "Try again")" ] && { echo "Torn did not load (the emulator's network starts late)"; tap "Try again"; sleep 8; }
shot 7-torn
adb forward tcp:9333 "localabstract:webview_devtools_remote_$(adb shell pidof com.wingman.app | tr -d '\r')" >/dev/null
node infra/try-page.mjs $(adb shell wm size | grep -q 1812 && echo fold || echo phone) || fail "page bridge"
# Fold and unfold while the app runs, with the Torn screen in front.
adb shell am start -W -n com.wingman.app/.TornActivity --activity-clear-top >/dev/null; sleep 3
was=$(adb shell wm size | sed -n 's/Override size: //p' | tr -d '\r'); den=$(adb shell wm density | sed -n 's/Override density: //p' | tr -d '\r')
adb shell "wm size 1812x2176; wm density 378"; sleep 6; node infra/try-page.mjs width fold || fail "unfolded while running"; shot live-open
adb shell "wm size 1080x2400; wm density 420"; sleep 6; node infra/try-page.mjs width phone || fail "folded while running"; shot live-closed
adb shell "wm size $was; wm density $den"; sleep 4
adb shell am start -W -n com.wingman.app/.MainActivity >/dev/null; sleep 3; shot 8-main

adb shell pm grant com.wingman.app android.permission.POST_NOTIFICATIONS
# The Now screen in each situation, with made-up data put straight into the test phone's settings (debug build only).
now() { # name, minutes since the last update, facts
  adb shell am force-stop com.wingman.app
  node infra/try-now.mjs "$2" "$3" > /tmp/wingman.xml && adb push /tmp/wingman.xml /data/local/tmp/wingman.xml >/dev/null
  adb shell "run-as com.wingman.app sh -c 'mkdir -p shared_prefs; cat /data/local/tmp/wingman.xml > shared_prefs/wingman.xml'"
  adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n com.wingman.app/.MainActivity >/dev/null; sleep 4; shot "now-$1"; }
now fly 0 '{"phase":"home","next":"fly","flyOkUntil":4470,"ocReadyAt":36000}'; see "Fly to Japan"; see "Coming up"
adb shell dumpsys activity recents | tr -d '\r' | grep -E "Recent #.*:com\.wingman\.app\}" && fail "opening the app leaves an empty card in the recent apps"
adb shell input swipe 400 1500 400 300; sleep 1; shot now-bottom
now trips 0 '{"phase":"home","next":"gym","flyOkUntil":277900,"ocReadyAt":304680}'; see "10 round trips to Japan fit before your OC. It starts in"; tap "Open the gym"; sleep 6; shot now-trips-strip
now lists 0 '{"phase":"home","next":"gym","flyOkUntil":277900,"ocReadyAt":304680}'; adb shell input swipe 400 1500 400 300; sleep 1; shot now-places
tap Targets; see "Attack Sample_Player_5"; shot targets; tap "In hospital"; see "Out in"; shot targets-hospital
tap Filters; see "Check and save key"; sleep 1; shot targets-filters; adb shell input keyevent BACK; sleep 1; adb shell input keyevent BACK; sleep 1
tap Alerts; see "Energy is full"; shot inbox; tap "Clear all"; see "Clear all 3 alerts?"; tap Clear; see "All caught up"; adb shell input keyevent BACK; sleep 1
now buy 0 '{"phase":"abroad","leaveBy":2290,"buyMax":29}'; see "Buy 29 Counterfeit Manga"; see "I bought it"
now stay 0 '{"phase":"abroad","landedAt":-3600,"leaveBy":30000,"ocReadyAt":40000,"buyMax":29}'; see "You can stay in Japan for"
now leave 0 '{"phase":"abroad","leaveBy":250,"buyMax":29}'; see "Fly home now"
now oc 0 '{"phase":"home","ocNow":true}'; see "Your OC is ready"
now hospital 0 '{"phase":"hospital","hospitalUntil":1400,"ocReadyAt":28800}'; see "You are in hospital"
now old 20 '{"phase":"home","next":"fly","flyOkUntil":4470,"ocReadyAt":36000}'; sleep 3; see "Try again"; shot now-old
now strip 0 '{"phase":"home","next":"fly","flyOkUntil":4470,"ocReadyAt":36000}'
tap "Open travel page"; see "Fly within"; sleep 5; shot now-strip
tap "Fly within. Open the Now screen"; see "Your next move"
tap Menu; see "Torn home"; tap "Wingman settings"; see "Read-only Torn helper"
tap Timing; see "How long you want to stay abroad"; shot stay-setting; tap "3 hours  ▾"; see "5 hours"; see "30 minutes"; shot stay-list; adb shell input keyevent BACK
# Wingman's own screens, one picture each.
settings() { adb shell am start -W -n com.wingman.app/.MainActivity --activity-clear-task >/dev/null; sleep 2; see "Read-only Torn helper"; }
settings; shot set-top; tap Alerts; see "Ready to fly"; shot set-alerts
settings; tap Targets; see "FF Scouter key"; shot set-targets
settings; tap Widget; tap "All-in-one widget layout"; see "Widget layout"; shot set-layout; adb shell input keyevent BACK; sleep 1
tap "Dashboard widget builder"; see "Dashboard widget"; shot set-dash; row=$(spot Travel); for _ in 1 2 3; do adb shell input swipe 900 ${row#* } 100 ${row#* } 300; done; tap "Shortcuts 4"; sleep 1; adb shell input swipe 300 1500 300 300; sleep 1; see "Your own shortcuts"; shot set-shortcuts
adb shell am start -W -n com.wingman.app/.SingleActivity --ei appWidgetId 1 >/dev/null; see "What should this widget show?"; shot set-single
adb shell am force-stop com.wingman.app; adb shell "run-as com.wingman.app rm shared_prefs/wingman.xml" # signed out: the sign-up form
settings; tap "Account and Torn key"; see "Create account"; shot set-account
adb logcat -d -b crash | grep -A12 "Process: com.wingman" && fail "the app crashed"
adb logcat -d -b events | grep -E "am_anr.*com\.wingman" && fail "the app froze"
echo "$fails problem(s)"; exit $((fails > 0))
