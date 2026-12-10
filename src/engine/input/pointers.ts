// 指针路由：只在引擎的画布上挂指针和滚轮监听，决定「这一下归谁」，然后把落下 / 移动 / 抬起原样交给那个工具。
// 它不知道任何一个工具里面的事；工具拿到的坐标已经换成画板内坐标。
//
// 行为矩阵:
//   tool = pen / eraser:
//     pen (Apple Pencil / stylus)     → 画 / 擦
//     touch (手指)                    → 单指惰性 hold（不画不平移，防手掌误触）；
//                                        「单指绘画」开关开时单指作画。**单指永不平移画布**。
//     2 个 touch 同时按下             → 平移 + pinch 缩放，打断正在进行的工具
//     mouse 左键                      → 画
//     mouse 中键 / 右键               → 平移
//     宿主置 temporaryPan (空格)      → 临时进入 hand (释放回原工具)
//   tool = hand:
//     任何 pointer 拖动               → 平移
//   tool = select / text:
//     单指 / 笔 / 鼠标左键            → 套索 / 文字工具（两指仍是平移缩放）
//
//   wheel (mac 触控板双指):
//     ctrlKey (pinch)                 → 以光标为中心缩放
//     otherwise                       → 平移 (与浏览器滚动一致)
//
// 手掌的四层：① 落笔清触点 ② 笔在写时进来的触点不算 ③ 抬笔后一小段时间里的多指轻点不算
// ④ 多指轻点的时长从最早的触点算。每个常数都是调过手感的。
//
// 系统手势屏蔽（页面缩放、三指、双击选词、起选区）只挂在白板自己的根元素上：guardSystemGestures。
// 宿主想把同样的屏蔽铺到自己整页上（ScratchPad 全屏外壳），调同一个函数、交自己的 document。
//
// 「笔正在写」= 笔尖落下到抬笔后 PALM_PEN_GUARD_MS。经 setPenWriting 报给宿主，
// 宿主拿去在这段时间不认白板外面的触摸（手掌搁在白板外面的东西上）。
//
// 键盘快捷键归宿主（宿主调 Whiteboard 的方法）。
// 坐标一律是「画板内坐标」（相对画布左上角）——引擎不假设自己铺满页面。
//
// created 2026-12-10 by Claude Fable 5.2（白板工单第 1½ 件：从 input.ts 拆出来；工具各自的事去了 tools/）
// edited by Claude Opus 5.5 2026-12-10（白板工单第 2 件：手势屏蔽收进白板自己的范围 + 「笔正在写」）

import type { ToolName, WhiteboardSettings, ViewTransform, WhiteboardNotice } from "../types.js";
import type { Viewport } from "../view/viewport.js";
import type { PointerSample, Retract, Tool } from "./tools/tool.js";

// tool = 归了哪个工具；hold = 单指惰性；gesture = 两指及以上的平移缩放 / 多指轻点；ignore = 掌触，不算数
type Role = "tool" | "hold" | "gesture" | "ignore";

interface PointerRec {
  kind: PointerSample["kind"];
  role: Role;
  tool: Tool | null;
  tapSwitch: boolean;      // 这一下算不算「屏幕双击切 笔 / 橡皮」的一下（套索、文字工具下不算）
  x: number;
  y: number;
  startX: number;
  startY: number;
  downTime: number;
  lastSeen?: number;
}

export interface PointersDeps {
  settings: Readonly<WhiteboardSettings>;
  viewport: Viewport;               // 两指平移缩放、滚轮直接改它
  toolFor(name: ToolName): Tool;
  undo(): void;                     // 双指轻点
  redo(): void;                     // 三指轻点
  onDoubleTap(): void;              // 屏幕双击（切 笔 / 橡皮 由 Whiteboard 做）
  notify(n: WhiteboardNotice): void;
  setPanning(on: boolean): void;    // 光标样式
  setPenWriting(on: boolean): void; // 「笔正在写」变了（只在真变的时候调）
}

