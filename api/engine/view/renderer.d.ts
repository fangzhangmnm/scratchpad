import type { GridMode, ThemeColors } from "../types.js";
import type { StrokeReader } from "../document/stroke-store.js";
import type { Viewport, ViewportReader } from "./viewport.js";
/** 网格的几档，按「换一档」的顺序。 */
export declare const GRID_MODES: readonly GridMode[];
export type Painter = (ctx: CanvasRenderingContext2D, view: ViewportReader, colors: ThemeColors) => void;
export declare class Renderer {
    private canvas;
    private doc;
    private viewport;
    private ctx;
    private base;
    private baseCtx;
    private baseDirty;
    private dpr;
    private raf;
    private ro;
    private painters;
    private colors;
    private disposed;
    gridMode: GridMode;
    onAfterPaint: (() => void) | null;
    constructor(canvas: HTMLCanvasElement, doc: StrokeReader, viewport: Viewport);
    get viewWidth(): number;
    get viewHeight(): number;
    setThemeColors({ ink, bg, line }: ThemeColors): void;
    getThemeColors(): ThemeColors;
    addPainter(p: Painter): void;
    invalidate(): void;
    requestPaint(): void;
    resize(): void;
    dispose(): void;
    private paint;
    private paintBase;
    private worldViewport;
    private drawGrid;
}
