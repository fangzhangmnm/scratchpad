import type { LoadReport, Stroke } from "../types.js";
export declare const FORMAT_VERSION: readonly [number, number, number];
export type FormatErrorReason = "not-a-whiteboard" | "newer-major" | "corrupt";
export declare class WhiteboardFormatError extends Error {
    readonly reason: FormatErrorReason;
    constructor(reason: FormatErrorReason, detail: string);
}
export interface PageData {
    id: string;
    strokes: Stroke[];
}
type PageView = {
    readonly id: string;
    readonly strokes: readonly Stroke[];
};
export declare function encodeDeck(pages: readonly PageView[]): Uint8Array;
export declare function decodeDeck(bytes: Uint8Array): {
    pages: PageData[];
    report: LoadReport;
};
export {};
