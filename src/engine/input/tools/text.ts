// 文字工具：在空白处拖一个框 → 松手在那里开编辑框新建；落在已有的文字块上 → 没动就打开编辑、动了就是拖动。
// 文字块的 DOM 元素不接指针，这里按 bbox 命中。所以文字块的拖动和别的输入走同一条路：
// 指针路由的手掌、手势规则管得到它，拖动记成「挪了」进 undo。

import type { TextStroke, ThemeColors } from "../../types.js";
import type { ViewportReader } from "../../view/viewport.js";
import type { TextEditor } from "../text-editor.js";
import type { PointerSample, Tool, ToolContext } from "./tool.js";

const DRAG_THRESHOLD_SQ = 16;   // 4 px²；超过就当拖动
const MIN_DRAG = 24;            // 新建的框：拖得比这小 = 点击，不新建

interface Creating { mode: "create"; startX: number; startY: number; x: number; y: number }   // 画板内
interface Dragging {
  mode: "drag";
  stroke: TextStroke;
  startX: number; startY: number;      // 画板内
  dx: number; dy: number;              // 已经挪了多少（世界）
  moved: boolean;
}

export interface TextToolDeps {
  editor: TextEditor;
  accent(): string;                              // 虚线框的颜色
  setCursor(c: "move" | "grabbing" | null): void;
}

export class TextTool implements Tool {
  private active = new Map<number, Creating | Dragging>();
  private hovered: TextStroke | null = null;

  constructor(private c: ToolContext, private d: TextToolDeps) {}

  down(p: PointerSample): void {
    const hit = this.textAt(p);
    if (hit) {
      this.active.set(p.id, { mode: "drag", stroke: hit, startX: p.x, startY: p.y, dx: 0, dy: 0, moved: false });
      this.d.setCursor("grabbing");
    } else {
      this.active.set(p.id, { mode: "create", startX: p.x, startY: p.y, x: p.x, y: p.y });
    }
    this.c.requestPaint();
  }

  move(p: PointerSample): void {
    const a = this.active.get(p.id);
    if (!a) return;
    if (a.mode === "create") {
      a.x = p.x; a.y = p.y;
      this.c.requestPaint();
      return;
    }
    const dxS = p.x - a.startX, dyS = p.y - a.startY;
    if (!a.moved && dxS * dxS + dyS * dyS < DRAG_THRESHOLD_SQ) return;
    a.moved = true;
    // 画板内位移转世界位移：除以 scale
    const scale = this.c.view.scale;
    const tdx = dxS / scale, tdy = dyS / scale;
    this.c.doc.translate([a.stroke], tdx - a.dx, tdy - a.dy);
    a.dx = tdx; a.dy = tdy;
    this.c.requestPaint();
  }

  up(p: PointerSample, cancelled: boolean): void {
    const a = this.active.get(p.id);
    if (!a) return;
    this.active.delete(p.id);
    this.c.requestPaint();
    if (a.mode === "drag") {
      this.d.setCursor(this.hovered ? "move" : null);
      if (a.moved) this.c.edits.recordMoved([a.stroke], a.dx, a.dy);   // 拖到哪算哪
      else if (!cancelled) this.d.editor.open(a.stroke);               // 没动 = 点击 → 编辑
      return;
    }
    // 收尾：拖得够大 → 在那个矩形开编辑框；小到几乎是点击 → 放弃，挂着的空编辑框也一起关掉
    const x0 = Math.min(a.startX, p.x), y0 = Math.min(a.startY, p.y);
    const sw = Math.abs(p.x - a.startX), sh = Math.abs(p.y - a.startY);
    if (sw >= MIN_DRAG || sh >= MIN_DRAG) {
      this.d.editor.open({ sx: x0, sy: y0, sw: Math.max(sw, 60), sh: Math.max(sh, 24) });
    } else {
      this.d.editor.dismissIfEmpty();
    }
  }

  // 正在拖的框丢掉；拖到一半的文字块，挪了多少记多少。
  cancel(id: number): void {
    const a = this.active.get(id);
    if (!a) return;
    this.active.delete(id);
    this.c.requestPaint();
    if (a.mode === "drag") {
      this.d.setCursor(null);
      if (a.moved) this.c.edits.recordMoved([a.stroke], a.dx, a.dy);
    }
  }

  hover(p: PointerSample | null): void {
    const hit = p ? this.textAt(p) : null;
    if (hit === this.hovered) return;
    this.hovered = hit;
    if (![...this.active.values()].some((a) => a.mode === "drag")) this.d.setCursor(hit ? "move" : null);
    this.c.requestPaint();
  }

  // 落点下面最上面的那个文字块
  private textAt(p: PointerSample): TextStroke | null {
    const w = this.c.view.toWorld(p.x, p.y);
    const all = this.c.doc.all;
    for (let i = all.length - 1; i >= 0; i--) {
      const s = all[i];
      if (s.type !== "text") continue;
      if (w.x >= s.bbox[0] && w.x <= s.bbox[2] && w.y >= s.bbox[1] && w.y <= s.bbox[3]) return s;
    }
    return null;
  }

  paint(ctx: CanvasRenderingContext2D, view: ViewportReader, _colors: ThemeColors): void {
    const accent = this.d.accent();
    ctx.strokeStyle = accent;
    // 鼠标悬停着的、正在拖的文字块：外面一圈虚线
    const outlined = new Set<TextStroke>();
    if (this.hovered && this.c.doc.findById(this.hovered.id!) === this.hovered) outlined.add(this.hovered);
    for (const a of this.active.values()) if (a.mode === "drag") outlined.add(a.stroke);
    for (const s of outlined) {
      const a = view.toView(s.bbox[0], s.bbox[1]);
      const b = view.toView(s.bbox[2], s.bbox[3]);
      const off = 4;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(a.x - off, a.y - off, b.x - a.x + off * 2, b.y - a.y + off * 2);
    }
    // 正在拖的新建框，松手才落编辑框
    for (const a of this.active.values()) {
      if (a.mode !== "create") continue;
      const x = Math.min(a.startX, a.x), y = Math.min(a.startY, a.y);
      const w = Math.abs(a.x - a.startX), h = Math.abs(a.y - a.startY);
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.06;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, w, h);
    }
    ctx.setLineDash([]);
  }
}
