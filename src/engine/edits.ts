// Edits = 改纸上东西的唯一一道门。每个动作在这里做三件事：改笔画仓、记 undo、告诉宿主「变了」。
// 输入层（input）和文字框（textbox）都只经这里改文档，自己不记 undo、不碰存储。
//
// created 2026-12-09 by Claude Fable 5.2（引擎和外壳分开时，从 input.ts / textbox.ts / app.ts 三处收拢过来）

import type { Board } from "./board.js";
import type { History } from "./history.js";
import type { DocChange, Stroke } from "./types.js";

export class Edits {
  constructor(
    private board: Board,
    readonly history: History,
    private emit: (c: DocChange) => void,
  ) {}

  // ---- 新动作（记 undo）----

  // 放到纸上（还不在笔画仓里的）。
  add(strokes: Stroke[]): void {
    for (const s of strokes) this.board.store.add(s);
    this.recordAdded(strokes);
  }
  // 已经在笔画仓里了（落笔时 Board.endStroke 放进去的），补记 undo + 通知。
  recordAdded(strokes: Stroke[]): void {
    if (!strokes.length) return;
    this.history.record({ type: "add", strokes });
    this.emit({ added: strokes, removed: [], updated: [] });
  }

  // 从纸上拿掉。
  erase(strokes: Stroke[]): void {
    this.board.removeStrokesByIds(ids(strokes));
    this.recordErased(strokes);
  }
  // 已经从笔画仓拿掉了（橡皮拖过的时候边擦边拿），补记 undo + 通知。
  recordErased(strokes: Stroke[]): void {
    if (!strokes.length) return;
    this.history.record({ type: "erase", strokes });
    this.emit({ added: [], removed: strokes, updated: [] });
  }

  // 已经挪过了（套索拖动时边拖边挪），补记 undo + 通知。
  recordMoved(strokes: Stroke[], dx: number, dy: number): void {
    if (!strokes.length) return;
    this.history.record({ type: "move", strokes, dx, dy });
    this.emit({ added: [], removed: [], updated: strokes });
  }

  // 改了但不记 undo：文字块改内容 / 改宽度、文字工具下直接拖文字块。
  // （这两样从 v33 起就不进 undo，分开时原样保留。）
  touched(strokes: Stroke[]): void {
    if (!strokes.length) return;
    this.emit({ added: [], removed: [], updated: strokes });
  }

  // 屏幕双击切工具时，第一下点出来的那个点：从纸上拿掉，undo 里也当没有过。
  forget(stroke: Stroke): void {
    this.board.removeStrokesByIds(ids([stroke]));
    this.history.forgetAdded(stroke);
    this.emit({ added: [], removed: [stroke], updated: [] });
  }

  // ---- undo / redo ----

  undo(): void {
    const e = this.history.takeUndo();
    if (!e) return;
    if (e.type === "add") this._takeOff(e.strokes);
    else if (e.type === "erase") this._putBack(e.strokes);
    else this._shift(e.strokes, -e.dx, -e.dy);
    this.history.restoreRedo(e);
  }
  redo(): void {
    const e = this.history.takeRedo();
    if (!e) return;
    if (e.type === "add") this._putBack(e.strokes);
    else if (e.type === "erase") this._takeOff(e.strokes);
    else this._shift(e.strokes, e.dx, e.dy);
    this.history.restoreUndo(e);
  }

  private _takeOff(strokes: Stroke[]): void {
    this.board.removeStrokesByIds(ids(strokes));
    this.emit({ added: [], removed: strokes, updated: [] });
  }
  private _putBack(strokes: Stroke[]): void {
    for (const s of strokes) this.board.store.add(s);   // 带着原来的 id 回来
    this.emit({ added: strokes, removed: [], updated: [] });
  }
  private _shift(strokes: Stroke[], dx: number, dy: number): void {
    this.board.translateStrokes(strokes, dx, dy);
    this.emit({ added: [], removed: [], updated: strokes });
  }
}

function ids(strokes: Stroke[]): number[] {
  return strokes.map((s) => s.id).filter((x): x is number => x != null);
}
