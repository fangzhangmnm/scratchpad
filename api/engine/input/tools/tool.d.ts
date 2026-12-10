import type { ThemeColors, WhiteboardSettings, WhiteboardNotice } from "../../types.js";
import type { ViewportReader } from "../../view/viewport.js";
import type { StrokeStore } from "../../document/stroke-store.js";
import type { Edits } from "../../document/edits.js";
import type { Selection } from "../selection.js";
export interface PointerSample {
    id: number;
    kind: "pen" | "touch" | "mouse";
    x: number;
    y: number;
    pressure: number;
    time: number;
}
export type Retract = () => void;
export interface Tool {
    down(p: PointerSample): void;
    move(p: PointerSample, coalesced: readonly PointerSample[]): void;
    up(p: PointerSample, cancelled: boolean): Retract | void;
    cancel(id: number): void;
    hover?(p: PointerSample | null): void;
    paint?(ctx: CanvasRenderingContext2D, view: ViewportReader, colors: ThemeColors): void;
}
export interface ToolContext {
    readonly settings: Readonly<WhiteboardSettings>;
    readonly view: ViewportReader;
    readonly doc: StrokeStore;
    readonly edits: Edits;
    readonly selection: Selection;
    requestPaint(): void;
    notify(n: WhiteboardNotice): void;
}
