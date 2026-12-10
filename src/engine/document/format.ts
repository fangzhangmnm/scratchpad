// 一副白板的字节格式：几张 ↔ 一包字节。纯计算，不知道笔画仓、不知道宿主。
// 格式的说明（给人看、给别的程序照着读）= ai-docs/20261210-deck-format.md；改这里同一个提交改那一页。
//
// 文件里只有纸上现有的东西：擦掉的、undo 历史、视图（平移缩放）、翻到哪一张，都不进。
// 文件上怎么写就怎么读：没有按版本分的路，没有转换。不认识的记录、不认识的条目种类读的时候不理、
// 存的时候不写，读完在回执里报个数。整份读不了就抛 WhiteboardFormatError，说明是哪一种。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 3 件）

import type { InkStroke, LoadReport, Stroke, TextStroke } from "../types.js";
import { guidFromBytes, guidToBytes } from "./guid.js";

/** 这个引擎写出去的字节格式版本 [major, minor, patch]。读的时候只看一件事：文件的 major 比这里新 → 拒读。 */
export const FORMAT_VERSION: readonly [number, number, number] = [0, 1, 0];

// 开头 8 个字节："pwa-wb\n\0"
const MAGIC = [0x70, 0x77, 0x61, 0x2d, 0x77, 0x62, 0x0a, 0x00];

// 这个引擎写的时候用的精度。读的时候用文件里写着的那两个数，不用这里的。
const COORD_DIVISOR = 32;    // 长度：整数 / 32 = CSS px（1 CSS px = 1/96 英寸）
const PRESSURE_MAX = 255;    // 压感：整数 / 255 = 0..1

const REC_NOTE = 1, REC_UNITS = 2, REC_COLORS = 3, REC_PAGE = 4;
const ITEM_INK = 1, ITEM_TEXT = 2;

/** 读不了的三种：不是白板的字节、是比这个引擎新一个 major 的版本写的、坏了。 */
export type FormatErrorReason = "not-a-whiteboard" | "newer-major" | "corrupt";

/** load() 读不了时抛的。reason 说是哪一种；这时眼前的那一副没有动。 */
export class WhiteboardFormatError extends Error {
  readonly reason: FormatErrorReason;
  constructor(reason: FormatErrorReason, detail: string) {
    super(`whiteboard bytes unreadable (${reason}): ${detail}`);
    this.name = "WhiteboardFormatError";
    this.reason = reason;
  }
}

export interface PageData {
  id: string;
  strokes: Stroke[];
}
type PageView = { readonly id: string; readonly strokes: readonly Stroke[] };

// ---------- 写 ----------

class Writer {
  private buf = new Uint8Array(1024);
  len = 0;
  private need(n: number): void {
    if (this.len + n <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.len + n) cap *= 2;
    const nb = new Uint8Array(cap);
    nb.set(this.buf.subarray(0, this.len));
    this.buf = nb;
  }
  byte(b: number): void { this.need(1); this.buf[this.len++] = b; }
  // 无符号整数，LEB128（每字节低 7 位是数，最高位 = 后面还有）
  uint(v: number): void {
    if (!(v >= 0) || !Number.isSafeInteger(v)) throw new Error(`cannot encode ${v} as an unsigned integer`);
    this.need(8);
    while (v >= 0x80) { this.buf[this.len++] = (v % 0x80) | 0x80; v = Math.floor(v / 0x80); }
    this.buf[this.len++] = v;
  }
  // 有符号整数：zigzag（0,-1,1,-2,2… → 0,1,2,3,4…）之后按无符号写
  int(v: number): void { this.uint(v >= 0 ? v * 2 : -v * 2 - 1); }
  bytes(b: Uint8Array): void { this.need(b.length); this.buf.set(b, this.len); this.len += b.length; }
  guid(g: string): void { this.need(16); guidToBytes(g, this.buf, this.len); this.len += 16; }
  text(s: string): void { const b = new TextEncoder().encode(s); this.uint(b.length); this.bytes(b); }
  // 一段带长度的东西：先写种类 / 标签，再写长度，再写内容
  block(tag: number, body: Writer): void { this.uint(tag); this.uint(body.len); this.bytes(body.done()); }
  done(): Uint8Array { return this.buf.slice(0, this.len); }
}

const q = (v: number, divisor: number): number => Math.round(v * divisor);

