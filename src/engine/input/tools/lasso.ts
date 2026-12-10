// 套索：拖 = 圈一个多边形，松手选中圈到的；落点在已有选区的框里 = 拖动选区。
// 两指仍走指针路由的手势平移缩放（故选区拖动只单指）。命中的几何在笔画仓里。

import type { ThemeColors } from "../../types.js";
import type { ViewportReader } from "../../view/viewport.js";
import { SELECTION_COLOR } from "../selection.js";
import type { PointerSample, Tool, ToolContext } from "./tool.js";

interface Lassoing { mode: "lasso"; pts: number[] }                 // 世界坐标 flat [x,y,...]
interface Moving {
  mode: "move";
  startX: number; startY: number; lastX: number; lastY: number;    // 画板内
  totalDx: number; totalDy: number;                                 // 世界
  moved: boolean;
}

export class LassoTool implements Tool {
  private active = new Map<number, Lassoing | Moving>();

  constructor(private c: ToolContext) {}

  down(p: PointerSample): void {
    const { view, selection } = this.c;
    const w = view.toWorld(p.x, p.y);
    const bb = selection.bbox();
    const insideSel = bb && w.x >= bb.x0 && w.x <= bb.x1 && w.y >= bb.y0 && w.y <= bb.y1;
    if (insideSel) {
      this.active.set(p.id, {
        mode: "move", startX: p.x, startY: p.y, lastX: p.x, lastY: p.y,
        totalDx: 0, totalDy: 0, moved: false,
      });
    } else {
      selection.clear();          // 新套索：先弃旧选区
      this.active.set(p.id, { mode: "lasso", pts: [w.x, w.y] });
      this.c.requestPaint();
    }
  }

  move(p: PointerSample): void {
    const a = this.active.get(p.id);
    if (!a) return;
    const { view } = this.c;
    if (a.mode === "lasso") {
      // 追加套索顶点 (世界坐标)。距离门限省点，够平滑即可。
      const w = view.toWorld(p.x, p.y);
      const n = a.pts.length;
      const ldx = w.x - a.pts[n - 2], ldy = w.y - a.pts[n - 1];
      const minW = 2 / view.scale;   // ~2 屏幕 px
      if (ldx * ldx + ldy * ldy >= minW * minW) {
        a.pts.push(w.x, w.y);
        this.c.requestPaint();
      }
      return;
    }
    const dxS = p.x - a.lastX, dyS = p.y - a.lastY;
    a.lastX = p.x; a.lastY = p.y;
    const dx = dxS / view.scale, dy = dyS / view.scale;
    this.c.doc.translate(this.c.selection.items, dx, dy);
    a.totalDx += dx; a.totalDy += dy;
    if (Math.hypot(p.x - a.startX, p.y - a.startY) > 3) a.moved = true;
  }

  up(p: PointerSample, cancelled: boolean): void {
    const a = this.active.get(p.id);
    if (!a) return;
    this.active.delete(p.id);
    if (a.mode === "move") { this.commitMove(a); return; }
    this.c.requestPaint();
    if (cancelled) return;
    // 松手：套索多边形 → 选中集。太小 (几乎是点击) → 只清选区。
    if (a.pts.length < 6) { this.c.selection.clear(); return; }
    const hits = this.c.doc.inPolygon(a.pts);
    this.c.selection.set(hits);
    this.c.notify({ kind: "selected", count: hits.length });
  }

  // 在途的套索丢掉（已经选中的留着）；拖到一半的选区，挪了多少记多少。
  cancel(id: number): void {
    const a = this.active.get(id);
    if (!a) return;
    this.active.delete(id);
    if (a.mode === "move") this.commitMove(a);
    else this.c.requestPaint();
  }

  // 移动选区收尾：记 move 撤销（宿主收到「变了」去存）。没真移动就不记。
  private commitMove(a: Moving): void {
    const dx = a.totalDx, dy = a.totalDy;
    if (!dx && !dy) return;
    const strokes = this.c.selection.items.slice();
    if (!strokes.length) return;
    if (!a.moved) {
      // 点击/抖动级位移 (<阈值)：撤回那点漂移，不记 undo、不通知宿主。
      this.c.doc.translate(strokes, -dx, -dy);
      return;
    }
    this.c.edits.recordMoved(strokes, dx, dy);
  }

  // 正在圈的多边形
  paint(ctx: CanvasRenderingContext2D, view: ViewportReader, _colors: ThemeColors): void {
    const { tx, ty, scale } = view;
    for (const a of this.active.values()) {
      if (a.mode !== "lasso" || a.pts.length < 4) continue;
      const poly = a.pts;
      ctx.strokeStyle = SELECTION_COLOR;
      ctx.fillStyle = SELECTION_COLOR;
      ctx.globalAlpha = 0.10;
      ctx.beginPath();
      ctx.moveTo(poly[0] * scale + tx, poly[1] * scale + ty);
      for (let i = 2; i < poly.length; i += 2) {
        ctx.lineTo(poly[i] * scale + tx, poly[i + 1] * scale + ty);
      }
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}
