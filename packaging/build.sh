#!/usr/bin/env bash
# Builds the release files into dist/. Needs tar, zip, dpkg-deb and rpmbuild (run by CI on Ubuntu).
set -euo pipefail
cd "$(dirname "$0")/.."
version="$(node -p "require('./package.json').version")"
name="limitrelay-$version"
rm -rf dist build
mkdir -p dist "build/$name"
cp -R bin src hooks types plugin .claude-plugin docs package.json LICENSE NOTICE TRADEMARKS.md SECURITY.md CODE_SIGNING.md README.md CHANGELOG.md "build/$name/"
chmod +x "build/$name/bin/limitrelay.js"
# the icon in the app list of Linux
printf '[Desktop Entry]\nType=Application\nName=LimitRelay\nComment=Your AI chats and limits\nExec=limitrelay chat\nIcon=limitrelay\nTerminal=false\nCategories=Development;Utility;\nStartupWMClass=limitrelay\n' > build/limitrelay.desktop

tar -czf "dist/$name.tar.gz" -C build "$name"
(cd build && zip -qr "../dist/$name.zip" "$name")

# Debian and Ubuntu
deb=build/deb
mkdir -p "$deb/DEBIAN" "$deb/usr/lib" "$deb/usr/bin"
cp -R "build/$name" "$deb/usr/lib/limitrelay"
ln -s ../lib/limitrelay/bin/limitrelay.js "$deb/usr/bin/limitrelay"
ln -s limitrelay "$deb/usr/bin/lmr"
install -Dm644 build/limitrelay.desktop "$deb/usr/share/applications/limitrelay.desktop"
install -Dm644 src/icon.png "$deb/usr/share/icons/hicolor/256x256/apps/limitrelay.png"
cat > "$deb/DEBIAN/control" <<CONTROL
Package: limitrelay
Version: $version
Architecture: all
Maintainer: WasiAxis <info@wasiaxis.com>
Depends: nodejs (>= 18), python3
Recommends: python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1, gstreamer1.0-plugins-good, gstreamer1.0-plugins-bad, gstreamer1.0-pulseaudio
Homepage: https://github.com/wasiaxis/limitrelay
Description: AI coding limits under any CLI, with relay and account switching
CONTROL
dpkg-deb --root-owner-group --build "$deb" "dist/limitrelay_${version}_all.deb" >/dev/null

# Fedora, RHEL and openSUSE
top="$PWD/build/rpm"
mkdir -p "$top"
cat > "$top/limitrelay.spec" <<SPEC
Name: limitrelay
Version: $version
Release: 1
Summary: AI coding limits under any CLI, with relay and account switching
License: Apache-2.0
URL: https://github.com/wasiaxis/limitrelay
BuildArch: noarch
Requires: nodejs >= 18, python3
Recommends: python3-gobject, gtk3, webkit2gtk4.1, gstreamer1-plugins-good, gstreamer1-plugins-bad-free
AutoReqProv: no

%description
AI coding limits under any CLI, with relay and account switching.

%install
mkdir -p %{buildroot}/usr/lib %{buildroot}/usr/bin
cp -R "$PWD/build/$name" %{buildroot}/usr/lib/limitrelay
ln -s ../lib/limitrelay/bin/limitrelay.js %{buildroot}/usr/bin/limitrelay
ln -s limitrelay %{buildroot}/usr/bin/lmr
install -Dm644 "$PWD/build/limitrelay.desktop" %{buildroot}/usr/share/applications/limitrelay.desktop
install -Dm644 "$PWD/src/icon.png" %{buildroot}/usr/share/icons/hicolor/256x256/apps/limitrelay.png

%files
/usr/lib/limitrelay
/usr/bin/limitrelay
/usr/bin/lmr
/usr/share/applications/limitrelay.desktop
/usr/share/icons/hicolor/256x256/apps/limitrelay.png
SPEC
rpmbuild -bb --quiet --define "_topdir $top" --define "__brp_mangle_shebangs %{nil}" "$top/limitrelay.spec"
cp "$top"/RPMS/noarch/*.rpm "dist/limitrelay-${version}.noarch.rpm"

(cd dist && sha256sum -- * > ../build/SHA256SUMS && mv ../build/SHA256SUMS .)
ls -l dist