// 屏幕双击 = 切换 笔/橡皮（手指双击；单指现在惰性 hold，双击只在见过 Pencil 的设备上才切工具）。
//   - pen 自己不触发：写等号 / i-dot / 短笔画都误判过 (上一版)。Pencil 用户走工具栏切换。
//   - 没见过 pen 的设备不触发 (penEverSeen=false)：走工具栏 / 键盘切换。
const TAP_MAX_DURATION = 220;    // ms — 单次按下持续多久还算 tap
const TAP_MAX_MOVE = 16;          // 屏幕 px — 单次 tap 期间允许的位移
const DOUBLETAP_WINDOW = 500;     // ms — 两次 tap 间隔
const DOUBLETAP_MAX_GAP = 80;     // 屏幕 px — 两次 tap 的位置容忍

// 多指 tap (Procreate 方言)：双指 = 撤销，三指 = 重做
const GESTURE_TAP_MAX_MS = 250;
const GESTURE_TAP_MAX_MOVE_SQ = 256;   // 16 px²

// ghost pointer 自愈：iOS 偶尔吞掉 pointerup，残留一个"鬼指针"会和下一个真触点
// 凑成"两指"→ 松手时误判成双指撤销。新触点落下前，清掉超过此时长没动过的旧 touch。
const GHOST_POINTER_TIMEOUT_MS = 1500;

// 掌触防误撤销：手掌搁屏 = ≥2 个 touch 触点，与真双指物理不可分。写字前后手掌一抖/闪灭
// 就凑成"双指 tap"→ 误 undo。策略：笔尖活动（落/移/抬）后这段时间内的多指 tap 一律
// 视作掌触 flicker，吞掉不撤销/重做。写字节奏里手掌抖动全落此窗口；真想撤销时笔尖离屏
// > 此时长再双指 tap 照常生效。只挡 tap，pinch/pan 缩放平移不受影响。
// 同一个数也是「笔正在写」在抬笔后多撑的时长：白板里不认多指轻点的那段时间，宿主在白板外面也不认触摸。
const PALM_PEN_GUARD_MS = 600;

// 输入框里放行（文字编辑框要能双击选词、长按弹菜单）
const EDITABLE = (t: EventTarget | null): boolean =>
  !!t && typeof (t as HTMLElement).tagName === "string" &&
  ((t as HTMLElement).tagName === "TEXTAREA" || (t as HTMLElement).tagName === "INPUT" ||
    (t as HTMLElement).isContentEditable);

/**
 * 系统手势屏蔽：防系统抢手势、防长按弹奇怪的菜单。挂在 scope 上（capture + 非 passive，抢在系统前面），
 * 只管 scope 里面。返回拆掉的函数。抄自 WebPaint (v216/v232)，按 ScratchPad 调整：
 * - 「三指轻点 = 重做」走指针事件；这里 preventDefault 只压系统 touch 默认动作，pointerdown/up 照常来，
 * 反而把三指从 iPad 系统手势（分屏 / Slide Over / 截图）手里抢回来。
 * - 文字编辑框要能选中、弹菜单 → 输入框放行。
 */
export function guardSystemGestures(scope: EventTarget): () => void {
  const opts: AddEventListenerOptions = { passive: false, capture: true };
  const added: Array<[string, EventListener]> = [];
  const on = (type: string, fn: EventListener) => { scope.addEventListener(type, fn, opts); added.push([type, fn]); };
  // iOS Safari 私有的双指缩放事件——不拦会把整页放大错位
  for (const t of ["gesturestart", "gesturechange", "gestureend"]) on(t, (e) => e.preventDefault());
  // 三指及以上 touchstart：挡掉 iPad 系统三指手势
  on("touchstart", (e) => {
    const touches = (e as TouchEvent).touches;
    if (touches && touches.length >= 3) e.preventDefault();
  });
  // 系统双击：选词 / 拖窗。白板的双击切工具走指针事件，不靠这个。
  on("dblclick", (e) => { if (!EDITABLE(e.target)) e.preventDefault(); });
  // 长按不起选区 → 不弹 拷贝 / 查询 / 分享 菜单
  on("selectstart", (e) => { if (!EDITABLE(e.target)) e.preventDefault(); });
  return () => { for (const [t, fn] of added) scope.removeEventListener(t, fn, opts); };
}