export function encodeDeck(pages: readonly PageView[]): Uint8Array {
  if (!pages.length) throw new Error("a deck has at least one page");
  const w = new Writer();
  for (const b of MAGIC) w.byte(b);
  for (const v of FORMAT_VERSION) w.uint(v);

  // 给人看的一句话（程序不读它；数以 UNITS 记录为准）
  const note = new Writer();
  note.bytes(new TextEncoder().encode(
    `PWA whiteboard deck. Lengths are integers / ${COORD_DIVISOR} in CSS px (1 px = 1/96 in), ` +
    `y down; pen pressure is integer / ${PRESSURE_MAX}. Color "ink" = the host theme's ink color.`));
  w.block(REC_NOTE, note);

  const units = new Writer();
  units.uint(COORD_DIVISOR);
  units.uint(PRESSURE_MAX);
  w.block(REC_UNITS, units);

  // 颜色对照表：条目里存的是表里的第几个
  const colorIndex = new Map<string, number>();
  for (const p of pages) for (const s of p.strokes) {
    if (!colorIndex.has(s.color)) colorIndex.set(s.color, colorIndex.size);
  }
  const colors = new Writer();
  colors.uint(colorIndex.size);
  for (const c of colorIndex.keys()) colors.text(c);
  w.block(REC_COLORS, colors);

  for (const p of pages) {
    const page = new Writer();
    page.guid(p.id);
    page.uint(p.strokes.length);
    for (const s of p.strokes) {
      const item = new Writer();
      item.guid(s.id);
      item.uint(colorIndex.get(s.color)!);
      if (s.type === "text") {
        item.int(q(s.x, COORD_DIVISOR));
        item.int(q(s.y, COORD_DIVISOR));
        const fixed = s.width > 0;                 // 内存里 0 = 没有定宽；文件里用一个标志位明写
        item.uint(fixed ? 1 : 0);
        if (fixed) item.uint(q(s.width, COORD_DIVISOR));
        item.text(s.source);
        page.block(ITEM_TEXT, item);
      } else {
        writeInk(item, s);
        page.block(ITEM_INK, item);
      }
    }
    w.block(REC_PAGE, page);
  }
  return w.done();
}

function writeInk(item: Writer, s: InkStroke): void {
  const pts = s.points;
  const n = Math.floor(pts.length / 3);
  item.uint(q(s.width, COORD_DIVISOR));
  const qp = (i: number) => Math.max(0, Math.min(PRESSURE_MAX, q(pts[i * 3 + 2], PRESSURE_MAX)));
  // 每个点的压感都一样（压感关着时全是满的）→ 只写一个
  let varying = false;
  for (let i = 1; i < n; i++) if (qp(i) !== qp(0)) { varying = true; break; }
  item.uint(varying ? 1 : 0);
  item.uint(n);
  if (!varying) item.uint(n ? qp(0) : PRESSURE_MAX);
  let px = 0, py = 0, pp = 0;                     // 第一个点的「上一个」= 0，所以第一个点写的就是它自己
  for (let i = 0; i < n; i++) {
    const x = q(pts[i * 3], COORD_DIVISOR), y = q(pts[i * 3 + 1], COORD_DIVISOR);
    item.int(x - px); item.int(y - py);
    px = x; py = y;
    if (varying) { const p = qp(i); item.int(p - pp); pp = p; }
  }
}

// ---------- 读 ----------

class Reader {
  // （不用构造函数参数属性：这个文件要能被 node 直接去掉类型来跑，测试靠这个。）
  private b: Uint8Array;
  pos: number;
  readonly end: number;
  constructor(b: Uint8Array, pos: number, end: number) { this.b = b; this.pos = pos; this.end = end; }
  get more(): boolean { return this.pos < this.end; }
  byte(): number {
    if (this.pos >= this.end) throw new WhiteboardFormatError("corrupt", "ran past the end");
    return this.b[this.pos++];
  }
  uint(): number {
    let v = 0, mul = 1;
    for (let i = 0; i < 8; i++) {
      const x = this.byte();
      v += (x & 0x7f) * mul;
      if (x < 0x80) return v;
      mul *= 0x80;
    }
    throw new WhiteboardFormatError("corrupt", "integer too long");
  }
  int(): number { const u = this.uint(); return u % 2 ? -(u + 1) / 2 : u / 2; }
  sub(len: number): Reader {
    if (len > this.end - this.pos) throw new WhiteboardFormatError("corrupt", "length runs past the end");
    const r = new Reader(this.b, this.pos, this.pos + len);
    this.pos += len;
    return r;
  }
  guid(): string {
    if (this.end - this.pos < 16) throw new WhiteboardFormatError("corrupt", "ran past the end");
    const g = guidFromBytes(this.b, this.pos);
    this.pos += 16;
    return g;
  }
  text(): string {
    const r = this.sub(this.uint());
    return new TextDecoder("utf-8", { fatal: true }).decode(this.b.subarray(r.pos, r.end));
  }
}

