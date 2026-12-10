// 全屏外壳的入口：启动序列 + 界面绑定。
// 白板引擎（src/engine）只经它的导出面用；本机存储、导出、主题、键盘、离线壳都在外壳这边。

import { installViewportDiag } from "./viewport-diag.js";
import { Whiteboard, WhiteboardFormatError, GRID_MODES } from "../engine/index.js";
import type { ToolName, WhiteboardNotice } from "../engine/index.js";
import { installPlatformGuards } from "./platform-guards.js";
import { installKeyboard } from "./keyboard.js";
import { installUpdateFlow, forceUpdate } from "./sw-update.js";
import { ensureKatex } from "./katex-loader.js";
import { loadDeck, saveDeck, deleteDeck, setMeta, getMeta, debounce } from "./db.js";
import {
  exportPngCurrentView, exportPngAll, exportPdfAll,
  copyPngCurrentView, sharePngAll, isShareSupported, EmptyBoardError,
} from "./export.js";

const THEMES = ["auto", "day", "night"];
const THEME_LABEL: Record<string, string> = { auto: "跟随系统", day: "日", night: "夜" };

const els = {
  boardHost: document.getElementById("board") as HTMLElement,
  zoomLabel: document.getElementById("zoomLabel") as HTMLElement,
  statusLabel: document.getElementById("statusLabel") as HTMLElement,
  versionLabel: document.getElementById("versionLabel") as HTMLElement | null,
  widthSlider: document.getElementById("widthSlider") as HTMLInputElement,
  clearBtn: document.getElementById("clearButton") as HTMLElement,
  pressureBtn: document.getElementById("pressureButton") as HTMLElement,
  menuBtn: document.getElementById("menuButton") as HTMLElement,
  appMenu: document.getElementById("appMenu") as HTMLElement,
  menuVersion: document.getElementById("menuVersion") as HTMLElement,
  menuViewportDiag: document.getElementById("menuViewportDiag") as HTMLElement,
  menuGrid: document.getElementById("menuGrid") as HTMLElement,
  menuFit: document.getElementById("menuFit") as HTMLElement,
  menuExport: document.getElementById("menuExport") as HTMLElement,
  menuTheme: document.getElementById("menuTheme") as HTMLElement,
  menuSingleFinger: document.getElementById("menuSingleFinger") as HTMLElement,
  menuForceUpdate: document.getElementById("menuForceUpdate") as HTMLElement,
  toolBtns: [...document.querySelectorAll<HTMLElement>(".tool[data-tool]")],
  swatches: [...document.querySelectorAll<HTMLElement>(".swatch[data-color]")],
  exportSheet: document.getElementById("exportSheet") as HTMLElement,
  shareAllBtn: document.getElementById("shareAllBtn") as HTMLElement,
  exportBackdrop: document.getElementById("exportBackdrop") as HTMLElement,
  clearSheet: document.getElementById("clearSheet") as HTMLElement,
  clearBackdrop: document.getElementById("clearBackdrop") as HTMLElement,
  updateToast: document.getElementById("updateToast") as HTMLElement,
  updateReload: document.getElementById("updateToastReload") as HTMLElement,
  updateDismiss: document.getElementById("updateToastDismiss") as HTMLElement,
  selBar: document.getElementById("selBar") as HTMLElement,
  selCopy: document.getElementById("selCopy") as HTMLElement,
  selDelete: document.getElementById("selDelete") as HTMLElement,
  selDone: document.getElementById("selDone") as HTMLElement,
};

