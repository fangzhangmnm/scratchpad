// Whiteboard = 引擎对宿主的唯一入口。
//
// 宿主给一个容器元素，引擎在里面建自己的 DOM（画布、文字浮层、编辑框、文字工具的预览框），
// 只在自己的元素上挂监听。引擎不碰本机存储、不联网、不在整个页面上挂监听、不自带 KaTeX
// （test/engine-guard.test.mjs 机械地查）。
//
// 宿主要做的：
//   - 给容器定尺寸和位置；页面上链接 whiteboard.css。
//   - 存：听 onChange（一副白板变了，一个信号、不带内容），再叫 save() 拿整包字节，自己决定存哪。
//     视图（平移 / 缩放 / 网格）、翻到哪一张不在字节里；想记就听 onViewChange / onPageChange 自己记。
//   - 读：load(bytes)；load(null) = 开一副空白的。读不了会抛 WhiteboardFormatError。
//   - 一副 = 几张，每张一块无限画布：pageIds / currentPageId / openPage / addPage / removePage。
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
// · edited by Claude Fable 5.2 2026-12-10（白板工单第 3 件：字节格式、多张、「变了」收成一个信号）

import { StrokeStore } from "./document/stroke-store.js";
import { Edits } from "./document/edits.js";
import { History } from "./document/history.js";
import { decodeDeck, encodeDeck } from "./document/format.js";
import { newGuid } from "./document/guid.js";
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
  GridMode, KatexLike, LoadReport, Stroke, ThemeColors, ToolName, ToolState,
  ViewTransform, WhiteboardNotice, WorldBox,
} from "./types.js";

export interface WhiteboardOptions {
  katex?: KatexLike | null;
  textPlaceholder?: string;                         // 文字编辑框的占位字（文案归宿主）
  // 一副白板变了（条目加了 / 拿掉 / 挪了 / 改了，张加了 / 删了，undo / redo）。一个信号，不带内容：
  // 宿主听到了叫 save() 拿整包字节（攒一会儿再拿也行）。load() 不触发。
  onChange?: () => void;
  onPageChange?: () => void;                        // 张的清单变了，或者翻到了另一张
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
  private encoded: Uint8Array | null = null;        // save() 的结果留着，到下一次「变了」为止
  private pageViews = new Map<string, ViewTransform>();   // 每一张上次看到哪（只在内存里）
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
    this.store = new StrokeStore(newGuid());
    this.history = new History();
    this.history.onChange = () => this.opts.onHistoryChange?.();
    this.edits = new Edits(
      this.store, this.history,
      () => { this.encoded = null; if (!this.loading) this.opts.onChange?.(); },
      (id) => this.openPage(id),
    );
    this.store.subscribe((e) => {
      if ((e.kind === "pages" || e.kind === "replace") && !this.loading) this.opts.onPageChange?.();
    });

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

  // ---- 文档：读进、交出 ----

  // 读进一包字节（整副换掉；undo 清空、选区清掉、翻开第一张）。null = 开一副空白的（一张）。
  // 不触发 onChange / onPageChange——这是宿主自己交进来的。
  // 读不了（不是白板的字节、比这个引擎新一个 major、坏了）→ 抛 WhiteboardFormatError，眼前这一副不动。
  load(bytes: Uint8Array | null): LoadReport {
    const decoded = bytes ? decodeDeck(bytes) : null;       // 读不了在这里抛，下面的还没开始
    this.loading = true;
    try {
      this.pointers.cancelAll();
      this.editor.close();
      this.selection.clear();
      this.store.replaceAll(decoded ? decoded.pages : [{ id: newGuid(), strokes: [] }]);   // 文字浮层、选区、底图各自听着
      this.history.clear();
      this.pageViews.clear();
      this.encoded = null;
    } finally {
      this.loading = false;
    }
    return decoded ? decoded.report : { formatVersion: null, skipped: 0 };
  }
  // 交出一包字节：纸上现有的全部（每一张）。擦掉的、undo 历史、视图不在里面。
  // 交出去的数组引擎自己还留着（到下一次「变了」为止），宿主别改它。
  save(): Uint8Array {
    if (!this.encoded) this.encoded = encodeDeck(this.store.deck);
    return this.encoded;
  }
  // 现在交出去会是多少字节。提不提醒由宿主定。
  get byteSize(): number { return this.save().length; }

  // 翻开的那一张上的条目（宿主导出图片用）。
  get strokes(): readonly Stroke[] { return this.store.all; }
  boundingBox(): WorldBox | null { return this.store.boundingBox(); }

  // ---- 张 ----
  get pageIds(): readonly string[] { return this.store.pageIds; }
  get currentPageId(): string { return this.store.currentPageId; }
  // 翻到某一张。正在进行的一笔、开着的文字编辑框先收完整（落在原来那一张上）；每一张记着自己上次看到哪。
  openPage(id: string): void {
    if (id === this.store.currentPageId || !this.store.pageIds.includes(id)) return;
    this.pointers.cancelAll();
    this.editor.commit();
    this.selection.clear();
    this.pageViews.set(this.store.currentPageId, this.view.snapshot());
    this.store.openPage(id);
    const v = this.pageViews.get(id);
    if (v) this.view.set(v.tx, v.ty, v.scale);
    else this.resetViewport();
  }
  // 在翻开的这一张后面加一张空白的，翻过去。返回新的一张的 id。进 undo。
  addPage(): string { return this.edits.addPage(); }
  // 删一张（默认删翻开的这一张）。进 undo。只剩一张时不删，返回 false。
  removePage(id: string = this.store.currentPageId): boolean {
    const ok = this.edits.removePage(id);
    if (ok) this.pageViews.delete(id);
    return ok;
  }
  // 把翻开的这一张上的东西全拿掉。进 undo。
  clearPage(): void {
    this.selection.clear();
    this.edits.erase(this.store.all.slice());
  }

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
