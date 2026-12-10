import type { Html2CanvasLike, ImageOptions, KatexLike, RenderedImage } from "../host-types.js";
import type { ThemeColors, ViewTransform } from "../types.js";
import type { StrokeReader } from "../document/stroke-store.js";
export interface ImageSource {
    doc: StrokeReader;
    view: ViewTransform;
    viewWidth: number;
    viewHeight: number;
    colors: ThemeColors;
    katex: KatexLike | null;
    html2canvas: Html2CanvasLike | null;
    scratch: HTMLElement;
}
export declare function renderImage(src: ImageSource, opts: ImageOptions): Promise<RenderedImage | null>;