// 本机偏好（localStorage；外壳自己的，引擎不知道）
function readPref(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writePref(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch {}
}

// ---- 引擎 ----

// 白板变了 → 把整包字节落本机库（攒 250 毫秒；切后台时不等）。失败如实说。
// ScratchPad 只用一张。
const persist = debounce(() => {
  saveDeck(wb.save()).catch((err) => {
    console.error("persist failed", err);
    setStatus("保存失败");
  });
}, 250);
document.addEventListener("visibilitychange", () => { if (document.hidden) persist.flush(); });
window.addEventListener("pagehide", () => persist.flush());

// 视图（平移 / 缩放 / 网格）变了 → 记下来，下次打开回到这里
const persistView = debounce(() => {
  const { tx, ty, scale, grid } = wb.view;
  setMeta("viewport", { tx, ty, scale, gridMode: grid }).catch(() => {});
}, 300);

// 引擎报的事 → 状态栏的一句话（文案归外壳）
function noticeText(n: WhiteboardNotice): string {
  switch (n.kind) {
    case "gesture-undo": return "双指 · 撤销";
    case "gesture-redo": return "三指 · 重做";
    case "double-tap-tool": return `双击 · ${n.tool === "eraser" ? "橡皮" : "笔"}`;
    case "selected": return n.count ? `已选 ${n.count} 项` : "空选区";
    case "deleted": return `已删除 ${n.count} 项`;
    case "duplicated": return `已复制 ${n.count} 项`;
    case "text-added": return "文字 · 已添加";
    case "text-deleted": return "文字 · 已删除";
  }
}

const wb = new Whiteboard(els.boardHost, {
  textPlaceholder: "文字 + LaTeX · Enter 提交",
  onChange: () => persist(),
  onViewChange: () => { updateZoomLabel(); persistView(); },
  onToolChange: (t) => reflectTool(t),
  onSelectionChange: () => refreshSelBar(),
  onNotice: (n) => setStatus(noticeText(n)),
});
wb.configure({
  pressureEnabled: readPref("scratchpad.pressure") === "1",
  singleFingerDraw: readPref("scratchpad.singleFingerDraw") === "1",  // 默认关：单指惰性(防手掌误触)，平移走两指
});

// 页面级的尺寸信号归外壳听，再叫引擎重量一次。iOS / iPad PWA：地址栏 / 状态栏推送或键盘弹出会改
// visualViewport，但不一定触发 window.resize，也不一定动到画布的尺寸（docs/20260529-canvas-resize.md）。
window.addEventListener("resize", () => wb.resize());
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", () => wb.resize());
  window.visualViewport.addEventListener("scroll", () => wb.resize());
}

// KaTeX 是外壳交给引擎的：用到文字时才去拿；拿不到，公式就照源文本显示。
let katexProvided = false;
function provideKatex(): Promise<void> {
  return ensureKatex().then((katex) => { wb.provide({ katex }); katexProvided = true; }).catch((err) => {
    console.error(err);
    setStatus("KaTeX 加载失败");
  });
}

// 套索子命令排：仅「选择」工具且有选区时浮出 (顶栏下方 pill)。
function refreshSelBar(): void {
  const show = wb.settings.tool === "select" && wb.selectionCount > 0;
  els.selBar.classList.toggle("hidden", !show);
}

// 主题：白板的颜色是引擎自己的 --wb-* 变量，styles.css 里在 #board 上把它们接到外壳的主题变量；
// 换了主题叫引擎重读一次。
function applyThemeColorsToBoard(): void { wb.refreshTheme(); }

let theme: string = readPref("scratchpad.theme") || "auto";
if (!THEMES.includes(theme)) theme = "auto";
function applyTheme(t: string): void {
  theme = t;
  document.documentElement.setAttribute("data-theme", t);
  writePref("scratchpad.theme", t);
  els.menuTheme.textContent = `主题：${THEME_LABEL[t]}`;
  // 等下一帧让 CSS 变量先生效
  requestAnimationFrame(applyThemeColorsToBoard);
}
applyTheme(theme);
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (theme === "auto") requestAnimationFrame(applyThemeColorsToBoard);
});

// 工具按钮。工具状态在引擎里；这里只管按钮的样子和跟着工具走的外壳动作。
function setTool(t: ToolName): void { wb.configure({ tool: t }); }
function reflectTool(t: ToolName): void {
  for (const b of els.toolBtns) b.setAttribute("aria-pressed", b.dataset.tool === t ? "true" : "false");
  // 切到文字 → 后台懒加载 KaTeX
  if (t === "text" && !katexProvided) provideKatex();
  refreshSelBar();
}
for (const b of els.toolBtns) {
  b.addEventListener("click", () => setTool(b.dataset.tool as ToolName));
}
reflectTool(wb.settings.tool);

// 颜色 swatch
function setColor(c: string): void {
  wb.configure({ color: c });
  for (const s of els.swatches) s.setAttribute("aria-pressed", s.dataset.color === c ? "true" : "false");
}
for (const s of els.swatches) {
  s.addEventListener("click", () => setColor(s.dataset.color as string));
}

// 笔粗
els.widthSlider.addEventListener("input", () => {
  wb.configure({ width: parseFloat(els.widthSlider.value) });
});
wb.configure({ width: parseFloat(els.widthSlider.value) });

// 压感开关 — 默认关。只影响 *新* 笔画的写入 (off 时 pressure=1)，老笔画不变。
function applyPressure(on: boolean): void {
  wb.configure({ pressureEnabled: on });
  els.pressureBtn.setAttribute("aria-pressed", on ? "true" : "false");
  els.pressureBtn.title = `压感（${on ? "开" : "关"}）`;
  writePref("scratchpad.pressure", on ? "1" : "0");
}
els.pressureBtn.addEventListener("click", () => {
  applyPressure(!wb.settings.pressureEnabled);
  setStatus(`压感 · ${wb.settings.pressureEnabled ? "开" : "关"}`);
});
applyPressure(wb.settings.pressureEnabled);

