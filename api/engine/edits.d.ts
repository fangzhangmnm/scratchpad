import type { Board } from "./board.js";
import type { History } from "./history.js";
import type { DocChange, Stroke } from "./types.js";
export declare class Edits {
    private board;
    readonly history: History;
    private emit;
    constructor(board: Board, history: History, emit: (c: DocChange) => void);
    add(strokes: Stroke[]): void;
    recordAdded(strokes: Stroke[]): void;
    erase(strokes: Stroke[]): void;
    recordErased(strokes: Stroke[]): void;
    recordMoved(strokes: Stroke[], dx: number, dy: number): void;
    touched(strokes: Stroke[]): void;
    forget(stroke: Stroke): void;
    undo(): void;
    redo(): void;
    private _takeOff;
    private _putBack;
    private _shift;
}
