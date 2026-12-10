#!/usr/bin/env bash
# 开发期把还没发版的白板引擎装进某个宿主仓做验证（只许装在宿主的工作分支上，不进宿主的 main / prod）。
# 用法（在本仓根）：bash scripts/engine-dev-install.sh "../20261207 Lecture Slop"
#
# 为什么不直接拷 tgz：开发期版本号一直是 0.0.0，宿主的锁文件里记着旧包的校验值，npm 会装进旧包
#（internal-reference-window 2026-09-29 踩过）。这里：打包 → 删掉宿主锁文件里这一个包的条目 → 重装 → 逐字节验货。
# 正式收货不走这里：发版后用 engine-pull-package.sh。
# created 2026-12-10 by Claude Fable 5.2（白板工单第 4 件；照 internal-reference-window 的 dev-install.sh）
set -euo pipefail
LIB_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$(cd "${1:?用法：bash scripts/engine-dev-install.sh <宿主仓目录>}" && pwd)"
PKG="@internal/whiteboard"
die() { echo "[engine-dev-install] ✗ $*" >&2; exit 1; }

[ -f "$APP_DIR/package.json" ] || die "$APP_DIR 里没有 package.json"
branch="$(git -C "$APP_DIR" branch --show-current 2>/dev/null || true)"
case "$branch" in main|prod|master) die "宿主现在在 $branch 分支。开发包只许装在宿主的工作分支上。" ;; esac

cd "$LIB_DIR"
bash scripts/engine-pack.sh >/dev/null
ver=$(node -p "JSON.parse(require('fs').readFileSync('src/engine/package.json','utf8')).version")
tgz="internal-whiteboard-$ver.tgz"
want="$(sha256sum "$tgz" | cut -d' ' -f1)"

mkdir -p "$APP_DIR/vendor-pkgs"
cp "$tgz" "$APP_DIR/vendor-pkgs/$tgz"
cd "$APP_DIR"
node -e '
  const fs = require("fs");
  const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
  (p.dependencies ??= {})[process.argv[1]] = "file:./vendor-pkgs/" + process.argv[2];
  fs.writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");
  if (fs.existsSync("package-lock.json")) {
    const l = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
    if (l.packages) delete l.packages["node_modules/" + process.argv[1]];
    fs.writeFileSync("package-lock.json", JSON.stringify(l, null, 2) + "\n");
  }
' "$PKG" "$tgz"
rm -rf "node_modules/$PKG"
npm install --no-audit --no-fund >/dev/null

while IFS= read -r -d '' f; do
  rel="${f#"$LIB_DIR/build/whiteboard/dist/"}"
  cmp -s "$f" "node_modules/$PKG/dist/$rel" || die "验货失败：node_modules/$PKG/dist/$rel 和刚构建的不一样（装到旧包了？）"
done < <(find "$LIB_DIR/build/whiteboard/dist" -type f -print0)
echo "[engine-dev-install] ✓ $PKG@$ver 已装进 $APP_DIR（分支 ${branch:-无}；tgz sha256 ${want:0:12}…；dist 逐字节对上）"
