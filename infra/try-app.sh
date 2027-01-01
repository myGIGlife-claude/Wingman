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

adb install -r "$apk" >/dev/null || { echo "install failed"; exit 1; }
adb shell am start -W -n com.wingman.app/.TornActivity >/dev/null
see "Help shape the new look?"; tap No
tap Menu; see "Text size"; shot 1-menu
tap Scripts; see "Scripts you added"; shot 2-scripts
tap "Add a script from a link"; see "Open Greasy Fork"
adb shell input text "https://greasyfork.org/en/scripts/566464-torn-addiction-watch-rehab-advisor"
tap Next; see "Someone else made this script"; shot 3-confirm
tap Add; see "Tap for more"; shot 4-added
tap "Check for updates"; sleep 4; shot 5-checked
tap "Torn Addiction Watch + Rehab Advisor"; see "Torn key for this script"; shot 6-details
tap Close; adb shell input keyevent BACK; sleep 6; shot 7-torn
adb forward tcp:9333 "localabstract:webview_devtools_remote_$(adb shell pidof com.wingman.app | tr -d '\r')" >/dev/null
node infra/try-page.mjs || fail "page bridge"
adb shell am start -W -n com.wingman.app/.MainActivity >/dev/null; sleep 3; shot 8-main
adb logcat -d -b crash | grep -A12 "Process: com.wingman" && fail "the app crashed"
echo "$fails problem(s)"; exit $((fails > 0))
