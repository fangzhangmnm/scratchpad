import type { Viewport } from "../../view/viewport.js";
import type { PointerSample, Tool } from "./tool.js";
export declare class PanTool implements Tool {
    private viewport;
    private setPanning;
    private drags;
    constructor(viewport: Viewport, setPanning: (on: boolean) => void);
    down(p: PointerSample): void;
    move(p: PointerSample): void;
    up(p: PointerSample): void;
    cancel(id: number): void;
    private end;
}
