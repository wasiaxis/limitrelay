#!/usr/bin/env bash
# Builds dist/limitrelay-linux-{x64,arm64}.run: one file with LimitRelay and Node.js inside.
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p dist build/linux
base=https://nodejs.org/dist/latest-v22.x
curl -fsSL "$base/SHASUMS256.txt" -o build/linux/SHASUMS256.txt
for arch in x64 arm64; do
  name="$(awk -v a="linux-$arch.tar.gz" '$2 ~ a"$" {print $2; exit}' build/linux/SHASUMS256.txt)"
  [ -n "$name" ] || { echo "no Node.js for $arch"; exit 1; }
  curl -fsSL "$base/$name" -o "build/linux/$name"
  (cd build/linux && grep " $name\$" SHASUMS256.txt | sha256sum -c - >/dev/null)
  stage="build/linux/$arch"
  rm -rf "$stage"; mkdir -p "$stage/app" "$stage/node/bin"
  tar -xzf "build/linux/$name" -C build/linux
  cp "build/linux/${name%.tar.gz}/bin/node" "$stage/node/bin/"
  cp "build/linux/${name%.tar.gz}/LICENSE" "$stage/node/"
  cp -R bin src hooks types plugin .claude-plugin docs package.json LICENSE NOTICE TRADEMARKS.md SECURITY.md CODE_SIGNING.md README.md CHANGELOG.md "$stage/app/"
  out="dist/limitrelay-linux-$arch.run"
  { sed "s/@ARCH@/$arch/" packaging/linux/install.sh; echo __PAYLOAD__; tar -czf - -C "$stage" app node; } > "$out"
  chmod +x "$out"
done
ls -l dist