export class Pointers {
  private d: PointersDeps;
  private pointers = new Map<number, PointerRec>();
  private penEverSeen = false;     // 见过 pen 的设备才启用"手指双击切笔/橡皮"
  private gestureStart: { dist: number; midX: number; midY: number; vp: ViewTransform } | null = null;
  // 多指 tap 判定
  private gestureTap: {
    firstDownTime: number; isTap: boolean; maxCount: number;
    startPositions: Record<number, { x: number; y: number }>;
  } | null = null;
  // 上一下屏幕轻点；retract = 把那一下点出来的东西收回去（单指绘画开着时点出来的那个点）
  private lastTap: { time: number; x: number; y: number; retract: Retract | null } | null = null;
  private lastPenActivity = -Infinity;   // 最近一次笔尖落/移/抬的时刻 (ms)。掌触 tap 门用
  private hoverTool: Tool | null = null;
  private penWriting = false;
  private penWritingTimer: ReturnType<typeof setTimeout> | null = null;
  private unguard: () => void;
  // 画布左上角在页面里的位置。落笔 / 滚轮 / 悬停时量一次，这一笔之内沿用。
  private ox = 0;
  private oy = 0;
  private listeners: Array<[string, EventListener, AddEventListenerOptions | undefined]> = [];

  // canvas = 指针、滚轮挂在它上面；scope = 白板的根元素，系统手势屏蔽管它里面（画布 + 文字浮层 + 编辑框）
  constructor(private canvas: HTMLCanvasElement, scope: HTMLElement, deps: PointersDeps) {
    this.d = deps;
    this.unguard = guardSystemGestures(scope);
    const on = <E extends Event>(type: string, fn: (e: E) => void, opts?: AddEventListenerOptions) => {
      canvas.addEventListener(type, fn as EventListener, opts);
      this.listeners.push([type, fn as EventListener, opts]);
    };
    on<PointerEvent>("pointerdown", (e) => this.down(e));
    on<PointerEvent>("pointermove", (e) => this.move(e));
    on<PointerEvent>("pointerup", (e) => this.up(e, false));
    on<PointerEvent>("pointercancel", (e) => this.up(e, true));
    on<PointerEvent>("pointerleave", (e) => this.up(e, true));
    on<Event>("contextmenu", (e) => e.preventDefault());

    // iOS 长按弹框/放大镜杀手：单指 touchstart 必须 preventDefault (非 passive)。
    // contextmenu 在 iOS 上几乎从不 fire，单纯 user-select:none 也压不住 callout；
    // 唯一可靠的是拦住 touchstart 默认动作。画板已 touch-action:none 故不影响绘制
    // (指针事件独立于 touch 默认动作，单指照样画)。多指 (>=2) 不拦，留给系统/手势路由。
    on<TouchEvent>("touchstart", (e) => {
      if (e.touches.length === 1) e.preventDefault();
    }, { passive: false });

    on<WheelEvent>("wheel", (e) => this.wheel(e), { passive: false });
  }

  dispose(): void {
    this.cancelAll();
    this.unguard();
    for (const [type, fn, opts] of this.listeners) this.canvas.removeEventListener(type, fn, opts);
    this.listeners = [];
  }

  // 失焦 / 切后台 / 系统打断 / 宿主换了一份文档时：打断所有在途指针，回到干净基线。
  // 防止"切走再切回"时残留的半截手势被当成真输入。
  cancelAll(): void {
    for (const [pid, p] of this.pointers) p.tool?.cancel(pid);
    this.pointers.clear();
    this.endGesture();
    this.gestureTap = null;
    this.clearHover();
    this.endPenWriting();
  }

