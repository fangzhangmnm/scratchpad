import type { Stroke, TextStroke, WorldBox } from "../types.js";
export interface StrokeReader {
    readonly all: readonly Stroke[];
    readonly size: number;
    hitTest(wx: number, wy: number, r: number): Stroke[];
    inPolygon(poly: number[]): Stroke[];
    boundingBox(): WorldBox | null;
    findById(id: string): Stroke | undefined;
    readonly pageIds: readonly string[];
    readonly currentPageId: string;
    subscribe(fn: (e: StoreEvent) => void): () => void;
}
export interface StoreEvent {
    kind: "add" | "remove" | "move" | "edit" | "replace" | "pages";
    strokes: readonly Stroke[];
}
export declare class StrokeStore implements StrokeReader {
    private pages;
    private cur;
    private listeners;
    constructor(firstPageId: string);
    subscribe(fn: (e: StoreEvent) => void): () => void;
    private _emit;
    get pageIds(): readonly string[];
    get currentPageId(): string;
    get deck(): ReadonlyArray<{
        readonly id: string;
        readonly strokes: readonly Stroke[];
    }>;
    replaceAll(pages: Array<{
        id: string;
        strokes: Stroke[];
    }>): void;
    openPage(id: string): void;
    insertPage(index: number, id: string, strokes?: Stroke[]): void;
    takePage(id: string): {
        index: number;
        strokes: Stroke[];
    };
    add(s: Stroke): void;
    removeByIds(ids: string[]): void;
    translate(strokes: readonly Stroke[], dx: number, dy: number): void;
    setText(s: TextStroke, source: string, width: number): void;
    hitTest(wx: number, wy: number, r: number): Stroke[];
    inPolygon(poly: number[]): Stroke[];
    boundingBox(): WorldBox | null;
    findById(id: string): Stroke | undefined;
    get all(): readonly Stroke[];
    get size(): number;
}
