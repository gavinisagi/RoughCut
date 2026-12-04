#!/bin/sh
# Apply the RoughCut icon to a staged macOS bundle before signing.
set -eu
bundle=${1:?Pass the staged RoughCut.app path}
resources="$bundle/Contents/Resources"
plist="$bundle/Contents/Info.plist"
test -d "$resources" && test -f "$plist"
repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cp "$repo/apps/desktop/resources/RoughCut.icns" "$resources/RoughCut.icns"
plutil -replace CFBundleIconFile -string RoughCut.icns "$plist"
