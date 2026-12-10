// 文字编辑框（那个 textarea）：开在哪、回车提交、Esc 取消、失焦提交。提交时经 edits 改文档：
// 新建 = 加一块；清空了 = 拿掉；改了内容或宽度 = 「改了内容」。三样都进 undo。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 1½ 件：从 textbox.ts 拆出编辑这一半）

import type { TextPlaceRect, TextStroke, WhiteboardSettings, WhiteboardNotice } from "../types.js";
import type { Edits } from "../document/edits.js";
import type { ViewportReader } from "../view/viewport.js";
import { newGuid } from "../document/guid.js";

export interface TextEditorDeps {
  editor: HTMLTextAreaElement;
  editorWrap: HTMLElement;
  /** 白板自己那一块的尺寸（CSS px）。编辑框最大只能长到它的 80% 宽、70% 高（宿主给的容器多大，就按多大算，不按整个页面）。 */
  bounds: () => { width: number; height: number };
  settings: Readonly<WhiteboardSettings>;
  view: ViewportReader;
  edits: Edits;
  notify: (n: WhiteboardNotice) => void;
  // 编辑框开在某一块上时，那一块原地的渲染结果先藏着；null = 都显示。
  hideBlock: (stroke: TextStroke | null) => void;
}

export class TextEditor {
  private editing: { stroke: TextStroke | null; sx: number; sy: number } | null = null;
  private onKey = (e: KeyboardEvent) => this.handleKey(e);
  // blur 也提交 (用户点别处)。如果是 Esc 关掉引起的 blur，editing 已经清掉了，commit 里早返回。
  private onBlur = () => this.commit();

  constructor(private d: TextEditorDeps) {
    d.editor.addEventListener("keydown", this.onKey);
    d.editor.addEventListener("blur", this.onBlur);
  }

  dispose(): void {
    this.d.editor.removeEventListener("keydown", this.onKey);
    this.d.editor.removeEventListener("blur", this.onBlur);
    this.close();
  }

  // arg: 已有的文字块 → 编辑；画板内的一个矩形 → 新建
  open(arg: TextStroke | TextPlaceRect): void {
    if (this.editing) this.commit();   // 之前的先收完整
    const { editor, editorWrap, view } = this.d;

    let stroke: TextStroke | null = null, sx: number, sy: number, sw = 0, sh = 0;
    if (!("sx" in arg)) {
      stroke = arg;
      const sp = view.toView(stroke.x, stroke.y);
      sx = sp.x; sy = sp.y;
      // 把世界宽度转回屏幕宽度，editor 才能"长得"跟最终渲染一样宽
      if (stroke.width && stroke.width > 0) sw = stroke.width * view.scale;
      this.d.hideBlock(stroke);
    } else {
      sx = arg.sx; sy = arg.sy;
      sw = arg.sw || 0;
      sh = arg.sh || 0;
    }

    this.editing = { stroke, sx, sy };
    editor.value = stroke ? stroke.source : "";
    editor.style.width = sw > 0 ? sw + "px" : "";
    editor.style.height = sh > 0 ? sh + "px" : "";
    const b = this.d.bounds();
    editor.style.maxWidth = Math.max(80, Math.round(b.width * 0.8)) + "px";
    editor.style.maxHeight = Math.max(24, Math.round(b.height * 0.7)) + "px";
    editorWrap.style.left = `${sx}px`;
    editorWrap.style.top = `${sy}px`;
    editorWrap.hidden = false;
    setTimeout(() => {
      if (!this.editing) return;
      editor.focus();
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }, 0);
  }

  // 编辑框开着且空 → 关掉它。给「文字工具点了一下空白 → 清掉刚弹的空框」用。
  // 有内容的话留着，用户没说要丢。
  dismissIfEmpty(): void {
    if (this.editing && this.d.editor.value.trim() === "") this.close();
  }

  // 关掉，不提交。
  close(): void {
    if (!this.editing) return;
    this.editing = null;                   // 立即清，避免 blur / 再点 重入
    this.d.hideBlock(null);
    this.d.editorWrap.hidden = true;
  }

  private handleKey(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this.commit();
      return;
    }
    // Shift+Enter / Ctrl+Enter / Alt+Enter → 换行 (textarea 默认行为)
  }

  // 提交（回车、失焦、翻张之前）。没开着就什么都不做。
  commit(): void {
    if (!this.editing) return;
    const session = this.editing;
    const { editor, view, edits, settings } = this.d;
    const newSource = editor.value;          // 不 trim，前后空白让用户排版
    const trimmed = newSource.trim();

    // editor 是画板内 px；存 stroke.width 是世界 px (跟 x/y/bbox 同坐标系)。
    // 用户拖小于 min-width + 容差 → 视为没有定宽 (回退到自然 pre 渲染)
    const scale = view.scale || 1;
    const editorW = editor.offsetWidth;
    const defaultMinW = parseFloat(getComputedStyle(editor).minWidth) || 80;
    let newWidth = editorW > defaultMinW + 4 ? editorW / scale : 0;   // 4 px 浮点容差

    this.close();

    if (!session.stroke) {
      if (!trimmed) return;
      const w = view.toWorld(session.sx, session.sy);
      const stroke: TextStroke = {
        id: newGuid(),
        type: "text",
        x: w.x, y: w.y,
        source: newSource,
        color: settings.color,
        width: newWidth,
        bbox: [w.x, w.y, w.x, w.y],        // 文字浮层渲染之后量出真的框写回来
      };
      edits.add([stroke]);
      this.d.notify({ kind: "text-added" });
      return;
    }

    const existing = session.stroke;
    if (!trimmed) {
      edits.erase([existing]);
      this.d.notify({ kind: "text-deleted" });
      return;
    }
    // 编辑框的宽度是整数个 px：没拉过框的，量回来和存着的差不到 1 px，当作没变（不然每开关一次都算一次修改）。
    const oldWidth = existing.width || 0;
    if (oldWidth > 0 && newWidth > 0 && Math.abs(newWidth - oldWidth) * scale < 1) newWidth = oldWidth;
    edits.editText(existing, { source: newSource, width: newWidth });   // 没变的话它自己不记
  }
}
