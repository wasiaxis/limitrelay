#!/bin/sh
# LimitRelay installer for Linux, with Node.js inside. Installs for you only; no root needed.
#   sh limitrelay-linux-x64.run              install or update
#   sh limitrelay-linux-x64.run --uninstall  remove (your settings are kept)
set -eu
DIR="${LIMITRELAY_INSTALL_DIR:-$HOME/.local/share/limitrelay}"
BIN="${LIMITRELAY_BIN_DIR:-$HOME/.local/bin}"
ARCH="@ARCH@"

if [ "${1:-}" = "--uninstall" ]; then
  [ -x "$DIR/node/bin/node" ] && "$DIR/node/bin/node" "$DIR/app/bin/limitrelay.js" uninstall >/dev/null 2>&1 || true
  [ -L "$BIN/node" ] && [ "$(readlink "$BIN/node")" = "$DIR/node/bin/node" ] && rm -f "$BIN/node"
  [ -L "$BIN/lmr" ] && [ "$(readlink "$BIN/lmr")" = "$BIN/limitrelay" ] && rm -f "$BIN/lmr"
  rm -rf "$DIR/app" "$DIR/node"; rm -f "$BIN/limitrelay"
  echo "LimitRelay removed. Your settings in ~/.limitrelay were kept."
  echo "Would you tell us why? https://github.com/wasiaxis/limitrelay/issues/new?title=Why+I+uninstalled"; exit 0
fi

case "$(uname -m)" in x86_64|amd64) here=x64 ;; aarch64|arm64) here=arm64 ;; *) here="$(uname -m)" ;; esac
[ "$here" = "$ARCH" ] || { echo "This installer is for $ARCH computers; this one is $here." >&2; exit 1; }

tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
line="$(awk '/^__PAYLOAD__$/{print NR + 1; exit}' "$0")"
tail -n +"$line" "$0" | tar -xzf - -C "$tmp"
"$tmp/node/bin/node" -v >/dev/null 2>&1 || { echo "The Node.js inside does not run here (an old or musl system). Use the .tar.gz with your own Node.js." >&2; exit 1; }

# already here, and run by hand: ask what to do (an update or a script just carries on)
if [ -t 0 ] && [ -t 1 ] && [ -x "$DIR/node/bin/node" ]; then
  had="$("$DIR/node/bin/node" "$DIR/app/bin/limitrelay.js" version 2>/dev/null || true)"
  printf '\n  LimitRelay is already installed%s.\n\n  1  Update or repair (your settings are kept)\n  2  Uninstall\n  3  Cancel\n  Choose [1]: ' "${had:+ ($had)}"
  read -r answer || answer=3
  case "$answer" in
    ''|1) ;;
    2) exec sh "$0" --uninstall ;;
    *) echo "Nothing was changed."; exit 0 ;;
  esac
fi

mkdir -p "$DIR" "$BIN"
rm -rf "$DIR/app" "$DIR/node"
mv "$tmp/app" "$tmp/node" "$DIR/"
rm -f "$BIN/limitrelay"
printf '#!/bin/sh\nexec "%s" "%s" "$@"\n' "$DIR/node/bin/node" "$DIR/app/bin/limitrelay.js" > "$BIN/limitrelay"
chmod +x "$BIN/limitrelay"
if [ -L "$BIN/lmr" ] || [ ! -e "$BIN/lmr" ]; then ln -sfn "$BIN/limitrelay" "$BIN/lmr"; fi
# hooks and panels call `node`: offer ours only when there is none
command -v node >/dev/null 2>&1 || [ -e "$BIN/node" ] || ln -s "$DIR/node/bin/node" "$BIN/node"

echo "LimitRelay is installed."
case ":$PATH:" in *":$BIN:"*) ;; *) echo "Add this to your shell profile:  export PATH=\"$BIN:\$PATH\"" ;; esac
command -v python3 >/dev/null 2>&1 || echo "python3 is needed for the widget and the terminal panel."
# installed some other way too (npm, Homebrew...): offer to keep one copy
"$DIR/node/bin/node" "$DIR/app/bin/limitrelay.js" copies ask || true
if [ -t 0 ] && [ -t 1 ]; then
  printf '\n  Show your limits inside your AI tools and under them in the terminal? [Y/n]: '
  read -r answer || answer=n
  case "$answer" in ''|y|Y|yes) "$DIR/node/bin/node" "$DIR/app/bin/limitrelay.js" setup --quiet || true ;; esac
  # asked once; Enter means no
  if [ "$("$DIR/node/bin/node" "$DIR/app/bin/limitrelay.js" config get counts 2>/dev/null)" != true ]; then
    printf '\n  Share which features you use, to help decide what to build? Anonymous counts only: no names, accounts, chats or files. [y/N]: '
    read -r answer || answer=n
    case "$answer" in y|Y|yes) "$DIR/node/bin/node" "$DIR/app/bin/limitrelay.js" config set counts on || true ;; esac
  fi
  echo "Close and reopen any AI session or terminal that was already open."
fi
echo "Next:  limitrelay setup     then:  limitrelay widget login"
exit 0
