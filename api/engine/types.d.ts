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
export type { GridMode, ToolName, KatexLike, LoadReport, WhiteboardNotice, WhiteboardSettings } from "./host-types.js";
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
