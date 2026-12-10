import type { Stroke } from "../engine/index.js";
export declare function loadAllStrokes(): Promise<Stroke[]>;
export declare function putStroke(stroke: Stroke): Promise<Stroke>;
export declare function deleteStrokes(ids: number[]): Promise<void>;
export declare function clearAll(): Promise<void>;
export declare function getMeta(key: string): Promise<any>;
export declare function setMeta(key: string, value: unknown): Promise<void>;
export declare function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void;
