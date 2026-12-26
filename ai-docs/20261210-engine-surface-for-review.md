# 白板引擎的导出面（给 user 过目的那一份）

> created 2026-12-10 by Claude Fable 5.2 · as-of 2026-12-10（ScratchPad 本地 main 9e6a468；包 `@internal/whiteboard` 0.0.0；字节格式 0.1.0）
> 下面的代码块是 `bash scripts/engine-pack.sh` 打出来的包里的真实文件，原样贴的，没有手改。
> **已批准：user 2026-12-26「白板批准1.0，合，推」，包发 1.0.0，标签 `whiteboard-v1.0.0`。** 下文贴的清单和包名里的 0.0.0 是送审那一份的原样。edited by Claude Code（会话 wxhw-kb5）2026-12-26

宿主能拿到的东西只有 `index.d.ts` 里列的这些：一个类 `Whiteboard`、三个值（`GRID_MODES`、`guardSystemGestures`、`FORMAT_VERSION`）、一个错误类 `WhiteboardFormatError`、十三个类型。

## 1. 入口：dist/index.d.ts

```ts
export { Whiteboard, GRID_MODES } from "./whiteboard.js";
export { guardSystemGestures } from "./input/pointers.js";
export { WhiteboardFormatError, FORMAT_VERSION } from "./document/format.js";
export type { FormatErrorReason } from "./document/format.js";
export type { GridMode, Html2CanvasLike, ImageOptions, ItemCounts, KatexLike, LoadReport, RenderedImage, ToolName, WhiteboardNotice, WhiteboardOptions, WhiteboardSettings, WhiteboardView, } from "./host-types.js";
```

## 2. Whiteboard：dist/whiteboard.d.ts

`private` 的那几行是 tsc 照实打出来的，宿主用不到。公开成员 32 个（2026-12-26 加了 `fitView`，Claude Code，会话 wxhw-kb5）。

