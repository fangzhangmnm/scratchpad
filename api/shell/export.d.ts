import type { Whiteboard } from "../engine/index.js";
export declare class EmptyBoardError extends Error {
    constructor();
}
export declare function exportPngCurrentView(wb: Whiteboard, fileName?: string): Promise<number>;
export declare function exportPngAll(wb: Whiteboard, fileName?: string): Promise<number>;
export declare function exportPdfAll(wb: Whiteboard, fileName?: string): Promise<number>;
export declare function copyPngCurrentView(wb: Whiteboard): Promise<number>;
export declare function isShareSupported(): boolean;
export declare function sharePngAll(wb: Whiteboard, fileName?: string): Promise<number>;
