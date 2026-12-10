// Whiteboard = 引擎对宿主的唯一入口。
//
// 宿主给一个容器元素，引擎在里面建自己的 DOM（画布、文字浮层、编辑框、文字工具的预览框），
// 只在自己的元素上挂监听。引擎不碰本机存储、不联网、不在整个页面上挂监听、不自带 KaTeX
// （test/engine-guard.test.mjs 机械地查）。
//
// 宿主要做的：
//   - 给容器定尺寸和位置；页面上链接 whiteboard.css。
//   - 存：听 onChange（纸上的东西变了）、onViewChange（平移 / 缩放 / 网格变了），自己决定存哪。
//   - 读：load(strokes)。
//   - 键盘快捷键、页面级的手势屏蔽、切后台时调 cancelAllPointers()、
//     window / visualViewport 尺寸变化时调 resize()。
//   - 想要公式就 setKatex(katex)，不想要就不交。
//
// created 2026-12-09 by Claude Fable 5.2

import { Board, GRID_MODES } from "./board.js";
import { Edits } from "./edits.js";
import { History } from "./history.js";
import { InputController } from "./input.js";
import { TextManager } from "./textbox.js";
import type {
  DocChange, GridMode, KatexLike, Stroke, ThemeColors, ToolName, ToolState,
  Viewport, WhiteboardNotice, WorldBox,
} from "./types.js";

export interface WhiteboardOptions {
  katex?: KatexLike | null;
  textPlaceholder?: string;                         // 文字编辑框的占位字（文案归宿主）
  onChange?: (change: DocChange) => void;           // 纸上的东西变了
  onViewChange?: () => void;                        // 平移 / 缩放 / 网格变了
  onToolChange?: (tool: ToolName) => void;
  onSelectionChange?: () => void;
  onHistoryChange?: () => void;                     // canUndo / canRedo 可能变了
  onNotice?: (notice: WhiteboardNotice) => void;
}

export class Whiteboard {
  readonly root: HTMLElement;
  private board: Board;
  private history: History;
  private edits: Edits;
  private input: InputController;
  private text: TextManager;
  private state: ToolState;
  private opts: WhiteboardOptions;

  constructor(container: HTMLElement, opts: WhiteboardOptions = {}) {
    this.opts = opts;
    const doc = container.ownerDocument;
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement) => {
      const el = doc.createElement(tag);
      el.className = cls;
      parent.appendChild(el);
      return el;
    };

    this.root = make("div", "wb-root", container);
    const canvas = make("canvas", "wb-canvas", this.root);
    const overlay = make("div", "wb-text-overlay", this.root);
    overlay.setAttribute("aria-hidden", "true");
    const overlayInner = make("div", "wb-text-overlay-inner", overlay);
    const editorWrap = make("div", "wb-text-editor-wrap", this.root);
    editorWrap.hidden = true;
    const editor = make("textarea", "wb-text-editor", editorWrap);
    editor.spellcheck = false;
    editor.placeholder = opts.textPlaceholder ?? "";
    const textDraft = make("div", "wb-text-draft", this.root);
    textDraft.setAttribute("aria-hidden", "true");
    textDraft.hidden = true;

    this.state = {
      tool: "pen", color: "ink", width: 2.2,
      pressureEnabled: false, singleFingerDraw: false, temporaryPan: false,
    };
    this.root.dataset.tool = this.state.tool;

    const notify = (n: WhiteboardNotice) => this.opts.onNotice?.(n);

    this.board = new Board(canvas);
    this.history = new History();
    this.history.onChange = () => this.opts.onHistoryChange?.();
    this.edits = new Edits(this.board, this.history, (c) => this.opts.onChange?.(c));
    this.text = new TextManager(this.board, {
      state: this.state, edits: this.edits, overlayInner, editor, editorWrap, notify,
    });
    this.text.katex = opts.katex ?? null;
    this.input = new InputController(this.board, {
      state: this.state, edits: this.edits, root: this.root, textDraft, notify,
      onTextPlace: (rect) => this.text.openEditor(rect),
      onTextDismiss: () => this.text.dismissIfEmpty(),
      // 屏幕双击（见过笔的设备上的手指）→ 笔 ↔ 橡皮
      onDoubleTap: () => {
        const next: ToolName = this.state.tool === "eraser" ? "pen" : "eraser";
        this.setTool(next);
        notify({ kind: "double-tap-tool", tool: next });
      },
    });