// Undo/Redo
// undo/redo 按钮已移除：撤销/重做走键盘 (Ctrl+Z / Ctrl+Shift+Z) + 双指/三指 tap。

// Grid（菜单项，循环切换；菜单保持打开方便连点）
function refreshGridLabel(): void {
  const map: Record<string, string> = { none: "无", dots: "点", squares: "方", lines: "横" };
  els.menuGrid.textContent = `网格：${map[wb.view.grid]}`;
}
function cycleGrid(): void {
  const next = GRID_MODES[(GRID_MODES.indexOf(wb.view.grid) + 1) % GRID_MODES.length];
  wb.setView({ grid: next });
  refreshGridLabel();
  setStatus(`网格 · ${next}`);
}
els.menuGrid.addEventListener("click", cycleGrid);

// Fit / reset
els.menuFit.addEventListener("click", () => {
  closeMenu();
  wb.resetView();
  setStatus("回到原点");
});

// Export sheet
function openSheet(sheet: HTMLElement, backdrop: HTMLElement): void {
  backdrop.classList.remove("hidden");
  sheet.classList.remove("hidden");
}
function closeSheet(sheet: HTMLElement, backdrop: HTMLElement): void {
  backdrop.classList.add("hidden");
  sheet.classList.add("hidden");
}
els.menuExport.addEventListener("click", () => {
  closeMenu();
  if (els.shareAllBtn) els.shareAllBtn.hidden = !isShareSupported();
  openSheet(els.exportSheet, els.exportBackdrop);
});
els.exportBackdrop.addEventListener("click", () => closeSheet(els.exportSheet, els.exportBackdrop));
els.exportSheet.addEventListener("click", async (e) => {
  const action = (e.target as HTMLElement).closest<HTMLElement>("[data-export]")?.dataset.export;
  if (!action) return;
  closeSheet(els.exportSheet, els.exportBackdrop);
  if (action === "cancel") return;
  setStatus("导出中…");
  try {
    const stamp = stampStr();
    let done = "", skipped = 0;       // skipped = 没画上去的文字块
    if (action === "copy-view") {
      skipped = await copyPngCurrentView(wb);
      done = "已复制到剪贴板";
    } else if (action === "share-all") {
      skipped = await sharePngAll(wb, `scratchpad-${stamp}.png`);
      done = "已分享";
    } else if (action === "png-view") {
      skipped = await exportPngCurrentView(wb, `scratchpad-${stamp}.png`);
      done = "导出完成";
    } else if (action === "png-all") {
      skipped = await exportPngAll(wb, `scratchpad-${stamp}.png`);
      done = "导出完成";
    } else if (action === "pdf-all") {
      skipped = await exportPdfAll(wb, `scratchpad-${stamp}.pdf`);
      done = "导出完成";
    }
    if (done) setStatus(skipped ? `${done}，有 ${skipped} 块文字没画上` : done, !!skipped);
  } catch (err) {
    // 用户取消分享 / 复制失败 / 没东西可导出
    const e2 = err as { name?: string; message?: string } | null;
    if (e2 && e2.name === "AbortError") {
      setStatus("已取消");
    } else if (err instanceof EmptyBoardError) {
      setStatus("没东西可导出");
    } else {
      console.error("export failed", err);
      setStatus("导出失败");
    }
  }
});

// Clear confirm
els.clearBtn.addEventListener("click", () => openSheet(els.clearSheet, els.clearBackdrop));
els.clearBackdrop.addEventListener("click", () => closeSheet(els.clearSheet, els.clearBackdrop));
els.clearSheet.addEventListener("click", async (e) => {
  const a = (e.target as HTMLElement).closest<HTMLElement>("[data-clear]")?.dataset.clear;
  if (!a) return;
  closeSheet(els.clearSheet, els.clearBackdrop);
  if (a !== "confirm") return;
  persist.cancel();                 // 还在等着落库的那一次不要了
  try {
    await deleteDeck();
  } catch (err) {
    console.error("clear failed", err);
    setStatus("清空失败");
    return;
  }
  wb.load(null);                    // 一副空白的：纸、文字浮层、undo 一起清
  setStatus("已烧掉");
});

// ☰ 菜单：开关 / 锚定 / 外部点击 / Esc
function positionMenu(): void {
  const r = els.menuBtn.getBoundingClientRect();
  els.appMenu.style.top = (r.bottom + 6) + "px";
  // 右对齐到按钮右缘，clamp 进视口
  els.appMenu.style.right = Math.max(8, window.innerWidth - r.right) + "px";
}
function openMenu(): void {
  positionMenu();
  refreshViewportDiag();
  els.appMenu.classList.remove("hidden");
  els.menuBtn.setAttribute("aria-expanded", "true");
}
function closeMenu(): void {
  els.appMenu.classList.add("hidden");
  els.menuBtn.setAttribute("aria-expanded", "false");
}
els.menuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (els.appMenu.classList.contains("hidden")) openMenu(); else closeMenu();
});
document.addEventListener("pointerdown", (e) => {
  if (els.appMenu.classList.contains("hidden")) return;
  if (els.appMenu.contains(e.target as Node) || els.menuBtn.contains(e.target as Node)) return;
  closeMenu();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.appMenu.classList.contains("hidden")) closeMenu();
});

