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
//   - 键盘快捷键、切后台时调 cancelAllPointers()、
//     window / visualViewport 尺寸变化时调 resize()。
//   - 想要公式就 setKatex(katex)，不想要就不交。
//   - 把白板关掉时调 dispose()。
//   - 想在笔写字时不认白板外面的触摸（手掌）：听 onPenWritingChange。
// 系统手势屏蔽（页面缩放、三指、双击选词、长按菜单）引擎只管自己那一块；
// 宿主想铺满整页就自己对 document 调 guardSystemGestures。
//
// 引擎里面分三层，只许上面的知道下面的（守卫测试按目录查）：
//   input/     把指针变成对文档的修改（指针路由、五个工具、选区、文字编辑框）
//   view/      把文档画出来（视图的数、渲染、画一笔、文字浮层）
//   document/  纸上的东西（笔画仓、改文档的门、undo 栈）
// 这个文件是接线的地方：建 DOM、把三层连起来、把宿主的调用转给对应的那一层。它知道三层，三层不知道它。
//
// created 2026-12-09 by Claude Fable 5.2 · edited by Claude Fable 5.2 2026-12-10（白板工单第 1½ 件：分三层 + dispose）
// · edited by Claude Opus 5.5 2026-12-10（白板工单第 2 件：手势屏蔽收进自己的根元素 + 「笔正在写」）

import { StrokeStore } from "./document/stroke-store.js";
import { Edits } from "./document/edits.js";
import { History } from "./document/history.js";
import { Viewport } from "./view/viewport.js";
import { Renderer, GRID_MODES } from "./view/renderer.js";
import { TextLayer } from "./view/text-layer.js";
import { Pointers } from "./input/pointers.js";
import { Selection, deleteSelected, duplicateSelected } from "./input/selection.js";
import { TextEditor } from "./input/text-editor.js";
import type { Tool, ToolContext } from "./input/tools/tool.js";
import { PenTool } from "./input/tools/pen.js";
import { EraserTool } from "./input/tools/eraser.js";
import { PanTool } from "./input/tools/pan.js";
import { LassoTool } from "./input/tools/lasso.js";
import { TextTool } from "./input/tools/text.js";
import type {
  DocChange, GridMode, KatexLike, Stroke, ThemeColors, ToolName, ToolState,
  ViewTransform, WhiteboardNotice, WorldBox,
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
  // 「笔正在写」变了：笔尖落下 → true；最后一支笔抬起 600 毫秒后 → false。切后台 / 读进新的一份时立刻 false。
  onPenWritingChange?: (writing: boolean) => void;
}

export class Whiteboard {
  readonly root: HTMLElement;
  private store: StrokeStore;
  private history: History;
  private edits: Edits;
  private view: Viewport;
  private renderer: Renderer;
  private textLayer: TextLayer;
  private selection: Selection;
  private editor: TextEditor;
  private pointers: Pointers;
  private state: ToolState;
  private opts: WhiteboardOptions;
  private loading = false;          // load() 期间不对宿主报「变了」
  private disposed = false;
  private accent: string | null = null;   // 虚线框的颜色（读宿主的 --accent，主题换了重读）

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
    const editorEl = make("textarea", "wb-text-editor", editorWrap);
    editorEl.spellcheck = false;
    editorEl.placeholder = opts.textPlaceholder ?? "";

    this.state = {
      tool: "pen", color: "ink", width: 2.2,
      pressureEnabled: false, singleFingerDraw: false, temporaryPan: false,
    };
    this.root.dataset.tool = this.state.tool;

    const notify = (n: WhiteboardNotice) => this.opts.onNotice?.(n);

    // ---- 文档层 ----
    this.store = new StrokeStore();
    this.history = new History();
    this.history.onChange = () => this.opts.onHistoryChange?.();
    this.edits = new Edits(this.store, this.history, (c) => { if (!this.loading) this.opts.onChange?.(c); });

    // ---- 视图层 ----
    this.view = new Viewport();
    this.renderer = new Renderer(canvas, this.store, this.view);
    this.textLayer = new TextLayer(overlayInner, this.store, this.view);
    this.textLayer.katex = opts.katex ?? null;
    this.store.subscribe(() => this.renderer.invalidate());
    this.view.onChange = () => { this.renderer.invalidate(); this.opts.onViewChange?.(); };
    // 每帧画完：文字浮层跟上视图
    this.renderer.onAfterPaint = () => this.textLayer.updateTransform();

    // ---- 输入层 ----
    const requestPaint = () => this.renderer.requestPaint();
    this.selection = new Selection(this.store, requestPaint);
    this.selection.onChange = () => this.opts.onSelectionChange?.();
    this.editor = new TextEditor({
      editor: editorEl, editorWrap, settings: this.state, view: this.view, edits: this.edits, notify,
      hideBlock: (s) => this.textLayer.setHidden(s),
    });
    const ctx: ToolContext = {
      settings: this.state, view: this.view, doc: this.store, edits: this.edits,
      selection: this.selection, requestPaint, notify,
    };
    const setPanning = (on: boolean) => {
      if (on) this.root.dataset.panning = "1";
      else delete this.root.dataset.panning;
    };
    // 五个工具。加一种 = 加一个文件、在这里登记一行。
    const tools: Record<ToolName, Tool> = {
      pen: new PenTool(ctx),
      eraser: new EraserTool(ctx),
      hand: new PanTool(this.view, setPanning),
      select: new LassoTool(ctx),
      text: new TextTool(ctx, {
        editor: this.editor,
        accent: () => this.accentColor(),
        setCursor: (c) => { if (c) this.root.dataset.cursor = c; else delete this.root.dataset.cursor; },
      }),
    };
    // 叠在底图上的：各个工具正在进行的东西，最上面是选区的框
    for (const t of Object.values(tools)) {
      if (t.paint) this.renderer.addPainter((c, v, colors) => t.paint!(c, v, colors));
    }
    this.renderer.addPainter((c, v) => this.selection.paint(c, v));

