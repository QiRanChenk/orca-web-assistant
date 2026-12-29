#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
export COPYFILE_DISABLE=1 MACOSX_DEPLOYMENT_TARGET=13.0
[[ ! -L build ]] || exit 1
mkdir -p build
work=$(mktemp -d build/compile.XXXXXXXX)
app="$work/Web Assistant.app"
root="$app/Contents"
assets="$root/Resources"
dest="$assets/Service"
mkdir -p "$root/MacOS" "$dest/lib" "$dest/web" "$work/Companion.iconset"
swiftc -swift-version 5 -O mac/{Homepage,Mark,Runtime,main}.swift -o "$root/MacOS/WebAssistant"
swiftc -swift-version 5 tools/Icons.swift mac/Mark.swift -o "$work/icons"
"$work/icons" "$work/Companion.iconset"
iconutil --convert icns "$work/Companion.iconset" --output "$assets/Companion.icns"
cp -X mac/Info.plist "$root/Info.plist"
plutil -lint "$root/Info.plist"
for src in service/service.cjs service/lib/{base,core,files,http,messages,orca,pairing,replies,selection}.cjs service/web/{app.js,icons.js,index.html,layout.css,safe-url.js}; do
  [[ -f "$src" && ! -L "$src" ]] || exit 1
  cp -X "$src" "$dest/${src#service/}"
done
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict "$app"
printf '已构建 %s\n' "$app"
