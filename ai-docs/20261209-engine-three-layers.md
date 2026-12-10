# 引擎内部分三层：输入、视图、文档（白板工单第 1½ 件）

> created 2026-12-09 by Claude Fable 5.2 · as-of 2026-12-09（ScratchPad v33 + 引擎和外壳分开之后，提交 e39aec2）
> user 12-09：「你按照深模块窄接口单一职责无知设计一下，插一个工单，我让fable去做，然后有些可以后面工单收的也可以放后面」。
> **2026-12-10 施工完了**（Claude Fable 5.2；user 12-10：「开worktree做，做好合」）。as-of 2026-12-10：第三节改成了落地的形状，第四节末尾加了做的时候多出来的几处差别，第六节是测了什么。第一、二节是当时的设计原文，没改。
> 大局图并成了一张 `20261209-big-picture.svg`（同目录，`20261209-big-picture.gen.py` 生成；旧的「现状」「目标」两张在 git 历史里）。接口头文件 = 仓里的 `api/`（`scripts/gen-api.sh` 生成）。

## 一、现状哪里挤

引擎 2460 行、9 个文件。对外的门（`Whiteboard`）和几个小文件（笔画仓、undo 栈、改文档的门）没问题。挤的是三处：

1. `input.ts`（851 行）：落笔、移动、抬笔三个函数各 150 / 111 / 115 行。指针归谁、手掌四层、多指手势、五种工具各自的逻辑都在这三个函数里按角色分支，一共 35 处。再加一种工具，就是往这三个函数里再加分支。
2. `board.ts`（579 行）：一个类管四件事——视图（平移缩放的数）、渲染（画布、网格、画笔画）、正在画的笔画、选区和套索。输入层用到它 27 个不同的成员，这两者之间的接口是宽的。
3. `textbox.ts`（389 行）：管三件事——文字块怎么显示、编辑框、文字块上的拖动和点击。第三件是输入层之外的第二套指针处理：手掌四层管不到它，它也不进 undo。

另外一处和结构有关：每一帧都把屏幕里看得见的笔画全部重画，写字的每一下移动都触发一帧。缩小到整页几千笔都在屏幕里时，每一帧的活随笔画数涨（user 12-09 问「长时间推公式会卡吗」；这是读代码得出的，没有量过速度）。

## 二、目标结构

引擎里分三层，放三个目录。**只许上面的知道下面的**，守卫测试按目录查 import 的方向。

```
src/engine/
  whiteboard.ts  index.ts     对宿主的门（这一件不改它的公开成员）
  types.ts                    三层共用的类型
  input/                      把指针变成对文档的修改。知道：视图（只读）、文档（只经 edits 改）
    pointers.ts               指针路由
    selection.ts              选区的状态
    text-editor.ts            文字编辑框
    tools/
      pen.ts  eraser.ts  pan.ts  lasso.ts  text.ts
  view/                       把文档画出来。知道：文档（只读）。不知道指针、工具、选区
    viewport.ts               平移 / 缩放的数和坐标换算
    renderer.ts               画布、尺寸、网格、底图
    draw-stroke.ts            画一笔
    text-layer.ts             文字块的浮层
  document/                   纸上的东西。谁也不知道
    stroke-store.ts  edits.ts  history.ts
```

每个文件一件事：

