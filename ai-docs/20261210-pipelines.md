# ScratchPad 代码流程图

> created 2026-12-10 by Claude Fable 5.2 · as-of 2026-12-10（白板工单第 4 件之后；app v33 之后的本地 main，引擎包当时是 0.0.0，2026-12-26 发了 1.0.0）
> 用户动作 → 各层 → 落盘 / 上屏。改流程（新工具、新的共用流程、改某一步）同一个提交更新这一份。
> 文件结构和行数看 `20261209-big-picture.svg`；接口看 `api/`。

## 一、总图

```mermaid
flowchart TD
  U[用户：笔 / 手指 / 鼠标 / 键盘 / 菜单] --> P[input/pointers.ts 指针路由<br/>手掌四层、两指手势、这一下归哪个工具]
  U --> SH[shell/app.ts · keyboard.ts<br/>按钮、菜单、快捷键]
  SH -->|configure / setView / undo / ...| WB[whiteboard.ts 接线]
  P --> T[input/tools/* 五个工具<br/>selection.ts · text-editor.ts]
  WB --> T
  T -->|正在进行的东西| RP[renderer.requestPaint<br/>贴底图 + 叠]
  T -->|改文档| E[document/edits.ts<br/>唯一一道门]
  WB --> E
  E --> ST[document/stroke-store.ts 笔画仓]
  E --> H[document/history.ts undo 栈]
  ST -->|变了| INV[renderer.invalidate<br/>重画底图]
  ST -->|变了| TL[view/text-layer.ts 文字浮层]
  E -->|onChange 一个信号| SH2[shell/app.ts persist<br/>攒 250 毫秒]
  SH2 -->|wb.save| F[document/format.ts encodeDeck]
  F --> DB[(shell/db.ts<br/>IndexedDB meta.deck)]
  DB -->|启动 loadDeck → wb.load| F2[format.ts decodeDeck] --> ST
  SH -->|导出| IMG[whiteboard.renderImage → view/image.ts] --> EX[shell/export.ts<br/>PNG / PDF / 复制 / 分享]
```

## 二、哪个操作走哪条流程

| 操作 | 流程 | 亚种参数 |
|---|---|---|
| 写一笔 | A 指针 → 工具 → 改文档 | 工具 = 笔；抬手时 `edits.add` |
| 橡皮擦 | A | 工具 = 橡皮；拖的过程中直接从笔画仓拿掉，抬手时 `edits.recordErased` 补记一次 |
| 套索圈选 | A（不改文档） | 工具 = 套索；抬手时 `selection.set`，只叫 `requestPaint` |
| 拖动选区 / 拖动文字块 | A | 套索 / 文字工具；拖的过程中 `store.translate`，抬手时 `edits.recordMoved` |
| 新建 / 改文字块 | A + 文字编辑框 | 文字工具拖出框或点已有的块 → `text-editor.open`；Enter → `edits.add` / `edits.editText`；清空 = `edits.erase` |
| 平移 / 缩放 | B 视图 | 两指、滚轮、平移工具、空格临时平移、键盘 `+ - 0`、`setView`、`fitView`（对到写过的范围） |
| 删除 / 复制选区、清空这一张 | C 宿主直接叫 | `deleteSelection` / `duplicateSelection` / `clearPage` → `edits` |
| undo / redo | C | 键盘、两指 / 三指轻点 → `edits.undo` / `redo` |
| 翻张、加一张、删一张 | C | `openPage` / `addPage` / `removePage`（ScratchPad 外壳不用） |
| 换工具、颜色、粗细、压感、单指绘画 | D 设置 | `configure(...)`；屏幕双击也走它 |
| 落本机 | E 存 | 每一种改文档的操作之后 |
| 启动读进 | F 读 | |
| 烧掉 | F | `deleteDeck()` + `wb.load(null)` |
| 导出 PNG（当前视图 / 全部）、PDF、复制、分享 | G 画成图 | `region` = view / all；`pixelRatio`、`padding`、`maxSize` 由外壳定 |
| 换主题 | H 主题 | |

## 三、每条流程一步一步

「碰多少」= 这一步的工作量跟着什么涨：**这次改动**（只碰这一下涉及的东西）还是**整张**（翻开的那一张上所有的条目）、**整副**（每一张）。

### A 指针 → 工具 → 改文档

