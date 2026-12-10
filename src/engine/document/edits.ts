// Edits = 改纸上东西的唯一一道门。每个动作在这里做三件事：改笔画仓、记 undo、告诉宿主「变了」。
// 输入层只经这里改文档，自己不记 undo、不碰存储。每一种修改都记 undo，没有「改了但不记」的路。
//
// 两种用法：
//   - 一步到位的（add / erase / editText）：这里改笔画仓。
//   - 边拖边改的（橡皮拖过、套索拖动、文字块拖动）：工具在拖的过程中直接叫笔画仓的
//     removeByIds / translate，抬手时用 recordErased / recordMoved 补记 undo + 通知。
//
// created 2026-12-09 by Claude Fable 5.2（引擎和外壳分开时，从 input.ts / textbox.ts / app.ts 三处收拢过来）
// edited by Claude Fable 5.2 2026-12-10（白板工单第 1½ 件：加「改了内容」，去掉不记 undo 的 touched）

import type { StrokeStore } from "./stroke-store.js";
import type { History } from "./history.js";
import type { DocChange, Stroke, TextContent, TextStroke } from "../types.js";

export class Edits {
  constructor(
    readonly store: StrokeStore,
    readonly history: History,
    private emit: (c: DocChange) => void,
  ) {}

  // ---- 新动作（记 undo）----

  // 放到纸上（还不在笔画仓里的）。
  add(strokes: Stroke[]): void {
    if (!strokes.length) return;
    for (const s of strokes) this.store.add(s);
    this.history.record({ type: "add", strokes });
    this.emit({ added: strokes, removed: [], updated: [] });
  }

  // 从纸上拿掉。
  erase(strokes: Stroke[]): void {
    this.store.removeByIds(ids(strokes));
    this.recordErased(strokes);
  }
  // 已经从笔画仓拿掉了（橡皮拖过的时候边擦边拿），补记 undo + 通知。
  recordErased(strokes: Stroke[]): void {
    if (!strokes.length) return;
    this.history.record({ type: "erase", strokes });
    this.emit({ added: [], removed: strokes, updated: [] });
  }

  // 已经挪过了（套索拖动、文字块拖动时边拖边挪），补记 undo + 通知。
  recordMoved(strokes: Stroke[], dx: number, dy: number): void {
    if (!strokes.length || (!dx && !dy)) return;
    this.history.record({ type: "move", strokes, dx, dy });
    this.emit({ added: [], removed: [], updated: strokes });
  }

  // 改一个文字块的内容 / 宽度。
  editText(stroke: TextStroke, after: TextContent): void {
    const before: TextContent = { source: stroke.source, width: stroke.width || 0 };
    if (before.source === after.source && before.width === after.width) return;
    this.store.setText(stroke, after.source, after.width);
    this.history.record({ type: "edit", stroke, before, after });
    this.emit({ added: [], removed: [], updated: [stroke] });
  }

  // 屏幕双击切工具时，第一下点出来的那个点：从纸上拿掉，undo 里也当没有过。
  forget(stroke: Stroke): void {
    this.store.removeByIds(ids([stroke]));
    this.history.forgetAdded(stroke);
    this.emit({ added: [], removed: [stroke], updated: [] });
  }

  // ---- undo / redo ----

  undo(): void {
    const e = this.history.takeUndo();
    if (!e) return;
    if (e.type === "add") this._takeOff(e.strokes);
    else if (e.type === "erase") this._putBack(e.strokes);
    else if (e.type === "move") this._shift(e.strokes, -e.dx, -e.dy);
    else this._setText(e.stroke, e.before);
    this.history.restoreRedo(e);
  }
  redo(): void {
    const e = this.history.takeRedo();
    if (!e) return;
    if (e.type === "add") this._putBack(e.strokes);
    else if (e.type === "erase") this._takeOff(e.strokes);
    else if (e.type === "move") this._shift(e.strokes, e.dx, e.dy);
    else this._setText(e.stroke, e.after);
    this.history.restoreUndo(e);
  }

  private _takeOff(strokes: Stroke[]): void {
    this.store.removeByIds(ids(strokes));
    this.emit({ added: [], removed: strokes, updated: [] });
  }
  private _putBack(strokes: Stroke[]): void {
    for (const s of strokes) this.store.add(s);   // 带着原来的 id 回来
    this.emit({ added: strokes, removed: [], updated: [] });
  }
  private _shift(strokes: Stroke[], dx: number, dy: number): void {
    this.store.translate(strokes, dx, dy);
    this.emit({ added: [], removed: [], updated: strokes });
  }
  private _setText(stroke: TextStroke, c: TextContent): void {
    this.store.setText(stroke, c.source, c.width);
    this.emit({ added: [], removed: [], updated: [stroke] });
  }
}

function ids(strokes: Stroke[]): number[] {
  return strokes.map((s) => s.id).filter((x): x is number => x != null);
}
