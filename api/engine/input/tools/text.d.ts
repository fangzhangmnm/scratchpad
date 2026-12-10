import type { ThemeColors } from "../../types.js";
import type { ViewportReader } from "../../view/viewport.js";
import type { TextEditor } from "../text-editor.js";
import type { PointerSample, Tool, ToolContext } from "./tool.js";
export interface TextToolDeps {
    editor: TextEditor;
    accent(): string;
    setCursor(c: "move" | "grabbing" | null): void;
}
export declare class TextTool implements Tool {
    private c;
    private d;
    private active;
    private hovered;
    constructor(c: ToolContext, d: TextToolDeps);
    down(p: PointerSample): void;
    move(p: PointerSample): void;
    up(p: PointerSample, cancelled: boolean): void;
    cancel(id: number): void;
    hover(p: PointerSample | null): void;
    private textAt;
    paint(ctx: CanvasRenderingContext2D, view: ViewportReader, _colors: ThemeColors): void;
}