- **`input/pointers.ts`**：只在引擎的画布上挂指针和滚轮监听。决定「这一下归谁」——笔落下时清掉手掌、笔在写时进来的触点不算、第二根手指到了转成两指平移缩放、双指 / 三指轻点是撤销 / 重做、单指在「单指绘画」关着时不干事、鼠标中键和「临时平移」归平移工具、笔的侧键归橡皮。归了某个工具之后，把落笔 / 移动 / 抬笔原样交给它。**它不知道任何一个工具里面的事。** 坐标在这里换成画板内坐标，工具拿到的已经是换好的。白板工单第 2 件的「笔正在写」和手势屏蔽落在这个文件。
- **`input/tools/*.ts`**：五个工具，同一个小接口（第三节的 `Tool`）。各自管自己正在进行的东西：笔管正在画的那一笔（采样、平滑、压感），套索管正在圈的多边形和拖动，文字管正在拖的框。要画在屏幕上的，经 `paint` 交给渲染层。加一种工具 = 加一个文件、在 `Whiteboard` 里登记一行。
- **`input/tools/text.ts`**：拖框新建；落在已有的文字块上 = 没动就打开编辑框、动了就是拖动。文字块的 DOM 元素不再自己接指针（现在是文字工具下打开 `pointer-events`、每个元素自己绑四个监听）。这样文字块的拖动和别的输入走同一条路，手掌四层管得到它。鼠标悬停时的虚线框改由文字工具经 `paint` 画。
- **`input/selection.ts`**：选中了哪些、并集的框、变了的通知。笔画被拿掉时自己把它从选区里剔掉（听笔画仓的变化）。选区的框由它经 `paint` 画。
- **`input/text-editor.ts`**：那个 textarea：打开在哪、回车提交、Esc 取消、失焦提交；提交时经 `edits` 改文档。
- **`view/viewport.ts`**：`tx / ty / scale`、画板内坐标和世界坐标互换、平移、绕一点缩放、上下限、变了的通知。纯计算，不知道画布。
- **`view/renderer.ts`**：画布、设备像素比、尺寸变化、网格、主题色、画笔画。**画好的笔画留一张底图**：文档或视图变了才重画底图；别的帧（写字时的每一下移动）只把底图贴上来，再叠各家的 `paint`。写字时每一帧的活就不再随纸上的笔画数涨。平移和缩放时底图每帧重画，这和现在一样。它不知道选区、套索、正在画的笔画是什么，只知道有一串 `paint` 要叠。
- **`view/draw-stroke.ts`**：画一笔的纯函数（等宽描边 / 压感丝带）。外壳的导出也用它。
- **`view/text-layer.ts`**：文字块的 DOM 浮层，只管显示：渲染（KaTeX 可以没有）、和笔画仓对账、跟着视图变换、主题色。文字块的大小要排版之后才知道，量出来的框由它写回笔画（现在就是这样）。
- **`document/`**：原样搬进来。`edits.ts` 多一种条目（见下）。

`Whiteboard` 自己是接线的地方：建 DOM、把三层连起来、把宿主的调用转给对应的那一层。它知道三层，三层不知道它。

### undo：不重做，补一种条目

现状：两个栈，最多 100 步，新动作清重做栈，刷新就没了；条目三种——加了、拿掉了、挪了，各自记着那几条笔画。文字块改内容、文字工具下拖文字块不进 undo（`edits.touched`，只通知宿主去存）。

这个模型和体量相称，不重新设计。这一件里补齐成「改文档只有 `edits` 一道门，每一种修改都记 undo」：

- 文字块拖动走现成的「挪了」。
- 加一种条目「改了内容」（记这一块改之前和之后的源文本、宽度）。
- `edits.touched` 删掉。

这是行为上的变化（见第四节）。依据：现在是两套约定（有的修改记、有的不记），「不记」的那一套没有人定过，是 v33 之前写出来就这样；家规是同一样东西只留一套约定。

### 入口的收窄放在后面

`Whiteboard` 现在 38 个公开成员，一半是设颜色、设笔粗这类一行的转手。收窄（比如工具设置合成一个 `configure`）放在第 4 件，那一件本来就要把导出面给 user 过目；第 3 件还要往上面加读进、交出、换张。这一件不动它，外壳不用跟着改。

## 三、落地的接口（和草案不一样的地方标了「改」）

