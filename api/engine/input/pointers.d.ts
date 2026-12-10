import type { ToolName, ToolState, WhiteboardNotice } from "../types.js";
import type { Viewport } from "../view/viewport.js";
import type { Tool } from "./tools/tool.js";
export interface PointersDeps {
    settings: Readonly<ToolState>;
    viewport: Viewport;
    toolFor(name: ToolName): Tool;
    undo(): void;
    redo(): void;
    onDoubleTap(): void;
    notify(n: WhiteboardNotice): void;
    setPanning(on: boolean): void;
}
export declare class Pointers {
    private canvas;
    private d;
    private pointers;
    private penEverSeen;
    private gestureStart;
    private gestureTap;
    private lastTap;
    private lastPenActivity;
    private hoverTool;
    private ox;
    private oy;
    private listeners;
    constructor(canvas: HTMLCanvasElement, deps: PointersDeps);
    dispose(): void;
    cancelAll(): void;
    clearHover(): void;
    private measure;
    private sample;
    private route;
    private down;
    private move;
    private up;
    private gestureTouches;
    private updateGestureTapSnapshot;
    private beginGesture;
    private updateGesture;
    private endGesture;
    private purgeStalePointers;
    private purgeAllTouches;
    private wheel;
}
