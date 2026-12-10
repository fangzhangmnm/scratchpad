#!/usr/bin/env bash
# 宿主收白板引擎的货（宿主来拿，本仓不往宿主里推）。在**宿主仓根**运行：
#   bash "../20260520 ScratchPad/scripts/engine-pull-package.sh"          # 收最新发过的版本
#   bash "../20260520 ScratchPad/scripts/engine-pull-package.sh" 0.1.0    # 收指定版本
# 干的事：发过版的 tgz 落进 vendor-pkgs/ → package.json 的 @internal/whiteboard 指过去 → 清掉旧版本的 tgz → npm install。
# 不干的事：不跑宿主的测试、不提交。
# 只认打过标签的版本（whiteboard-v<版本>）；开发期的 0.0.0 没有标签，收不了（要验证用 engine-dev-install.sh）。
# 取货：gh release 的附件优先；离线时用本仓根上 engine-release.sh 打出来的那一份。
# created 2026-12-10 by Claude Fable 5.2（白板工单第 4 件；照 internal-reference-window 的 pull-package.sh）
set -euo pipefail
LIB_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$(pwd)"
die() { echo "[engine-pull-package] ✗ $*" >&2; exit 1; }

[ -f "$APP_DIR/package.json" ] || die "当前目录没有 package.json——要在宿主仓根运行。"
[ "$APP_DIR" != "$LIB_DIR" ] || die "在 ScratchPad 仓自己里运行没有意义（它直接用 src/engine）。"

ver="${1:-}"
if [ -z "$ver" ]; then
  ver="$(git -C "$LIB_DIR" tag --list 'whiteboard-v*' --sort=-v:refname | head -1 | sed 's/^whiteboard-v//')"
  [ -n "$ver" ] || die "还没发过版（没有 whiteboard-v* 标签）。"
fi
git -C "$LIB_DIR" rev-parse -q --verify "refs/tags/whiteboard-v$ver" >/dev/null \
  || die "whiteboard-v$ver 不是发过的版本（没有这个标签）。"

tgz="internal-whiteboard-$ver.tgz"
mkdir -p "$APP_DIR/vendor-pkgs"
repo_url="$(git -C "$LIB_DIR" remote get-url origin 2>/dev/null || true)"
if [ -n "$repo_url" ] && gh release download "whiteboard-v$ver" --repo "$repo_url" --pattern "$tgz" \
     -O "$APP_DIR/vendor-pkgs/$tgz" --clobber 2>/dev/null; then
  src="gh release whiteboard-v$ver"
elif [ -f "$LIB_DIR/$tgz" ]; then
  cp "$LIB_DIR/$tgz" "$APP_DIR/vendor-pkgs/$tgz"
  src="ScratchPad 仓根上本地打的那一份（没和 gh release 对过字节）"
else
  die "拿不到 $tgz：gh release 下载不了，ScratchPad 仓根上也没有。"
fi

pkg_json="$(tar -xzOf "$APP_DIR/vendor-pkgs/$tgz" package/package.json)"
pv="$(node -p 'const p=JSON.parse(process.argv[1]); p.name+"@"+p.version' "$pkg_json")"
[ "$pv" = "@internal/whiteboard@$ver" ] || die "验货失败：tgz 里是 $pv，要的是 @internal/whiteboard@$ver。"

node -e '
  const fs = require("fs");
  const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
  (p.dependencies ??= {})["@internal/whiteboard"] = "file:./vendor-pkgs/" + process.argv[1];
  fs.writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");
' "$tgz"
find "$APP_DIR/vendor-pkgs" -maxdepth 1 -name 'internal-whiteboard-*.tgz' ! -name "$tgz" -delete
npm install --no-audit --no-fund
echo "[engine-pull-package] ✓ @internal/whiteboard@$ver 已就位（来源：$src）"
echo "[engine-pull-package] 接下来是宿主的活：跑自家的测试和构建；提交 package.json、package-lock.json、vendor-pkgs/$tgz。"
