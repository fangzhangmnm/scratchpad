// 白板引擎的导出面。外壳（和以后别的宿主）只从这里拿东西。
// 导出面还没定稿：字节格式、多张是白板工单的第 3 件；出货前给 user 过目（第 4 件）。

export { Whiteboard, GRID_MODES } from "./whiteboard.js";
export type { WhiteboardOptions } from "./whiteboard.js";
// 系统手势屏蔽：引擎对自己的根元素已经挂了；宿主想铺满整页就对自己的 document 再调一次。
export { guardSystemGestures } from "./input/pointers.js";
// 导出（PNG / PDF）住在宿主那边，要用同一套画法：
export { drawStroke } from "./view/draw-stroke.js";
export { renderHtml } from "./view/text-layer.js";
export type {
  BBox, DocChange, GridMode, InkStroke, KatexLike, Point, PointArray, Stroke, TextStroke,
  ThemeColors, ToolName, WhiteboardNotice, WorldBox,
} from "./types.js";
export type { ViewTransform as Viewport } from "./types.js";
