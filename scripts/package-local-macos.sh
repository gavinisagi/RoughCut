#!/bin/bash
# The installed shell supplies Electron and the offline media tools.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
source_sha=$(node scripts/check-delivery-source.mjs)
template=${1:?Specify an existing RoughCut.app as the runtime template}
output=${2:?Specify a new absolute path ending in .app}
[[ "$output" = /*.app && ! -e "$output" ]]
test -f "$template/Contents/Resources/app/bootstrap.mjs"
npm run build
npm run build -w roughcut-desktop
test "$source_sha" = "$(node scripts/check-delivery-source.mjs)"
cp -cR "$template" "$output"
resources="$output/Contents/Resources"
rsync -a --delete apps/desktop/out/ "$resources/app/out/"
rsync -a --delete packages/core/dist/ "$resources/app/node_modules/@roughcut/core/dist/"
cp packages/core/package.json "$resources/app/node_modules/@roughcut/core/package.json"
node --input-type=module - "$resources/app/package.json" "$source_sha" <<'JS'
import fs from 'node:fs';
const [file,gitCommit]=process.argv.slice(2);
const {name,version,type}=JSON.parse(fs.readFileSync('apps/desktop/package.json'));
fs.writeFileSync(file,JSON.stringify({name,productName:"RoughCut",version,type,main:"bootstrap.mjs",gitCommit},null,2));
JS
version=$(node -p "require('./apps/desktop/package.json').version")
plutil -replace CFBundleShortVersionString -string "$version" "$output/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$version" "$output/Contents/Info.plist"
bash scripts/apply-macos-icon.sh "$output"
codesign --force --deep --sign - "$output"
codesign --verify --deep --strict "$output"
