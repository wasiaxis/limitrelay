#!/usr/bin/env bash
# LimitRelay installer for macOS and Linux.
#   curl -fsSL https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.sh | bash
# Options (environment): LIMITRELAY_VERSION=0.2.1  LIMITRELAY_INSTALL_DIR  LIMITRELAY_BIN_DIR
# Remove:  ... | bash -s -- --uninstall
set -euo pipefail

REPO="wasiaxis/limitrelay"
DIR="${LIMITRELAY_INSTALL_DIR:-$HOME/.local/share/limitrelay}"
BIN="${LIMITRELAY_BIN_DIR:-$HOME/.local/bin}"

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then B=$'\033[1m'; D=$'\033[2m'; C=$'\033[38;5;39m'; G=$'\033[32m'; R=$'\033[31m'; N=$'\033[0m'; else B=; D=; C=; G=; R=; N=; fi
ok()   { printf '  %s✓%s %s\n' "$G" "$N" "$1"; }
fail() { printf '\n  %s✗ %s%s\n\n' "$R" "$1" "$N" >&2; exit 1; }

main() {
  printf '\n  %sLimitRelay%s %sby WasiAxis%s\n  %sAI coding limits in sight. Work that never stops at one.%s\n\n' "$B$C" "$N" "$D" "$N" "$D" "$N"

  if [ "${1:-}" = "--uninstall" ]; then
    [ -x "$DIR/current/bin/limitrelay.js" ] && command -v node >/dev/null && node "$DIR/current/bin/limitrelay.js" uninstall >/dev/null || true
    rm -rf "$DIR"; rm -f "$BIN/limitrelay"
    ok "removed. Your settings in ~/.limitrelay were kept."; echo; return
  fi

  command -v node >/dev/null || fail "Node.js 18 or newer is needed first. $(command -v brew >/dev/null && echo 'Run: brew install node' || echo 'Get the LTS version from https://nodejs.org') and then run this again."
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] || fail "Node.js $(node -v) is too old; 18 or newer is needed"
  ok "Node.js $(node -v)"
  command -v python3 >/dev/null && ok "python3 (terminal panel)" || printf '  %s!%s python3 not found: commands work, the terminal panel needs it\n' "$R" "$N"

  version="${LIMITRELAY_VERSION:-}"
  if [ -z "$version" ]; then
    # the newest release's checksum file names its version; no API, so no rate limit
    version="$(curl -fsSL "https://github.com/$REPO/releases/latest/download/SHA256SUMS" | sed -n 's/.* limitrelay-\([0-9][0-9.]*\)\.tar\.gz$/\1/p')"
  fi
  [ -n "$version" ] || fail "could not find the newest release"

  tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
  name="limitrelay-$version.tar.gz"
  base="https://github.com/$REPO/releases/download/v$version"
  curl -fsSL "$base/$name" -o "$tmp/$name" || fail "download failed: $base/$name"
  curl -fsSL "$base/SHA256SUMS" -o "$tmp/SHA256SUMS" || fail "could not download the checksums"
  ok "downloaded $version"
  if command -v sha256sum >/dev/null; then got="$(sha256sum "$tmp/$name" | cut -d' ' -f1)"; else got="$(shasum -a 256 "$tmp/$name" | cut -d' ' -f1)"; fi
  want="$(grep " $name\$" "$tmp/SHA256SUMS" | cut -d' ' -f1)"
  [ -n "$want" ] && [ "$got" = "$want" ] || fail "checksum does not match; nothing was installed"
  ok "checksum verified"

  mkdir -p "$DIR" "$BIN"
  tar -xzf "$tmp/$name" -C "$tmp"
  rm -rf "$DIR/current"; mv "$tmp/limitrelay-$version" "$DIR/current"
  chmod +x "$DIR/current/bin/limitrelay.js"
  ln -sfn "$DIR/current/bin/limitrelay.js" "$BIN/limitrelay"
  ok "installed to $BIN/limitrelay"

  case ":$PATH:" in *":$BIN:"*) ;; *) printf '\n  Add this to your shell profile:\n    %sexport PATH="%s:$PATH"%s\n' "$B" "$BIN" "$N" ;; esac
  found="$(command -v limitrelay || true)"
  [ -z "$found" ] || [ "$found" = "$BIN/limitrelay" ] || printf '\n  %s!%s another limitrelay comes first on your PATH: %s\n' "$R" "$N" "$found"
  printf '\n  Next: %slimitrelay setup%s   %sthen open a new terminal tab%s\n\n' "$B" "$N" "$D" "$N"
}

main "$@" # everything is read before anything runs, so a cut-off download does nothing