// 主题：菜单里循环切换 (auto→day→night)，菜单保持打开方便连点
els.menuTheme.addEventListener("click", () => {
  const i = THEMES.indexOf(theme);
  const next = THEMES[(i + 1) % THEMES.length];
  applyTheme(next);
  setStatus(`主题 · ${THEME_LABEL[next]}`);
});

// 单指绘画开关（默认关）：开 = 手指作画；关 = 单指惰性(防手掌误触)，平移走两指。菜单保持打开方便切。
function applySingleFingerDraw(on: boolean): void {
  wb.configure({ singleFingerDraw: on });
  els.menuSingleFinger.textContent = `单指绘画：${on ? "开" : "关"}`;
  writePref("scratchpad.singleFingerDraw", on ? "1" : "0");
}
els.menuSingleFinger.addEventListener("click", () => {
  applySingleFingerDraw(!wb.settings.singleFingerDraw);
  setStatus(`单指绘画 · ${wb.settings.singleFingerDraw ? "开" : "关"}`);
});
applySingleFingerDraw(wb.settings.singleFingerDraw);

// 强制更新（清缓存重启）：只清自己的，见 sw-update.ts
els.menuForceUpdate.addEventListener("click", () => {
  closeMenu();
  forceUpdate(setStatus);
});

// HUD
function updateZoomLabel(): void {
  els.zoomLabel.textContent = Math.round(wb.view.scale * 100) + "%";
}
let statusTimer: ReturnType<typeof setTimeout> | null = null;
function setStatus(text: string, persist = false): void {
  els.statusLabel.textContent = text;
  if (statusTimer) clearTimeout(statusTimer);
  if (!persist) {
    statusTimer = setTimeout(() => { els.statusLabel.textContent = "就绪"; }, 1800);
  }
}

// 套索子命令排：复制 / 删除 / 完成 (iPad 无键盘的删除入口)
els.selCopy.addEventListener("click", () => wb.duplicateSelection());
els.selDelete.addEventListener("click", () => wb.deleteSelection());
els.selDone.addEventListener("click", () => wb.clearSelection());

// 键盘快捷键
installKeyboard(wb, { setTool, cycleGrid });

// 全局移动端护栏：防系统抢手势 + 防长按弹奇怪对话框 + 切后台清在途指针
installPlatformGuards({ onLostPointers: () => wb.cancelAllPointers() });

// 版本水印 + 离线壳更新
els.menuVersion.textContent = window.SCRATCHPAD_VERSION || "v?";
const refreshViewportDiag = installViewportDiag(els.menuViewportDiag);   // 开发期：iOS 视口调查（ai-docs 见 viewport-diag.ts 头）
installUpdateFlow({
  toast: els.updateToast,
  reload: els.updateReload,
  dismiss: els.updateDismiss,
  versionLabel: els.versionLabel,
  setStatus,
});

// 启动
(async function boot(): Promise<void> {
  setStatus("加载中…", true);
  try {
    const bytes = await loadDeck();
    let opened = "";                  // 读的时候有要说的就放这里，留在状态栏上
    try {
      const report = wb.load(bytes);
      if (report.skipped) opened = `有 ${report.skipped} 样这一版不认识的东西没读进来`;
    } catch (err) {
      if (!(err instanceof WhiteboardFormatError)) throw err;
      console.error("stored deck unreadable", err);
      opened = err.reason === "newer-major"
        ? "上次的草稿是更新的版本写的，这一版读不了；从空白开始"
        : "上次的草稿读不出来；从空白开始";
    }
    // 有文字块就把 KaTeX 拿来（拿不到也照常用，公式按源文本显示）
    const counts = wb.itemCounts;
    if (counts.texts) provideKatex();
    const v = await getMeta("viewport").catch(() => null);
    if (v && typeof v.tx === "number") {
      wb.setView({ tx: v.tx, ty: v.ty, scale: v.scale, grid: v.gridMode || undefined });
    }
    refreshGridLabel();
    updateZoomLabel();
    if (opened) setStatus(opened, true);
    else setStatus(counts.strokes + counts.texts ? `已加载 ${counts.strokes + counts.texts} 笔` : "新草稿");
  } catch (err) {
    console.error("boot failed", err);
    setStatus("加载失败");
  }
})();

// 时间戳 (文件名用)
function stampStr(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
