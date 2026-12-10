// Edits = 改纸上东西的唯一一道门。每个动作在这里做三件事：改笔画仓、记 undo、告诉宿主「变了」。
// 输入层只经这里改文档，自己不记 undo、不碰存储。每一种修改都记 undo，没有「改了但不记」的路。
//
// 两种用法：
//   - 一步到位的（add / erase / editText / addPage / removePage）：这里改笔画仓。
//   - 边拖边改的（橡皮拖过、套索拖动、文字块拖动）：工具在拖的过程中直接叫笔画仓的
//     removeByIds / translate，抬手时用 recordErased / recordMoved 补记 undo + 通知。
//
// 多张：对条目的修改都落在翻开的那一张上，undo 条目记着是哪一张。撤销 / 重做别的张上的事，
// 先翻到那一张再做（人看得见撤销了什么）。翻张要收拾输入层和视图，所以不是这里直接叫笔画仓，
// 而是经 goToPage（接线的地方给的）。
//
// 「变了」只有一个信号，不带内容：宿主听到了自己来要字节。
//
// created 2026-12-09 by Claude Fable 5.2（引擎和外壳分开时，从 input.ts / textbox.ts / app.ts 三处收拢过来）
// edited by Claude Fable 5.2 2026-12-10（白板工单第 1½ 件：加「改了内容」，去掉不记 undo 的 touched）
// edited by Claude Fable 5.2 2026-12-10（白板工单第 3 件：多张；「变了」收成一个信号；undo 条目记哪一张）

import type { StrokeStore } from "./stroke-store.js";
import type { History } from "./history.js";
import type { Stroke, TextContent, TextStroke, UndoEntry } from "../types.js";
import { newGuid } from "./guid.js";

export class Edits {
  constructor(
    readonly store: StrokeStore,
    readonly history: History,
    private changed: () => void,
    private goToPage: (id: string) => void,
  ) {}

  private get page(): string { return this.store.currentPageId; }

  // ---- 条目上的新动作（记 undo）----

  // 放到纸上（还不在笔画仓里的）。
  add(strokes: Stroke[]): void {
    if (!strokes.length) return;
    for (const s of strokes) this.store.add(s);
    this.history.record({ type: "add", page: this.page, strokes });
    this.changed();
  }

  // 从纸上拿掉。
  erase(strokes: Stroke[]): void {
    this.store.removeByIds(strokes.map((s) => s.id));
    this.recordErased(strokes);
  }
  // 已经从笔画仓拿掉了（橡皮拖过的时候边擦边拿），补记 undo + 通知。
  recordErased(strokes: Stroke[]): void {
    if (!strokes.length) return;
    this.history.record({ type: "erase", page: this.page, strokes });
    this.changed();
  }

  // 已经挪过了（套索拖动、文字块拖动时边拖边挪），补记 undo + 通知。
  recordMoved(strokes: Stroke[], dx: number, dy: number): void {
    if (!strokes.length || (!dx && !dy)) return;
    this.history.record({ type: "move", page: this.page, strokes, dx, dy });
    this.changed();
  }

  // 改一个文字块的内容 / 宽度。
  editText(stroke: TextStroke, after: TextContent): void {
    const before: TextContent = { source: stroke.source, width: stroke.width || 0 };
    if (before.source === after.source && before.width === after.width) return;
    this.store.setText(stroke, after.source, after.width);
    this.history.record({ type: "edit", page: this.page, stroke, before, after });
    this.changed();
  }

  // 屏幕双击切工具时，第一下点出来的那个点：从纸上拿掉，undo 里也当没有过。
  forget(stroke: Stroke): void {
    this.store.removeByIds([stroke.id]);
    this.history.forgetAdded(stroke);
    this.changed();
  }

  // ---- 张上的新动作（记 undo）----

  // 在翻开的这一张后面加一张空白的，翻过去。返回新的一张的 id。
  addPage(): string {
    const id = newGuid();
    const index = this.store.pageIds.indexOf(this.page) + 1;
    this.store.insertPage(index, id);
    this.history.record({ type: "page-add", page: id, index });
    this.goToPage(id);
    this.changed();
    return id;
  }

  // 删一张（连同上面的东西；undo 原样放回）。只剩一张时不删，返回 false。
  removePage(id: string): boolean {
    if (this.store.pageIds.length <= 1 || !this.store.pageIds.includes(id)) return false;
    const { index, strokes } = this._takePage(id);
    this.history.record({ type: "page-remove", page: id, index, strokes });
    this.changed();
    return true;
  }

  // ---- undo / redo ----

  undo(): void {
    const e = this.history.takeUndo();
    if (!e) return;
    this._apply(e, false);
    this.history.restoreRedo(e);
    this.changed();
  }
  redo(): void {
    const e = this.history.takeRedo();
    if (!e) return;
    this._apply(e, true);
    this.history.restoreUndo(e);
    this.changed();
  }

  // forward = 照条目再做一遍（redo）；否则做它的反面（undo）。
  private _apply(e: UndoEntry, forward: boolean): void {
    if (e.type === "page-add" || e.type === "page-remove") {
      const insert = (e.type === "page-add") === forward;
      if (insert) {
        this.store.insertPage(e.index, e.page, e.type === "page-remove" ? e.strokes : []);
        this.goToPage(e.page);
      } else {
        this._takePage(e.page);     // 条目里已经记着它上面有什么（page-add 的那一张这时是空的）
      }
      return;
    }
    if (e.page !== this.page) this.goToPage(e.page);
    if (e.type === "add" || e.type === "erase") {
      const putBack = (e.type === "add") === forward;
      if (putBack) for (const s of e.strokes) this.store.add(s);    // 带着原来的 id 回来
      else this.store.removeByIds(e.strokes.map((s) => s.id));
    } else if (e.type === "move") {
      const k = forward ? 1 : -1;
      this.store.translate(e.strokes, k * e.dx, k * e.dy);
    } else {
      const c = forward ? e.after : e.before;
      this.store.setText(e.stroke, c.source, c.width);
    }
  }

  // 拿走一张；它正翻开着就先翻到旁边的一张（后面的，没有就前面的）。
  private _takePage(id: string): { index: number; strokes: Stroke[] } {
    if (id === this.page) {
      const ids = this.store.pageIds;
      const i = ids.indexOf(id);
      this.goToPage(ids[i + 1] ?? ids[i - 1]);
    }
    return this.store.takePage(id);
  }
}
