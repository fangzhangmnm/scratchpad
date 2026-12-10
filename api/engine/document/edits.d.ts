import type { StrokeStore } from "./stroke-store.js";
import type { History } from "./history.js";
import type { DocChange, Stroke, TextContent, TextStroke } from "../types.js";
export declare class Edits {
    readonly store: StrokeStore;
    readonly history: History;
    private emit;
    constructor(store: StrokeStore, history: History, emit: (c: DocChange) => void);
    add(strokes: Stroke[]): void;
    erase(strokes: Stroke[]): void;
    recordErased(strokes: Stroke[]): void;
    recordMoved(strokes: Stroke[], dx: number, dy: number): void;
    editText(stroke: TextStroke, after: TextContent): void;
    forget(stroke: Stroke): void;
    undo(): void;
    redo(): void;
    private _takeOff;
    private _putBack;
    private _shift;
    private _setText;
}
