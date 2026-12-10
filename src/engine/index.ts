// 白板引擎的导出面。外壳（和以后别的宿主）只从这里拿东西。
// 导出面还没定稿：出货前给 user 过目（白板工单第 4 件）。

export { Whiteboard, GRID_MODES } from "./whiteboard.js";
export type { WhiteboardOptions } from "./whiteboard.js";
// 系统手势屏蔽：引擎对自己的根元素已经挂了；宿主想铺满整页就对自己的 document 再调一次。
export { guardSystemGestures } from "./input/pointers.js";
// load() 读不了时抛的；FORMAT_VERSION = 这个引擎写出去的字节格式版本。
export { WhiteboardFormatError, FORMAT_VERSION } from "./document/format.js";
export type { FormatErrorReason } from "./document/format.js";
// 导出（PNG / PDF）住在宿主那边，要用同一套画法：
export { drawStroke } from "./view/draw-stroke.js";
export { renderHtml } from "./view/text-layer.js";
export type {
  BBox, GridMode, InkStroke, KatexLike, LoadReport, Point, PointArray, Stroke, TextStroke,
  ThemeColors, ToolName, WhiteboardNotice, WorldBox,
} from "./types.js";
export type { ViewTransform as Viewport } from "./types.js";