```ts
// ---- input/tools/tool.ts：每个工具长这样 ----
export interface PointerSample {            // pointers.ts 换好坐标之后交给工具的一下
  id: number;                               // pointerId
  kind: "pen" | "touch" | "mouse";
  x: number; y: number;                     // 画板内坐标
  pressure: number;                         // 原始压感；平滑是笔工具自己的事
  time: number;                             // 事件时间戳
}
export type Retract = () => void;           // 「当这一下没发生过」
export interface Tool {
  down(p: PointerSample): void;
  move(p: PointerSample, coalesced: readonly PointerSample[]): void;
  up(p: PointerSample, cancelled: boolean): Retract | void;     // 改：可以交回一个 Retract
  cancel(id: number): void;                                     // 改：按指针打断
  hover?(p: PointerSample | null): void;                        // 改：加的（没按下的鼠标 / 悬停的笔）
  paint?(ctx: CanvasRenderingContext2D, view: ViewportReader, colors: ThemeColors): void;   // 改：多给主题色
}
export interface ToolContext {
  readonly settings: Readonly<ToolState>;
  readonly view: ViewportReader;
  readonly doc: StrokeStore;                // 改：不是只读面（见下）
  readonly edits: Edits;
  readonly selection: Selection;
  requestPaint(): void;
  notify(n: WhiteboardNotice): void;
}

// ---- input/pointers.ts ----
export class Pointers {
  constructor(canvas: HTMLCanvasElement, deps: {
    settings: Readonly<ToolState>;
    viewport: Viewport;
    toolFor(name: ToolName): Tool;
    undo(): void; redo(): void;
    onDoubleTap(): void;
    notify(n: WhiteboardNotice): void;
    setPanning(on: boolean): void;
  });
  cancelAll(): void;
  clearHover(): void;                       // 改：加的（工具换了，上一个工具的悬停收掉）
  dispose(): void;
}

// ---- input/selection.ts ----
export class Selection {
  constructor(doc: StrokeReader, requestPaint: () => void);
  readonly items: readonly Stroke[];
  set(strokes: Stroke[]): void;
  clear(): void;
  bbox(): WorldBox | null;
  onChange: (() => void) | null;
  paint(ctx: CanvasRenderingContext2D, view: ViewportReader): void;
  dispose(): void;
}
export function deleteSelected(selection, edits, notify): void;          // 改：两个命令放在这个文件里
export function duplicateSelected(selection, edits, view, notify): void;

// ---- input/text-editor.ts ----
export class TextEditor {
  open(arg: TextStroke | TextPlaceRect): void;
  dismissIfEmpty(): void;
  close(): void;                            // 关掉，不提交
  dispose(): void;
}

// ---- view/viewport.ts ----
export interface ViewportReader {
  readonly tx: number; readonly ty: number; readonly scale: number;
  toWorld(x: number, y: number): Point;
  toView(wx: number, wy: number): Point;
}
export class Viewport implements ViewportReader {
  set(tx: number, ty: number, scale: number): void;
  pan(dx: number, dy: number): void;
  zoomAt(x: number, y: number, factor: number): void;
  snapshot(): ViewTransform;                // 改：加的（三个数的拷贝）
  clampScale(s: number): number;            // 改：加的（两指缩放要先夹再算平移）
  centerIfFresh(w: number, h: number): void;// 改：加的（第一次有尺寸时把原点放中间，不算「变了」）
  onChange: (() => void) | null;
}

// ---- view/renderer.ts ----
export type Painter = (ctx: CanvasRenderingContext2D, view: ViewportReader, colors: ThemeColors) => void;
export class Renderer {
  constructor(canvas: HTMLCanvasElement, doc: StrokeReader, viewport: Viewport);
  gridMode: GridMode;
  readonly viewWidth: number; readonly viewHeight: number;
  setThemeColors(c: ThemeColors): void;  getThemeColors(): ThemeColors;
  addPainter(p: Painter): void;   // 叠在底图上的
  invalidate(): void;             // 文档、视图、网格、主题变了：重画底图
  requestPaint(): void;           // 只叠一帧
  resize(): void;
  onAfterPaint: (() => void) | null;
  dispose(): void;
}

// ---- view/text-layer.ts ----
export class TextLayer {
  constructor(overlayInner: HTMLElement, doc: StrokeReader, viewport: ViewportReader);
  katex: KatexLike | null;  setKatex(k): void;
  setInk(ink: string): void;
  updateTransform(): void;
  setHidden(stroke: TextStroke | null): void;   // 编辑框开在哪一块上，那一块先藏着
  dispose(): void;
}

// ---- document/ ----
export interface StoreEvent { kind: "add" | "remove" | "move" | "edit" | "replace"; strokes: readonly Stroke[] }
export interface StrokeReader {            // 笔画仓的只读面
  readonly all: readonly Stroke[];  readonly size: number;
  hitTest(wx: number, wy: number, r: number): Stroke[];
  inPolygon(poly: number[]): Stroke[];
  boundingBox(): WorldBox | null;
  findById(id: number): Stroke | undefined;
  subscribe(fn: (e: StoreEvent) => void): () => void;      // 改：加的
}
// types.ts 的 UndoEntry 多一种：
//   | { type: "edit"; stroke: TextStroke; before: TextContent; after: TextContent }     TextContent = { source, width }
// Edits：去掉了 touched() 和 recordAdded()；多了 editText(stroke, after)（改：草案是 recordEdited(stroke, before)）。
```

