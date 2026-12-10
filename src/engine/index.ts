// 白板引擎的导出面。宿主只从这里拿东西。
// 写给宿主的说明 = README.md（同一个目录）。类型都在 host-types.ts。

// Whiteboard = 引擎对宿主的唯一入口；GRID_MODES = 网格的几档（宿主做「换一档」的钮用）。
export { Whiteboard, GRID_MODES } from "./whiteboard.js";
// 系统手势屏蔽：引擎对自己的根元素已经挂了；宿主想铺满整页就对自己的 document 再调一次。
export { guardSystemGestures } from "./input/pointers.js";
// load() 读不了时抛的；FORMAT_VERSION = 这个引擎写出去的字节格式版本。
export { WhiteboardFormatError, FORMAT_VERSION } from "./document/format.js";
export type { FormatErrorReason } from "./document/format.js";
export type {
  GridMode, Html2CanvasLike, ImageOptions, ItemCounts, KatexLike, LoadReport, RenderedImage, ToolName,
  WhiteboardNotice, WhiteboardOptions, WhiteboardSettings, WhiteboardView,
} from "./host-types.js";
