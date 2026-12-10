# ScratchPad

> 无限大数学草稿纸。阅后即焚 — 没有 library，只有 clear。Apple Pencil / stylus / 鼠标都能用。

- **🔗 PWA**: https://fangzhangmnm.github.io/scratchpad/
- **📦 Source**: https://github.com/fangzhangmnm/scratchpad

致敬 iPad 上那个早已 abandonware 的 *Scratchpad*：打开就能推公式，关掉就忘，重开还在。

## MVP 状态

- ✅ 无限大画布（拖拽 / pinch 缩放，含负数坐标）
- ✅ 矢量笔画（Float32 点列 + 压感 → 变宽）
- ✅ Pointer Events 统一处理 pen / touch / mouse
- ✅ Apple Pencil 防误触（设备一旦见过 pen，touch 全部转 pan）
- ✅ Apple Pencil 屏幕双击 → 笔 ↔ 橡皮（barrel-tap 没法走 web，所以用 screen 双击代替）
- ✅ 变宽填充丝带渲染（quadratic 中点平滑，避免 per-segment stroke 的狗牙）
- ✅ 文字 + LaTeX 块（T 键 / `T` 工具按钮）：纯文字 + inline `$x^2$` 或 display `$$\sum$$`，回车提交，Shift+Enter 换行，Esc 取消。点已有块即编辑。KaTeX 本地 vendor，离线可用。橡皮 / 撤销 / 清空 / 导出都自动兼容
- ✅ 多档网格：无 / 点阵 / 方格 / 横线（按 G 循环）
- ✅ IndexedDB 持久化 — 重开即恢复
- ✅ 阅后即焚（一键清空，二级确认）
- ✅ Undo / Redo（含擦除）
- ✅ 导出 / 分享：复制 PNG 到剪贴板 / `navigator.share` 走系统分享面板（AirDrop / 微信文件传输助手等）/ 下载 PNG·当前视图 / 下载 PNG·全部 / 下载 PDF·全部
- ✅ 压感开关（默认**关** — 关时单条 Path2D 描边，浏览器原生抗锯齿，最干净；开时变宽丝带）
- ✅ 日 / 夜 / 跟随系统 三档主题
- ✅ PWA：所有依赖 vendored 本地，service worker 装包，飞机模式可用
- ✅ 新版本检测（同源 ETag 变 → 弹 toast，用户点了再 reload）

## 用法

| 操作 | 笔 | 鼠标 | 触屏 |
| - | - | - | - |
| 画 | Apple Pencil 落笔 | 左键拖 | 单指拖（前提：本设备没出现过 pen） |
| 擦 | 工具切到 eraser；或 Pencil 副按钮；或屏幕双击 | 工具切到 eraser，左键拖 | 工具切到 eraser，单指拖 |
| 平移 | 单指拖（pencil 模式下） | 中键 / 右键拖；或按 Space 拖 | 双指拖 |
| 缩放 | — | 触控板 pinch（Ctrl+滚轮）；或 +/- 键 | 双指 pinch |

### 键盘

- `P` 笔 `E` 橡皮 `H` 平移
- `Space`（按住）= 临时平移
- `G` 循环网格 `0` 回到原点
- `+/-` 缩放
- `Ctrl+Z` / `Ctrl+Shift+Z` 撤销 / 重做

## 本地跑

```bash
python -m http.server 8000
# http://localhost:8000/
```

`localhost` / `127.0.0.1` 上 SW 不会注册，F5 永远拉到最新代码。要测离线 / PWA 安装，用 LAN IP（`http://192.168.x.x:8000/`）或部署版本。

## 部署

GitHub Pages（`.github/workflows/deploy.yml`）：`prod` 分支 → 网站根（正式版），`main` 分支 → `/dev/`（开发版）。

- 改了程序：`./bump.sh vN-YYYY-MM-DD` 升版本号 → `bash scripts/build.sh`（类型检查 + 引擎守卫 + 打包到 `dist/scratchpad-<hash>.mjs`，随源一起提交）→ 推 `main`。
- 已装的 PWA 靠 `dist/` 里包名的内容哈希发现新版，不用手动改离线壳的版本。
- 白板引擎另有自己的包和版本号（`@internal/whiteboard`，`scripts/engine-*.sh`），和 app 的版本号是两套。

