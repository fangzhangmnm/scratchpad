#!/usr/bin/env bash
# 白板引擎发版：测试绿 + 打包。发出去的版本在本仓打标签 whiteboard-v<版本>（ScratchPad 这个 app 自己的版本号是另一套）。
# 版本纪律（家规，2026-08-13 user）：版本还是 0.0.0（开发期）就拒绝——第一个版本号要等 user 看过真实的导出面
# （build/whiteboard/dist 里的 index.d.ts、whiteboard.d.ts、host-types.d.ts 和打包清单）之后才写。
# 升小号、大号之前先问 user。
# created 2026-12-10 by Claude Fable 5.2（白板工单第 4 件）
set -euo pipefail
cd "$(dirname "$0")/.."
ver=$(node -p "JSON.parse(require('fs').readFileSync('src/engine/package.json','utf8')).version")
if [ "$ver" = "0.0.0" ]; then
  echo "[engine-release] 拒绝：版本还是 0.0.0（开发期）。user 看过导出面、写好真实的版本号再发。" >&2
  exit 1
fi
bash scripts/engine-pack.sh
echo "[engine-release] internal-whiteboard-$ver.tgz 就绪。接下来：提交 → git tag whiteboard-v$ver → 推 →"
echo "[engine-release]   gh release create whiteboard-v$ver internal-whiteboard-$ver.tgz → 宿主那边跑 engine-pull-package.sh"
