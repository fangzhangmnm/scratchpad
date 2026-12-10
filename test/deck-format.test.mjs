// 一副白板的字节格式：交出再读进，东西还在；读不了的三种各报各的；不认识的记录和条目种类跳过并报数。
// created 2026-12-10 by Claude Fable 5.2（白板工单第 3 件）
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// 引擎源码里 import 写的是 "./x.js"，物理文件是 x.ts（构建时 esbuild 这么解析）。这里照样解析。
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith(".") && spec.endsWith(".js") && ctx.parentURL?.includes("/src/engine/")) {
      return next(spec.slice(0, -3) + ".ts", ctx);
    }
    return next(spec, ctx);
  },
});
const { encodeDeck, decodeDeck, WhiteboardFormatError, FORMAT_VERSION } = await import("../src/engine/document/format.ts");
const { newGuid } = await import("../src/engine/document/guid.ts");

const ink = (pts, over = {}) => ({ id: newGuid(), color: "ink", width: 2.25, points: new Float32Array(pts), bbox: [0, 0, 0, 0], ...over });
const text = (over = {}) => ({ id: newGuid(), type: "text", x: 10.5, y: -20.25, source: "质能 $E=mc^2$\n第二行", color: "#e53935", width: 0, bbox: [0, 0, 0, 0], ...over });

function sample() {
  return [
    { id: newGuid(), strokes: [
      ink([0, 0, 1, 3.5, -2.25, 1, 100.03125, 7, 1]),                     // 压感全满
      ink([5, 5, 0.2, 6, 7, 0.6, -3000.5, 80000.75, 1], { color: "#1e88e5", width: 6 }),   // 压感在变
      ink([1, 2, 0.5]),                                                   // 一个点
      text(),
      text({ width: 240, color: "ink", source: "" }),
    ] },
    { id: newGuid(), strokes: [] },
    { id: newGuid(), strokes: [ink([9, 9, 1, 10, 10, 1], { color: "#e53935" })] },
  ];
}

test("交出再读进：张的顺序和 id、条目的 id、颜色、粗细、点、文字都在", () => {
  const pages = sample();
  const { pages: back, report } = decodeDeck(encodeDeck(pages));
  assert.deepEqual(report, { formatVersion: [...FORMAT_VERSION], skipped: 0 });
  assert.deepEqual(back.map((p) => p.id), pages.map((p) => p.id));
  for (let i = 0; i < pages.length; i++) {
    assert.equal(back[i].strokes.length, pages[i].strokes.length);
    pages[i].strokes.forEach((a, k) => {
      const b = back[i].strokes[k];
      assert.equal(b.id, a.id);
      assert.equal(b.color, a.color);
      assert.equal(b.type, a.type);
      assert.equal(b.width, a.width);
      if (a.type === "text") {
        assert.equal(b.source, a.source);
        assert.equal(b.x, a.x); assert.equal(b.y, a.y);
      } else {
        assert.equal(b.points.length, a.points.length);
        for (let j = 0; j < a.points.length; j++) {
          const tol = j % 3 === 2 ? 1 / 255 : 1 / 32;      // 压感的精度、长度的精度
          assert.ok(Math.abs(b.points[j] - a.points[j]) <= tol / 2 + 1e-6, `点 ${j}: ${b.points[j]} vs ${a.points[j]}`);
        }
      }
    });
  }
  // 手写的框是照点算出来的
  assert.deepEqual(Array.from(back[0].strokes[0].bbox), [0, -2.25, 100.03125, 7]);
});

test("读进来的再交出去，字节一样（量化之后不再漂）", () => {
  const a = encodeDeck(sample());
  const b = encodeDeck(decodeDeck(a).pages);
  assert.deepEqual(b, a);
});

test("大小：压感全满的一笔，每个点 2 到 3 个字节", () => {
  const pts = [];
  for (let i = 0; i < 1000; i++) pts.push(i * 1.5, Math.sin(i / 20) * 40, 1);
  const one = [{ id: newGuid(), strokes: [ink(pts)] }];
  const none = [{ id: one[0].id, strokes: [] }];
  const perPoint = (encodeDeck(one).length - encodeDeck(none).length) / 1000;
  assert.ok(perPoint < 3.2, `每个点 ${perPoint} 字节`);
});

test("不是白板的字节 / 新一个 major / 坏了：各报各的", () => {
  const reason = (bytes) => {
    try { decodeDeck(bytes); } catch (e) { assert.ok(e instanceof WhiteboardFormatError); return e.reason; }
    return "读进来了";
  };
  const good = encodeDeck(sample());
  assert.equal(reason(new Uint8Array([1, 2, 3])), "not-a-whiteboard");
  assert.equal(reason(new TextEncoder().encode("hello, this is not a deck")), "not-a-whiteboard");
  const newer = good.slice(); newer[8] = FORMAT_VERSION[0] + 1;
  assert.equal(reason(newer), "newer-major");
  assert.equal(reason(good.slice(0, good.length - 5)), "corrupt");
  assert.equal(reason(good.slice(0, 11)), "corrupt");            // 一张都没有
});

test("minor 比这个引擎新：照读，回执里是文件写着的版本", () => {
  const b = encodeDeck(sample());
  b[9] = FORMAT_VERSION[1] + 3;
  assert.deepEqual(decodeDeck(b).report.formatVersion, [FORMAT_VERSION[0], FORMAT_VERSION[1] + 3, FORMAT_VERSION[2]]);
});

test("不认识的记录跳过，回执里报数；认识的照读", () => {
  const good = encodeDeck(sample());
  const extra = new Uint8Array([99, 3, 7, 7, 7]);               // 标签 99、长 3
  const b = new Uint8Array(good.length + extra.length);
  b.set(good); b.set(extra, good.length);
  const { pages, report } = decodeDeck(b);
  assert.equal(report.skipped, 1);
  assert.equal(pages.length, 3);
});

test("同一个 GUID 出现两次 = 坏了", () => {
  const pages = sample();
  pages[2].strokes[0].id = pages[0].strokes[0].id;
  assert.throws(() => decodeDeck(encodeDeck(pages)), (e) => e.reason === "corrupt");
});
