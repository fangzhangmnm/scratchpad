// Renderer = 画布 + 把文档画出来。知道文档（只读）和视图的数；不知道指针、工具、选区。
//
// 两层：
//   底图   = 背景 + 网格 + 纸上所有看得见的笔画，画在一块离屏画布上。文档或视图变了才重画（invalidate）。
//   叠的   = 各家登记的 painter（正在写的那一笔、选区的框、套索、文字工具的框）。每一帧先把底图贴上来，再叠。
// 所以写字时每一下移动（requestPaint）只贴一次底图 + 画正在写的那一笔，不随纸上的笔画数涨。
// 平移 / 缩放时底图每帧重画。
//
// 文字块不在画布上，走 DOM 浮层（text-layer.ts）；每帧画完叫 onAfterPaint，浮层跟上视图。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 1½ 件：从 board.ts 拆出来，加底图）

import type { GridMode, ThemeColors } from "../types.js";
import type { StrokeReader } from "../document/stroke-store.js";
import type { Viewport, ViewportReader } from "./viewport.js";
import { drawStroke } from "./draw-stroke.js";

/** 网格的几档，按「换一档」的顺序。 */
export const GRID_MODES: readonly GridMode[] = ["none", "dots", "squares", "lines"];
const GRID_SIZE_WORLD = 32; // 一个网格 = 32 world units

