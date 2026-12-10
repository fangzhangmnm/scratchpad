import type { Point, ViewTransform } from "../types.js";
export interface ViewportReader {
    readonly tx: number;
    readonly ty: number;
    readonly scale: number;
    toWorld(x: number, y: number): Point;
    toView(wx: number, wy: number): Point;
}
export declare class Viewport implements ViewportReader {
    tx: number;
    ty: number;
    scale: number;
    readonly minScale = 0.1;
    readonly maxScale = 8;
    onChange: (() => void) | null;
    private fresh;
    private _changed;
    toWorld(x: number, y: number): Point;
    toView(wx: number, wy: number): Point;
    snapshot(): ViewTransform;
    clampScale(s: number): number;
    set(tx: number, ty: number, scale: number): void;
    pan(dx: number, dy: number): void;
    zoomAt(x: number, y: number, factor: number): void;
    centerIfFresh(width: number, height: number): void;
}
