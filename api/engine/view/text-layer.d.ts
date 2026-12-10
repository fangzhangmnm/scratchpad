import type { KatexLike, TextStroke } from "../types.js";
import type { StrokeReader } from "../document/stroke-store.js";
import type { ViewportReader } from "./viewport.js";
type ParsedPart = {
    mode: "text" | "math-display" | "math-inline";
    text: string;
};
export declare function parseSource(source: string): ParsedPart[];
export declare function renderHtml(source: string, katex: KatexLike | null): string;
export declare class TextLayer {
    private overlayInner;
    private doc;
    private viewport;
    katex: KatexLike | null;
    private elById;
    private ink;
    private hiddenId;
    private unsubscribe;
    constructor(overlayInner: HTMLElement, doc: StrokeReader, viewport: ViewportReader);
    dispose(): void;
    setKatex(katex: KatexLike | null): void;
    setInk(ink: string): void;
    updateTransform(): void;
    setHidden(stroke: TextStroke | null): void;
    private onStoreEvent;
    private renderAll;
    private place;
    private removeEl;
    private renderStroke;
}
export {};
