import { GRID_MODES } from "./view/renderer.js";
import type { Html2CanvasLike, ImageOptions, ItemCounts, KatexLike, LoadReport, RenderedImage, WhiteboardOptions, WhiteboardSettings, WhiteboardView } from "./host-types.js";
/** 一块白板。宿主给一个容器元素，引擎在里面建自己的 DOM。关于文档只有四样：load、save、onChange、undo。 */
export declare class Whiteboard {
    private root;
    private scratch;
    private html2canvas;
    private store;
    private history;
    private edits;
    private viewport;
    private renderer;
    private textLayer;
    private selection;
    private editor;
    private pointers;
    private state;
    private opts;
    private loading;
    private encoded;
    private pageViews;
    private disposed;
    private accent;
    /** container 的位置和尺寸由宿主定；引擎在里面建一个铺满它的根元素。 */
    constructor(container: HTMLElement, opts?: WhiteboardOptions);
    /** 宿主把白板关掉：放掉所有监听和尺寸观察，把引擎建的 DOM 从容器里拿走。之后这个对象不能再用。 */
    dispose(): void;
    /**
     * 读进一包字节（整副换掉；undo 清空、选区清掉、翻开第一张）。null = 开一副空白的（一张）。
     * 不触发 onChange / onPageChange——这是宿主自己交进来的。
     * 读不了（不是白板的字节、比这个引擎新一个 major、坏了）→ 抛 WhiteboardFormatError，眼前这一副不动。
     */
    load(bytes: Uint8Array | null): LoadReport;
    /**
     * 交出一包字节：纸上现有的全部（每一张）。擦掉的、undo 历史、视图不在里面。
     * 交出去的数组引擎自己还留着（到下一次「变了」为止），宿主别改它。
     */
    save(): Uint8Array;
    /** 现在交出去会是多少字节。提不提醒由宿主定。 */
    get byteSize(): number;
    /** 整副里现在有几样东西（每一张都算）。 */
    get itemCounts(): ItemCounts;
    /** 每一张的 GUID，按顺序。 */
    get pageIds(): readonly string[];
    /** 翻开的那一张。 */
    get currentPageId(): string;
    /** 翻到某一张。正在进行的一笔、开着的文字编辑框先收完整（落在原来那一张上）；每一张记着自己上次看到哪。 */
    openPage(id: string): void;
    /** 在翻开的这一张后面加一张空白的，翻过去。返回新的一张的 id。进 undo。 */
    addPage(): string;
    /** 删一张（默认删翻开的这一张）。进 undo。只剩一张时不删，返回 false。 */
    removePage(id?: string): boolean;
    /** 把翻开的这一张上的东西全拿掉。进 undo。 */
    clearPage(): void;
    /** 白板自己的 undo 栈，每一种修改都记。撤销别的张上的事会先翻到那一张。 */
    undo(): void;
    redo(): void;
    canUndo(): boolean;
    canRedo(): boolean;
    /** 现在的工具设置（一份拷贝）。 */
    get settings(): Readonly<WhiteboardSettings>;
    /** 改工具设置：只改交进来的那几项。换了工具会报 onToolChange。 */
    configure(patch: Partial<WhiteboardSettings>): void;
    /** 套索选中了几样。 */
    get selectionCount(): number;
    clearSelection(): void;
    deleteSelection(): void;
    duplicateSelection(): void;
    /** 眼前的视图（翻开的那一张的平移、缩放，加上网格）。 */
    get view(): Readonly<WhiteboardView>;
    /** 改视图：只改交进来的那几项。 */
    setView(patch: Partial<WhiteboardView>): void;
    /** 世界原点放到画板中心，缩放回 1。 */
    resetView(): void;
    /**
     * 把翻开的这一张上写过的范围放到画板中间，四周至少留 padding（画板内的 CSS px）。装不下就缩小，装得下就是原大，不放大。
     * 空的 = resetView()。
     */
    fitView(padding?: number): void;
    /** 以画板中心为锚缩放 (factor > 1 放大) */
    zoomBy(factor: number): void;
    /** 宿主在页面级尺寸信号（window.resize、visualViewport）来时调；画布自己的尺寸变化引擎自己看着。 */
    resize(): void;
    /**
     * 颜色是引擎自己的 CSS 变量（--wb-ink / --wb-bg / --wb-line / --wb-accent，样式表里还有几个，见 whiteboard.css）。
     * 宿主换了主题（这几个变量的值变了）之后叫一次，画布跟着重画；"ink" 色的笔画和文字跟着换。
     */
    refreshTheme(): void;
    /**
     * 宿主交进来的库，都可以不交。
     * katex：有了就渲染公式，没有就照源文本显示。html2canvas：renderImage() 画文字块用。
     * 只动交进来的那几项；交 null = 收回。
     */
    provide(libs: {
        katex?: KatexLike | null;
        html2canvas?: Html2CanvasLike | null;
    }): void;
    /** 把翻开的那一张画成一张图。"all" 而这一张是空的 → null。 */
    renderImage(opts: ImageOptions): Promise<RenderedImage | null>;
    /** 失焦 / 切后台 / 系统打断时宿主调：丢弃所有在途指针，回到干净基线。 */
    cancelAllPointers(): void;
    /** 笔正在写（落笔到抬笔后 600 毫秒）。变化经 onPenWritingChange 报。 */
    get penWriting(): boolean;
}
export { GRID_MODES };
