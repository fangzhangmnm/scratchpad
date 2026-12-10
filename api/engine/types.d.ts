export type BBox = [number, number, number, number];
export interface Point {
    x: number;
    y: number;
}
export interface ViewTransform {
    tx: number;
    ty: number;
    scale: number;
}
export type PointArray = Float32Array | number[];
export type GridMode = "none" | "dots" | "squares" | "lines";
export type ToolName = "pen" | "eraser" | "hand" | "text" | "select";
export interface ThemeColors {
    ink: string;
    bg: string;
    line: string;
}
export interface WorldBox {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}
export interface InkStroke {
    id: string;
    type?: undefined;
    color: string;
    width: number;
    points: PointArray;
    bbox: BBox;
}
export interface TextStroke {
    id: string;
    type: "text";
    x: number;
    y: number;
    source: string;
    color: string;
    width: number;
    bbox: BBox;
}
export type Stroke = InkStroke | TextStroke;
export type UndoEntry = {
    type: "add";
    page: string;
    strokes: Stroke[];
} | {
    type: "erase";
    page: string;
    strokes: Stroke[];
} | {
    type: "move";
    page: string;
    strokes: Stroke[];
    dx: number;
    dy: number;
} | {
    type: "edit";
    page: string;
    stroke: TextStroke;
    before: TextContent;
    after: TextContent;
} | {
    type: "page-add";
    page: string;
    index: number;
} | {
    type: "page-remove";
    page: string;
    index: number;
    strokes: Stroke[];
};
export interface TextContent {
    source: string;
    width: number;
}
export interface TextPlaceRect {
    sx: number;
    sy: number;
    sw: number;
    sh: number;
}
export interface KatexLike {
    renderToString(tex: string, options?: {
        displayMode?: boolean;
        throwOnError?: boolean;
    }): string;
}
export interface LoadReport {
    formatVersion: [number, number, number] | null;
    skipped: number;
}
export interface ToolState {
    tool: ToolName;
    color: string;
    width: number;
    pressureEnabled: boolean;
    singleFingerDraw: boolean;
    temporaryPan: boolean;
}
export type WhiteboardNotice = {
    kind: "gesture-undo";
} | {
    kind: "gesture-redo";
} | {
    kind: "double-tap-tool";
    tool: ToolName;
} | {
    kind: "selected";
    count: number;
} | {
    kind: "deleted";
    count: number;
} | {
    kind: "duplicated";
    count: number;
} | {
    kind: "text-added";
} | {
    kind: "text-deleted";
};