  // ---- 笔正在写 ----
  get isPenWriting(): boolean { return this.penWriting; }
  private beginPenWriting(): void {
    if (this.penWritingTimer != null) { clearTimeout(this.penWritingTimer); this.penWritingTimer = null; }
    if (!this.penWriting) { this.penWriting = true; this.d.setPenWriting(true); }
  }
  // 抬笔：还有别的笔尖按着就不算；否则 PALM_PEN_GUARD_MS 之后才算停
  private penLifted(): void {
    for (const p of this.pointers.values()) if (p.kind === "pen") return;
    if (this.penWritingTimer != null) clearTimeout(this.penWritingTimer);
    this.penWritingTimer = setTimeout(() => this.endPenWriting(), PALM_PEN_GUARD_MS);
  }
  private endPenWriting(): void {
    if (this.penWritingTimer != null) { clearTimeout(this.penWritingTimer); this.penWritingTimer = null; }
    if (this.penWriting) { this.penWriting = false; this.d.setPenWriting(false); }
  }

  // 工具换了：上一个工具的悬停状态收掉。
  clearHover(): void {
    if (this.hoverTool) { this.hoverTool.hover?.(null); this.hoverTool = null; }
  }

  // ---- 坐标 ----
  private measure(): void {
    const r = this.canvas.getBoundingClientRect();
    this.ox = r.left;
    this.oy = r.top;
  }
  private sample(e: PointerEvent): PointerSample {
    return {
      id: e.pointerId,
      kind: e.pointerType === "pen" ? "pen" : e.pointerType === "touch" ? "touch" : "mouse",
      x: e.clientX - this.ox,
      y: e.clientY - this.oy,
      pressure: typeof e.pressure === "number" ? e.pressure : 0,
      time: e.timeStamp,
    };
  }

  // ---- 这一下归谁 ----
  // 返回 null = 单指惰性 hold。
  private route(e: PointerEvent, kind: PointerSample["kind"]): Tool | null {
    const { settings, toolFor } = this.d;
    const name = settings.tool;
    const byTool = () => toolFor(name === "eraser" ? "eraser" : "pen");
    // 套索工具：单指/笔/鼠标左键归套索。鼠标中/右键不进套索 → 往下走平移 (跟其它工具一致)。
    if (name === "select" && !(kind === "mouse" && e.button !== 0)) return toolFor("select");
    if (name === "text") return toolFor("text");
    if (name === "hand" || settings.temporaryPan) return toolFor("hand");
    if (kind === "mouse") return e.button === 0 ? byTool() : toolFor("hand");   // 中键 / 右键
    if (kind === "pen") {
      // 二级按钮 (Apple Pencil 双击 / Wacom 侧键) → 橡皮
      if (e.button === 2 || e.buttons & 2) return toolFor("eraser");
      return byTool();
    }
    // 「单指绘画」纯开关：开 = 手指作画；关 = 单指惰性 hold（不画、**也不平移画布**）。
    // 防手掌误触：搁在屏上的手掌 = 一个单指 touch，与真手指物理上无法区分。只要单指能 pan，
    //   手掌就能在画画时把画布带跑。故单指永不 pan——平移一律两指（第二指到来即升级 gesture）。
    //   hand 工具 / 空格仍可单指 pan（上面已分流，那是显式平移意图）。
    // hold 仍参与双指/三指手势 + 屏幕双击切笔。
    return settings.singleFingerDraw ? byTool() : null;
  }

