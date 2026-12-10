import type { Whiteboard, RenderedImage } from "../engine/index.js";
import { ensureKatex } from "./katex-loader.js";

// 导出 PNG / PDF / 复制到剪贴板 / Web Share。
//
// 分辨率：iPad / 桌面都用，不需要超高分辨率
//   PNG 当前视图: 1.5x DPI
//   PNG 全部:    1.5x viewport scale, 封顶 4096px
//   PDF 全部:    2x, 封顶 4096px
//
// jspdf、html2canvas 走运行时注入，本地 vendor，用到才加载。
//
// 导出住在外壳（宿主）：图由引擎画（Whiteboard.renderImage），这里只管把图变成文件 / 剪贴板 / 分享。
// 没东西可导出时抛 EmptyBoardError，由调用方提示（不弹系统 alert）。
// 每个入口返回没画上去的文字块有几块（html2canvas 拿不到，或者它画某一块时失败了），调用方如实说。

export class EmptyBoardError extends Error {
  constructor() { super("nothing to export"); this.name = "EmptyBoardError"; }
}

const PNG_DPI = 1.5;
const ALL_PADDING = 32;         // 缩放为 1 时的 CSS px
const PNG_ALL_MAX_DIM = 4096;
const PDF_MAX_DIM = 4096;

// ---- 下载入口 ----

export async function exportPngCurrentView(wb: Whiteboard, fileName = "scratchpad.png"): Promise<number> {
  const { blob, textsSkipped } = await toResult(await renderView(wb));
  triggerDownload(blob, fileName);
  return textsSkipped;
}

export async function exportPngAll(wb: Whiteboard, fileName = "scratchpad.png"): Promise<number> {
  const { blob, textsSkipped } = await toResult(await renderAllPng(wb));
  triggerDownload(blob, fileName);
  return textsSkipped;
}

export async function exportPdfAll(wb: Whiteboard, fileName = "scratchpad.pdf"): Promise<number> {
  const img = await renderAll(wb, 2, PDF_MAX_DIM);
  const widthMm = (img.width / 96) * 25.4;
  const heightMm = (img.height / 96) * 25.4;
  const dataUrl = img.canvas.toDataURL("image/png");

  const { jsPDF } = await loadJsPdf();
  const pdf = new jsPDF({
    orientation: widthMm > heightMm ? "landscape" : "portrait",
    unit: "mm",
    format: [widthMm, heightMm],
    compress: true,
  });
  pdf.addImage(dataUrl, "PNG", 0, 0, widthMm, heightMm);
  pdf.save(fileName);
  return img.textsSkipped;
}

// ---- 复制 PNG 到剪贴板 ----

export async function copyPngCurrentView(wb: Whiteboard): Promise<number> {
  const { blob, textsSkipped } = await toResult(await renderView(wb));
  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": blob }),
  ]);
  return textsSkipped;
}

// ---- Web Share ----

export function isShareSupported(): boolean {
  try {
    const dummy = new File([new Blob()], "x.png", { type: "image/png" });
    return typeof navigator.share === "function" &&
           typeof navigator.canShare === "function" &&
           navigator.canShare({ files: [dummy] });
  } catch { return false; }
}

export async function sharePngAll(wb: Whiteboard, fileName = "scratchpad.png"): Promise<number> {
  const { blob, textsSkipped } = await toResult(await renderAllPng(wb));
  const file = new File([blob], fileName, { type: "image/png" });
  await navigator.share({ files: [file], title: "ScratchPad" });
  return textsSkipped;
}

// 「全部」的 PNG：眼前放大着就跟着细一点
function renderAllPng(wb: Whiteboard): Promise<RenderedImage> {
  return renderAll(wb, Math.max(1, wb.view.scale) * 1.5, PNG_ALL_MAX_DIM);
}

// ---- 内部：叫引擎把翻开的那一张画成图 ----
// 画法（笔画、文字块、字体）全在引擎里；这里只定画哪一块、画多细，再把图变成文件。

async function prepareLibs(wb: Whiteboard): Promise<void> {
  if (!wb.itemCounts.texts) return;
  // 有文字块：KaTeX 和 html2canvas 现去拿了交给引擎。拿不到 = 公式照源文本画 / 文字块画不上（回执里有数）。
  const [katex, h2c] = await Promise.all([
    ensureKatex().catch(() => null),
    ensureHtml2Canvas().catch(() => null),
  ]);
  if (katex) wb.provide({ katex });
  if (h2c) wb.provide({ html2canvas: h2c });
}

async function renderView(wb: Whiteboard): Promise<RenderedImage> {
  await prepareLibs(wb);
  const img = await wb.renderImage({ region: "view", pixelRatio: PNG_DPI });
  return img!;                                    // "view" 不会是 null
}

async function renderAll(wb: Whiteboard, pixelRatio: number, maxSize: number): Promise<RenderedImage> {
  await prepareLibs(wb);
  const img = await wb.renderImage({ region: "all", pixelRatio, padding: ALL_PADDING, maxSize });
  if (!img) throw new EmptyBoardError();
  return img;
}

async function toResult(img: RenderedImage): Promise<{ blob: Blob; textsSkipped: number }> {
  return { blob: await toBlob(img.canvas, "image/png"), textsSkipped: img.textsSkipped };
}

// ---- html2canvas 懒加载 ----
let _html2canvasPromise: Promise<Html2Canvas> | null = null;
function ensureHtml2Canvas(): Promise<Html2Canvas> {
  if (_html2canvasPromise) return _html2canvasPromise;
  _html2canvasPromise = new Promise<Html2Canvas>((resolve, reject) => {
    if (window.html2canvas) { resolve(window.html2canvas); return; }
    const s = document.createElement("script");
    s.src = "./src/vendor/html2canvas/html2canvas.min.js";
    s.onload = () => window.html2canvas ? resolve(window.html2canvas) : reject(new Error("html2canvas 没挂上 window"));
    s.onerror = () => reject(new Error("html2canvas 加载失败"));
    document.head.appendChild(s);
  });
  // 失败了下次还能再试
  _html2canvasPromise.catch(() => { _html2canvasPromise = null; });
  return _html2canvasPromise;
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), type));
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 动态加载本地 vendor 的 jsPDF (UMD)
let _jspdfPromise: Promise<JsPdfNamespace> | null = null;
function loadJsPdf(): Promise<JsPdfNamespace> {
  if (_jspdfPromise) return _jspdfPromise;
  _jspdfPromise = new Promise((resolve, reject) => {
    const ns = window.jspdf;
    if (ns?.jsPDF) { resolve(ns); return; }
    const s = document.createElement("script");
    s.src = "./src/vendor/jspdf.umd.min.js";
    s.onload = () => {
      const loaded = window.jspdf;
      if (loaded?.jsPDF) resolve(loaded);
      else reject(new Error("jsPDF 加载失败"));
    };
    s.onerror = () => reject(new Error("jsPDF 网络失败"));
    document.head.appendChild(s);
  });
  return _jspdfPromise;
}
