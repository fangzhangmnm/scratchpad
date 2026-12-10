#!/usr/bin/env python3
# ScratchPad 大局图的生成脚本，出一张：20261209-big-picture.svg（现在的样子；读 src/ 里每个文件的真实行数）。
# 方块的面积 = 行数。重画：python3 ai-docs/20261209-big-picture.gen.py
# created 2026-12-09 by Claude Fable 5.2
# edited by Claude Fable 5.2 2026-12-10：白板工单第 4 件（加 view/image.ts、host-types.ts）
# edited by Claude Fable 5.2 2026-12-10：白板工单第 1½ 件做完，「现状」「设计好的新结构」两张并成一张（旧的两张在 git 历史里）
import os, datetime
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
def L(rel):
    with open(os.path.join(ROOT, rel), encoding="utf8") as f:
        return sum(1 for _ in f)

PX2, X0, W, GAP = 108, 50, 1100, 8
INK, MUTED, SOFT, MARK = "#2b2a27", "#6b665c", "#8a8478", "#b4531a"
FONT = "-apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"

class Svg:
    def __init__(self): self.o = []
    def esc(self, s): return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    def text(self, x, y, s, size=13, fill=INK, anchor="start", weight="400", extra=""):
        self.o.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}" {extra}>{self.esc(s)}</text>')
    def rect(self, x, y, w, h, fill, stroke, sw=1, rx=6):
        self.o.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')
    def arrow(self, x, y0, y1):
        self.o.append(f'<path d="M{x} {y0} V{y1}" stroke="{SOFT}" stroke-width="1.5" marker-end="url(#a)"/>')
    # 一排方块：items = (名字, 行数, 干什么, 知道谁, 标出?)
    def row(self, items, y, h, stroke, x=X0):
        for name, n, job, uses, mark in items:
            w = n * PX2 / h
            self.rect(x, y, w, h, "#ffffff", MARK if mark else stroke, 2.5 if mark else 1)
            if w >= 96:
                self.text(x + 10, y + 22, name, 14, weight="600")
                if w >= 150: self.text(x + w - 10, y + 22, f"{n} 行", 13, MUTED, "end"); yy = y + 43
                else: self.text(x + 10, y + 39, f"{n} 行", 12, MUTED); yy = y + 58
                for ln in job.split("\n"):
                    if ln: self.text(x + 10, yy, ln, 12, "#4a463f"); yy += 16.5
                if uses: self.text(x + 10, y + h - 9, uses, 11.5, SOFT)
            else:
                cx, cy = x + w / 2, y + h / 2
                size = 9.5 if len(name) >= 14 else (11.5 if w >= 28 else 10.5)
                self.text(cx, cy, f"{name.replace('.ts','')} · {n}", size, INK, "middle", "600",
                          f'transform="rotate(-90 {cx:.1f} {cy:.1f})" dominant-baseline="middle"')
            x += w + GAP
        return x
    def band(self, y, h, fill, stroke, title, sub, title_w):
        self.rect(X0 - 14, y, W + 28, h, fill, stroke, rx=10)
        self.text(X0, y + 24, title, 15, weight="700")
        self.text(X0 + title_w, y + 24, sub, 12.5, MUTED)
    def door(self, y, n, line):
        self.rect(X0, y, W, 58, INK, INK, rx=8)
        self.text(X0 + 16, y + 24, "Whiteboard（whiteboard.ts + index.ts）", 15, "#faf8f3", weight="700")
        self.text(X0 + W - 16, y + 24, f"{n} 行", 13, "#cfc9bb", "end")
        self.text(X0 + 16, y + 45, line, 12.5, "#cfc9bb")
    def save(self, name, H):
        head = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 {H}" font-family="{FONT}">',
                '<defs><marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#8a8478"/></marker></defs>',
                f'<rect width="1200" height="{H}" fill="#faf8f3"/>']
        open(os.path.join(HERE, name), "w", encoding="utf8").write("\n".join(head + self.o + ["</svg>"]) + "\n")