和草案不一样的几处，为什么：

- **文档层怎么告诉别人「变了」**：草案没写。落地 = 笔画仓有一个 `subscribe`，变了就说「哪一种变化、哪几条」，谁在听它不管。渲染层（重画底图）、文字浮层（加、摘、挪、重渲那一块）、选区（被拿掉的剔出去）各听各的。原来这三件事是画板类里一个回调加两个专门的回调，外加每帧把所有文字块和笔画仓对一遍。
- **工具拿到的是整个笔画仓，不是只读面**：橡皮边擦边拿、套索和文字工具边拖边挪，这两样在拖的过程中要直接改笔画仓（每一下移动记一条 undo 不对），抬手时经 `edits` 补记一次。`edits` 仍然是记 undo、通知宿主的唯一一道门。
- **`cancel(id)` 按指针**：草案是不带参数的 `cancel()`。打断是按指针发生的（清掉某一个鬼指针、某几个触点升成手势）。规矩写在接口的注释里：已经落到纸上的修改（擦掉的、挪了的）记下来，还没落到纸上的（正在写的一笔、正在圈的套索、正在拖的框）丢掉。
- **`up` 可以交回 `Retract`**：屏幕双击切 笔 / 橡皮 时，第一下（单指绘画开着时）点出来的那个点要收回去。原来是指针处理记着那条笔画；现在指针路由不知道工具里面的事，只拿着工具交回来的这个函数。
- **`hover`**：文字块不接指针之后，鼠标悬停在文字块上的虚线框和光标要有人告诉文字工具。
- **`editText` 代替 `recordEdited`**：改内容是一步到位的，直接让 `edits` 改笔画仓，不用先改再补记。
- **`Whiteboard.viewport` 交出去的是三个数的拷贝**（原来是内部那个对象本身）。

`Whiteboard` 多一个 `dispose()`：宿主把白板关掉时，各层的监听和尺寸观察都放掉、引擎建的 DOM 从容器里拿走（全屏外壳用不到，停靠窗要用）。别的公开成员没动，外壳一行没改。

## 四、行为上会变的（别的都不变）

1. 文字工具下拖动文字块，能撤销了。
2. 文字块改内容、改宽度，能撤销了。
3. 文字块的拖动和点击改走输入层：笔在写时手掌碰到文字块不再把它拖走；两指手势中途不会带着文字块跑。
4. 写字时不再每一帧重画纸上所有看得见的笔画（看上去应该一样）。

做的时候多出来的几处差别（12-10，都是把「打断」统一成一条规矩带出来的，和上面四处同一个方向）：

