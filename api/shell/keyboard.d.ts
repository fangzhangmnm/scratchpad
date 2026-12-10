import type { Whiteboard, ToolName } from "../engine/index.js";
export declare function installKeyboard(wb: Whiteboard, { setTool, cycleGrid }: {
    setTool: (t: ToolName) => void;
    cycleGrid: () => void;
}): void;
