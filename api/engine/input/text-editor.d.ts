import type { TextPlaceRect, TextStroke, WhiteboardSettings, WhiteboardNotice } from "../types.js";
import type { Edits } from "../document/edits.js";
import type { ViewportReader } from "../view/viewport.js";
export interface TextEditorDeps {
    editor: HTMLTextAreaElement;
    editorWrap: HTMLElement;
    /** 白板自己那一块的尺寸（CSS px）。编辑框最大只能长到它的 80% 宽、70% 高（宿主给的容器多大，就按多大算，不按整个页面）。 */
    bounds: () => {
        width: number;
        height: number;
    };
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