// 叠在底图上的一层。ctx 已经设成 CSS px（画板内坐标）；要换算世界坐标用 view。
export type Painter = (ctx: CanvasRenderingContext2D, view: ViewportReader, colors: ThemeColors) => void;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private baseCtx: CanvasRenderingContext2D;
  private baseDirty = true;
  private dpr: number;
  private raf: number | null = null;
  private ro: ResizeObserver | null = null;
  private painters: Painter[] = [];
  private colors: ThemeColors = { ink: "#1b1b1b", bg: "#f6f4ef", line: "#d8d2c4" };
  private disposed = false;
  gridMode: GridMode = "dots";
  // 每帧画完之后（文字浮层跟上视图）
  onAfterPaint: (() => void) | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private doc: StrokeReader,
    private viewport: Viewport,
  ) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.base = canvas.ownerDocument.createElement("canvas");
    this.baseCtx = this.base.getContext("2d", { alpha: false })!;
    this.dpr = Math.max(1, window.devicePixelRatio || 1);

    this.resize();
    // 只观察自己这块画布的 CSS 尺寸。页面级的信号（window.resize、visualViewport）引擎不听——
    // iOS 上地址栏 / 键盘推 visualViewport 时不一定动到画布的尺寸，那几路由宿主听了之后调 resize()
    // （教训见 docs/20260529-canvas-resize.md）。
    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this.canvas);
    }
  }

  // 画板的 CSS 尺寸
  get viewWidth(): number { return this.canvas.clientWidth; }
  get viewHeight(): number { return this.canvas.clientHeight; }

  setThemeColors({ ink, bg, line }: ThemeColors): void {
    this.colors = { ink, bg, line };
    this.invalidate();
  }
  // 主题色快照（导出等外部渲染取色的唯一入口）。
  getThemeColors(): ThemeColors { return { ...this.colors }; }

  addPainter(p: Painter): void { this.painters.push(p); }

  // 文档、视图、网格、主题变了：下一帧重画底图。
  invalidate(): void {
    this.baseDirty = true;
    this.requestPaint();
  }
  // 只是叠的那一层变了：下一帧贴底图 + 叠，不重画底图。
  requestPaint(): void {
    if (this.raf != null || this.disposed) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = null;
      this.paint();
    });
  }

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;   // 还没排版（宿主的容器没有尺寸）；有了尺寸 ResizeObserver 会再叫
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    // 没变就不动 — ResizeObserver / visualViewport / window.resize 频繁触发，
    // 多余的 canvas.width = ... 会清空 backing buffer，触发不必要的 reflow
    if (tw === this.canvas.width && th === this.canvas.height && dpr === this.dpr) return;
    this.dpr = dpr;
    this.canvas.width = tw;
    this.canvas.height = th;
    this.base.width = tw;
    this.base.height = th;
    // 第一次有尺寸、还没人摆过视图 → 把世界原点放到画板中心
    this.viewport.centerIfFresh(w, h);
    this.invalidate();
  }

  dispose(): void {
    this.disposed = true;
    if (this.ro) { this.ro.disconnect(); this.ro = null; }
    if (this.raf != null) { cancelAnimationFrame(this.raf); this.raf = null; }
    this.painters = [];
    this.onAfterPaint = null;
  }

  private paint(): void {
    const W = this.canvas.width, H = this.canvas.height;
    if (!W || !H) return;
    if (this.baseDirty) {
      this.baseDirty = false;
      this.paintBase();
    }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const p of this.painters) {
      ctx.save();
      p(ctx, this.viewport, this.colors);
      ctx.restore();
    }
    if (this.onAfterPaint) this.onAfterPaint();
  }

  // 底图：背景 + 网格 + 纸上看得见的笔画。
  private paintBase(): void {
    const ctx = this.baseCtx;
    const W = this.base.width, H = this.base.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.colors.bg;
    ctx.fillRect(0, 0, W, H);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawGrid(ctx);

    // 视口的 *世界* 边界 (做 bbox 剔除)
    const wView = this.worldViewport();
    for (const s of this.doc.all) {
      if (s.type === "text") continue;            // 文字块走 DOM 浮层
      if (!aabbIntersect(s.bbox, wView)) continue;
      drawStroke(ctx, s, this.viewport, this.colors.ink);
    }
  }

  private worldViewport(): number[] {
    const w = this.canvas.clientWidth || this.canvas.width / this.dpr;
    const h = this.canvas.clientHeight || this.canvas.height / this.dpr;
    const { tx, ty, scale } = this.viewport;
    return [
      (0 - tx) / scale, (0 - ty) / scale,
      (w - tx) / scale, (h - ty) / scale,
    ];
  }

  private drawGrid(ctx: CanvasRenderingContext2D): void {
    if (this.gridMode === "none") return;
    const { tx, ty, scale } = this.viewport;
    const gridColor = this.colors.line;
    const w = this.canvas.clientWidth || this.canvas.width / this.dpr;
    const h = this.canvas.clientHeight || this.canvas.height / this.dpr;

    // grid 间距：scale 太小时跳大格，太大时跳小格 — 永远显示 ~16-64 px
    let step = GRID_SIZE_WORLD;
    let stepScreen = step * scale;
    while (stepScreen < 16) { step *= 2; stepScreen *= 2; }
    while (stepScreen > 64) { step /= 2; stepScreen /= 2; }

    const startX = Math.floor((0 - tx) / stepScreen) * stepScreen + tx;
    const startY = Math.floor((0 - ty) / stepScreen) * stepScreen + ty;

    ctx.strokeStyle = gridColor;
    ctx.fillStyle = gridColor;

    if (this.gridMode === "dots") {
      const r = Math.max(0.5, Math.min(1.5, stepScreen / 40));
      ctx.beginPath();
      for (let x = startX; x < w + stepScreen; x += stepScreen) {
        for (let y = startY; y < h + stepScreen; y += stepScreen) {
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    } else if (this.gridMode === "squares") {
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = startX; x < w + stepScreen; x += stepScreen) {
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, h);
      }
      for (let y = startY; y < h + stepScreen; y += stepScreen) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(w, Math.round(y) + 0.5);
      }
      ctx.stroke();
    } else if (this.gridMode === "lines") {
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = startY; y < h + stepScreen; y += stepScreen) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(w, Math.round(y) + 0.5);
      }
      ctx.stroke();
    }

    // 原点十字 (淡，只在 scale 接近 1 时显示)
    if (scale > 0.4 && scale < 4) {
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx - 8, ty); ctx.lineTo(tx + 8, ty);
      ctx.moveTo(tx, ty - 8); ctx.lineTo(tx, ty + 8);
      ctx.stroke();
    }
  }
}

function aabbIntersect(b: readonly number[], v: readonly number[]): boolean {
  // b = [x0,y0,x1,y1], v 同
  return !(b[2] < v[0] || b[0] > v[2] || b[3] < v[1] || b[1] > v[3]);
}
