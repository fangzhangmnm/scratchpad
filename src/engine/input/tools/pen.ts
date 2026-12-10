// 笔：管正在写的那一笔——采样、平滑、压感。抬笔时整条交给 edits 落到纸上。
// 正在写的笔画不在笔画仓里，由 paint 叠在底图上。
//
// 这里的每个常数都是调过手感的，改之前先看 docs/20260524-pointer-and-pen-input.md。

import { newGuid } from "../../document/guid.js";
import type { InkStroke, ThemeColors } from "../../types.js";
import type { ViewportReader } from "../../view/viewport.js";
import { drawStroke } from "../../view/draw-stroke.js";
import type { PointerSample, Retract, Tool, ToolContext } from "./tool.js";

// 抗抖动：写笔画时的一阶指数平滑。α 越大越接近原始 (主要是写字，不能太糊)。
// α=0.65 大概是：每一新 raw sample 占 65%，历史平滑值占 35%。
// 起笔 / 短点子 (单 tap、i-dot) 几乎不受影响，长划才积累。
const STROKE_SMOOTH_ALPHA = 0.65;

// 点采样间距门限：相邻样本距离小于 (笔宽 × 因子) 屏幕 px 时跳过。
// 笔宽 2.2 → 阈值 0.55 px；笔宽 12 → 阈值 3 px。够 ribbon 渲染平滑，省内存。
const MIN_SAMPLE_DIST_FACTOR = 0.25;

// 压感 LPF (stabilizer)。Pencil 自带 ~10Hz 握笔抖动 (手腕/食指生理频率) 灌进 size
// 会让笔每秒 10 次缩胀 → 视觉结节 / mid-bulb。一阶 IIR damp 之。
// smP = -1 sentinel：第一颗 stamp 用 raw (保 tap 满压)，之后才 LPF。
const PRESSURE_SMOOTH_ALPHA = 0.4;

// 正在写的一笔
interface Live {
  stroke: InkStroke;           // points 是可 push 的 number[]
  smX: number; smY: number;    // 平滑后的画板内坐标
  lastP: number | null;        // 上一颗有效 raw 压感（抬笔 fallback）
  smP: number;                 // 压感 LPF state，-1 = 还没收到首颗
  lastEventTs: number;         // Safari iOS coalesced 边界回放过滤
  lastAcceptedX: number;       // 采样间距门限
  lastAcceptedY: number;
  minSampleDistSq: number;     // (笔宽 × 因子) 的平方
}

export class PenTool implements Tool {
  private live = new Map<number, Live>();   // pointerId → 正在写的一笔

  constructor(private c: ToolContext) {}

  down(p: PointerSample): void {
    const { settings, view } = this.c;
    const l: Live = {
      stroke: { id: newGuid(), color: settings.color, width: settings.width, points: [], bbox: [0, 0, 0, 0] },
      smX: p.x, smY: p.y,
      lastP: null,
      smP: -1,
      lastEventTs: -Infinity,
      lastAcceptedX: p.x,
      lastAcceptedY: p.y,
      minSampleDistSq: (settings.width * MIN_SAMPLE_DIST_FACTOR) ** 2,
    };
    const w = view.toWorld(p.x, p.y);
    const pressure = this.pressureFor(l, p);
    l.stroke.points = [w.x, w.y, pressure];
    l.stroke.bbox = [w.x, w.y, w.x, w.y];
    this.live.set(p.id, l);
    this.c.requestPaint();
  }

  move(p: PointerSample, coalesced: readonly PointerSample[]): void {
    const l = this.live.get(p.id);
    if (!l) return;
    // 用 coalesced events 拿到所有亚帧采样 + 轻量指数平滑 + 距离门限
    const list = coalesced.length ? coalesced : [p];
    for (const ev of list) {
      // **Safari iOS getCoalescedEvents() 跨批次回放过滤** — 详见 docs。
      if (ev.time <= l.lastEventTs) continue;
      l.lastEventTs = ev.time;
      l.smX += STROKE_SMOOTH_ALPHA * (ev.x - l.smX);
      l.smY += STROKE_SMOOTH_ALPHA * (ev.y - l.smY);
      // 距离门限：相邻样本太近就跳过 (省内存 + 减计算)。粗笔阈值大，细笔阈值小。
      const ddx = l.smX - l.lastAcceptedX;
      const ddy = l.smY - l.lastAcceptedY;
      if (ddx * ddx + ddy * ddy < l.minSampleDistSq) continue;
      l.lastAcceptedX = l.smX;
      l.lastAcceptedY = l.smY;
      const w = this.c.view.toWorld(l.smX, l.smY);
      const pressure = this.pressureFor(l, ev);
      const s = l.stroke;
      (s.points as number[]).push(w.x, w.y, pressure);
      if (w.x < s.bbox[0]) s.bbox[0] = w.x;
      if (w.y < s.bbox[1]) s.bbox[1] = w.y;
      if (w.x > s.bbox[2]) s.bbox[2] = w.x;
      if (w.y > s.bbox[3]) s.bbox[3] = w.y;
    }
    this.c.requestPaint();
  }

  up(p: PointerSample, cancelled: boolean): Retract | void {
    const l = this.live.get(p.id);
    if (!l) return;
    this.live.delete(p.id);
    this.c.requestPaint();
    if (cancelled) return;
    const s = l.stroke;
    s.points = new Float32Array(s.points);   // 转 Float32Array 节省内存
    this.c.edits.add([s]);
    return () => this.c.edits.forget(s);
  }

  cancel(id: number): void {
    if (this.live.delete(id)) this.c.requestPaint();
  }

  paint(ctx: CanvasRenderingContext2D, view: ViewportReader, colors: ThemeColors): void {
    for (const l of this.live.values()) drawStroke(ctx, l.stroke, view, colors.ink);
  }

  // 压感取值：
  //   - 压感关 → 一律 1.0 (满压感，渲染层会走 uniform 单 path 描边)
  //   - mouse → 0.5 (无传感器)
  //   - pen / touch：pressure 抬笔瞬间会突然掉 0 (传感器 race)，沿用 lastP
  //     避免笔尾突然变粗 / 变细。起手 warmup 也常是 0 但还没 lastP → 退到 0.2
  //     (不退 0.5 是怕起手鼓 bulb；WebPaint 同款经验值)。
  //   - 算完 raw 后过一道 LPF (smP，α=PRESSURE_SMOOTH_ALPHA)：damp Pencil 自带
  //     的 ~10Hz 握笔抖动 + 削传感器尖刺。sentinel smP < 0 = 首颗用 raw
  //     (这样 tap / 短点子直接是 raw 满压，不被 LPF 拖)
  private pressureFor(l: Live, p: PointerSample): number {
    if (!this.c.settings.pressureEnabled) return 1;
    let raw: number;
    if (p.kind === "mouse") {
      raw = 0.5;
    } else {
      const r = p.pressure;
      if (!r) {
        raw = l.lastP != null ? l.lastP : 0.2;
      } else {
        raw = Math.max(0.05, Math.min(1, r));
        l.lastP = raw;
      }
    }
    if (l.smP < 0) l.smP = raw;
    else l.smP += PRESSURE_SMOOTH_ALPHA * (raw - l.smP);
    return l.smP;
  }
}