```ts
import { GRID_MODES } from "./view/renderer.js";
import type { Html2CanvasLike, ImageOptions, ItemCounts, KatexLike, LoadReport, RenderedImage, WhiteboardOptions, WhiteboardSettings, WhiteboardView } from "./host-types.js";
/** 一块白板。宿主给一个容器元素，引擎在里面建自己的 DOM。关于文档只有四样：load、save、onChange、undo。 */
export declare class Whiteboard {
    private root;
    private scratch;
    private html2canvas;
    private store;
    private history;
    private edits;
    private viewport;
    private renderer;
    private textLayer;
    private selection;
    private editor;
    private pointers;
    private state;
    private opts;
    private loading;
    private encoded;
    private pageViews;
    private disposed;
    private accent;
    /** container 的位置和尺寸由宿主定；引擎在里面建一个铺满它的根元素。 */
    constructor(container: HTMLElement, opts?: WhiteboardOptions);
    /** 宿主把白板关掉：放掉所有监听和尺寸观察，把引擎建的 DOM 从容器里拿走。之后这个对象不能再用。 */
    dispose(): void;
    /**
     * 读进一包字节（整副换掉；undo 清空、选区清掉、翻开第一张）。null = 开一副空白的（一张）。
     * 不触发 onChange / onPageChange——这是宿主自己交进来的。
     * 读不了（不是白板的字节、比这个引擎新一个 major、坏了）→ 抛 WhiteboardFormatError，眼前这一副不动。
     */
    load(bytes: Uint8Array | null): LoadReport;
    /**
     * 交出一包字节：纸上现有的全部（每一张）。擦掉的、undo 历史、视图不在里面。
     * 交出去的数组引擎自己还留着（到下一次「变了」为止），宿主别改它。
     */
    save(): Uint8Array;
    /** 现在交出去会是多少字节。提不提醒由宿主定。 */
    get byteSize(): number;
    /** 整副里现在有几样东西（每一张都算）。 */
    get itemCounts(): ItemCounts;
    /** 每一张的 GUID，按顺序。 */
    get pageIds(): readonly string[];
    /** 翻开的那一张。 */
    get currentPageId(): string;
    /** 翻到某一张。正在进行的一笔、开着的文字编辑框先收完整（落在原来那一张上）；每一张记着自己上次看到哪。 */
    openPage(id: string): void;
    /** 在翻开的这一张后面加一张空白的，翻过去。返回新的一张的 id。进 undo。 */
    addPage(): string;
    /** 删一张（默认删翻开的这一张）。进 undo。只剩一张时不删，返回 false。 */
    removePage(id?: string): boolean;
    /** 把翻开的这一张上的东西全拿掉。进 undo。 */
    clearPage(): void;
    /** 白板自己的 undo 栈，每一种修改都记。撤销别的张上的事会先翻到那一张。 */
    undo(): void;
    redo(): void;
    canUndo(): boolean;
    canRedo(): boolean;
    /** 现在的工具设置（一份拷贝）。 */
    get settings(): Readonly<WhiteboardSettings>;
    /** 改工具设置：只改交进来的那几项。换了工具会报 onToolChange。 */
    configure(patch: Partial<WhiteboardSettings>): void;
    /** 套索选中了几样。 */
    get selectionCount(): number;
    clearSelection(): void;
    deleteSelection(): void;
    duplicateSelection(): void;
    /** 眼前的视图（翻开的那一张的平移、缩放，加上网格）。 */
    get view(): Readonly<WhiteboardView>;
    /** 改视图：只改交进来的那几项。 */
    setView(patch: Partial<WhiteboardView>): void;
    /** 世界原点放到画板中心，缩放回 1。 */
    resetView(): void;
    /**
     * 把翻开的这一张上写过的范围放到画板中间，四周至少留 padding（画板内的 CSS px）。装不下就缩小，装得下就是原大，不放大。
     * 空的 = resetView()。
     */
    fitView(padding?: number): void;
    /** 以画板中心为锚缩放 (factor > 1 放大) */
    zoomBy(factor: number): void;
    /** 宿主在页面级尺寸信号（window.resize、visualViewport）来时调；画布自己的尺寸变化引擎自己看着。 */
    resize(): void;
    /**
     * 颜色是引擎自己的 CSS 变量（--wb-ink / --wb-bg / --wb-line / --wb-accent，样式表里还有几个，见 whiteboard.css）。
     * 宿主换了主题（这几个变量的值变了）之后叫一次，画布跟着重画；"ink" 色的笔画和文字跟着换。
     */
    refreshTheme(): void;
    /**
     * 宿主交进来的库，都可以不交。
     * katex：有了就渲染公式，没有就照源文本显示。html2canvas：renderImage() 画文字块用。
     * 只动交进来的那几项；交 null = 收回。
     */
    provide(libs: {
        katex?: KatexLike | null;
        html2canvas?: Html2CanvasLike | null;
    }): void;
    /** 把翻开的那一张画成一张图。"all" 而这一张是空的 → null。 */
    renderImage(opts: ImageOptions): Promise<RenderedImage | null>;
    /** 失焦 / 切后台 / 系统打断时宿主调：丢弃所有在途指针，回到干净基线。 */
    cancelAllPointers(): void;
    /** 笔正在写（落笔到抬笔后 600 毫秒）。变化经 onPenWritingChange 报。 */
    get penWriting(): boolean;
}
export { GRID_MODES };
```

## 3. 类型：dist/host-types.d.ts

