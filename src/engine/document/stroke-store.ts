// StrokeStore = 笔画文档的唯一属主。strokes 数组 + 全部几何查询 / 变更都在这里，
// 外面拿不到裸的 strokes 数组（视图层、输入层只经方法访问；只读的一面 = StrokeReader）。
//
// 笔画存 *世界坐标*。bbox = [x0,y0,x1,y1]（世界坐标）。
//
// 文档层谁也不知道：变了就对登记过的人说一声「哪一种变化、哪几条」，谁在听它不管。

import type { Stroke, InkStroke, TextStroke, WorldBox } from "../types.js";

// 笔画仓的只读面（视图层、工具拿这个）。
export interface StrokeReader {
  readonly all: readonly Stroke[];
  readonly size: number;
  hitTest(wx: number, wy: number, r: number): Stroke[];
  inPolygon(poly: number[]): Stroke[];
  boundingBox(): WorldBox | null;
  findById(id: number): Stroke | undefined;
  // 登记一个听变化的；返回的函数 = 不听了。
  subscribe(fn: (e: StoreEvent) => void): () => void;
}

// 笔画仓变了。replace = 整份换掉（strokes 是换上来的全部）。
export interface StoreEvent {
  kind: "add" | "remove" | "move" | "edit" | "replace";
  strokes: readonly Stroke[];
}

export class StrokeStore implements StrokeReader {
  // 唯一属主：已 commit 的笔画。private —— 外部只能经方法访问（这是本次重构的核心）。
  private strokes: Stroke[] = [];
  // 条目的 id 由这里发（进 store 时还没有 id 的发一个）。引擎不靠宿主的存储发号。
  private nextId = 1;
  private listeners: Array<(e: StoreEvent) => void> = [];

  subscribe(fn: (e: StoreEvent) => void): () => void {
    this.listeners.push(fn);
    return () => { this.listeners = this.listeners.filter((f) => f !== fn); };
  }
  private _emit(kind: StoreEvent["kind"], strokes: readonly Stroke[]): void {
    for (const fn of this.listeners.slice()) fn({ kind, strokes });
  }

  // = 旧 Board.setStrokes：map ensureBbox 后整体替换。
  replace(strokes: Stroke[]): void {
    this.strokes = strokes.map((s) => ensureBbox(s));
    let max = 0;
    for (const s of this.strokes) if (s.id != null && s.id > max) max = s.id;
    this.nextId = max + 1;
    for (const s of this.strokes) if (s.id == null) s.id = this.nextId++;
    this._emit("replace", this.strokes);
  }

  // 追加一条（新 commit 的手写/文字，或 undo/redo 重插）。bbox 已在调用前就绪。
  // 没有 id 的在这里发；带着 id 回来的（undo/redo 重插）原样用。
  add(s: Stroke): void {
    if (s.id == null) s.id = this.nextId++;
    else if (s.id >= this.nextId) this.nextId = s.id + 1;
    this.strokes.push(s);
    this._emit("add", [s]);
  }

  // = 旧 Board.removeStrokesByIds。
  removeByIds(ids: number[]): void {
    if (!ids.length) return;
    const set = new Set(ids);
    const removed = this.strokes.filter((s) => set.has(s.id!));
    if (!removed.length) return;
    this.strokes = this.strokes.filter((s) => !set.has(s.id!));
    this._emit("remove", removed);
  }

  // 唯一的「移动 stroke」的地方。dx/dy = 世界坐标增量。就地改 points/x/y + bbox。
  // 手写 stroke 的 points 是 Float32Array (已 commit)，就地加即可；文字改 x/y。
  translate(strokes: readonly Stroke[], dx: number, dy: number): void {
    if (!dx && !dy) return;
    for (const s of strokes) {
      if (s.type === "text") { s.x += dx; s.y += dy; }
      else { const p = s.points; for (let i = 0; i < p.length; i += 3) { p[i] += dx; p[i + 1] += dy; } }
      s.bbox = [s.bbox[0] + dx, s.bbox[1] + dy, s.bbox[2] + dx, s.bbox[3] + dy];
    }
    this._emit("move", strokes);
  }

  // 改一个文字块的内容和宽度。它的框要排版之后才知道，由视图层的文字浮层量了写回。
  setText(s: TextStroke, source: string, width: number): void {
    s.source = source;
    s.width = width;
    this._emit("edit", [s]);
  }

