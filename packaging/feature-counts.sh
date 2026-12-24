#!/usr/bin/env bash
# Once, by the maintainer: makes the release whose download figures are the anonymous feature counts (see src/counts.js).
# Run it again after adding a feature there: files that exist are left alone, so their counts stay.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=wasiaxis/limitrelay
tmp="$(mktemp -d)"
node --input-type=module -e 'import { NAMES } from "./src/counts.js"; import { writeFileSync } from "node:fs"; for (const n of NAMES) writeFileSync(`${process.argv[1]}/${n}.txt`, `${n}\n`);' "$tmp"
gh release view feature-counts -R "$repo" >/dev/null 2>&1 || gh release create feature-counts -R "$repo" --prerelease --latest=false --title "Feature counts (not a version)" \
  --notes "Not something to install. Computers whose owner said yes to \"anonymous feature counts\" download one of these tiny files per feature used, at most once a day. The download figures are the counts, for everyone to see. Off unless turned on: \`limitrelay counts\`. How it works: https://github.com/$repo/blob/main/SECURITY.md"
have="$(gh release view feature-counts -R "$repo" --json assets -q '.assets[].name')"
for f in "$tmp"/*.txt; do grep -qx "$(basename "$f")" <<<"$have" || gh release upload feature-counts "$f" -R "$repo"; done
