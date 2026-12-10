// StrokeStore = 一副白板的唯一属主：几张，每张一串条目（笔画、文字块）。总有一张翻开着。
// 几何查询和对条目的修改都只对翻开的那一张；外面拿不到裸的数组
// （视图层、输入层只经方法访问；只读的一面 = StrokeReader）。
//
// 笔画存 *世界坐标*。bbox = [x0,y0,x1,y1]（世界坐标）。
// 条目和张的身份都是 GUID，由造它的人铸好再交进来；这里不发号。
//
// 文档层谁也不知道：变了就对登记过的人说一声「哪一种变化、哪几条」，谁在听它不管。
//
// edited by Claude Fable 5.2 2026-12-10（白板工单第 3 件：多张；id 换成 GUID）

import type { Stroke, TextStroke, WorldBox } from "../types.js";

// 一张：一块无限画布上的条目。
interface Page {
  id: string;
  strokes: Stroke[];
}

// 笔画仓的只读面（视图层、工具拿这个）。
export interface StrokeReader {
  // 翻开的那一张上的条目
  readonly all: readonly Stroke[];
  readonly size: number;
  hitTest(wx: number, wy: number, r: number): Stroke[];
  inPolygon(poly: number[]): Stroke[];
  boundingBox(): WorldBox | null;
  findById(id: string): Stroke | undefined;
  // 张
  readonly pageIds: readonly string[];
  readonly currentPageId: string;
  // 登记一个听变化的；返回的函数 = 不听了。
  subscribe(fn: (e: StoreEvent) => void): () => void;
}

// 笔画仓变了。
//   add / remove / move / edit = 翻开的那一张上的这几条
//   replace = 眼前这一张整个换了（读进新的一副、翻到另一张）；strokes 是换上来的全部
//   pages   = 张的清单变了（加了一张、删了一张）；眼前这一张没动，strokes 是空的
export interface StoreEvent {
  kind: "add" | "remove" | "move" | "edit" | "replace" | "pages";
  strokes: readonly Stroke[];
}

export class StrokeStore implements StrokeReader {
  private pages: Page[];
  private cur: Page;
  private listeners: Array<(e: StoreEvent) => void> = [];

  // 新的笔画仓 = 一副空白的：一张，上面什么都没有。
  constructor(firstPageId: string) {
    this.cur = { id: firstPageId, strokes: [] };
    this.pages = [this.cur];
  }

  subscribe(fn: (e: StoreEvent) => void): () => void {
    this.listeners.push(fn);
    return () => { this.listeners = this.listeners.filter((f) => f !== fn); };
  }
  private _emit(kind: StoreEvent["kind"], strokes: readonly Stroke[]): void {
    for (const fn of this.listeners.slice()) fn({ kind, strokes });
  }

  // ---- 张 ----

  get pageIds(): readonly string[] { return this.pages.map((p) => p.id); }
  get currentPageId(): string { return this.cur.id; }
  // 整副（交出字节时用）。
  get deck(): ReadonlyArray<{ readonly id: string; readonly strokes: readonly Stroke[] }> { return this.pages; }

  // 整副换掉（读进一包字节 / 开一副空白的）。翻开第一张。至少一张。
  replaceAll(pages: Array<{ id: string; strokes: Stroke[] }>): void {
    if (!pages.length) throw new Error("a deck has at least one page");
    this.pages = pages.map((p) => ({ id: p.id, strokes: p.strokes }));
    this.cur = this.pages[0];
    this._emit("replace", this.cur.strokes);
  }

  // 翻到某一张。
  openPage(id: string): void {
    if (id === this.cur.id) return;
    const p = this.pages.find((x) => x.id === id);
    if (!p) throw new Error(`no such page: ${id}`);
    this.cur = p;
    this._emit("replace", p.strokes);
  }

  // 在第 index 个位置插一张（新的空白张，或 undo 放回来的带着条目的一张）。不翻过去。
  insertPage(index: number, id: string, strokes: Stroke[] = []): void {
    if (this.pages.some((p) => p.id === id)) throw new Error(`page already exists: ${id}`);
    this.pages.splice(Math.max(0, Math.min(this.pages.length, index)), 0, { id, strokes });
    this._emit("pages", []);
  }

  // 拿走一张，交回它原来排第几、上面有什么。翻开着的那一张不能拿（先翻到别的张）。
  takePage(id: string): { index: number; strokes: Stroke[] } {
    const index = this.pages.findIndex((p) => p.id === id);
    if (index < 0) throw new Error(`no such page: ${id}`);
    if (this.pages[index] === this.cur) throw new Error("cannot take the open page");
    const [p] = this.pages.splice(index, 1);
    this._emit("pages", []);
    return { index, strokes: p.strokes };
  }

  // ---- 翻开的那一张上的条目 ----

  // 放一条到纸上（新落的手写 / 文字，或 undo / redo 放回来的）。id 和 bbox 在调用前就绪。
  add(s: Stroke): void {
    this.cur.strokes.push(s);
    this._emit("add", [s]);
  }

  removeByIds(ids: string[]): void {
    if (!ids.length) return;
    const set = new Set(ids);
    const removed = this.cur.strokes.filter((s) => set.has(s.id));
    if (!removed.length) return;
    this.cur.strokes = this.cur.strokes.filter((s) => !set.has(s.id));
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
    for (const s of this.cur.strokes) {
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
    for (const s of this.cur.strokes) {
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
    if (!this.cur.strokes.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of this.cur.strokes) {
      if (s.bbox[0] < x0) x0 = s.bbox[0];
      if (s.bbox[1] < y0) y0 = s.bbox[1];
      if (s.bbox[2] > x1) x1 = s.bbox[2];
      if (s.bbox[3] > y1) y1 = s.bbox[3];
    }
    return { x0, y0, x1, y1 };
  }

  findById(id: string): Stroke | undefined { return this.cur.strokes.find((s) => s.id === id); }
  get all(): readonly Stroke[] { return this.cur.strokes; }
  get size(): number { return this.cur.strokes.length; }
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