export function decodeDeck(bytes: Uint8Array): { pages: PageData[]; report: LoadReport } {
  if (bytes.length < MAGIC.length || MAGIC.some((m, i) => bytes[i] !== m)) {
    throw new WhiteboardFormatError("not-a-whiteboard", "does not start with the whiteboard signature");
  }
  try {
    return decodeBody(new Reader(bytes, MAGIC.length, bytes.length));
  } catch (e) {
    if (e instanceof WhiteboardFormatError) throw e;
    throw new WhiteboardFormatError("corrupt", e instanceof Error ? e.message : String(e));
  }
}

function decodeBody(r: Reader): { pages: PageData[]; report: LoadReport } {
  const version: [number, number, number] = [r.uint(), r.uint(), r.uint()];
  if (version[0] > FORMAT_VERSION[0]) {
    throw new WhiteboardFormatError("newer-major", `file is ${version.join(".")}, this engine reads up to ${FORMAT_VERSION[0]}.x`);
  }
  const report: LoadReport = { formatVersion: version, skipped: 0 };
  let coordDivisor = 0, pressureMax = 0;
  let colors: string[] | null = null;
  const pages: PageData[] = [];
  const seen = new Set<string>();
  const mint = (g: string): string => {
    if (seen.has(g)) throw new WhiteboardFormatError("corrupt", `GUID appears twice: ${g}`);
    seen.add(g);
    return g;
  };

  while (r.more) {
    const tag = r.uint();
    const rec = r.sub(r.uint());
    if (tag === REC_NOTE) continue;
    if (tag === REC_UNITS) {
      coordDivisor = rec.uint();
      pressureMax = rec.uint();
      if (!coordDivisor || !pressureMax) throw new WhiteboardFormatError("corrupt", "units are zero");
    } else if (tag === REC_COLORS) {
      const n = rec.uint();
      colors = [];
      for (let i = 0; i < n; i++) colors.push(rec.text());
    } else if (tag === REC_PAGE) {
      if (!coordDivisor || !colors) throw new WhiteboardFormatError("corrupt", "a page comes before the units / color table");
      const table = colors;
      const color = (it: Reader): string => {
        const i = it.uint();
        if (i >= table.length) throw new WhiteboardFormatError("corrupt", `color index ${i} is not in the color table`);
        return table[i];
      };
      const page: PageData = { id: mint(rec.guid()), strokes: [] };
      const count = rec.uint();
      for (let k = 0; k < count; k++) {
        const kind = rec.uint();
        const it = rec.sub(rec.uint());
        if (kind === ITEM_INK) page.strokes.push(readInk(it, mint(it.guid()), color(it), coordDivisor, pressureMax));
        else if (kind === ITEM_TEXT) page.strokes.push(readText(it, mint(it.guid()), color(it), coordDivisor));
        else report.skipped++;
      }
      pages.push(page);
    } else {
      report.skipped++;
    }
  }
  if (!pages.length) throw new WhiteboardFormatError("corrupt", "no pages");
  return { pages, report };
}

function readInk(it: Reader, id: string, color: string, coordDivisor: number, pressureMax: number): InkStroke {
  const width = it.uint() / coordDivisor;
  const varying = (it.uint() & 1) === 1;
  const n = it.uint();
  const constant = varying ? 0 : it.uint() / pressureMax;
  const points = new Float32Array(n * 3);
  let x = 0, y = 0, p = 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x += it.int(); y += it.int();
    if (varying) p += it.int();
    const wx = x / coordDivisor, wy = y / coordDivisor;
    points[i * 3] = wx; points[i * 3 + 1] = wy;
    points[i * 3 + 2] = varying ? p / pressureMax : constant;
    if (wx < x0) x0 = wx; if (wy < y0) y0 = wy; if (wx > x1) x1 = wx; if (wy > y1) y1 = wy;
  }
  return { id, color, width, points, bbox: n ? [x0, y0, x1, y1] : [0, 0, 0, 0] };
}

function readText(it: Reader, id: string, color: string, coordDivisor: number): TextStroke {
  const x = it.int() / coordDivisor, y = it.int() / coordDivisor;
  const fixed = (it.uint() & 1) === 1;
  const width = fixed ? it.uint() / coordDivisor : 0;
  const source = it.text();
  // 文字块的框要排版之后才知道：先放一个点，翻到这一张时视图层量了写回来。
  return { id, type: "text", x, y, source, color, width, bbox: [x, y, x, y] };
}
