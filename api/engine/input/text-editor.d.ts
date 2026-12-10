import type { TextPlaceRect, TextStroke, WhiteboardSettings, WhiteboardNotice } from "../types.js";
import type { Edits } from "../document/edits.js";
import type { ViewportReader } from "../view/viewport.js";
export interface TextEditorDeps {
    editor: HTMLTextAreaElement;
    editorWrap: HTMLElement;
    settings: Readonly<WhiteboardSettings>;
    view: ViewportReader;
    edits: Edits;
    notify: (n: WhiteboardNotice) => void;
    hideBlock: (stroke: TextStroke | null) => void;
}
export declare class TextEditor {
    private d;
    private editing;
    private onKey;
    private onBlur;
    constructor(d: TextEditorDeps);
    dispose(): void;
    open(arg: TextStroke | TextPlaceRect): void;
    dismissIfEmpty(): void;
    close(): void;
    private handleKey;
    commit(): void;
}
