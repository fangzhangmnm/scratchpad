// 把翻开的那一张画成一张图（宿主拿去存 PNG、拼 PDF、复制、分享）。
// 画法和屏幕上是同一套：手写笔画走 drawStroke；文字块和屏幕上一样先排成 DOM（同一个 CSS 类，
// 所以字体只有 whiteboard.css 里的一份），再用宿主交来的 html2canvas 变成像素叠上去。
// 网格不画。html2canvas 没交、或者它画某一块时失败了：那一块不画，回执里报数。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 4 件：从 ScratchPad 外壳的 export.ts 搬进引擎）

import type { Html2CanvasLike, ImageOptions, KatexLike, RenderedImage } from "../host-types.js";
import type { TextStroke, ThemeColors, ViewTransform } from "../types.js";
import type { StrokeReader } from "../document/stroke-store.js";
import { drawStroke } from "./draw-stroke.js";
import { renderHtml } from "./text-layer.js";

export interface ImageSource {
  doc: StrokeReader;
  view: ViewTransform;                    // 眼前的视图（region: "view" 用）
  viewWidth: number;                      // 画板的 CSS 尺寸
  viewHeight: number;
  colors: ThemeColors;
  katex: KatexLike | null;
  html2canvas: Html2CanvasLike | null;
  // 排文字块用的临时元素挂在哪（引擎自己的根元素里的一个不显示的角落）
  scratch: HTMLElement;
}

// "all" 而这一张是空的 → null。
export async function renderImage(src: ImageSource, opts: ImageOptions): Promise<RenderedImage | null> {
  let ratio = opts.pixelRatio;
  let width: number, height: number;      // 盖住的范围，CSS px
  let originX: number, originY: number;   // 图的左上角在世界坐标的哪里
  let unit: number;                       // 一个世界单位是几个 CSS px（"view" = 眼前的缩放；"all" = 1）
  if (opts.region === "view") {
    width = src.viewWidth;
    height = src.viewHeight;
    unit = src.view.scale;
    originX = -src.view.tx / unit;
    originY = -src.view.ty / unit;
  } else {
    const bb = src.doc.boundingBox();
    if (!bb) return null;
    const pad = opts.padding ?? 0;
    width = (bb.x1 - bb.x0) + pad * 2;
    height = (bb.y1 - bb.y0) + pad * 2;
    unit = 1;
    originX = bb.x0 - pad;
    originY = bb.y0 - pad;
  }
  if (opts.maxSize) {
    if (width * ratio > opts.maxSize) ratio = opts.maxSize / width;
    if (height * ratio > opts.maxSize) ratio = opts.maxSize / height;
  }

  const canvas = src.scratch.ownerDocument.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.fillStyle = src.colors.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 图上的像素 = 世界坐标 × scale + (tx, ty)
  const scale = unit * ratio;
  const t: ViewTransform = { tx: -originX * scale, ty: -originY * scale, scale };
  const texts: TextStroke[] = [];
  for (const s of src.doc.all) {
    if (s.type === "text") texts.push(s);           // 先画手写的，文字块最后叠上
    else drawStroke(ctx, s, t, src.colors.ink);
  }

  let textsSkipped = 0;
  // 一块一块来：html2canvas 里面用临时 iframe，同时跑几个会互相干扰
  for (const s of texts) {
    const ok = src.html2canvas ? await drawText(src, ctx, s, t) : false;
    if (!ok) textsSkipped++;
  }
  return { canvas, width, height, textsSkipped };
}

async function drawText(src: ImageSource, ctx: CanvasRenderingContext2D, s: TextStroke, t: ViewTransform): Promise<boolean> {
  // 和 text-layer.ts 的 renderStroke 排出来的是同一个样子：同一个类、同样的定宽规矩，按 1:1 的字号排，
  // 像素密度交给 html2canvas 的 scale。
  const el = src.scratch.ownerDocument.createElement("div");
  el.className = "wb-text-stroke";
  el.style.color = s.color === "ink" ? src.colors.ink : s.color;
  if (s.width && s.width > 0) el.style.width = s.width + "px";
  else el.style.whiteSpace = "pre";
  try { el.innerHTML = renderHtml(s.source, src.katex); }
  catch { el.textContent = s.source; }
  src.scratch.appendChild(el);
  try {
    const bitmap = await src.html2canvas!(el, { backgroundColor: null, scale: t.scale, logging: false, useCORS: true });
    ctx.drawImage(bitmap, s.x * t.scale + t.tx, s.y * t.scale + t.ty);
    return true;
  } catch {
    return false;
  } finally {
    el.remove();
  }
}
