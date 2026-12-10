import type { PointerSample, Tool, ToolContext } from "./tool.js";
export declare class EraserTool implements Tool {
    private c;
    private sessions;
    constructor(c: ToolContext);
    down(p: PointerSample): void;
    move(p: PointerSample): void;
    up(p: PointerSample): void;
    cancel(id: number): void;
    private eraseAt;
    private commit;
}
