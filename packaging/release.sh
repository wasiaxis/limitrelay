#!/usr/bin/env bash
# packaging/release.sh 0.3.0   (write the CHANGELOG entry first)
set -euo pipefail
cd "$(dirname "$0")/.."
v="${1:-}"
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "use: packaging/release.sh <major.minor.patch>"; exit 1; }
grep -qx "## $v" CHANGELOG.md || { echo "add a '## $v' entry to CHANGELOG.md first"; exit 1; }
[ "$(git branch --show-current)" = main ] || { echo "release from main"; exit 1; }
git diff --quiet HEAD -- . ':!CHANGELOG.md' || { echo "commit your other changes first"; exit 1; }
git pull --ff-only
node -e 'const fs=require("fs");for(const f of ["package.json",".claude-plugin/plugin.json"]){const s=fs.readFileSync(f,"utf8");fs.writeFileSync(f,s.replace(/("version":\s*")[^"]+"/,`$1${process.argv[1]}"`))}' "$v"
sed -i.bak -E "s#refs/tags/v[0-9.]+\.tar\.gz#refs/tags/v$v.tar.gz#g" README.md && rm README.md.bak
npm test
git commit -am "Release $v"
git tag -a "v$v" -m "LimitRelay $v"
git push origin main "v$v"
echo "Pushed v$v. GitHub builds, tries and publishes it; Homebrew and Scoop follow within a day."
