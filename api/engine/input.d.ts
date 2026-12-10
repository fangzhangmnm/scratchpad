import type { Viewport, Stroke, TextPlaceRect, ToolState, WhiteboardNotice } from "./types.js";
import type { Board } from "./board.js";
import type { Edits } from "./edits.js";
type PointerRole = "draw" | "erase" | "pan" | "hold" | "gesture" | "ignore" | "lasso" | "sel-move" | "text-create";
interface PointerRec {
    pointerType: string;
    role: PointerRole | null;
    x: number;
    y: number;
    startX?: number;
    startY?: number;
    smX?: number;
    smY?: number;
    downTime?: number;
    lastSeen?: number;
    lastP?: number | null;
    smP?: number;
    lastEventTs?: number;
    lastAcceptedX?: number;
    lastAcceptedY?: number;
    minSampleDistSq?: number;
    lastX?: number;
    lastY?: number;
    totalDx?: number;
    totalDy?: number;
    moved?: boolean;
    _panEngaged?: boolean;
    _lastX?: number;
    _lastY?: number;
}
export interface InputDeps {
    state: ToolState;
    edits: Edits;
    root: HTMLElement;
    textDraft: HTMLElement;
    onTextPlace: (rect: TextPlaceRect) => void;
    onTextDismiss: () => void;
    onDoubleTap: () => void;
    notify: (n: WhiteboardNotice) => void;
}
export declare class InputController {
    board: Board;
    canvas: HTMLCanvasElement;
    private state;
    private edits;
    private root;
    private textDraft;
    private onTextPlace;
    private onTextDismiss;
    private onDoubleTap;
    private notify;
    pointers: Map<number, PointerRec>;
    penEverSeen: boolean;
    gestureStart: {
        dist: number;
        midX: number;
        midY: number;
        vp: Viewport;
    } | null;
    _gestureTap: {
        startTime: number;
        firstDownTime: number;
        isTap: boolean;
        maxCount: number;
        startPositions: Record<number, {
            x: number;
            y: number;
        }>;
    } | null;
    eraseSession: {
        ids: Set<number>;
        strokes: Stroke[];
    } | null;
    _lastTap: {
        time: number;
        x: number;
        y: number;
        stroke: Stroke | null;
    } | null;
    _lastPenActivity: number;
    _lassoPts: number[] | null;
    private _ox;
    private _oy;
    constructor(board: Board, deps: InputDeps);
    _bind(): void;
    private _measure;
    private _lx;
    private _ly;
    private _setPanning;
    _down(e: PointerEvent): void;
    _move(e: PointerEvent): void;
    _up(e: PointerEvent, cancelled?: boolean): void;
    _updateTextDraft(x0: number, y0: number, x1: number, y1: number, show: boolean): void;
    _gestureTouches(): PointerRec[];
    _updateGestureTapSnapshot(): void;
    _beginGesture(): void;
    _updateGesture(): void;
    _endGesture(): void;
    _purgeStalePointers(): void;
    _purgeAllTouches(): void;
    cancelAllPointers(): void;
    _beginErase(): void;
    _doErase(sx: number, sy: number): void;
    _commitErase(): void;
    _finishLasso(): void;
    _abandonLasso(): void;
    _commitMove(rec: PointerRec): void;
    deleteSelection(): void;
    duplicateSelection(): void;
    _wheel(e: WheelEvent): void;
}
export {};
