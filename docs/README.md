# Lessons from ScratchPad

This folder is a knowledge dump from building ScratchPad (a write-then-burn
infinite-canvas PWA for Apple Pencil / stylus / mouse on iPad + desktop).

These are not generic tutorials — every doc records something I actually
hit while shipping the first version. Future similar projects (offline
PWA + pointer input + canvas drawing) can use these as priors.

## Topics

| File | What it covers |
| - | - |
| [20260524-pwa-shell-pattern.md](20260524-pwa-shell-pattern.md) | Zero-build PWA layout, GH Pages deploy, vendored deps |
| [20260529-pwa-update-detection.md](20260529-pwa-update-detection.md) | 4 SW update paths + manual check + version watermark + version.js SSoT (WebPaint port) |
| [20260524-service-worker.md](20260524-service-worker.md) | Cache-first + ETag toast + version bump discipline, the half-cached state failure mode |
| [20260529-canvas-resize.md](20260529-canvas-resize.md) | visualViewport + ResizeObserver + window.resize trio; dimension-change early-exit (cause of stroke / pointer drift) |
| [20260524-pointer-and-pen-input.md](20260524-pointer-and-pen-input.md) | PointerEvents, palm rejection, pinch gesture, double-tap detection (saga), light jitter smoothing, Pencil barrel-tap limit |
| [20260524-stroke-rendering.md](20260524-stroke-rendering.md) | Path2D vs variable-width ribbon, when to use which, pressure as data-layer not render-layer |
| [20260524-infinite-canvas.md](20260524-infinite-canvas.md) | Viewport transform math, DPR/HiDPI, grid rendering, bbox-cull |
| [20260524-ios-pwa-quirks.md](20260524-ios-pwa-quirks.md) | apple-touch-icon must be PNG, devtools-less debugging via inline error overlay, Share / Clipboard API |
| [20260524-export-share-clipboard.md](20260524-export-share-clipboard.md) | PNG / PDF download, `navigator.share`, `navigator.clipboard.write`, jspdf lazy-load |

## 文件名对照（2026-12-10，Claude Fable 5.2）

这些文档大多写在第一版（没有构建、`src/` 一层平铺的 `.js`）。之后迁了 TypeScript、用 esbuild 打包，2026-12-09 起引擎和外壳分开。
指着现在代码的地方已经改成现在的路径；`pwa-shell-pattern` 和 `service-worker` 两篇讲的就是第一版的样子，文件名照旧。旧名字现在在哪：

| 文档里的旧名字 | 现在 |
| - | - |
| `src/app.js` | `src/shell/app.ts`（页面加载的是 `dist/scratchpad-<hash>.mjs`） |
| `src/board.js` | `src/engine/view/`（`renderer.ts` 画布和网格、`viewport.ts` 视图的数、`draw-stroke.ts` 画一笔、`image.ts` 画成图）+ `src/engine/document/stroke-store.ts`（笔画仓） |
| `src/input.js` | `src/engine/input/`（`pointers.ts` 指针路由和手势、`tools/` 五个工具、`selection.ts`） |
| `src/textbox.js` | `src/engine/input/text-editor.ts`（编辑框）+ `src/engine/view/text-layer.ts`（显示） |
| `src/db.js` | `src/shell/db.ts` |
| `src/export.js` | `src/shell/export.ts`（把图变成文件）+ `src/engine/view/image.ts`（画图） |
| `src/platform-guards.js` | `src/shell/platform-guards.ts` + `src/engine/input/pointers.ts` 的 `guardSystemGestures` |

代码流程图（用户动作 → 各层 → 落盘 / 上屏）= `ai-docs/20261210-pipelines.md`。

## Conventions

When code patterns appear, they're trimmed to the load-bearing parts —
not full impls. Read alongside the actual `src/` if you need more.

When a quote says "user said …", it's verbatim from the conversation that
drove that decision. Useful for understanding the *why*, not just the *what*.
