#!/usr/bin/env bash
# Publishes main's newest build from GitHub Actions: downloads the unsigned release APK, signs it here, hands it to release.mjs.
# Usage: infra/ship.sh "<notes>"
set -euo pipefail
cd "$(dirname "$0")/.."
notes=${1:?Usage: infra/ship.sh "<notes>"}
git fetch -q origin main
read -r run sha result < <(gh run list --workflow android.yml --branch main --limit 1 --json databaseId,headSha,conclusion -q '.[0]|"\(.databaseId) \(.headSha) \(.conclusion)"')
[ "$result" = success ] || { echo "Main's newest build ($run) is not green: $result" >&2; exit 1; }
git diff --quiet "$sha" origin/main -- android userscript || { echo "Main has app changes newer than build $run. Wait for its build." >&2; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
gh run download "$run" -n wingman-release-unsigned -D "$tmp"
prop() { sed -n "s/^$1=//p" "${WINGMAN_SIGNING:-$HOME/.config/wingman/signing.properties}"; }
KS=$(prop storePassword) KP=$(prop keyPassword) apksigner sign --ks "$(prop storeFile)" --ks-key-alias "$(prop keyAlias)" --ks-pass env:KS --key-pass env:KP --out "$tmp/wingman.apk" "$tmp/app-release-unsigned.apk"
apksigner verify "$tmp/wingman.apk"
read -r code name < <(aapt2 dump badging "$tmp/wingman.apk" | sed -n "s/^package:.*versionCode='\([0-9]*\)' versionName='\([^']*\)'.*/\1 \2/p")
node infra/release.mjs "$tmp/wingman.apk" "$code" "$name" "$notes"
echo "Published $name ($code) from build $run"