```ts
export type ToolName = "pen" | "eraser" | "hand" | "text" | "select";
export type GridMode = "none" | "dots" | "squares" | "lines";
/** 工具设置。宿主经 Whiteboard.configure() 改，经 Whiteboard.settings 读。 */
export interface WhiteboardSettings {
    tool: ToolName;
    /** 新写的笔画和文字块的颜色：CSS 色值，或者 "ink"（跟着主题的墨色走）。 */
    color: string;
    /** 新写的笔画的粗细，单位 = 缩放为 1 时的 CSS px。 */
    width: number;
    /** 压感。只影响新写的笔画（关着时每个点的压感记成 1），已经在纸上的不变。 */
    pressureEnabled: boolean;
    /** 单指绘画：开 = 手指也能写；关 = 单指什么都不做（防手掌），平移走两指。 */
    singleFingerDraw: boolean;
    /** 临时平移（宿主按住空格这一类）：开着的时候落下的指针一律平移。 */
    temporaryPan: boolean;
}
/**
 * 视图。画板内坐标 = 世界坐标 × scale + (tx, ty)；画板内坐标的原点是白板自己那一块的左上角，单位 CSS px。
 * 视图不在字节里；每一张各记各的（只在内存里）。grid 是整副共用的。
 */
export interface WhiteboardView {
    tx: number;
    ty: number;
    scale: number;
    grid: GridMode;
}
/** 宿主交进来的 KaTeX（可以不交：不交时公式照源文本显示）。引擎不自带、不加载。 */
export interface KatexLike {
    renderToString(tex: string, options?: {
        displayMode?: boolean;
        throwOnError?: boolean;
    }): string;
}
/** 宿主交进来的 html2canvas（可以不交：不交时 renderImage() 画不了文字块，在回执里报数）。引擎不自带、不加载。 */
export type Html2CanvasLike = (element: HTMLElement, options?: {
    backgroundColor?: string | null;
    scale?: number;
    logging?: boolean;
    useCORS?: boolean;
}) => Promise<HTMLCanvasElement>;
/** load() 的回执。读不了的不在这里——那种直接抛 WhiteboardFormatError。 */
export interface LoadReport {
    /** 这包字节是哪一版格式写的。null = 不是从字节读的（load(null) 开一副空白的）。 */
    formatVersion: [number, number, number] | null;
    /** 这个引擎不认识、所以没读进来的记录和条目有几个（比这个引擎新的版本写的）。存的时候不会写回去。 */
    skipped: number;
}
/** 引擎里发生了一件宿主可能想提示一句的事。引擎不带文案，措辞归宿主。 */
export type WhiteboardNotice = {
    kind: "gesture-undo";
} | {
    kind: "gesture-redo";
} | {
    kind: "double-tap-tool";
    tool: ToolName;
} | {
    kind: "selected";
    count: number;
} | {
    kind: "deleted";
    count: number;
} | {
    kind: "duplicated";
    count: number;
} | {
    kind: "text-added";
} | {
    kind: "text-deleted";
};
/** renderImage() 要画哪一块、画多细。画的是翻开的那一张；网格不画。 */
export interface ImageOptions {
    /** "view" = 眼前看到的这一块；"all" = 这一张上所有东西的包围盒。 */
    region: "view" | "all";
    /** 图上几个像素对一个 CSS px。"view" 按屏幕上的 CSS px 算，"all" 按缩放为 1 时的 CSS px 算。 */
    pixelRatio: number;
    /** "all"：四周留白，单位 = 缩放为 1 时的 CSS px。默认 0。 */
    padding?: number;
    /** 图的任何一边超过这么多像素就整张等比缩小。默认不限。 */
    maxSize?: number;
}
/** renderImage() 的回执。 */
export interface RenderedImage {
    canvas: HTMLCanvasElement;
    /** 这张图盖住的范围，单位 CSS px（"all" = 缩放为 1 时的大小，含留白）。宿主算纸张尺寸用。 */
    width: number;
    height: number;
    /** 没画上去的文字块有几块（宿主没交 html2canvas，或者它画某一块时失败了）。 */
    textsSkipped: number;
}
/** 整副白板里现在有几样东西（每一张都算）。 */
export interface ItemCounts {
    /** 手写的笔画 */
    strokes: number;
    /** 文字块（含公式） */
    texts: number;
}
/** new Whiteboard(container, options) 的 options。都可以不给。 */
export interface WhiteboardOptions {
    katex?: KatexLike | null;
    html2canvas?: Html2CanvasLike | null;
    /** 文字编辑框的占位字（文案归宿主）。 */
    textPlaceholder?: string;
    /**
     * 一副白板变了（条目加了 / 拿掉 / 挪了 / 改了，张加了 / 删了，undo / redo）。一个信号，不带内容：
     * 宿主听到了叫 save() 拿整包字节（攒一会儿再拿也行）。load() 不触发。
     */
    onChange?: () => void;
    /** 张的清单变了，或者翻到了另一张。 */
    onPageChange?: () => void;
    /** 平移 / 缩放 / 网格变了。 */
    onViewChange?: () => void;
    /** 当前的工具变了（宿主自己 configure 的、屏幕双击换的都报）。 */
    onToolChange?: (tool: ToolName) => void;
    onSelectionChange?: () => void;
    /** canUndo / canRedo 可能变了。 */
    onHistoryChange?: () => void;
    onNotice?: (notice: WhiteboardNotice) => void;
    /** 「笔正在写」变了：笔尖落下 → true；最后一支笔抬起 600 毫秒后 → false。切后台 / 读进新的一份时立刻 false。 */
    onPenWritingChange?: (writing: boolean) => void;
}
```

## 4. 另外三样（从各自的 .d.ts 里摘的）

