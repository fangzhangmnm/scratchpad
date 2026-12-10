// 键盘快捷键（外壳的事：监听挂在 window 上，引擎不许这么挂）。
//   空格按住 = 临时平移；Ctrl/⌘+Z 撤销、+Shift+Z / +Y 重做；Delete / Backspace 删选区；Esc 弃选区；
//   P 笔 / E 橡皮 / H 平移 / T 文字 / S 套索 / G 换网格 / 0 回原点 / + - 缩放。

import type { Whiteboard, ToolName } from "../engine/index.js";

const TOOL_KEYS: Record<string, ToolName> = { p: "pen", e: "eraser", h: "hand", t: "text", s: "select" };

export function installKeyboard(
  wb: Whiteboard,
  { setTool, cycleGrid }: { setTool: (t: ToolName) => void; cycleGrid: () => void },
): void {
  window.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    if (e.code === "Space" && !wb.settings.temporaryPan) {
      wb.configure({ temporaryPan: true });
      e.preventDefault();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === "KeyZ") {
      if (e.shiftKey) wb.redo(); else wb.undo();
      e.preventDefault();
      return;
    }
    if (mod && e.code === "KeyY") {
      wb.redo();
      e.preventDefault();
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && wb.selectionCount) {
      wb.deleteSelection();
      e.preventDefault();
      return;
    }
    if (e.key === "Escape" && wb.selectionCount) {
      wb.clearSelection();
      e.preventDefault();
      return;
    }
    const tool = TOOL_KEYS[e.key.toLowerCase()];
    if (tool) setTool(tool);
    else if (e.key === "g" || e.key === "G") cycleGrid();
    else if (e.key === "0") wb.resetView();
    else if (e.key === "=" || e.key === "+") wb.zoomBy(1.2);
    else if (e.key === "-" || e.key === "_") wb.zoomBy(1 / 1.2);
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") wb.configure({ temporaryPan: false });
  });
}
