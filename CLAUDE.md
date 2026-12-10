# ScratchPad（家族总规则见上级 CLAUDE.md）

阅后即焚手写白板：iPad+Pencil 为主，Zoom 通话时 PC 也用。UI 中文。

- 数据：**纯本地，无云 by design**——不要给它加云同步。
- 手感细节是人类调过的：压感默认关（开=全压感）、双击橡皮、两指/三指 undo redo（抄 WebPaint）、LaTeX/文本框（Word 式，回车渲染，html2canvas 导出）。
- stylus 事件与 resize 漂移的坑直接读 WebPaint 的文档和源码，不要重新踩。

## 白板引擎和全屏外壳（2026-12-09 分开，白板工单第 1 件；added by Claude Fable 5.2）

- `src/engine/` = 白板引擎，由本仓维护（user 12-09：「作为引擎的话这个库就是scratch pad负责维护」）；`src/shell/` = ScratchPad 自己的全屏外壳，是引擎的第一个宿主。别的宿主还没接（工单 = 家族根 `ai-docs/20261209-whiteboard-engine-and-lecture-slop-dock.md`）。
- 引擎不碰本机存储、不联网、不在整个页面上挂监听、不 import 引擎外面的东西：`test/engine-guard.test.mjs` 机械地查，`npm test` 和 `scripts/build.sh` 都跑。
- 外壳只从 `src/engine/index.ts` 拿东西。改纸上的东西只经 `src/engine/edits.ts`（改笔画仓、记 undo、通知宿主三件事在这一处）。
- KaTeX 是可选的，由宿主交给引擎（`setKatex`）；不交时公式照源文本显示。
- 引擎里的坐标是「画板内坐标」（相对引擎那块画布左上角），不假设自己铺满页面。
- 引擎不带文案：发生了什么用 `WhiteboardNotice` 报给宿主，措辞归宿主。
- 引擎内部下一步要分三层（输入、视图、文档）：设计稿 `ai-docs/20261209-engine-three-layers.md`，还没施工（白板工单第 1½ 件）。大局图两张在 `ai-docs/`，`python3 ai-docs/20261209-big-picture.gen.py` 重画。
- `api/` = tsc 生成的接口头文件（`bash scripts/gen-api.sh`），生成物勿手改；改了引擎或外壳的接口，同一个提交重新生成。