  private down(e: PointerEvent): void {
    this.measure();
    this.purgeStalePointers();
    const s = this.sample(e);
    const now = performance.now();
    if (s.kind === "pen") {
      this.penEverSeen = true;
      // 笔尖落下 = 权威信号：之前所有 touch 都是掌触，立即清（即使没收到 up）。抄 WebPaint
      // input.ts:_purgeAllTouches。比 stale purge 激进：不管多久，pen down 就清掉挂着的掌触点，
      // 免得它们抬起时凑成假双指 tap 误撤销。
      this.purgeAllTouches();
      this.lastPenActivity = now;
      // pen 落下立即作废任何挂起的 touch tap：
      // 防止 "手指 tap → pen 短笔 → 手指 tap" 三段误判成 finger 双击
      this.lastTap = null;
      this.beginPenWriting();
    }
    this.canvas.setPointerCapture?.(e.pointerId);
    e.preventDefault();

    const base = { kind: s.kind, x: s.x, y: s.y, startX: s.x, startY: s.y, downTime: now };

    // 笔正在写（画 / 擦）→ 进来的 touch 当掌触忽略 (但仍登记，便于 up 时清理)
    const writing = [this.d.toolFor("pen"), this.d.toolFor("eraser")];
    const penWriting = [...this.pointers.values()].some(
      (p) => p.kind === "pen" && p.role === "tool" && writing.includes(p.tool!),
    );
    if (s.kind === "touch" && penWriting) {
      this.pointers.set(s.id, { ...base, role: "ignore", tool: null, tapSwitch: false });
      return;
    }

    // 第二个 touch 进来 → 进 gesture (pinch / pan)
    if (s.kind === "touch" && this.gestureTouches().length >= 1) {
      for (const [pid, p] of this.pointers) {
        // 正在进行的工具一律打断（正在写的一笔丢掉、擦掉的记下来、套索丢掉、拖到一半的记下来）
        if (p.role === "tool") p.tool!.cancel(pid);
        // 在场的非掌触 touch 全升级成 gesture —— 包括先落的 hold/pan 指针。
        // 否则它们不算 gesture：tap 判定只看 gesture 指针，抬指顺序不对 (gesture 指
        // 先抬→remaining≠0) 双指 tap 就丢掉。这是"双指很难按出来"的根因。
        if (p.kind === "touch" && p.role !== "ignore") { p.role = "gesture"; p.tool = null; }
      }
      this.pointers.set(s.id, { ...base, role: "gesture", tool: null, tapSwitch: false });
      this.beginGesture();
      this.updateGestureTapSnapshot();
      return;
    }

    const tool = this.route(e, s.kind);
    const name = this.d.settings.tool;
    this.pointers.set(s.id, {
      ...base, role: tool ? "tool" : "hold", tool,
      tapSwitch: name !== "select" && name !== "text",
    });
    tool?.down(s);
  }

  private move(e: PointerEvent): void {
    const rec = this.pointers.get(e.pointerId);
    if (!rec) {
      // 没按下的鼠标 / 悬停的笔：交给当前工具（文字工具用它画悬停的框）
      if (e.pointerType !== "touch" && !this.pointers.size) {
        this.measure();
        const tool = this.d.toolFor(this.d.settings.tool);
        if (tool !== this.hoverTool) { this.clearHover(); this.hoverTool = tool; }
        tool.hover?.(this.sample(e));
      }
      return;
    }
    const s = this.sample(e);
    rec.x = s.x;
    rec.y = s.y;
    rec.lastSeen = performance.now();   // ghost 自愈用：心跳，证明这指针还活着
    if (rec.kind === "pen") this.lastPenActivity = rec.lastSeen;  // 掌触 tap 门
    e.preventDefault();

    if (this.gestureStart) {
      this.updateGesture();
      // 多指 tap 判定 — 任一手指移动超阈值就废掉
      if (this.gestureTap && this.gestureTap.isTap) {
        for (const [pid, p] of this.pointers) {
          if (p.role !== "gesture") continue;
          const start = this.gestureTap.startPositions[pid];
          if (!start) continue;
          const dx = p.x - start.x;
          const dy = p.y - start.y;
          if (dx * dx + dy * dy > GESTURE_TAP_MAX_MOVE_SQ) {
            this.gestureTap.isTap = false;
            break;
          }
        }
      }
      return;
    }

    if (rec.role !== "tool") return;   // hold：单指惰性，只等第二指到来升级成 gesture，或松手判双击切笔
    const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    rec.tool!.move(s, events.map((ev) => this.sample(ev)));
  }

