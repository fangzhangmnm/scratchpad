# ScratchPad（家族总规则见上级 CLAUDE.md）

阅后即焚手写白板：iPad+Pencil 为主，Zoom 通话时 PC 也用。UI 中文。

- 数据：**纯本地，无云 by design**——不要给它加云同步。本机库只有一个 `meta`：`deck` = 引擎交出来的整包字节，`viewport` = 上次的视图。库第 1 版逐笔存的草稿不读、不转换（user 12-10：「不带。死了就死了。」）。
- 手感细节是人类调过的：压感默认关（开=全压感）、双击橡皮、两指/三指 undo redo（抄 WebPaint）、LaTeX/文本框（Word 式，回车渲染，html2canvas 导出）。
- stylus 事件与 resize 漂移的坑直接读 WebPaint 的文档和源码，不要重新踩。

## 白板引擎和全屏外壳（2026-12-09 分开，白板工单第 1 件；added by Claude Fable 5.2 · edited by Claude Fable 5.2 2026-12-10）

代码流程图（用户动作 → 各层 → 落盘 / 上屏）= `ai-docs/20261210-pipelines.md`；改流程（新工具、新的共用流程、改某一步）同一个提交更新它。

- `src/engine/` = 白板引擎，由本仓维护（user 12-09：「作为引擎的话这个库就是scratch pad负责维护」）；`src/shell/` = ScratchPad 自己的全屏外壳，是引擎的第一个宿主。第二个宿主 = Lecture Slop 的白板停靠窗（2026-12-10 白板工单第 5 件，装的是开发期 0.0.0 的包；工单 = 家族根 `ai-docs/20261209-whiteboard-engine-and-lecture-slop-dock.md`）。
- **v34（2026-12-10，白板工单第 7 件）= 引擎和外壳分开之后第一次推开发版**：第 1 到第 5 件攒在本地 main 的改动一起上了 `/dev/`；正式版当时还是 v33（2026-12-10 推到 v36，见下一条）。升到 v34 的设备上，v33 留下的那张草稿没有了（user 12-10：「不带。死了就死了。」）。edited by Claude Fable 5.2 2026-12-10
- **iOS 主屏 app 的顶部模糊带和底部空白条，v35–v36 修好**（2026-12-10，家族试点；user：「重装之后现在好了」；同日 v36 推了正式版）：不写 `apple-mobile-web-app-status-bar-style`（要删图标重新添加才生效）；白板容器 `.board-host` 带不透明底色。v36 试过「装到主屏时根用 `100vh`」，v37 量出新装法下不需要、还会比页面高 32pt，v38 拿掉了。调查时菜单里加过一行视口诊断数字（`src/shell/viewport-diag.ts`），v39 拿掉了，要再查从 git 历史里捞。经过和数字在家族根 `ai-docs/20261210-ios-standalone-top-blur-bottom-gap-survey.md`。added by Claude Opus 5.5 2026-12-10
- 引擎不碰本机存储、不联网、不在整个页面上挂监听、不 import 引擎外面的东西：`test/engine-guard.test.mjs` 机械地查，`npm test` 和 `scripts/build.sh` 都跑。
- 外壳只从 `src/engine/index.ts` 拿东西。对宿主的类型全在 `src/engine/host-types.ts`；宿主拿不到条目（笔画、文字块），只拿得到整包字节。
- **引擎打成包给别的 app 用**（2026-12-10，白板工单第 4 件；added by Claude Fable 5.2）：包名 `@internal/whiteboard`，清单 = `src/engine/package.json`，写给宿主的说明 = `src/engine/README.md`。`bash scripts/engine-pack.sh` 打包（仓根的 tgz 和 `build/` 不进 git）；`engine-dev-install.sh` 开发期装进宿主的工作分支；`engine-release.sh` 发版（标签 `whiteboard-v<版本>`，和 app 的版本号是两套）；`engine-pull-package.sh` 宿主收货。**1.0.0 = 2026-12-26 user「白板批准1.0」，第一个装它的宿主是小黑屋；升小号、大号先问 user（家规）。**（edited by Claude Code（会话 wxhw-kb5）2026-12-26） ScratchPad 自己不装包，外壳直接用源。
- `Whiteboard` 上公开成员的说明写成 `/** */`（`//` 的进不了 `.d.ts`，宿主看不到）。
- 改工具设置走 `configure({...})`、改视图走 `setView({...})`、交 KaTeX / html2canvas 走 `provide({...})`：加一项设置 = 在 `host-types.ts` 的类型里加一个字段，不给 `Whiteboard` 加方法。
- 把一张画成图在引擎里（`Whiteboard.renderImage` → `view/image.ts`），外壳的 `export.ts` 只管把图变成文件；html2canvas 由宿主交。文字块的字体只有 `whiteboard.css` 里的一份（屏幕上、编辑框、画成图共用）。
- 引擎的颜色是它自己的 CSS 变量 `--wb-*`（清单和兜底值在 `whiteboard.css` 开头），宿主在容器上设；外壳在 `styles.css` 的 `.board-host` 上把它们接到自己的主题变量，换主题后叫 `wb.refreshTheme()`。引擎不读宿主的变量名。
- **引擎里面分三层，只许上面的知道下面的**（2026-12-10，白板工单第 1½ 件；守卫测试按目录查 import 的方向）：`input/`（指针路由、五个工具各一个文件、选区、文字编辑框）→ `view/`（视图的数、渲染、画一笔、文字浮层）→ `document/`（笔画仓、改文档的门、undo 栈、字节格式、GUID）。`whiteboard.ts` 是接线的地方，它知道三层，三层不知道它；三层只许 import 根上的 `types.ts`、`host-types.ts`。
- 记 undo、通知宿主只经 `src/engine/document/edits.ts`；每一种修改都记 undo（条目上四种、张上两种，条目记着是哪一张；撤销别的张上的事先翻过去）。边拖边改的（橡皮、拖动）在拖的过程中直接改笔画仓，抬手时经它补记一次。
- 加一种工具 = `input/tools/` 加一个文件（接口在 `tool.ts`），在 `whiteboard.ts` 登记一行；`input/pointers.ts` 不知道任何一个工具里面的事，手势和手掌的规则只在它里面。
- 渲染留一张底图：文档或视图变了叫 `invalidate()`，只是正在进行的东西变了叫 `requestPaint()`（不重画底图）。
- 宿主关掉白板时调 `Whiteboard.dispose()`。
- **引擎和宿主之间关于文档的只有四样**（2026-12-10，白板工单第 3 件；added by Claude Fable 5.2）：读进一包字节（`load`，`load(null)` = 一副空白的）、交出一包字节（`save`）、「变了」（`onChange`，一个信号、不带内容）、undo。外加 `byteSize`、翻张 / 加一张 / 删一张 / 清空这一张。视图和翻到哪一张不在字节里。
- 一副 = 几张，每张一块无限画布；笔画仓总有一张翻开着，查询和对条目的修改只对翻开的那一张。翻张经 `Whiteboard.openPage`（它先把正在进行的一笔、开着的文字编辑框收完整）。ScratchPad 外壳只用一张。
- 条目和张的身份是 GUID（`document/guid.ts`），谁造条目谁铸；笔画仓不发号。
- 字节格式的说明 = `ai-docs/20261210-deck-format.md`，实现 = `document/format.ts`；改格式同一个提交改那一页。读的时候文件上怎么写就怎么读，不按版本分路、不转换；不认识的跳过并在回执里报数；读不了抛 `WhiteboardFormatError`。`format.ts` 和 `guid.ts` 要能被 node 直接去掉类型来跑（`test/deck-format.test.mjs` 靠这个）：不用构造函数参数属性、enum 这类去不掉的写法。
- 系统手势屏蔽（页面缩放、三指、双击选词、长按菜单）引擎只挂在自己的根元素上（`input/pointers.ts` 的 `guardSystemGestures`）；ScratchPad 全屏外壳对自己整页再调一次同一个函数，规则只有一份。「笔正在写」= 落笔到最后一支笔抬起后 600 毫秒，经 `onPenWritingChange` / `penWriting` 报给宿主（2026-12-10，白板工单第 2 件；edited by Claude Opus 5.5）。
- KaTeX 是可选的，由宿主交给引擎（`provide({ katex })`）；不交时公式照源文本显示。
- 引擎里的坐标是「画板内坐标」（相对引擎那块画布左上角），不假设自己铺满页面。
- 引擎不带文案：发生了什么用 `WhiteboardNotice` 报给宿主，措辞归宿主。
- 分三层的设计、落地的接口、测了什么 = `ai-docs/20261209-engine-three-layers.md`。大局图 = `ai-docs/20261209-big-picture.svg`，`python3 ai-docs/20261209-big-picture.gen.py` 重画（改了引擎的文件结构，同一个提交重画）。
- `api/` = tsc 生成的接口头文件（`bash scripts/gen-api.sh`），生成物勿手改；改了引擎或外壳的接口，同一个提交重新生成。
