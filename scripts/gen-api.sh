#!/usr/bin/env bash
# 生成 api/ = tsc 打出来的纯签名树（家族的 API .h ritual）。生成物勿手改。
# 抄 WeebPaint scripts/gen-api.sh 的做法。用法：bash scripts/gen-api.sh
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf api
./node_modules/.bin/tsc -p tsconfig.json --noEmit false --declaration --emitDeclarationOnly --outDir api
rm -f api/globals.d.ts
echo "[gen-api] $(find api -name '*.d.ts' | wc -l) 个 .d.ts → api/"
