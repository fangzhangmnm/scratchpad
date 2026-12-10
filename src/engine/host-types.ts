// 引擎和宿主之间用到的类型，全在这一个文件里。宿主从 index.ts 拿；三层也可以 import 这里。
// 条目长什么样（笔画、文字块）不在这里：宿主拿不到条目，只拿得到整包字节。
// （运行时无内容——纯类型。）
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 4 件：出货前把对宿主的类型收到一处）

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
  renderToString(tex: string, options?: { displayMode?: boolean; throwOnError?: boolean }): string;
}

/** 宿主交进来的 html2canvas（可以不交：不交时 renderImage() 画不了文字块，在回执里报数）。引擎不自带、不加载。 */
export type Html2CanvasLike = (
  element: HTMLElement,
  options?: { backgroundColor?: string | null; scale?: number; logging?: boolean; useCORS?: boolean },
) => Promise<HTMLCanvasElement>;

/** load() 的回执。读不了的不在这里——那种直接抛 WhiteboardFormatError。 */
export interface LoadReport {
  /** 这包字节是哪一版格式写的。null = 不是从字节读的（load(null) 开一副空白的）。 */
  formatVersion: [number, number, number] | null;
  /** 这个引擎不认识、所以没读进来的记录和条目有几个（比这个引擎新的版本写的）。存的时候不会写回去。 */
  skipped: number;
}

/** 引擎里发生了一件宿主可能想提示一句的事。引擎不带文案，措辞归宿主。 */
export type WhiteboardNotice =
  | { kind: "gesture-undo" }
  | { kind: "gesture-redo" }
  | { kind: "double-tap-tool"; tool: ToolName }
  | { kind: "selected"; count: number }
  | { kind: "deleted"; count: number }
  | { kind: "duplicated"; count: number }
  | { kind: "text-added" }
  | { kind: "text-deleted" };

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
