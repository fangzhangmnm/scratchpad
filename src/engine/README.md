# @internal/whiteboard — 白板引擎

> created 2026-12-10 by Claude Fable 5.2 · as-of 2026-12-26（版本 1.0.0，user 当日批准导出面；字节格式 0.1.0）
> 源在 ScratchPad 仓的 `src/engine/`，由 ScratchPad 维护；ScratchPad 的全屏外壳（`src/shell/`）是第一个宿主，直接用源。
> 别的 app 装打出来的包（`vendor-pkgs/internal-whiteboard-<版本>.tgz`）。

手写笔画、文字和公式块、几张无限画布、自己的 undo。引擎不碰本机存储、不联网、不在整个页面上挂监听；
关于文档，引擎和宿主之间只有四样：读进一包字节、交出一包字节、「变了」、undo。

## 接进一个宿主

```ts
import { Whiteboard } from "@internal/whiteboard";
// 样式：@internal/whiteboard/whiteboard.css（包里的 dist/whiteboard.css），宿主的页面链接它或者打进自己的样式里。

const wb = new Whiteboard(container, {          // container 的位置和尺寸由宿主定
  onChange: () => scheduleSave(),               // 一个信号，不带内容
  onPenWritingChange: (writing) => { /* 笔在写的时候不认白板外面的触摸 */ },
});
wb.load(bytesOrNull);                           // null = 一副空白的；读不了抛 WhiteboardFormatError，眼前的不动
// 存：听到 onChange 之后（攒一会儿也行）拿 wb.save()，自己决定存哪
// 关掉：wb.dispose()
```

宿主要管的几件事：

- **颜色**：在容器（或者它上面的任何一层）上设 `--wb-ink` / `--wb-bg` / `--wb-line` / `--wb-accent` / `--wb-ink-soft` / `--wb-danger` / `--wb-shadow`（说明和兜底值在 `whiteboard.css` 开头），换了主题之后叫 `wb.refreshTheme()`。
- **尺寸**：容器自己的尺寸变化引擎看着；页面级的信号（`window.resize`、`visualViewport`）宿主听了之后叫 `wb.resize()`。
- **切后台、失焦**：叫 `wb.cancelAllPointers()`。
- **键盘快捷键**：宿主自己挂，再调 `undo` / `redo` / `configure` / `deleteSelection` 这些。
- **公式**：想要就 `wb.provide({ katex })`（页面上要有 KaTeX 的样式表）；不交时公式照源文本显示。
- **画成图**：`wb.renderImage({ region, pixelRatio, ... })` 把翻开的那一张画到一块画布上，宿主拿去存 PNG、拼 PDF。有文字块时要先 `wb.provide({ html2canvas })`，没交的话文字块画不上，回执的 `textsSkipped` 里有数。
- **视图、翻到哪一张**不在字节里。想跨次打开记住：听 `onViewChange` / `onPageChange`，自己存 `wb.view` / `wb.currentPageId`，打开时 `setView` / `openPage`。不记的话，读进来之后叫 `wb.fitView()`，上次写的就在眼前。
- **系统手势屏蔽**（页面缩放、三指、双击选词、长按菜单）引擎只管自己那一块；想铺满整页就对自己的 `document` 调 `guardSystemGestures`。
- **层级**：`.wb-root` 不另起层叠上下文；想把编辑框关在白板里面，给容器加 `isolation: isolate`。

全部的入口和类型：`dist/index.d.ts`、`dist/whiteboard.d.ts`、`dist/host-types.d.ts`。字节格式的说明在 ScratchPad 仓 `ai-docs/20261210-deck-format.md`。

## 出货（在 ScratchPad 仓根）

| 做什么 | 命令 |
|---|---|
| 打包 | `bash scripts/engine-pack.sh` → 仓根 `internal-whiteboard-<版本>.tgz`（不进 git） |
| 开发期装进宿主验证（宿主要在工作分支上） | `bash scripts/engine-dev-install.sh "<宿主仓>"` |
| 发版（0.0.0 会被拒；标签 `whiteboard-v<版本>`） | `bash scripts/engine-release.sh` |
| 宿主收发过的版本（在宿主仓根跑） | `bash "../20260520 ScratchPad/scripts/engine-pull-package.sh"` |

版本号在 `src/engine/package.json`。1.0.0 = user 2026-12-26「白板批准1.0」；之后升小号、大号先问 user。