  private up(e: PointerEvent, cancelled: boolean): void {
    const rec = this.pointers.get(e.pointerId);
    if (!rec) {
      if (e.type === "pointerleave") this.clearHover();
      return;
    }
    this.pointers.delete(e.pointerId);
    const s = this.sample(e);
    rec.x = s.x;
    rec.y = s.y;
    const now = performance.now();
    if (rec.kind === "pen") { this.lastPenActivity = now; this.penLifted(); }  // 掌触 tap 门 / 笔正在写：从抬笔起算

    if (rec.role === "gesture") {
      const remaining = this.gestureTouches().length;
      if (remaining < 2) {
        this.endGesture();
        // 所有 gesture touch 都松手 → 判定多指 tap
        if (remaining === 0 && this.gestureTap) {
          const tap = this.gestureTap;
          this.gestureTap = null;
          // 从最早触点落下算 tap 时长（不是从第二指到来算）：掌根久搁 = 慢 tap = 超限剔除。
          const elapsed = now - tap.firstDownTime;
          // 笔尖时近性门：写字节奏里手掌抖出的"快闪双指"（时长没超但落在写字缝里）也吞掉。
          const palmGuard = (now - this.lastPenActivity) < PALM_PEN_GUARD_MS;
          if (tap.isTap && elapsed < GESTURE_TAP_MAX_MS && !palmGuard) {
            if (tap.maxCount === 2) {
              this.d.undo();
              this.d.notify({ kind: "gesture-undo" });
            } else if (tap.maxCount >= 3) {
              this.d.redo();
              this.d.notify({ kind: "gesture-redo" });
            }
          }
        }
      } else {
        this.beginGesture();   // 重设基准
      }
      return;
    }
    if (rec.role === "ignore") return;

    // 屏幕双击 → 切换工具。**只**在见过 pen 的设备上的手指生效（单指此时是惰性 hold）。
    // pen 自己不参与，没见过 pen 的纯触屏设备也不参与。
    let isTap = false;
    if (!cancelled && rec.kind === "touch" && this.penEverSeen && rec.tapSwitch) {
      const dur = now - rec.downTime;
      const dist = Math.hypot(rec.x - rec.startX, rec.y - rec.startY);
      isTap = dur < TAP_MAX_DURATION && dist < TAP_MAX_MOVE;
      if (isTap) {
        const lt = this.lastTap;
        const isDouble = lt && (now - lt.time) < DOUBLETAP_WINDOW &&
          Math.hypot(rec.startX - lt.x, rec.startY - lt.y) < DOUBLETAP_MAX_GAP;
        if (isDouble) {
          rec.tool?.cancel(e.pointerId);   // 这第二下不算数
          lt.retract?.();                  // 第一下点出来的东西收回去
          this.lastTap = null;
          this.d.onDoubleTap();
          return;
        }
        this.lastTap = { time: now, x: rec.startX, y: rec.startY, retract: null };
      } else {
        this.lastTap = null;
      }
    }

    const retract = rec.tool?.up(s, cancelled);
    if (isTap && this.lastTap && retract) this.lastTap.retract = retract;
  }

