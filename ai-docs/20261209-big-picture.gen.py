#!/usr/bin/env python3
# ScratchPad 大局图的生成脚本：读 src/ 里每个文件的真实行数，画成 ai-docs/20261209-big-picture.svg。
# 方块的面积 = 行数。重画：python3 ai-docs/20261209-big-picture.gen.py
# created 2026-12-09 by Claude Fable 5.2
import os, datetime
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
def lines(rel):
    with open(os.path.join(ROOT, rel), encoding="utf8") as f:
        return sum(1 for _ in f)

PX2 = 108          # 一行 = 多少平方像素
X0, W = 50, 1100
GAP = 8

# (文件, 干什么, 用到谁, 是否标出)
SHELL = [
    ("app.ts", "启动 + 界面绑定 + 主题\n把「变了」落本机库", "", False),
    ("export.ts", "PNG / PDF\n复制 / 分享", "", False),
    ("sw-update.ts", "离线壳更新", "", False),
    ("db.ts", "本机库", "", False),
    ("keyboard.ts", "", "", False),
    ("platform-guards.ts", "", "", False),
    ("katex-loader.ts", "", "", False),
]
ENGINE_A = [
    ("input.ts", "指针 / 滚轮 → 动作；多指手势、手掌四层\n五种工具（笔、橡皮、平移、文字、套索）都在这里",
     "用到：board、edits", True),
    ("board.ts", "画布 + 视图 + 渲染 + 网格\n正在画的笔画、选区和套索也在这里", "用到：stroke-store", True),
]
ENGINE_B = [
    ("textbox.ts", "文字和公式框（浮在画布上的 DOM）\nKaTeX 宿主交，可以不交", "用到：board、edits", False),
    ("stroke-store.ts", "笔画仓：发 id\n命中、套索", "谁也不用", False),
    ("types.ts", "类型", "", False),
    ("edits.ts", "改文档的\n唯一一道门", "", False),
    ("history.ts", "", "", False),
]

out = []
def esc(s): return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
def text(x, y, s, size=13, fill="#2b2a27", anchor="start", weight="400", extra=""):
    out.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}" {extra}>{esc(s)}</text>')

def row(items, folder, y, h, fill, stroke):
    x = X0
    total = 0
    for name, job, uses, mark in items:
        n = lines(f"src/{folder}/{name}")
        total += n
        w = n * PX2 / h
        sw, sc = (2.5, "#b4531a") if mark else (1, stroke)
        out.append(f'<rect x="{x:.1f}" y="{y}" width="{w:.1f}" height="{h}" rx="6" fill="{fill}" stroke="{sc}" stroke-width="{sw}"/>')
        if w >= 96:
            text(x + 10, y + 22, name, 14, weight="600")
            if w >= 150:
                text(x + w - 10, y + 22, f"{n} 行", 13, "#6b665c", "end"); yy = y + 44
            else:
                text(x + 10, y + 40, f"{n} 行", 12, "#6b665c"); yy = y + 60
            for ln in job.split("\n"):
                if ln: text(x + 10, yy, ln, 12, "#4a463f"); yy += 17
            if uses: text(x + 10, y + h - 10, uses, 11.5, "#8a8478")
        else:
            cx = x + w / 2
            text(cx, y + h / 2, f"{name.replace('.ts','')} · {n}", (11.5 if w >= 28 else 10.5) if len(name) < 14 else 9.5, "#2b2a27", "middle", "600",
                 f'transform="rotate(-90 {cx:.1f} {y + h/2:.1f})" dominant-baseline="middle"')
        x += w + GAP
    return total

H = 800
out.append(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 {H}" font-family="-apple-system, \'Segoe UI\', \'PingFang SC\', \'Microsoft YaHei\', sans-serif">')
out.append(f'<rect width="1200" height="{H}" fill="#faf8f3"/>')
text(X0, 40, "ScratchPad 大局图", 22, weight="700")
text(X0 + 200, 40, f"{datetime.date.today().isoformat()} · 引擎和全屏外壳分开之后 · 方块的面积 = 行数", 13, "#6b665c")

