// 文字 + LaTeX 块的浮层。只管显示。区别于手写笔画：
//   - 存的是 source 字符串 (text 混 $inline$ / $$display$$)
//   - 渲染走 DOM 浮层，不走 canvas
//   - 视图变换通过 inner div 一次施加，子元素拿世界坐标
//   - 元素不接指针（pointer-events: none）：文字块上的点击、拖动归输入层的文字工具
//
// 和笔画仓对账靠听它的变化：加了就渲染、拿掉就摘、挪了就改位置、改了内容就重渲。
// 文字块的框要排版之后才知道：量出来由这里写回笔画的 bbox（文档层自己量不了）。
//
// KaTeX 是可选的：宿主交了就渲染公式，没交就把源文本原样显示（连同 $ 号）。
// 引擎不自带 KaTeX，也不去加载。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 1½ 件：从 textbox.ts 拆出显示这一半）

import type { KatexLike, Stroke, TextStroke } from "../types.js";
import type { StoreEvent, StrokeReader } from "../document/stroke-store.js";
import type { ViewportReader } from "./viewport.js";

// ---- source 解析 (text + $..$ + $$..$$) ----
// 简单状态机：先看 $$，再看 $。未闭合的 $ 当字面量。
type ParsedPart = { mode: "text" | "math-display" | "math-inline"; text: string };
export function parseSource(source: string): ParsedPart[] {
  const out: ParsedPart[] = [];
  let i = 0, buf = "";
  while (i < source.length) {
    if (source[i] === "$" && source[i + 1] === "$") {
      const end = source.indexOf("$$", i + 2);
      if (end === -1) { buf += source.slice(i); break; }
      if (buf) { out.push({ mode: "text", text: buf }); buf = ""; }
      out.push({ mode: "math-display", text: source.slice(i + 2, end) });
      i = end + 2;
    } else if (source[i] === "$") {
      const end = source.indexOf("$", i + 1);
      if (end === -1) { buf += source.slice(i); break; }
      if (buf) { out.push({ mode: "text", text: buf }); buf = ""; }
      out.push({ mode: "math-inline", text: source.slice(i + 1, end) });
      i = end + 1;
    } else {
      buf += source[i];
      i++;
    }
  }
  if (buf) out.push({ mode: "text", text: buf });
  return out;
}

function escapeHtml(s: string): string {
  const map: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  };
  return s.replace(/[&<>"']/g, (ch) => map[ch]);
}

// katex 没有（宿主没交）→ 整段按源文本显示。
export function renderHtml(source: string, katex: KatexLike | null): string {
  if (!katex) return escapeHtml(source);
  const parts = parseSource(source);
  return parts.map((p) => {
    if (p.mode === "text") return escapeHtml(p.text);
    const display = p.mode === "math-display";
    try {
      return katex.renderToString(p.text, { displayMode: display, throwOnError: false });
    } catch {
      return `<span class="wb-text-stroke-err">${escapeHtml(p.text)}</span>`;
    }
  }).join("");
}

export class TextLayer {
  katex: KatexLike | null = null;
  private elById = new Map<number, HTMLElement>();   // stroke.id → DOM 元素
  private ink = "#1b1b1b";
  private hiddenId: number | null = null;            // 正开着编辑框的那一块：原地的渲染结果先藏着
  private unsubscribe: () => void;

  constructor(
    private overlayInner: HTMLElement,
    private doc: StrokeReader,
    private viewport: ViewportReader,
  ) {
    this.unsubscribe = doc.subscribe((e) => this.onStoreEvent(e));
  }

  dispose(): void {
    this.unsubscribe();
    this.overlayInner.innerHTML = "";
    this.elById.clear();
  }

  // 宿主交来（或收回）KaTeX → 现有的文字块重渲一遍。
  setKatex(katex: KatexLike | null): void {
    if (katex === this.katex) return;
    this.katex = katex;
    this.renderAll();
  }

  // 主题的墨色换了：把所有 color === "ink" 的文字块重染色。
  setInk(ink: string): void {
    this.ink = ink;
    for (const [id, el] of this.elById) {
      const s = this.doc.findById(id);
      if (s && s.color === "ink") el.style.color = ink;
    }
  }

  // 每帧画完叫：浮层跟上视图（和画布同一帧，不撕开）。
  updateTransform(): void {
    const { tx, ty, scale } = this.viewport;
    this.overlayInner.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
  }

  // 编辑框开在某一块上时，那一块原地的渲染结果先藏着；null = 都显示。
  setHidden(stroke: TextStroke | null): void {
    if (this.hiddenId != null) {
      const el = this.elById.get(this.hiddenId);
      if (el) el.style.visibility = "";
    }
    this.hiddenId = stroke?.id ?? null;
    if (this.hiddenId != null) {
      const el = this.elById.get(this.hiddenId);
      if (el) el.style.visibility = "hidden";
    }
  }

  private onStoreEvent(e: StoreEvent): void {
    if (e.kind === "replace") { this.renderAll(); return; }
    for (const s of e.strokes) {
      if (s.type !== "text") continue;
      if (e.kind === "remove") this.removeEl(s);
      else if (e.kind === "move") this.place(s);
      else { this.removeEl(s); this.renderStroke(s); }   // add / edit
    }
  }

  // 把所有文字块重新渲染一遍
  private renderAll(): void {
    this.overlayInner.innerHTML = "";
    this.elById.clear();
    for (const s of this.doc.all) {
      if (s.type === "text") this.renderStroke(s);
    }
  }

  private place(s: TextStroke): void {
    const el = this.elById.get(s.id!);
    if (el) el.style.transform = `translate(${s.x}px, ${s.y}px)`;
  }

  private removeEl(s: Stroke): void {
    const el = this.elById.get(s.id!);
    if (el) el.remove();
    this.elById.delete(s.id!);
  }

  private renderStroke(s: TextStroke): void {
    const el = this.overlayInner.ownerDocument.createElement("div");
    el.className = "wb-text-stroke";
    el.style.transform = `translate(${s.x}px, ${s.y}px)`;
    el.style.color = s.color === "ink" ? this.ink : s.color;
    // 用户在 editor 里 resize 过 → 固定 width；否则 pre 自然撑开
    if (s.width && s.width > 0) {
      el.style.width = s.width + "px";
    } else {
      el.style.whiteSpace = "pre";       // 单笔 override CSS 默认的 pre-wrap
    }
    el.dataset.strokeId = String(s.id ?? "");
    try {
      el.innerHTML = renderHtml(s.source, this.katex);
    } catch (e) {
      el.innerHTML = `<span class="wb-text-stroke-err">${escapeHtml(s.source)}</span>`;
    }
    if (s.id === this.hiddenId) el.style.visibility = "hidden";
    this.overlayInner.appendChild(el);
    this.elById.set(s.id!, el);
    // bbox: offsetWidth/Height 不受 transform 影响，等于 1:1 scale 下的 CSS px
    s.bbox = [s.x, s.y, s.x + el.offsetWidth, s.y + el.offsetHeight];
  }
}
