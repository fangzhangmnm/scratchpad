import type { UndoEntry } from "./types.js";
export declare class History {
    undoStack: UndoEntry[];
    redoStack: UndoEntry[];
    onChange: (() => void) | null;
    record(entry: UndoEntry): void;
    takeUndo(): UndoEntry | undefined;
    takeRedo(): UndoEntry | undefined;
    restoreRedo(entry: UndoEntry): void;
    restoreUndo(entry: UndoEntry): void;
    forgetAdded(stroke: UndoEntry["strokes"][number]): void;
    clear(): void;
    canUndo(): boolean;
    canRedo(): boolean;
    emit(): void;
}
