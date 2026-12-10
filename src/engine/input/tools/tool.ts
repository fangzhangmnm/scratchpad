// 工具的接口。五个工具（笔、橡皮、平移、套索、文字）长同一个样子；
// 指针路由（pointers.ts）决定一下指针归哪个工具，然后把落下 / 移动 / 抬起原样交过来。
// 加一种工具 = 加一个文件，在 Whiteboard 里登记一行。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 1½ 件）

import type { ThemeColors, WhiteboardSettings, WhiteboardNotice } from "../../types.js";
import type { ViewportReader } from "../../view/viewport.js";
import type { StrokeStore } from "../../document/stroke-store.js";
import type { Edits } from "../../document/edits.js";
import type { Selection } from "../selection.js";

// 指针路由换好坐标之后交给工具的一下。
export interface PointerSample {
  id: number;                               // pointerId
  kind: "pen" | "touch" | "mouse";
  x: number; y: number;                     // 画板内坐标
  pressure: number;                         // 原始压感；平滑是笔工具自己的事
  time: number;                             // 事件时间戳
}

// 「当这一下没发生过」：up 可以交回一个。指针路由判出屏幕双击时，用它收回第一下点出来的东西。
export type Retract = () => void;

export interface Tool {
  down(p: PointerSample): void;
  move(p: PointerSample, coalesced: readonly PointerSample[]): void;
  // cancelled = 系统收走了这个指针（pointercancel / pointerleave）。
  up(p: PointerSample, cancelled: boolean): Retract | void;
  // 这个指针被打断了（两指手势开始、落笔清手掌、鬼指针清理、切后台、屏幕双击的第二下）：
  // 收掉正在进行的东西。已经落到纸上的修改（擦掉的、挪了的）要记下来，不能留一半；
  // 还没落到纸上的（正在写的一笔、正在圈的套索、正在拖的框）丢掉。
  // 之后同一个指针可能还会有 move / up 进来，不认识的 id 一律不理。
  cancel(id: number): void;
  // 没有按下的指针在画板上移动（鼠标、悬停的笔）；null = 离开了。
  hover?(p: PointerSample | null): void;
  // 画自己正在进行的东西（叠在底图上）。ctx 是画板内坐标。
  paint?(ctx: CanvasRenderingContext2D, view: ViewportReader, colors: ThemeColors): void;
}

// 工具能碰到的全部东西（建工具时交给它）。
export interface ToolContext {
  readonly settings: Readonly<WhiteboardSettings>;   // 颜色、笔粗、压感开关……
  readonly view: ViewportReader;
  // 笔画仓：命中、套索用只读的那一面；边拖边改（橡皮边擦边拿、拖动边拖边挪）直接叫它，
  // 抬手时经 edits 补记。
  readonly doc: StrokeStore;
  readonly edits: Edits;                    // 记 undo + 通知宿主的唯一一道门
  readonly selection: Selection;
  requestPaint(): void;                     // 「我正在进行的东西变了，叠一帧」（不重画底图）
  notify(n: WhiteboardNotice): void;
}