# 外壳
ys = 92
out.append(f'<rect x="{X0-14}" y="{ys-34}" width="{W+28}" height="170" rx="10" fill="#f1ede3" stroke="#d8d2c4"/>')
n_shell = row(SHELL, "shell", ys, 110, "#ffffff", "#b8af9c")
text(X0, ys - 12, "外壳 src/shell/", 15, weight="700")
text(X0 + 124, ys - 12, f"{n_shell} 行 · ScratchPad 这个 app 自己：页面和菜单、本机存储、导出、主题、键盘、离线壳", 12.5, "#6b665c")

# 门
yd = 246
n_wb = lines("src/engine/whiteboard.ts"); n_idx = lines("src/engine/index.ts")
for xx in (200, 430, 700, 950):
    out.append(f'<path d="M{xx} {ys+124} V{yd-6}" stroke="#8a8478" stroke-width="1.5" marker-end="url(#a)"/>')
out.append('<defs><marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#8a8478"/></marker></defs>')
out.append(f'<rect x="{X0}" y="{yd}" width="{W}" height="58" rx="8" fill="#2b2a27"/>')
text(X0 + 16, yd + 24, "Whiteboard（whiteboard.ts + index.ts）", 15, "#faf8f3", weight="700")
text(X0 + W - 16, yd + 24, f"{n_wb + n_idx} 行", 13, "#cfc9bb", "end")
text(X0 + 16, yd + 45, "外壳进引擎只有这一个入口：给一个容器、读进笔画、听「变了」、undo、设工具和视图、交 KaTeX。引擎报事件不带文案。", 12.5, "#cfc9bb")

# 引擎
ye = 370
out.append(f'<rect x="{X0-14}" y="{ye-40}" width="{W+28}" height="352" rx="10" fill="#e9eef2" stroke="#c3ccd4"/>')
nA = row(ENGINE_A, "engine", ye, 170, "#ffffff", "#9aa7b3")
nB = row(ENGINE_B, "engine", ye + 170 + 14, 112, "#ffffff", "#9aa7b3")
text(X0, ye - 16, "引擎 src/engine/", 15, weight="700")
text(X0 + 130, ye - 16, f"{nA + nB + n_wb + n_idx} 行 · 不碰本机存储、不联网、不在整个页面上挂监听、不引用引擎外面的文件（守卫测试每次构建都查）", 12.5, "#6b665c")
# 两处标出的说明
xi = X0 + lines("src/engine/input.ts") * PX2 / 170 + GAP + lines("src/engine/board.ts") * PX2 / 170 + GAP + 14
text(xi, ye + 22, "橙框 = 最挤的两处", 12.5, "#b4531a", weight="700")
for i, ln in enumerate(["input.ts：落笔、移动、抬笔", "三个函数各 150 / 111 / 115 行，", "按工具分支 35 处。",
                         "", "board.ts：一个类管四件事，", "输入层用到它 27 个不同的成员。"]):
    text(xi, ye + 44 + i * 17, ln, 12, "#4a463f")

# 底部的数
yb = 722
src_total = n_shell + nA + nB + n_wb + n_idx
rest = [("样式表", lines("src/styles.css") + lines("src/engine/whiteboard.css")), ("页面", lines("index.html")),
        ("离线壳", lines("service-worker.js")), ("守卫测试", lines("test/engine-guard.test.mjs"))]
text(X0, yb, f"程序一共 {src_total} 行（16 个文件）", 15, weight="700")
text(X0 + 230, yb, "另有 " + "、".join(f"{k} {v} 行" for k, v in rest) + "；vendor 的 KaTeX、html2canvas、jsPDF 不算。", 12.5, "#6b665c")
text(X0, yb + 26, "参照（同一种数法，只数 src 里的 .ts）：WeebPaint 约 5.6 万行、MoonSinger 约 4.2 万行、CatsUp 约 13.9 万行。", 12.5, "#6b665c")
text(X0, yb + 46, "最大的单个文件：ScratchPad 851 行；WeebPaint 1731 行；CatsUp 4059 行；MoonSinger 5065 行。", 12.5, "#6b665c")
out.append("</svg>")
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "20261209-big-picture.svg")
open(p, "w", encoding="utf8").write("\n".join(out) + "\n")
print(p, src_total, n_shell, nA + nB + n_wb + n_idx)