5. 套索拖动选区、橡皮擦到一半时被打断（系统收走指针、切后台、笔落下清手掌）：已经挪了的、擦了的现在会记进 undo 并通知宿主。原来这几条路上是纸上已经变了、undo 里没有、宿主也不知道（刷新就回去）。
6. 文字工具下正在拖的新建框、悬停和拖动时文字块外面的虚线框，改成画在画布上（原来是 DOM 元素和 CSS 的 outline）；拖动时文字块不再变半透明，改成一直有虚线框。光标照旧（悬停 = 移动，拖着 = 抓着）。
7. 重叠的文字块，点下去命中的是笔画仓里靠后的那一块（原来是 DOM 里靠后的那一块，多数时候是同一块）。
8. 没拉过框就关掉编辑框：宽度差不到 1 个屏幕像素的当作没变，不记一条「改了内容」。
9. 平移工具用指针位置的差算位移（原来优先用浏览器给的 movementX / Y）。
10. 宿主读进一份新的（`load`）时，开着的文字编辑框关掉、不提交。

## 五、施工顺序和验收

一口气做，中间每一步都能构建、能跑冒烟：

1. `document/`：三个文件搬进去；`edits` 加「改了内容」、去掉 `touched`。
2. `view/`：从 `board.ts` 拆出 `viewport`、`renderer`、`draw-stroke`；从 `textbox.ts` 拆出 `text-layer`。先不做底图。
3. `input/`：`selection`、`text-editor`；`pointers` + 五个工具。手势和手掌的每一个常数、每一段注释原样带着（那是调过手感的）；带的时候对着旧的三个函数逐个分支核，核完的旧代码删掉，不留两份。
4. 底图。
5. `dispose()`。
6. 守卫测试加一条：`document/` 不 import `view/`、`input/`；`view/` 不 import `input/`。
7. 重新生成 `api/`；两张大局图重画（脚本里「目标」那一张的行数换成真的，或者只留一张）；本页第三节按落地的形状改。

验收：类型检查、守卫、无头冒烟（12-09 那一套：老数据打开、画、撤销重做、橡皮、套索复制删除、文字和公式、平移缩放、导出、清空、刷新；嵌在不在页面原点的容器里；加：文字块拖动和改内容的撤销重做）。笔、手掌、多指手势无头测不了，交付时写明。不升小号；推不推开发版照白板工单第 7 件。

不设「每个函数不超过多少行」这类指标；看的是第二节每个文件那一句「一件事」是不是真的。

## 六、测了什么（2026-12-10）

- 类型检查；守卫三条（原来两条 + 三层的 import 方向）。
- 无头冒烟，引擎单独嵌在一个不在页面原点的容器里：画、撤销重做、橡皮、套索选中 / 拖动 / 复制 / 删除、文字新建 / 改内容 / 拖动 / 清空各自的撤销重做、悬停光标、滚轮和中键平移、缩放、`load`、切后台、`dispose` 之后没有反应、同一个容器里再建一块。
- 底图：写字的 30 帧里底图重画 0 次，抬笔后重画 1 次（数的是次数，没有量速度）。
- 用浏览器的调试口合成的触摸和笔事件：单指不画不平移、双指轻点撤销、两指捏合缩放、笔在写时手掌两个触点不平移不撤销、拖文字块中途变两指时停住并记进 undo、笔在写时手掌碰到文字块不拖走。
- 整个 app：用分三层之前的构建造一份本机数据（两笔 + 一个公式块），新构建打开，画、撤销重做、橡皮、文字块拖动和改内容的撤销（本机库跟着变）、套索复制删除、缩放、导出 PNG、刷新后还在、清空、再刷新。
- **没测到**：真的 Apple Pencil、手掌、多指手势在 iPad 上的手感（合成事件只验了路由的逻辑）；导出 PDF、复制到剪贴板、分享（这三样这一件没碰）。