TODAY = datetime.date.today().isoformat()
SHELL = [("app.ts", "启动 + 界面绑定 + 主题\n把「变了」落本机库"), ("export.ts", "把引擎画的图变成\nPNG / PDF / 复制 / 分享"), ("sw-update.ts", "离线壳更新"),
         ("db.ts", "本机库"), ("keyboard.ts", ""), ("platform-guards.ts", ""), ("katex-loader.ts", "")]
def shell_band(s, y):
    items = [(n, L(f"src/shell/{n}"), j, "", False) for n, j in SHELL]
    tot = sum(i[1] for i in items)
    s.band(y, 170, "#f1ede3", "#d8d2c4", "外壳 src/shell/", f"{tot} 行 · ScratchPad 这个 app 自己：页面和菜单、本机存储、导出、主题、键盘、离线壳", 124)
    s.row(items, y + 40, 110, "#b8af9c")
    for xx in (200, 430, 700, 950): s.arrow(xx, y + 172, y + 188)
    return tot
DOOR_LINE = "外壳进引擎只有这一个入口：给一个容器、读进 / 交出一包字节、听「变了」、翻张、undo、设工具和视图、交 KaTeX、画成图。引擎报事件不带文案。"
GUARD = "不碰本机存储、不联网、不在整个页面上挂监听、不引用引擎外面的文件（守卫测试每次构建都查）"

