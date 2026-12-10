# ScratchPad（家族总规则见上级 CLAUDE.md）

阅后即焚手写白板：iPad+Pencil 为主，Zoom 通话时 PC 也用。UI 中文。

- 数据：**纯本地，无云 by design**——不要给它加云同步。本机库只有一个 `meta`：`deck` = 引擎交出来的整包字节，`viewport` = 上次的视图。库第 1 版逐笔存的草稿不读、不转换（user 12-10：「不带。死了就死了。」）。
- 手感细节是人类调过的：压感默认关（开=全压感）、双击橡皮、两指/三指 undo redo（抄 WebPaint）、LaTeX/文本框（Word 式，回车渲染，html2canvas 导出）。
- stylus 事件与 resize 漂移的坑直接读 WebPaint 的文档和源码，不要重新踩。

## 白板引擎和全屏外壳（2026-12-09 分开，白板工单第 1 件；added by Claude Fable 5.2 · edited by Claude Fable 5.2 2026-12-10）

- `src/engine/` = 白板引擎，由本仓维护（user 12-09：「作为引擎的话这个库就是scratch pad负责维护」）；`src/shell/` = ScratchPad 自己的全屏外壳，是引擎的第一个宿主。别的宿主还没接（工单 = 家族根 `ai-docs/20261209-whiteboard-engine-and-lecture-slop-dock.md`）。
- 引擎不碰本机存储、不联网、不在整个页面上挂监听、不 import 引擎外面的东西：`test/engine-guard.test.mjs` 机械地查，`npm test` 和 `scripts/build.sh` 都跑。
- 外壳只从 `src/engine/index.ts` 拿东西。
- **引擎里面分三层，只许上面的知道下面的**（2026-12-10，白板工单第 1½ 件；守卫测试按目录查 import 的方向）：`input/`（指针路由、五个工具各一个文件、选区、文字编辑框）→ `view/`（视图的数、渲染、画一笔、文字浮层）→ `document/`（笔画仓、改文档的门、undo 栈、字节格式、GUID）。`whiteboard.ts` 是接线的地方，它知道三层，三层不知道它。
- 记 undo、通知宿主只经 `src/engine/document/edits.ts`；每一种修改都记 undo（条目上四种、张上两种，条目记着是哪一张；撤销别的张上的事先翻过去）。边拖边改的（橡皮、拖动）在拖的过程中直接改笔画仓，抬手时经它补记一次。
- 加一种工具 = `input/tools/` 加一个文件（接口在 `tool.ts`），在 `whiteboard.ts` 登记一行；`input/pointers.ts` 不知道任何一个工具里面的事，手势和手掌的规则只在它里面。
- 渲染留一张底图：文档或视图变了叫 `invalidate()`，只是正在进行的东西变了叫 `requestPaint()`（不重画底图）。
- 宿主关掉白板时调 `Whiteboard.dispose()`。
- **引擎和宿主之间关于文档的只有四样**（2026-12-10，白板工单第 3 件；added by Claude Fable 5.2）：读进一包字节（`load`，`load(null)` = 一副空白的）、交出一包字节（`save`）、「变了」（`onChange`，一个信号、不带内容）、undo。外加 `byteSize`、翻张 / 加一张 / 删一张 / 清空这一张。视图和翻到哪一张不在字节里。
- 一副 = 几张，每张一块无限画布；笔画仓总有一张翻开着，查询和对条目的修改只对翻开的那一张。翻张经 `Whiteboard.openPage`（它先把正在进行的一笔、开着的文字编辑框收完整）。ScratchPad 外壳只用一张。
- 条目和张的身份是 GUID（`document/guid.ts`），谁造条目谁铸；笔画仓不发号。
- 字节格式的说明 = `ai-docs/20261210-deck-format.md`，实现 = `document/format.ts`；改格式同一个提交改那一页。读的时候文件上怎么写就怎么读，不按版本分路、不转换；不认识的跳过并在回执里报数；读不了抛 `WhiteboardFormatError`。`format.ts` 和 `guid.ts` 要能被 node 直接去掉类型来跑（`test/deck-format.test.mjs` 靠这个）：不用构造函数参数属性、enum 这类去不掉的写法。
- 系统手势屏蔽（页面缩放、三指、双击选词、长按菜单）引擎只挂在自己的根元素上（`input/pointers.ts` 的 `guardSystemGestures`）；ScratchPad 全屏外壳对自己整页再调一次同一个函数，规则只有一份。「笔正在写」= 落笔到最后一支笔抬起后 600 毫秒，经 `onPenWritingChange` / `penWriting` 报给宿主（2026-12-10，白板工单第 2 件；edited by Claude Opus 5.5）。
- KaTeX 是可选的，由宿主交给引擎（`setKatex`）；不交时公式照源文本显示。
- 引擎里的坐标是「画板内坐标」（相对引擎那块画布左上角），不假设自己铺满页面。
- 引擎不带文案：发生了什么用 `WhiteboardNotice` 报给宿主，措辞归宿主。
- 分三层的设计、落地的接口、测了什么 = `ai-docs/20261209-engine-three-layers.md`。大局图 = `ai-docs/20261209-big-picture.svg`，`python3 ai-docs/20261209-big-picture.gen.py` 重画（改了引擎的文件结构，同一个提交重画）。
- `api/` = tsc 生成的接口头文件（`bash scripts/gen-api.sh`），生成物勿手改；改了引擎或外壳的接口，同一个提交重新生成。
