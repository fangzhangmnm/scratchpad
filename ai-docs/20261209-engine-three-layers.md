# 引擎内部分三层：输入、视图、文档（白板工单第 1½ 件的设计稿）

> created 2026-12-09 by Claude Fable 5.2 · as-of 2026-12-09（ScratchPad v33 + 引擎和外壳分开之后，提交 e39aec2）
> user 12-09：「你按照深模块窄接口单一职责无知设计一下，插一个工单，我让fable去做，然后有些可以后面工单收的也可以放后面」。
> 这一页是设计，还没施工。两张大局图：现状 `20261209-big-picture-now.svg`、做完之后 `20261209-big-picture-target.svg`（同目录，`20261209-big-picture.gen.py` 生成）。
> 现状的接口头文件 = 仓里的 `api/`（`scripts/gen-api.sh` 生成）；目标的接口草案 = 本页第三节。施工中接口的形状变了，回来改第三节。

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

## 三、目标的接口草案

```ts
// ---- input/tools：每个工具长这样 ----
export interface PointerSample {            // pointers.ts 换好坐标之后交给工具的一下
  id: number;                               // pointerId
  kind: "pen" | "touch" | "mouse";
  x: number; y: number;                     // 画板内坐标
  pressure: number;                         // 原始压感；平滑是笔工具自己的事
  time: number;                             // 事件时间戳
}
export interface Tool {
  down(p: PointerSample): void;
  move(p: PointerSample, coalesced: readonly PointerSample[]): void;
  up(p: PointerSample, cancelled: boolean): void;
  cancel(): void;                           // 被两指手势、手掌清理、切后台打断：丢掉正在进行的东西
  paint?(ctx: CanvasRenderingContext2D, view: ViewportReader): void;   // 画自己正在进行的东西
}
// 工具能碰到的全部东西（建工具时交给它）
export interface ToolContext {
  readonly settings: Readonly<ToolState>;   // 颜色、笔粗、压感开关……
  readonly view: ViewportReader;
  readonly doc: StrokeReader;               // 只读：命中、套索、遍历
  readonly edits: Edits;                    // 改文档的唯一一道门
  readonly selection: Selection;
  requestPaint(): void;                     // 「我正在进行的东西变了，叠一帧」（不重画底图）
  notify(n: WhiteboardNotice): void;
}

// ---- input/pointers.ts ----
export class Pointers {
  constructor(canvas: HTMLCanvasElement, deps: {
    settings: Readonly<ToolState>;
    viewport: Viewport;                     // 两指平移缩放、滚轮直接改它
    toolFor(name: ToolName): Tool;
    undo(): void; redo(): void;             // 双指 / 三指轻点
    onDoubleTap(): void;
    notify(n: WhiteboardNotice): void;
    setPanning(on: boolean): void;          // 光标样式
  });
  cancelAll(): void;
  dispose(): void;
}

// ---- input/selection.ts ----
export class Selection {
  readonly items: readonly Stroke[];
  set(strokes: Stroke[]): void;
  clear(): void;
  bbox(): WorldBox | null;
  onChange: (() => void) | null;
  paint(ctx: CanvasRenderingContext2D, view: ViewportReader): void;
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
  onChange: (() => void) | null;
}

// ---- view/renderer.ts ----
export class Renderer {
  constructor(canvas: HTMLCanvasElement, doc: StrokeReader, viewport: Viewport);
  gridMode: GridMode;
  setThemeColors(c: ThemeColors): void;  getThemeColors(): ThemeColors;
  addPainter(p: (ctx: CanvasRenderingContext2D, view: ViewportReader) => void): void;   // 叠在底图上的
  invalidate(): void;        // 文档或视图变了：重画底图
  requestPaint(): void;      // 只叠一帧
  resize(): void;
  onAfterPaint: (() => void) | null;     // 文字浮层跟上
  dispose(): void;
}

// ---- document/ ----
export interface StrokeReader {            // 笔画仓的只读面
  readonly all: readonly Stroke[];
  hitTest(wx: number, wy: number, r: number): Stroke[];
  inPolygon(poly: number[]): Stroke[];
  boundingBox(): WorldBox | null;
  findById(id: number): Stroke | undefined;
}
// types.ts 的 UndoEntry 多一种：
//   | { type: "edit"; stroke: TextStroke; before: { source: string; width: number }; after: { source: string; width: number } }
// Edits 多 recordEdited(stroke, before)；去掉 touched()。
```

`Whiteboard` 多一个 `dispose()`：宿主把白板关掉时，各层的监听和尺寸观察都放掉（全屏外壳用不到，停靠窗要用）。

## 四、行为上会变的（别的都不变）

1. 文字工具下拖动文字块，能撤销了。
2. 文字块改内容、改宽度，能撤销了。
3. 文字块的拖动和点击改走输入层：笔在写时手掌碰到文字块不再把它拖走；两指手势中途不会带着文字块跑。
4. 写字时不再每一帧重画纸上所有看得见的笔画（看上去应该一样）。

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