    // 每帧渲染后：文字浮层跟上视图 + 和笔画仓对账
    this.board.addRenderListener(() => {
      this.text.updateOverlayTransform();
      this.text.syncOverlay();
    });
    this.board.onStrokesMoved = () => this.text.refreshPositions();
    this.board.onSelectionChange = () => this.opts.onSelectionChange?.();
    this.board.onViewChange = () => this.opts.onViewChange?.();
  }

  // ---- 文档 ----

  // 读进一份（整份换掉；undo 清空、选区清掉）。不触发 onChange——这是宿主自己交进来的。
  load(strokes: Stroke[]): void {
    this.input.cancelAllPointers();
    this.board.clearSelection();
    this.board.setStrokes(strokes);
    this.text.renderAll();
    this.text.updateOverlayTransform();
    this.history.clear();
  }
  get strokes(): readonly Stroke[] { return this.board.store.all; }
  boundingBox(): WorldBox | null { return this.board.computeBoundingBox(); }

  // ---- undo ----
  undo(): void { this.edits.undo(); }
  redo(): void { this.edits.redo(); }
  canUndo(): boolean { return this.history.canUndo(); }
  canRedo(): boolean { return this.history.canRedo(); }

  // ---- 工具状态 ----
  get tool(): ToolName { return this.state.tool; }
  setTool(tool: ToolName): void {
    this.state.tool = tool;
    this.root.dataset.tool = tool;
    // 切离套索 → 弃选区 (高亮不残留到别的工具)
    if (tool !== "select") this.board.clearSelection();
    this.opts.onToolChange?.(tool);
  }
  get color(): string { return this.state.color; }
  set color(c: string) { this.state.color = c; }
  get width(): number { return this.state.width; }
  set width(w: number) { this.state.width = w; }
  // 压感：只影响 *新* 笔画的写入 (关时 pressure=1)，老笔画不变。
  get pressureEnabled(): boolean { return this.state.pressureEnabled; }
  set pressureEnabled(on: boolean) { this.state.pressureEnabled = !!on; }
  // 单指绘画：开 = 手指作画；关 = 单指惰性 (防手掌误触)，平移走两指。
  get singleFingerDraw(): boolean { return this.state.singleFingerDraw; }
  set singleFingerDraw(on: boolean) { this.state.singleFingerDraw = !!on; }
  // 临时平移（宿主按住空格）：这期间落下的指针一律平移。
  get temporaryPan(): boolean { return this.state.temporaryPan; }
  set temporaryPan(on: boolean) { this.state.temporaryPan = !!on; }

  // ---- 选区 ----
  get selectionCount(): number { return this.board.selection.length; }
  clearSelection(): void { this.board.clearSelection(); }
  deleteSelection(): void { this.input.deleteSelection(); }
  duplicateSelection(): void { this.input.duplicateSelection(); }

  // ---- 视图 ----
  get viewport(): Readonly<Viewport> { return this.board.viewport; }
  get viewSize(): { width: number; height: number } {
    return { width: this.board.viewWidth, height: this.board.viewHeight };
  }
  setViewport(tx: number, ty: number, scale: number): void { this.board.setViewport(tx, ty, scale); }
  resetViewport(): void { this.board.resetViewport(); }
  // 以画板中心为锚缩放 (factor > 1 放大)
  zoomBy(factor: number): void {
    this.board.zoomAt(this.board.viewWidth / 2, this.board.viewHeight / 2, factor);
  }
  get gridMode(): GridMode { return this.board.gridMode; }
  setGridMode(mode: GridMode): void { this.board.setGridMode(mode); }
  cycleGridMode(): GridMode { return this.board.cycleGridMode(); }
  // 主题色由宿主给（引擎不读页面的 CSS 变量）。"ink" 色的笔画和文字跟着换。
  setThemeColors(colors: ThemeColors): void {
    this.board.setThemeColors(colors);
    this.text.refreshThemeColors();
  }
  getThemeColors(): ThemeColors { return this.board.getThemeColors(); }
  // 宿主在页面级尺寸信号（window.resize、visualViewport）来时调；画布自己的尺寸变化引擎自己看着。
  resize(): void { this.board.resize(); }

  // ---- 公式 ----
  get katex(): KatexLike | null { return this.text.katex; }
  setKatex(katex: KatexLike | null): void { this.text.setKatex(katex); }

  // ---- 输入 ----
  // 失焦 / 切后台 / 系统打断时宿主调：丢弃所有在途指针，回到干净基线。
  cancelAllPointers(): void { this.input.cancelAllPointers(); }
}

export { GRID_MODES };
