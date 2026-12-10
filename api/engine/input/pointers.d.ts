import type { ToolName, WhiteboardSettings, WhiteboardNotice } from "../types.js";
import type { Viewport } from "../view/viewport.js";
import type { Tool } from "./tools/tool.js";
export interface PointersDeps {
    settings: Readonly<WhiteboardSettings>;
    viewport: Viewport;
    toolFor(name: ToolName): Tool;
    undo(): void;
    redo(): void;
    onDoubleTap(): void;
    notify(n: WhiteboardNotice): void;
    setPanning(on: boolean): void;
    setPenWriting(on: boolean): void;
}
/**
 * 系统手势屏蔽：防系统抢手势、防长按弹奇怪的菜单。挂在 scope 上（capture + 非 passive，抢在系统前面），
 * 只管 scope 里面。返回拆掉的函数。抄自 WebPaint (v216/v232)，按 ScratchPad 调整：
 * - 「三指轻点 = 重做」走指针事件；这里 preventDefault 只压系统 touch 默认动作，pointerdown/up 照常来，
 * 反而把三指从 iPad 系统手势（分屏 / Slide Over / 截图）手里抢回来。
 * - 文字编辑框要能选中、弹菜单 → 输入框放行。
 */
export declare function guardSystemGestures(scope: EventTarget): () => void;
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
    private penWriting;
    private penWritingTimer;
    private unguard;
    private ox;
    private oy;
    private listeners;
    constructor(canvas: HTMLCanvasElement, scope: HTMLElement, deps: PointersDeps);
    dispose(): void;
    cancelAll(): void;
    get isPenWriting(): boolean;
    private beginPenWriting;
    private penLifted;
    private endPenWriting;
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
