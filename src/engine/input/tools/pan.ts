// 平移：hand 工具、宿主的「临时平移」（空格）、鼠标中键 / 右键都归它。
// 两指的平移缩放不在这里，那是指针路由的事（要先判这一下是不是手势）。

import type { Viewport } from "../../view/viewport.js";
import type { PointerSample, Tool } from "./tool.js";

// 触屏单指 pan 死区：手指移动超过此距离才真正开始平移。让"双指 tap 撤销"里先落的
// 那根手指在第二指到来前不把画面挪走 → 双指 tap 零位移、和 panning 不再打架。
const PAN_TOUCH_DEADZONE_SQ = 36;   // 6 px²

interface Drag { startX: number; startY: number; lastX: number; lastY: number; engaged: boolean }

export class PanTool implements Tool {
  private drags = new Map<number, Drag>();

  // viewport = 能改的那一面；setPanning = 光标样式（抓着的手）。
  constructor(private viewport: Viewport, private setPanning: (on: boolean) => void) {}

  down(p: PointerSample): void {
    this.drags.set(p.id, { startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, engaged: p.kind !== "touch" });
    this.setPanning(true);
  }

  move(p: PointerSample): void {
    const d = this.drags.get(p.id);
    if (!d) return;
    // 触屏 pan 死区：第二指到来前，先落的手指动得够小就先不平移 (防双指 tap 抖动)。
    // 注意死区只挡触屏；鼠标/笔即时平移。死区内仍更新基准，避免 engage 时跳跃。
    if (!d.engaged) {
      const ddx = p.x - d.startX;
      const ddy = p.y - d.startY;
      if (ddx * ddx + ddy * ddy < PAN_TOUCH_DEADZONE_SQ) {
        d.lastX = p.x;
        d.lastY = p.y;
        return;
      }
      d.engaged = true;
    }
    const dx = p.x - d.lastX, dy = p.y - d.lastY;
    d.lastX = p.x;
    d.lastY = p.y;
    if (dx || dy) this.viewport.pan(dx, dy);
  }

  up(p: PointerSample): void { this.end(p.id); }
  cancel(id: number): void { this.end(id); }

  private end(id: number): void {
    if (!this.drags.delete(id)) return;
    if (!this.drags.size) this.setPanning(false);
  }
}
