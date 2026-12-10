import type { StrokeStore } from "./stroke-store.js";
import type { History } from "./history.js";
import type { Stroke, TextContent, TextStroke } from "../types.js";
export declare class Edits {
    readonly store: StrokeStore;
    readonly history: History;
    private changed;
    private goToPage;
    constructor(store: StrokeStore, history: History, changed: () => void, goToPage: (id: string) => void);
    private get page();
    add(strokes: Stroke[]): void;
    erase(strokes: Stroke[]): void;
    recordErased(strokes: Stroke[]): void;
    recordMoved(strokes: Stroke[], dx: number, dy: number): void;
    editText(stroke: TextStroke, after: TextContent): void;
    forget(stroke: Stroke): void;
    addPage(): string;
    removePage(id: string): boolean;
    undo(): void;
    redo(): void;
    private _apply;
    private _takePage;
}
