import type { Stroke, WhiteboardNotice, WorldBox } from "../types.js";
import type { StrokeReader } from "../document/stroke-store.js";
import type { Edits } from "../document/edits.js";
import type { ViewportReader } from "../view/viewport.js";
export declare const SELECTION_COLOR = "#3a86ff";
export declare class Selection {
    private requestPaint;
    private _items;
    onChange: (() => void) | null;
    private unsubscribe;
    constructor(doc: StrokeReader, requestPaint: () => void);
    dispose(): void;
    get items(): readonly Stroke[];
    set(strokes: Stroke[]): void;
    clear(): void;
    bbox(): WorldBox | null;
    paint(ctx: CanvasRenderingContext2D, view: ViewportReader): void;
}
export declare function deleteSelected(selection: Selection, edits: Edits, notify: (n: WhiteboardNotice) => void): void;
export declare function duplicateSelected(selection: Selection, edits: Edits, view: ViewportReader, notify: (n: WhiteboardNotice) => void): void;
