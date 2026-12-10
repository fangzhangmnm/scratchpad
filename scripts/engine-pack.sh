#!/usr/bin/env bash
# 把白板引擎（src/engine）打成包：internal-whiteboard-<版本>.tgz，落在仓根（不进 git）。
# 包里有：dist/（tsc 发射的 .js + .d.ts，外加 whiteboard.css）、src/（源，对照用）、README.md、LICENSE。
# 版本号、导出面在 src/engine/package.json。开发期版本是 0.0.0。
# created 2026-12-10 by Claude Fable 5.2（白板工单第 4 件；做法照 internal-reference-window）
set -euo pipefail
cd "$(dirname "$0")/.."
STAGE="build/whiteboard"

./node_modules/.bin/tsc --noEmit -p tsconfig.json
node --test test/*.test.mjs >/dev/null || { echo "[engine-pack] ✗ 守卫 / 格式测试没过" >&2; exit 1; }

rm -rf "$STAGE"
./node_modules/.bin/tsc -p tsconfig.engine.json
cp src/engine/whiteboard.css "$STAGE/dist/whiteboard.css"
mkdir -p "$STAGE/src"
(cd src/engine && find . -name '*.ts' -print0 | xargs -0 cp --parents -t "../../$STAGE/src")
cp src/engine/package.json src/engine/README.md LICENSE "$STAGE/"

ver=$(node -p "JSON.parse(require('fs').readFileSync('$STAGE/package.json','utf8')).version")
tgz="internal-whiteboard-$ver.tgz"
rm -f "$tgz"
(cd "$STAGE" && npm pack --silent --pack-destination ../.. >/dev/null)
js_total=$(find "$STAGE/dist" -name '*.js' -exec du -cb {} + | tail -1 | cut -f1)
echo "[engine-pack] $tgz（$(du -h "$tgz" | cut -f1)；dist 里 js 合计 $((js_total / 1024)) KB，$(find "$STAGE/dist" -name '*.d.ts' | wc -l) 个 .d.ts）"