# ---------- 大局图 ----------
def picture():
    s = Svg()
    e = lambda n: L(f"src/engine/{n}")
    IN = ["input/pointers.ts", "input/text-editor.ts", "input/selection.ts"]
    TOOLS = ["pen", "lasso", "text", "eraser", "pan", "tool"]
    VIEW = ["renderer", "text-layer", "draw-stroke", "image", "viewport"]
    DOC = ["document/stroke-store.ts", "types.ts", "host-types.ts", "document/edits.ts", "document/format.ts", "document/history.ts", "document/guid.ts"]
    n_door = e("whiteboard.ts") + e("index.ts")
    n_eng = n_door + sum(e(f) for f in IN + DOC) + sum(e(f"input/tools/{t}.ts") for t in TOOLS) + sum(e(f"view/{v}.ts") for v in VIEW)
    s.text(X0, 40, "ScratchPad 大局图", 22, weight="700")
    s.text(X0 + 200, 40, f"{TODAY} · 白板工单第 4 件之后（引擎出货）· 方块的面积 = 行数", 13, MUTED)
    n_shell = shell_band(s, 58)
    s.door(246, n_door, DOOR_LINE)
    # 引擎的外框
    s.rect(X0 - 14, 322, W + 28, 658, "#f4f6f8", "#c3ccd4", rx=10)
    s.text(X0, 346, "引擎 src/engine/", 15, weight="700")
    s.text(X0 + 130, 346, f"{n_eng} 行 · {GUARD}", 12.5, MUTED)
    s.text(X0, 366, "里面分三层，只许上面的知道下面的（守卫测试按目录查 import 的方向）。Whiteboard 是接线的地方：它知道三层，三层不知道它。", 12.5, MARK, weight="600")

    def layer(y, h, fill, stroke, title, sub):
        s.rect(X0 - 4, y, W + 8, h, fill, stroke, rx=8)
        s.text(X0 + 8, y + 22, title, 14, weight="700")
        s.text(X0 + 8 + 14 * len(title) + 12, y + 22, sub, 12, MUTED)
    # 输入
    layer(380, 252, "#f6efe6", "#dccdb6", "输入 input/", "把指针变成对文档的修改。知道：视图（只读坐标换算）、文档（只经 edits 改）")
    x = s.row([("pointers.ts", e("input/pointers.ts"), "指针路由：这一下归哪个工具\n手掌四层、两指平移缩放、双指 / 三指 tap、屏幕双击\n（白板工单第 2 件的「笔正在写」落在这里）", "不知道任何一个工具里面的事", False),
               ("text-editor.ts", e("input/text-editor.ts"), "文字编辑框\n打开、提交", "", False),
               ("selection.ts", e("input/selection.ts"), "选区\n复制、删除", "", False)], 412, 110, "#c9b592", X0 + 8)
    s.text(x + 6, 434, "每个工具同一个小接口：", 12, "#4a463f", weight="600")
    s.text(x + 6, 452, "落下 / 移动 / 抬起 / 被打断 / 悬停 / 画自己正在进行的东西", 12, "#4a463f")
    s.text(x + 6, 476, "selection.ts = 选中了哪些、并集的框；笔画被拿掉时自己剔掉", 12, "#4a463f")
    s.text(x + 6, 494, "加一种工具 = 加一个文件，在 Whiteboard 里登记一行", 12, "#4a463f")
    s.text(X0 + 8, 546, "tools/", 13, weight="700")
    t = lambda n: e(f"input/tools/{n}.ts")
    s.row([("pen.ts", t("pen"), "笔：采样、平滑\n压感、正在写的一笔", "", False), ("lasso.ts", t("lasso"), "套索：圈、\n拖动选区", "", False),
           ("text.ts", t("text"), "文字：拖框新建\n点文字块编辑、拖动", "", False), ("eraser.ts", t("eraser"), "", "", False), ("pan.ts", t("pan"), "", "", False),
           ("tool.ts", t("tool"), "", "", False)],
          534, 88, "#c9b592", X0 + 60)
    s.arrow(600, 634, 648)
    # 视图
    layer(652, 124, "#e8f0ea", "#bdd0c2", "视图 view/", "把文档画出来。知道：文档（只读）。不知道指针、工具、选区")
    v = lambda n: e(f"view/{n}.ts")
    x = s.row([("renderer.ts", v("renderer"), "画布、尺寸、网格；画好的笔画留一张底图\n各家「正在进行的东西」叠在底图上", "", False),
               ("text-layer.ts", v("text-layer"), "文字块的浮层：只管显示\nKaTeX 可以没有", "", False),
               ("draw-stroke.ts", v("draw-stroke"), "画一笔", "", False),
               ("image.ts", v("image"), "画成图", "", False),
               ("viewport.ts", v("viewport"), "", "", False)], 684, 84, "#9db8a5", X0 + 8)
    s.text(x + 6, 706, "viewport.ts = 平移 / 缩放的数和", 12, "#4a463f")
    s.text(x + 6, 723, "坐标换算，纯计算，不知道画布", 12, "#4a463f")
    s.arrow(600, 778, 792)
    # 文档
    layer(796, 172, "#e7ecf4", "#b9c4d8", "文档 document/", "纸上的东西。谁也不知道：没有 DOM、没有指针、没有画布")
    x = s.row([("stroke-store.ts", e("document/stroke-store.ts"), "笔画仓：一副 = 几张，翻开一张\n命中、套索；变了对听的人说一声", "", False),
               ("types.ts", e("types.ts"), "三层共用的类型\n（引擎根上）", "", False),
               ("host-types.ts", e("host-types.ts"), "对宿主的类型\n（引擎根上）", "", False),
               ("edits.ts", e("document/edits.ts"), "改文档的\n唯一一道门", "", False),
               ("format.ts", e("document/format.ts"), "一副白板的字节格式\n几张 ↔ 一包字节", "", False),
               ("history.ts", e("document/history.ts"), "", "", False),
               ("guid.ts", e("document/guid.ts"), "", "", False)], 826, 104, "#93a3c0", X0 + 8)
    s.text(X0 + 8, 952, "改文档只有 edits 一道门，每一种修改都记 undo；undo 的条目记着是哪一张；「变了」是一个信号，宿主自己来要字节", 12, "#4a463f")
    # 底部
    n_files = 7 + 2 + len(IN) + len(TOOLS) + len(VIEW) + len(DOC)
    s.text(X0, 1012, f"程序一共 {n_shell + n_eng} 行（{n_files} 个文件）", 15, weight="700")
    s.text(X0 + 250, 1012, f"另有样式表 {L('src/styles.css') + L('src/engine/whiteboard.css')} 行、页面 {L('index.html')} 行、离线壳 {L('service-worker.js')} 行、测试 {L('test/engine-guard.test.mjs') + L('test/deck-format.test.mjs')} 行；vendor 不算。", 12.5, MUTED)
    s.save("20261209-big-picture.svg", 1042)


picture()
print("ok")