  // ---- gesture (2 finger pan + pinch + multi-finger tap) ----
  private gestureTouches(): PointerRec[] {
    return [...this.pointers.values()].filter((p) => p.kind === "touch" && p.role !== "ignore");
  }
  // 进 / 升级 gesture 时刷一遍 tap 快照
  private updateGestureTapSnapshot(): void {
    const touches = this.gestureTouches();
    if (!this.gestureTap) {
      this.gestureTap = {
        firstDownTime: Infinity,   // 参与本次手势的最早触点落下时刻，tap 时长从这里算
        isTap: true,
        maxCount: 0,
        startPositions: {},
      };
    }
    for (const [pid, p] of this.pointers) {
      if (p.role === "gesture" && !(pid in this.gestureTap.startPositions)) {
        this.gestureTap.startPositions[pid] = { x: p.x, y: p.y };
        // 掌根久搁再抬：它的 downTime 很早 → firstDownTime 很早 → 抬手时 elapsed 超限，不算 tap。
        // （从第二指到来算的旧口径抓不到这种"慢 tap"：掌 blob 早就压着，第二个 blob 才刚冒。）
        if (p.downTime < this.gestureTap.firstDownTime) this.gestureTap.firstDownTime = p.downTime;
      }
    }
    if (touches.length > this.gestureTap.maxCount) this.gestureTap.maxCount = touches.length;
  }
  private beginGesture(): void {
    const touches = this.gestureTouches();
    if (touches.length < 2) return;
    const [a, b] = touches;
    this.gestureStart = {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
      vp: this.d.viewport.snapshot(),
    };
    this.d.setPanning(true);
  }
  private updateGesture(): void {
    const touches = this.gestureTouches();
    if (touches.length < 2 || !this.gestureStart) return;
    const [a, b] = touches;
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const g = this.gestureStart;
    const k = dist / g.dist;
    // 新 viewport: 先 pan (mid 漂移), 再围绕 mid 缩放
    const newScale = this.d.viewport.clampScale(g.vp.scale * k);
    const actualK = newScale / g.vp.scale;
    const newTx = midX - (g.midX - g.vp.tx) * actualK;
    const newTy = midY - (g.midY - g.vp.ty) * actualK;
    this.d.viewport.set(newTx, newTy, newScale);
  }
  private endGesture(): void {
    if (!this.gestureStart) return;
    this.gestureStart = null;
    this.d.setPanning(false);
  }

  // ---- ghost pointer 自愈 ----
  // 清掉久未更新的"鬼"触点 (iOS 吞了它的 pointerup)。在每次 down 开头跑一遍，
  // 避免鬼指针和真触点凑成假双指 → 误触发撤销/缩放。
  private purgeStalePointers(): void {
    const now = performance.now();
    let removed = false;
    for (const [pid, p] of this.pointers) {
      if (p.kind !== "touch") continue;
      const seen = p.lastSeen ?? p.downTime;
      if (now - seen > GHOST_POINTER_TIMEOUT_MS) {
        p.tool?.cancel(pid);
        this.pointers.delete(pid);
        removed = true;
      }
    }
    // 清完若已不够两指，收掉 gesture / tap 残留状态
    if (removed && this.gestureStart && this.gestureTouches().length < 2) {
      this.endGesture();
      this.gestureTap = null;
    }
  }

  // 笔尖落下时把所有 touch 当掌触清掉（含没收到 up 的 ghost）。清得比 stale purge 狠：
  // 不看时间，pen down 即清。清完收掉任何 gesture / tap 残留，免得掌触抬起时假双指误撤销。
  private purgeAllTouches(): void {
    for (const [pid, p] of this.pointers) {
      if (p.kind !== "touch") continue;
      p.tool?.cancel(pid);
      this.pointers.delete(pid);
    }
    if (this.gestureStart && this.gestureTouches().length < 2) this.endGesture();
    this.gestureTap = null;
  }

  // ---- wheel ----
  // wheel 的 deltaY 跨设备语义不统一：
  //   trackpad pinch (macOS / 触控板)   → ctrlKey=true, deltaMode=0, |deltaY| 通常 1-20，每秒几十个 event
  //   mouse wheel + ctrl              → ctrlKey=true, deltaMode 视浏览器 (Edge/Chrome=0 但 |dy|=100；FF=1)，每秒 1-3 个 tick
  // 用 deltaMode + |deltaY| 量级判定，不同分支用不同 k。
  // 阈值 80 是经验值 (鼠标 tick 至少 100，触控板单个 event 通常 < 20)。
  private wheel(e: WheelEvent): void {
    e.preventDefault();
    this.measure();
    if (e.ctrlKey || e.metaKey) {
      const smooth = e.deltaMode === 0 && Math.abs(e.deltaY) < 80;
      const k = smooth ? 0.003 : 0.001;
      const factor = Math.exp(-e.deltaY * k);
      this.d.viewport.zoomAt(e.clientX - this.ox, e.clientY - this.oy, factor);
    } else {
      let dx = -e.deltaX, dy = -e.deltaY;
      if (e.shiftKey && dx === 0) { dx = dy; dy = 0; }
      this.d.viewport.pan(dx, dy);
    }
  }
}
