import type { ThemeColors } from "../../types.js";
import type { ViewportReader } from "../../view/viewport.js";
import type { PointerSample, Tool, ToolContext } from "./tool.js";
export declare class LassoTool implements Tool {
    private c;
    private active;
    constructor(c: ToolContext);
    down(p: PointerSample): void;
    move(p: PointerSample): void;
    up(p: PointerSample, cancelled: boolean): void;
    cancel(id: number): void;
    private commitMove;
    paint(ctx: CanvasRenderingContext2D, view: ViewportReader, _colors: ThemeColors): void;
}