    this.pointers = new Pointers(canvas, this.root, {
      settings: this.state, viewport: this.view, notify, setPanning,
      setPenWriting: (on) => this.opts.onPenWritingChange?.(on),
      toolFor: (name) => tools[name],
      undo: () => this.edits.undo(),
      redo: () => this.edits.redo(),
      // 屏幕双击（见过笔的设备上的手指）→ 笔 ↔ 橡皮
      onDoubleTap: () => {
        const next: ToolName = this.state.tool === "eraser" ? "pen" : "eraser";
        this.setTool(next);
        notify({ kind: "double-tap-tool", tool: next });
      },
    });
  }

  // 宿主把白板关掉：放掉所有监听和尺寸观察，把引擎建的 DOM 从容器里拿走。之后这个对象不能再用。
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loading = true;            // 收尾时不再对宿主报「变了」
    this.pointers.dispose();
    this.editor.dispose();
    this.selection.dispose();
    this.textLayer.dispose();
    this.renderer.dispose();
    this.view.onChange = null;
    this.history.onChange = null;
    this.opts = {};
    this.root.remove();
  }

  private accentColor(): string {
    if (this.accent == null) {
      this.accent = getComputedStyle(this.root).getPropertyValue("--accent").trim() || "#8a481e";
    }
    return this.accent;
  }

  // ---- 文档 ----

  // 读进一份（整份换掉；undo 清空、选区清掉）。不触发 onChange——这是宿主自己交进来的。
  load(strokes: Stroke[]): void {
    this.loading = true;
    try {
      this.pointers.cancelAll();
      this.editor.close();
      this.selection.clear();
      this.store.replace(strokes);    // 文字浮层、选区、底图各自听着
      this.history.clear();
    } finally {
      this.loading = false;
    }
  }
  get strokes(): readonly Stroke[] { return this.store.all; }
  boundingBox(): WorldBox | null { return this.store.boundingBox(); }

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
    if (tool !== "select") this.selection.clear();
    this.pointers.clearHover();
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
  get selectionCount(): number { return this.selection.items.length; }
  clearSelection(): void { this.selection.clear(); }
  deleteSelection(): void { deleteSelected(this.selection, this.edits, (n) => this.opts.onNotice?.(n)); }
  duplicateSelection(): void {
    duplicateSelected(this.selection, this.edits, this.view, (n) => this.opts.onNotice?.(n));
  }

  // ---- 视图 ----
  get viewport(): Readonly<ViewTransform> { return this.view.snapshot(); }
  get viewSize(): { width: number; height: number } {
    return { width: this.renderer.viewWidth, height: this.renderer.viewHeight };
  }
  setViewport(tx: number, ty: number, scale: number): void { this.view.set(tx, ty, scale); }
  resetViewport(): void {
    this.view.set(this.renderer.viewWidth / 2, this.renderer.viewHeight / 2, 1);
  }
  // 以画板中心为锚缩放 (factor > 1 放大)
  zoomBy(factor: number): void {
    this.view.zoomAt(this.renderer.viewWidth / 2, this.renderer.viewHeight / 2, factor);
  }
  get gridMode(): GridMode { return this.renderer.gridMode; }
  setGridMode(mode: GridMode): void {
    if (!GRID_MODES.includes(mode)) return;
    this.renderer.gridMode = mode;
    this.renderer.invalidate();
    this.opts.onViewChange?.();
  }
  cycleGridMode(): GridMode {
    const i = GRID_MODES.indexOf(this.renderer.gridMode);
    this.setGridMode(GRID_MODES[(i + 1) % GRID_MODES.length]);
    return this.renderer.gridMode;
  }
  // 主题色由宿主给（引擎不读页面的 CSS 变量）。"ink" 色的笔画和文字跟着换。
  setThemeColors(colors: ThemeColors): void {
    this.renderer.setThemeColors(colors);
    this.textLayer.setInk(colors.ink);
    this.accent = null;
  }
  getThemeColors(): ThemeColors { return this.renderer.getThemeColors(); }
  // 宿主在页面级尺寸信号（window.resize、visualViewport）来时调；画布自己的尺寸变化引擎自己看着。
  resize(): void { this.renderer.resize(); }

  // ---- 公式 ----
  get katex(): KatexLike | null { return this.textLayer.katex; }
  setKatex(katex: KatexLike | null): void { this.textLayer.setKatex(katex); }

  // ---- 输入 ----
  // 失焦 / 切后台 / 系统打断时宿主调：丢弃所有在途指针，回到干净基线。
  cancelAllPointers(): void { this.pointers.cancelAll(); }
  // 笔正在写（落笔到抬笔后 600 毫秒）。变化经 onPenWritingChange 报。
  get penWriting(): boolean { return this.pointers.isPenWriting; }
}

export { GRID_MODES };
