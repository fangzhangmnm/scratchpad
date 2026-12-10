// 守卫：白板引擎（src/engine）不碰本机存储、不联网、不在整个页面上挂监听、不自带 KaTeX、
// 不 import 引擎外面的东西。机械地扫源码（去掉注释之后）。
// created 2026-12-09 by Claude Fable 5.2（白板工单第 1 件）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "engine");

function sources(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...sources(p));
    else if (/\.(ts|js|mjs)$/.test(ent.name)) out.push(p);
  }
  return out;
}

// 去掉 // 和 /* */ 注释（引擎源码里的字符串不含 "//"，够用）
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

const FORBIDDEN = [
  // 本机存储
  [/\bindexedDB\b/, "本机存储：indexedDB"],
  [/\blocalStorage\b/, "本机存储：localStorage"],
  [/\bsessionStorage\b/, "本机存储：sessionStorage"],
  [/\bcaches\s*\./, "本机存储：Cache Storage"],
  [/\bdocument\s*\.\s*cookie\b/, "本机存储：cookie"],
  [/\bnavigator\s*\.\s*storage\b/, "本机存储：navigator.storage"],
  // 联网
  [/\bfetch\s*\(/, "联网：fetch"],
  [/\bXMLHttpRequest\b/, "联网：XMLHttpRequest"],
  [/\bWebSocket\b/, "联网：WebSocket"],
  [/\bEventSource\b/, "联网：EventSource"],
  [/\bsendBeacon\b/, "联网：sendBeacon"],
  [/\bserviceWorker\b/, "联网：service worker"],
  [/\bimport\s*\(/, "联网：动态 import"],
  [/createElement\(\s*["'`](script|link|iframe|img)["'`]/, "联网：注入会去取资源的元素"],
  // 在整个页面上挂监听 / 伸手到自己的元素外面
  [/\b(window|document|globalThis|self)\s*\.\s*(addEventListener|dispatchEvent)\b/, "页面级监听：window / document 上的事件"],
  [/\bvisualViewport\b/, "页面级监听：visualViewport"],
  [/\bdocument\s*\.\s*(body|documentElement|head|getElementById|querySelector|querySelectorAll)\b/, "伸手到引擎自己的元素外面"],
  // KaTeX 由宿主交，引擎不自己去全局上拿
  [/\bwindow\s*\.\s*katex\b/, "自带 KaTeX：window.katex"],
];

test("引擎不碰本机存储、不联网、不在整个页面上挂监听", () => {
  const files = sources(ENGINE);
  assert.ok(files.length >= 5, "src/engine 里应该有引擎的源文件");
  const hits = [];
  for (const f of files) {
    const lines = stripComments(readFileSync(f, "utf8")).split("\n");
    lines.forEach((line, i) => {
      for (const [re, what] of FORBIDDEN) {
        if (re.test(line)) hits.push(`${f.slice(ENGINE.length + 1)}:${i + 1} ${what} → ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(hits, []);
});

test("引擎不 import 引擎外面的东西", () => {
  const hits = [];
  for (const f of sources(ENGINE)) {
    const src = stripComments(readFileSync(f, "utf8"));
    for (const m of src.matchAll(/\bfrom\s+["']([^"']+)["']/g)) {
      const spec = m[1];
      if (!spec.startsWith("./")) hits.push(`${f.slice(ENGINE.length + 1)} import ${spec}`);
    }
  }
  assert.deepEqual(hits, []);
});
