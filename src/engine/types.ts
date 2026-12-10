// 三层（输入、视图、文档）共用的类型。所有模块从这里取 stroke / 视图变换 / bbox 的形状，保证跨文件一致。
// （运行时无内容——纯类型，esbuild strip 后不产码。）

// bbox = [x0, y0, x1, y1]（世界坐标）。
export type BBox = [number, number, number, number];

// 画板内 / 世界的点。「画板内坐标」= 相对引擎自己那块画布左上角的 CSS px
// （代码里历史上叫 screen / sx / sy）；引擎不假设自己铺满整个页面。
export interface Point {
  x: number;
  y: number;
}

// 视图变换的三个数：画板内 = world * scale + t。（管着它的类是 view/viewport.ts 的 Viewport。）
export interface ViewTransform {
  tx: number;
  ty: number;
  scale: number;
}

// 手写笔画的点串：flat [x, y, pressure, x, y, pressure, ...]（世界坐标）。
// 画的过程中是可 push 的 number[]；endStroke 后转成 Float32Array 省内存。
export type PointArray = Float32Array | number[];

export type { GridMode, ToolName, KatexLike, LoadReport, WhiteboardNotice, WhiteboardSettings } from "./host-types.js";
import type { GridMode, ToolName } from "./host-types.js";

export interface ThemeColors {
  ink: string;
  bg: string;
  line: string;
}

// selectionBBox / computeBoundingBox 的返回形状（世界坐标包围盒）。
export interface WorldBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// ---- Stroke（多态）----
// 纸上的一个条目。手写笔画：没有 type 字段。文字块：type === "text"。
// id = GUID，条目造出来的时候就铸好（document/guid.ts 的 newGuid），之后不变。

export interface InkStroke {
  id: string;
  type?: undefined;
  color: string;         // 具体色值，或 "ink"（渲染时解析成当前主题墨色）
  width: number;
  points: PointArray;    // 正在写的时候是 number[]，落到纸上之后是 Float32Array
  bbox: BBox;
}

export interface TextStroke {
  id: string;
  type: "text";
  x: number;             // 世界坐标左上角
  y: number;
  source: string;        // text 混 $inline$ / $$display$$
  color: string;
  width: number;         // 世界 px 定宽；0 = 自然 pre 撑开
  bbox: BBox;
}

export type Stroke = InkStroke | TextStroke;

// ---- 撤销栈条目 ----
// History 拥有栈；条目只由 Edits（edits.ts）构造和施行。page = 这件事发生在哪一张（张的 GUID）。
// 条目上的四种：加了、拿掉了、挪了、（文字块）改了内容。张上的两种：加了一张、删了一张。
export type UndoEntry =
  | { type: "add"; page: string; strokes: Stroke[] }
  | { type: "erase"; page: string; strokes: Stroke[] }
  | { type: "move"; page: string; strokes: Stroke[]; dx: number; dy: number }
  | { type: "edit"; page: string; stroke: TextStroke; before: TextContent; after: TextContent }
  | { type: "page-add"; page: string; index: number }
  | { type: "page-remove"; page: string; index: number; strokes: Stroke[] };

// 文字块里人写的那一部分：源文本和定宽（世界 px；0 = 自然撑开）。
export interface TextContent {
  source: string;
  width: number;
}

// ---- 文字工具落点矩形（画板内坐标：相对引擎根元素左上角的 CSS px）----
// 文字工具拖出来的框，交给文字编辑框新建一块。
export interface TextPlaceRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}