1. `pointers.ts` 收指针事件，记进在途指针表；手掌的四层在这里判（落笔清触点、笔在画时忽略新触点、抬笔后的多指轻点不算、轻点时长从最早的触点算）。碰多少：在途的指针。
2. 两指 = 手势（走 B，或者轻点 = undo / redo）；否则交给当前的工具（`toolFor`）。
3. 工具的 `down` / `move` / `up`。笔：采样、平滑，正在写的这一笔只在工具里；每次移动叫 `requestPaint`（贴底图 + 画这一笔，不重画底图）。碰多少：这次改动。橡皮、套索的命中测试（`store.hitTest` / `inPolygon`）：整张。
4. 抬手：经 `edits`（`add` / `recordErased` / `recordMoved` / `editText`）。`edits` 改笔画仓、往 undo 栈压一条（记着是哪一张）、叫一次 `onChange`。碰多少：这次改动。
5. 笔画仓对听的人说「变了」：`renderer.invalidate`（下一帧重画底图：视口里看得见的笔画，整张做包围盒剔除）、`text-layer`（只动变了的文字块）、`selection`（被拿掉的剔出选区）。

### B 视图

1. 两指手势 / 滚轮 / 平移工具 / `setView` → `viewport.ts` 改三个数。
2. `viewport.onChange` → `renderer.invalidate`（底图每帧重画，整张做剔除）+ 宿主的 `onViewChange`。
3. 每帧画完 `text-layer.updateTransform`：浮层整体换一个 transform，不逐块动。
4. ScratchPad 外壳：`persistView` 攒 300 毫秒，把视图和网格写进本机库的 `meta.viewport`。

### C 宿主直接叫的修改

宿主（按钮、键盘）→ `Whiteboard` 的方法 → `edits` → 之后同 A 的第 4、5 步。undo 的条目在别的张上时，`edits` 先叫 `openPage` 翻过去再施行。

### D 设置

`configure(patch)` 把交进来的几项写进设置（输入层读的是同一个对象）。换了工具：选区清掉（离开套索时）、悬停清掉、报 `onToolChange`。不碰文档。

### E 存（ScratchPad 外壳）

1. `onChange` → `persist()`，攒 250 毫秒；切后台、`pagehide` 时不等，马上落。
2. `wb.save()` → `format.ts` 的 `encodeDeck`：整副重新编码成一包字节。碰多少：整副。结果引擎留着，到下一次「变了」为止（`byteSize` 用的是同一份）。
3. `db.ts` 的 `saveDeck`：整包写进 IndexedDB `meta.deck`。碰多少：整副。

### F 读

1. `db.ts` 的 `loadDeck` → `wb.load(bytes)`。
2. `decodeDeck`：照文件上写的读；不认识的记录和条目种类跳过、回执里报数；读不了抛 `WhiteboardFormatError`（这时眼前的还没动）。碰多少：整副。
3. 在途的指针、编辑框、选区、undo 栈清掉；`store.replaceAll`；文字浮层全部重渲、底图重画。不报 `onChange`。
4. 外壳：有文字块就去拿 KaTeX 交给引擎（`provide`）；把上次的视图 `setView` 回去。

### G 画成图

1. 外壳 `export.ts`：有文字块就先拿 KaTeX 和 html2canvas（运行时注入的 vendor）交给引擎。
2. `wb.renderImage(opts)` → `view/image.ts`：定范围（眼前这一块，或者这一张的包围盒加留白）和像素密度（超过 `maxSize` 就缩），底色 + 每一笔 `drawStroke`。碰多少：整张，不做剔除。
3. 文字块一块一块来：在引擎根元素里一个看不见的角落排一个和屏幕上同一个 CSS 类的元素 → html2canvas → 贴到图上。碰多少：整张的文字块；这是整条流程里最慢的一步。画不上的在回执 `textsSkipped` 里。
4. 外壳把画布变成 PNG blob / PDF（jsPDF，运行时注入）/ 剪贴板 / 系统分享；有没画上的文字块，状态栏说出来。

### H 主题

外壳改 `data-theme` → 外壳的 CSS 变量变 → `#board` 上接出来的 `--wb-*` 跟着变 → 下一帧外壳叫 `wb.refreshTheme()`：引擎重读 `--wb-ink` / `--wb-bg` / `--wb-line` / `--wb-accent`，底图重画，"ink" 色的文字块重染色。

## 四、还随整张 / 整副涨的地方

- 存：每一次「变了」之后整副重新编码、整包写库（攒 250 毫秒合并）。
- 底图重画（文档变了、视图在动）：整张过一遍包围盒，画看得见的。
- 橡皮、套索的命中测试：整张。
- 画成图：整张；文字块每块一次 html2canvas。
- 读：整副。