  // ---- 擦除 (世界半径 r 内的笔画整条删) ----
  hitTest(wx: number, wy: number, r: number): Stroke[] {
    const r2 = r * r;
    const hits: Stroke[] = [];
    for (const s of this.strokes) {
      // bbox 快筛 (text 块只用 bbox 命中，不做更精细测试)
      if (wx < s.bbox[0] - r || wx > s.bbox[2] + r ||
          wy < s.bbox[1] - r || wy > s.bbox[3] + r) continue;
      if (s.type === "text") {
        hits.push(s);
        continue;
      }
      // 手写笔画：逐段精测
      const p = s.points;
      const N = p.length / 3;
      let hit = false;
      if (N === 1) {
        const dx = p[0] - wx, dy = p[1] - wy;
        if (dx*dx + dy*dy <= r2) hit = true;
      } else {
        for (let i = 0; i < N - 1; i++) {
          const ax = p[i*3], ay = p[i*3+1];
          const bx = p[(i+1)*3], by = p[(i+1)*3+1];
          if (segDistSq(wx, wy, ax, ay, bx, by) <= r2) { hit = true; break; }
        }
      }
      if (hit) hits.push(s);
    }
    return hits;
  }

  // ---- 选区 (套索) —— 几何深模块 ----
  //
  // poly = 世界坐标 flat 数组 [x0,y0,x1,y1,...]。返回选中的 stroke 对象数组。
  // 命中语义：手写 = 任一采样点落在多边形内 (你套住了它的一部分)；
  //          文字 = bbox 中心落在多边形内。都先用 bbox 快筛。
  inPolygon(poly: number[]): Stroke[] {
    if (!poly || poly.length < 6) return [];   // 至少 3 点才成面
    let px0 = Infinity, py0 = Infinity, px1 = -Infinity, py1 = -Infinity;
    for (let i = 0; i < poly.length; i += 2) {
      if (poly[i]   < px0) px0 = poly[i];
      if (poly[i]   > px1) px1 = poly[i];
      if (poly[i+1] < py0) py0 = poly[i+1];
      if (poly[i+1] > py1) py1 = poly[i+1];
    }
    const hits: Stroke[] = [];
    for (const s of this.strokes) {
      // bbox 快筛：完全在套索 bbox 外的直接跳过
      if (s.bbox[2] < px0 || s.bbox[0] > px1 || s.bbox[3] < py0 || s.bbox[1] > py1) continue;
      if (s.type === "text") {
        const cx = (s.bbox[0] + s.bbox[2]) / 2;
        const cy = (s.bbox[1] + s.bbox[3]) / 2;
        if (pointInPolygon(cx, cy, poly)) hits.push(s);
        continue;
      }
      const p = s.points;
      const N = p.length / 3;
      for (let i = 0; i < N; i++) {
        if (pointInPolygon(p[i*3], p[i*3+1], poly)) { hits.push(s); break; }
      }
    }
    return hits;
  }

  // 整体 bbox (导出 "全部内容" 用)
  boundingBox(): WorldBox | null {
    if (!this.strokes.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of this.strokes) {
      if (s.bbox[0] < x0) x0 = s.bbox[0];
      if (s.bbox[1] < y0) y0 = s.bbox[1];
      if (s.bbox[2] > x1) x1 = s.bbox[2];
      if (s.bbox[3] > y1) y1 = s.bbox[3];
    }
    return { x0, y0, x1, y1 };
  }

  findById(id: number): Stroke | undefined { return this.strokes.find((s) => s.id === id); }
  get all(): readonly Stroke[] { return this.strokes; }
  get size(): number { return this.strokes.length; }
}

// ---- 工具函数 ----

function segDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx*dx + dy*dy;
  if (len2 === 0) {
    const ex = px - ax, ey = py - ay;
    return ex*ex + ey*ey;
  }
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  const ex = px - cx, ey = py - cy;
  return ex*ex + ey*ey;
}

// 射线法：点 (px,py) 是否在多边形 poly (flat [x,y,...]) 内。
function pointInPolygon(px: number, py: number, poly: readonly number[]): boolean {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i*2], yi = poly[i*2+1];
    const xj = poly[j*2], yj = poly[j*2+1];
    if (((yi > py) !== (yj > py)) &&
        (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function ensureBbox(s: Stroke): Stroke {
  if (s.bbox && s.bbox.length === 4) return s;
  const p = (s as InkStroke).points;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i+1];
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  s.bbox = [x0, y0, x1, y1];
  return s;
}