## 架构

```
index.html               全屏外壳的页面：白板容器 + 浮动顶栏 + 表单 (sheets)
manifest.webmanifest     PWA
service-worker.js        同源 cache-first，新版 ETag 变发 asset-updated
icon.svg                 浅米色 + 公式 + 铅笔
src/
  engine/                白板引擎（不碰本机存储、不联网、不在整个页面上挂监听；test/engine-guard.test.mjs 查）
    index.ts             导出面
    host-types.ts        引擎和宿主之间用到的类型
    package.json         引擎打成包时的清单（@internal/whiteboard；scripts/engine-pack.sh）
    README.md            写给宿主的说明
    whiteboard.ts        Whiteboard：对宿主的唯一入口，在宿主给的容器里建自己的 DOM
    whiteboard.css       引擎自己的样式（宿主链接；颜色是 --wb-* 变量）
    types.ts             三层共用的类型
    input/               把指针变成对文档的修改
      pointers.ts        指针路由：这一下归哪个工具；手势 + 防误触
      tools/             笔、橡皮、平移、套索、文字，各一个文件（接口在 tool.ts）
      selection.ts       选区
      text-editor.ts     文字编辑框
    view/                把文档画出来
      viewport.ts        平移 / 缩放的数和坐标换算
      renderer.ts        画布 + 网格 + 底图
      draw-stroke.ts     画一笔（屏幕上和画成图都用）
      image.ts           把翻开的那一张画成图（宿主拿去存 PNG / PDF）
      text-layer.ts      文字和公式的浮层（KaTeX 由宿主交，可以不交）
    document/            纸上的东西
      stroke-store.ts    笔画仓（一副 = 几张，翻开一张；命中测试、套索）
      edits.ts           改文档的唯一一道门（改笔画仓 + 记 undo + 通知宿主）
      history.ts         undo / redo 栈
      format.ts          一副白板的字节格式（说明 = ai-docs/20261210-deck-format.md）
      guid.ts            条目和张的身份
  shell/                 全屏外壳（ScratchPad 这个 app）
    app.ts               启动 + 界面绑定 + 主题 + 把引擎的「变了」落本机库
    db.ts                IndexedDB（meta：整包字节 + 上次的视图）
    export.ts            把引擎画的图变成 PNG / PDF / 复制 / 分享
    keyboard.ts          键盘快捷键
    platform-guards.ts   页面级的手势屏蔽
    katex-loader.ts      KaTeX 懒加载，拿到交给引擎
    sw-update.ts         离线壳更新检测 + 强制更新
  styles.css             外壳的样式：warm parchment 主题（亮 / 暗）
  vendor/                jspdf / html2canvas / katex（运行时按需注入）
test/
  engine-guard.test.mjs  引擎守卫（npm test；scripts/build.sh 也会跑）
  deck-format.test.mjs   字节格式：交出再读进、读不了的三种、不认识的跳过
```

## 数据

IndexedDB `scratchpad` 库：

```
meta (key/value)
  deck:     Uint8Array —— 一副白板的整包字节，引擎交出来、引擎读回去（格式 = ai-docs/20261210-deck-format.md）
  viewport: { tx, ty, scale, gridMode }
```

库的第 2 版（2026-12-10）起存整包字节。第 1 版逐笔存的 `strokes` 不读、不转换，升级时删掉：
**设备上第 1 版（v33 和之前）留下的那张草稿，升到 v34 之后就没有了**（user 12-10：「不带。死了就死了。」）。

主题选择存 localStorage `scratchpad.theme`（防 FOUC 内联 script 要早于样式表读）。

## 设计原则

- **阅后即焚**：没有 library / trash / 文件管理。一个 canvas，开了即上一次的位置，clear 就回到空白。
- **矢量优先**：缩放怎么放大都清晰，导出 PNG / PDF 不糊；IndexedDB 占用小。
- **离线纯本地**：vendor 全部进仓，没有运行时跨源依赖。装 PWA 之后飞机上也能写公式。
- **防误触**：第一次见到 Pencil 之后，本设备的 touch 永远只用于平移 / pinch，不再画线。
