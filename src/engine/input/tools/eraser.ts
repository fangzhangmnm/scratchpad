// 橡皮：拖过的笔画（和文字块）整条拿掉。边擦边从笔画仓拿，抬手时一次记 undo。

import type { Stroke } from "../../types.js";
import type { PointerSample, Tool, ToolContext } from "./tool.js";

const ERASER_RADIUS_SCREEN = 14; // 屏幕 px

interface Session { ids: Set<number>; strokes: Stroke[] }

export class EraserTool implements Tool {
  private sessions = new Map<number, Session>();   // pointerId → 这一下擦掉的

  constructor(private c: ToolContext) {}

  down(p: PointerSample): void {
    this.sessions.set(p.id, { ids: new Set(), strokes: [] });
    this.eraseAt(p);
  }

  move(p: PointerSample): void { this.eraseAt(p); }

  up(p: PointerSample): void { this.commit(p.id); }

  // 擦掉的已经从纸上拿走了：打断时照样记下来。
  cancel(id: number): void { this.commit(id); }

  private eraseAt(p: PointerSample): void {
    const sess = this.sessions.get(p.id);
    if (!sess) return;
    const w = this.c.view.toWorld(p.x, p.y);
    const r = ERASER_RADIUS_SCREEN / this.c.view.scale;
    const hits = this.c.doc.hitTest(w.x, w.y, r);
    if (!hits.length) return;
    const newIds: number[] = [];
    for (const s of hits) {
      if (s.id == null) continue;
      if (sess.ids.has(s.id)) continue;
      sess.ids.add(s.id);
      sess.strokes.push(s);
      newIds.push(s.id);
    }
    if (newIds.length) this.c.doc.removeByIds(newIds);
  }

  private commit(id: number): void {
    const sess = this.sessions.get(id);
    if (!sess) return;
    this.sessions.delete(id);
    this.c.edits.recordErased(sess.strokes);
  }
}
