// 选区：选中了哪些、并集的框、变了的通知、把框画出来。手写和文字混装，都靠 bbox 统一处理。
// 笔画从纸上被拿掉时（橡皮、撤销、删除、整份换掉），自己把它从选区里剔掉——听笔画仓的变化，
// 不用每个拿掉笔画的地方各自记得来清（否则撤销「复制」后残留幽灵选框）。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 1½ 件：从 board.ts / input.ts 拆出来）

import type { Stroke, WhiteboardNotice, WorldBox } from "../types.js";
import type { StrokeReader } from "../document/stroke-store.js";
import type { Edits } from "../document/edits.js";
import type { ViewportReader } from "../view/viewport.js";
import { newGuid } from "../document/guid.js";

// 套索 / 选区高亮色 (主题无关，够醒目即可)
export const SELECTION_COLOR = "#3a86ff";

export class Selection {
  private _items: Stroke[] = [];
  onChange: (() => void) | null = null;
  private unsubscribe: () => void;

  constructor(doc: StrokeReader, private requestPaint: () => void) {
    this.unsubscribe = doc.subscribe((e) => {
      if (!this._items.length) return;
      if (e.kind === "replace") { this.clear(); return; }
      if (e.kind === "move" || e.kind === "edit") { this.requestPaint(); return; }   // 框跟着变
      if (e.kind !== "remove") return;
      const gone = new Set(e.strokes);
      const kept = this._items.filter((s) => !gone.has(s));
      if (kept.length !== this._items.length) this.set(kept);
    });
  }

  dispose(): void { this.unsubscribe(); this.onChange = null; }

  get items(): readonly Stroke[] { return this._items; }

  set(strokes: Stroke[]): void {
    this._items = strokes;
    if (this.onChange) this.onChange();
    this.requestPaint();
  }
  clear(): void {
    if (!this._items.length) return;
    this.set([]);
  }

  // 并集的框 (世界坐标)；空选区返回 null。「落点在选区里 → 拖动」的命中区就是它。
  bbox(): WorldBox | null {
    if (!this._items.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of this._items) {
      if (s.bbox[0] < x0) x0 = s.bbox[0];
      if (s.bbox[1] < y0) y0 = s.bbox[1];
      if (s.bbox[2] > x1) x1 = s.bbox[2];
      if (s.bbox[3] > y1) y1 = s.bbox[3];
    }
    return { x0, y0, x1, y1 };
  }

  // 单个并集框 (不是每条一个)。这个框就是移动的命中区，画框 = 把「能抓哪儿拖」如实画出来。
  paint(ctx: CanvasRenderingContext2D, view: ViewportReader): void {
    const bb = this.bbox();
    if (!bb) return;
    const { tx, ty, scale } = view;
    const pad = 5;   // 屏幕 px：框比内容略大一圈，好看清
    const x = bb.x0 * scale + tx - pad;
    const y = bb.y0 * scale + ty - pad;
    const w = (bb.x1 - bb.x0) * scale + pad * 2;
    const h = (bb.y1 - bb.y0) * scale + pad * 2;
    ctx.fillStyle = SELECTION_COLOR;
    ctx.globalAlpha = 0.06;             // 极淡填充：让它读作一块可抓的区域
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = SELECTION_COLOR;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
  }
}

// ---- 对选区的两个命令（键盘 Delete、子命令排的「复制」「删除」）----

// 删除选区。记成「拿掉了」：undo 会原样插回。
export function deleteSelected(selection: Selection, edits: Edits, notify: (n: WhiteboardNotice) => void): void {
  const strokes = selection.items.slice();
  if (!strokes.length) return;
  selection.clear();
  edits.erase(strokes);
  notify({ kind: "deleted", count: strokes.length });
}

// 复制选区：克隆选中的（各铸一个新 id）→ 偏移一点 → 放到纸上 → 选中副本。
// 偏移让副本一眼看出是复制、且能立刻拖走。记成「加了」：undo 删副本、redo 重插。
export function duplicateSelected(
  selection: Selection, edits: Edits, view: ViewportReader, notify: (n: WhiteboardNotice) => void,
): void {
  const src = selection.items.slice();
  if (!src.length) return;
  const off = 24 / view.scale;   // 固定 ~24 画板内 px 偏移 (与缩放无关)
  const clones = src.map((s) => cloneStrokeOffset(s, off, off));
  edits.add(clones);
  selection.set(clones);
  notify({ kind: "duplicated", count: clones.length });
}

// 深克隆一条 stroke 并整体偏移 (dx,dy 世界坐标)。副本铸一个新的 id。
// 手写：拷 points (Float32Array，stride 3 = x,y,pressure)，只挪 x/y；文字：拷字段 + 挪 x/y。
function cloneStrokeOffset(s: Stroke, dx: number, dy: number): Stroke {
  const bb: [number, number, number, number] =
    [s.bbox[0] + dx, s.bbox[1] + dy, s.bbox[2] + dx, s.bbox[3] + dy];
  if (s.type === "text") {
    return { id: newGuid(), type: "text", x: s.x + dx, y: s.y + dy, source: s.source, color: s.color, width: s.width, bbox: bb };
  }
  const src = s.points;
  const pts = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    pts[i] = src[i] + dx;
    pts[i + 1] = src[i + 1] + dy;
    pts[i + 2] = src[i + 2];
  }
  return { id: newGuid(), color: s.color, width: s.width, points: pts, bbox: bb };
}
