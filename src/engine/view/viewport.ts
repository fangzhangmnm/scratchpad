// Viewport = 视图变换的三个数（平移 tx / ty、缩放 scale）和坐标换算。纯计算，不知道画布。
//
// 画板内坐标 = world * scale + t。「画板内坐标」= 相对引擎那块画布左上角的 CSS px；
// scale = 1 时一个 world unit = 一个 CSS px。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 1½ 件：从 board.ts 拆出来）

import type { Point, ViewTransform } from "../types.js";

// 只读的一面（工具、渲染、文字浮层拿这个）。
export interface ViewportReader {
  readonly tx: number;
  readonly ty: number;
  readonly scale: number;
  toWorld(x: number, y: number): Point;
  toView(wx: number, wy: number): Point;
}

export class Viewport implements ViewportReader {
  tx = 0;
  ty = 0;
  scale = 1;
  readonly minScale = 0.1;
  readonly maxScale = 8;
  // 平移 / 缩放变了。
  onChange: (() => void) | null = null;
  // 还没有人摆过它（也还没有过尺寸）：第一次有尺寸时把世界原点放到画板中间。
  private fresh = true;

  private _changed(): void { this.fresh = false; if (this.onChange) this.onChange(); }

  toWorld(x: number, y: number): Point {
    return { x: (x - this.tx) / this.scale, y: (y - this.ty) / this.scale };
  }
  toView(wx: number, wy: number): Point {
    return { x: wx * this.scale + this.tx, y: wy * this.scale + this.ty };
  }
  snapshot(): ViewTransform { return { tx: this.tx, ty: this.ty, scale: this.scale }; }
  clampScale(s: number): number { return clamp(s, this.minScale, this.maxScale); }

  // 直接设（两指平移缩放、宿主恢复上次的视图）
  set(tx: number, ty: number, scale: number): void {
    this.tx = tx;
    this.ty = ty;
    this.scale = this.clampScale(scale);
    this._changed();
  }

  // 平移（画板内 px 增量）
  pan(dx: number, dy: number): void {
    this.tx += dx;
    this.ty += dy;
    this._changed();
  }

  // 以画板内的一点为锚缩放（factor > 1 放大）
  zoomAt(x: number, y: number, factor: number): void {
    const oldScale = this.scale;
    const newScale = this.clampScale(oldScale * factor);
    if (newScale === oldScale) return;
    const k = newScale / oldScale;
    this.tx = x - (x - this.tx) * k;
    this.ty = y - (y - this.ty) * k;
    this.scale = newScale;
    this._changed();
  }

  // 画板第一次有尺寸时由渲染层叫：还没人摆过就把世界原点放到中间。不算一次「变了」
  // （宿主不该因为这个去存视图）。
  centerIfFresh(width: number, height: number): void {
    if (!this.fresh) return;
    this.fresh = false;
    this.tx = width / 2;
    this.ty = height / 2;
  }
}

function clamp(x: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, x)); }
