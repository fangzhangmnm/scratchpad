import type { ThemeColors } from "../../types.js";
import type { ViewportReader } from "../../view/viewport.js";
import type { PointerSample, Retract, Tool, ToolContext } from "./tool.js";
export declare class PenTool implements Tool {
    private c;
    private live;
    constructor(c: ToolContext);
    down(p: PointerSample): void;
    move(p: PointerSample, coalesced: readonly PointerSample[]): void;
    up(p: PointerSample, cancelled: boolean): Retract | void;
    cancel(id: number): void;
    paint(ctx: CanvasRenderingContext2D, view: ViewportReader, colors: ThemeColors): void;
    private pressureFor;
}
