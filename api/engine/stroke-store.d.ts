import type { Stroke, WorldBox } from "./types.js";
export declare class StrokeStore {
    private strokes;
    private nextId;
    onChange: (() => void) | null;
    private _emit;
    replace(strokes: Stroke[]): void;
    add(s: Stroke): void;
    removeByIds(ids: number[]): void;
    removeByRef(ref: Stroke): void;
    translate(strokes: Stroke[], dx: number, dy: number): void;
    hitTest(wx: number, wy: number, r: number): Stroke[];
    inPolygon(poly: number[]): Stroke[];
    boundingBox(): WorldBox | null;
    findById(id: number): Stroke | undefined;
    forEach(cb: (s: Stroke) => void): void;
    get all(): readonly Stroke[];
    get size(): number;
}
