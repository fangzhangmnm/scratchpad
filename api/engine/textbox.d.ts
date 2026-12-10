import type { TextStroke, TextPlaceRect, ToolState, KatexLike, WhiteboardNotice } from "./types.js";
import type { Board } from "./board.js";
import type { Edits } from "./edits.js";
type ParsedPart = {
    mode: "text" | "math-display" | "math-inline";
    text: string;
};
export declare function parseSource(source: string): ParsedPart[];
export declare function renderHtml(source: string, katex: KatexLike | null): string;
export interface TextDeps {
    state: ToolState;
    edits: Edits;
    overlayInner: HTMLElement;
    editor: HTMLTextAreaElement;
    editorWrap: HTMLElement;
    notify: (n: WhiteboardNotice) => void;
}
export declare class TextManager {
    board: Board;
    katex: KatexLike | null;
    private state;
    private edits;
    overlayInner: HTMLElement;
    editor: HTMLTextAreaElement;
    editorWrap: HTMLElement;
    private notify;
    editing: {
        stroke: TextStroke | null;
        sx: number;
        sy: number;
        isNew: boolean;
    } | null;
    elById: Map<number, HTMLElement>;
    constructor(board: Board, deps: TextDeps);
    private _inkColor;
    setKatex(katex: KatexLike | null): void;
    renderAll(): void;
    syncOverlay(): void;
    _renderStroke(s: TextStroke): void;
    _bindStrokeHandlers(el: HTMLElement, s: TextStroke): void;
    refreshPositions(): void;
    removeStrokeFromOverlay(strokeId: number): void;
    refreshThemeColors(): void;
    updateOverlayTransform(): void;
    openEditor(arg: TextStroke | TextPlaceRect): void;
    dismissIfEmpty(): void;
    _closeEditor(): void;
    _onEditorKey(e: KeyboardEvent): void;
    _commit(): void;
}
export {};
