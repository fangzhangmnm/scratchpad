import type { LoadReport, Stroke } from "../types.js";
/** 这个引擎写出去的字节格式版本 [major, minor, patch]。读的时候只看一件事：文件的 major 比这里新 → 拒读。 */
export declare const FORMAT_VERSION: readonly [number, number, number];
/** 读不了的三种：不是白板的字节、是比这个引擎新一个 major 的版本写的、坏了。 */
export type FormatErrorReason = "not-a-whiteboard" | "newer-major" | "corrupt";
/** load() 读不了时抛的。reason 说是哪一种；这时眼前的那一副没有动。 */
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