```ts
/**
 * 系统手势屏蔽：防系统抢手势、防长按弹奇怪的菜单。挂在 scope 上（capture + 非 passive，抢在系统前面），
 * 只管 scope 里面。返回拆掉的函数。抄自 WebPaint (v216/v232)，按 ScratchPad 调整：
 * - 「三指轻点 = 重做」走指针事件；这里 preventDefault 只压系统 touch 默认动作，pointerdown/up 照常来，
 * 反而把三指从 iPad 系统手势（分屏 / Slide Over / 截图）手里抢回来。
 * - 文字编辑框要能选中、弹菜单 → 输入框放行。
 */
export declare function guardSystemGestures(scope: EventTarget): () => void;

/** 这个引擎写出去的字节格式版本 [major, minor, patch]。读的时候只看一件事：文件的 major 比这里新 → 拒读。 */
export declare const FORMAT_VERSION: readonly [number, number, number];
/** 读不了的三种：不是白板的字节、是比这个引擎新一个 major 的版本写的、坏了。 */
export type FormatErrorReason = "not-a-whiteboard" | "newer-major" | "corrupt";
/** load() 读不了时抛的。reason 说是哪一种；这时眼前的那一副没有动。 */
export declare class WhiteboardFormatError extends Error {
    readonly reason: FormatErrorReason;
    constructor(reason: FormatErrorReason, detail: string);
}
```

## 5. 打包清单

`internal-whiteboard-0.0.0.tgz`，104K。`dist/` = tsc 发射的 .js 和 .d.ts，外加 `whiteboard.css`；`src/` = 源，对照用。

```
package/LICENSE
package/README.md
package/dist/document/edits.d.ts
package/dist/document/edits.js
package/dist/document/format.d.ts
package/dist/document/format.js
package/dist/document/guid.d.ts
package/dist/document/guid.js
package/dist/document/history.d.ts
package/dist/document/history.js
package/dist/document/stroke-store.d.ts
package/dist/document/stroke-store.js
package/dist/host-types.d.ts
package/dist/host-types.js
package/dist/index.d.ts
package/dist/index.js
package/dist/input/pointers.d.ts
package/dist/input/pointers.js
package/dist/input/selection.d.ts
package/dist/input/selection.js
package/dist/input/text-editor.d.ts
package/dist/input/text-editor.js
package/dist/input/tools/eraser.d.ts
package/dist/input/tools/eraser.js
package/dist/input/tools/lasso.d.ts
package/dist/input/tools/lasso.js
package/dist/input/tools/pan.d.ts
package/dist/input/tools/pan.js
package/dist/input/tools/pen.d.ts
package/dist/input/tools/pen.js
package/dist/input/tools/text.d.ts
package/dist/input/tools/text.js
package/dist/input/tools/tool.d.ts
package/dist/input/tools/tool.js
package/dist/types.d.ts
package/dist/types.js
package/dist/view/draw-stroke.d.ts
package/dist/view/draw-stroke.js
package/dist/view/image.d.ts
package/dist/view/image.js
package/dist/view/renderer.d.ts
package/dist/view/renderer.js
package/dist/view/text-layer.d.ts
package/dist/view/text-layer.js
package/dist/view/viewport.d.ts
package/dist/view/viewport.js
package/dist/whiteboard.css
package/dist/whiteboard.d.ts
package/dist/whiteboard.js
package/package.json
package/src/document/edits.ts
package/src/document/format.ts
package/src/document/guid.ts
package/src/document/history.ts
package/src/document/stroke-store.ts
package/src/host-types.ts
package/src/index.ts
package/src/input/pointers.ts
package/src/input/selection.ts
package/src/input/text-editor.ts
package/src/input/tools/eraser.ts
package/src/input/tools/lasso.ts
package/src/input/tools/pan.ts
package/src/input/tools/pen.ts
package/src/input/tools/text.ts
package/src/input/tools/tool.ts
package/src/types.ts
package/src/view/draw-stroke.ts
package/src/view/image.ts
package/src/view/renderer.ts
package/src/view/text-layer.ts
package/src/view/viewport.ts
package/src/whiteboard.ts
```

## 6. package.json

```json
{
  "name": "@internal/whiteboard",
  "version": "0.0.0",
  "description": "PWA 家族的白板引擎：手写笔画、文字和公式块、几张无限画布、自己的 undo。只和宿主交换一包字节；不碰本机存储、不联网。源在 ScratchPad 仓的 src/engine/，由 ScratchPad 维护。",
  "type": "module",
  "license": "MIT",
  "files": ["dist", "src", "README.md"],
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    },
    "./whiteboard.css": "./dist/whiteboard.css"
  }
}
```
