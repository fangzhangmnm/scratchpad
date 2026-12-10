import type { Stroke, TextStroke, WorldBox } from "../types.js";
export interface StrokeReader {
    readonly all: readonly Stroke[];
    readonly size: number;
    hitTest(wx: number, wy: number, r: number): Stroke[];
    inPolygon(poly: number[]): Stroke[];
    boundingBox(): WorldBox | null;
    findById(id: number): Stroke | undefined;
    subscribe(fn: (e: StoreEvent) => void): () => void;
}
export interface StoreEvent {
    kind: "add" | "remove" | "move" | "edit" | "replace";
    strokes: readonly Stroke[];
}
export declare class StrokeStore implements StrokeReader {
    private strokes;
    private nextId;
    private listeners;
    subscribe(fn: (e: StoreEvent) => void): () => void;
    private _emit;
    replace(strokes: Stroke[]): void;
    add(s: Stroke): void;
    removeByIds(ids: number[]): void;
    translate(strokes: readonly Stroke[], dx: number, dy: number): void;
    setText(s: TextStroke, source: string, width: number): void;
    hitTest(wx: number, wy: number, r: number): Stroke[];
    inPolygon(poly: number[]): Stroke[];
    boundingBox(): WorldBox | null;
    findById(id: number): Stroke | undefined;
    get all(): readonly Stroke[];
    get size(): number;
}
