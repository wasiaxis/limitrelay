#!/bin/sh
# Builds the program of the Mac app, for Apple silicon and Intel, into src/mac/LimitRelay. Needs a Mac with Xcode's tools.
set -eu
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
for arch in arm64 x86_64; do swiftc -O -swift-version 5 -target "$arch-apple-macos13.0" src/mac/app.swift -o "$tmp/$arch"; done
lipo -create "$tmp/arm64" "$tmp/x86_64" -output src/mac/LimitRelay
codesign --force --sign - src/mac/LimitRelay
lipo -info src/mac/LimitRelay
