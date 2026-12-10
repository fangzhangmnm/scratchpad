// 视口诊断（开发期）：iOS 主屏 app 的底部空白条 / 顶部模糊带调查用，菜单里一行数字。
// 调查文档 = 家族根 ai-docs/20261210-ios-standalone-top-blur-bottom-gap-survey.md。
// 只读、不改布局；量 CSS 单位用一个看不见的探针元素。created 2026-12-10 by Claude Opus 5.5

function probe(css: string): number {
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;left:0;top:0;width:0;visibility:hidden;pointer-events:none;" + css;
  document.body.appendChild(el);
  const h = el.getBoundingClientRect().height;
  el.remove();
  return Math.round(h);
}

const launchInner = window.innerHeight;
let firstChangeMs: number | null = null;
const t0 = performance.now();

/** 一行诊断文字。inner = window.innerHeight；首次 = 启动时的 innerHeight 和第一次变化的时刻。 */
export function viewportDiagText(): string {
  const vv = window.visualViewport;
  const mode = matchMedia("(display-mode: fullscreen)").matches ? "fullscreen"
    : matchMedia("(display-mode: standalone)").matches ? "standalone" : "browser";
  const navSa = (navigator as unknown as { standalone?: boolean }).standalone;
  const parts = [
    `inner ${window.innerWidth}×${window.innerHeight}`,
    `screen ${screen.width}×${screen.height}`,
    `vv ${vv ? Math.round(vv.height) + "+" + Math.round(vv.offsetTop) : "-"}`,
    `client ${document.documentElement.clientHeight}`,
    `html ${Math.round(document.documentElement.getBoundingClientRect().height)}`,
    `dvh ${probe("height:100dvh")} svh ${probe("height:100svh")} vh ${probe("height:100vh")} lvh ${probe("height:100lvh")}`,
    `sa↑${probe("height:env(safe-area-inset-top,0px)")} ↓${probe("height:env(safe-area-inset-bottom,0px)")} ←${probe("height:env(safe-area-inset-left,0px)")} →${probe("height:env(safe-area-inset-right,0px)")}`,
    `${mode} nav.standalone=${navSa === undefined ? "-" : String(navSa)}`,
    `启动 inner ${launchInner}` + (firstChangeMs === null ? " 未变" : ` · ${firstChangeMs} ms 后变`),
  ];
  return parts.join(" · ");
}

export function installViewportDiag(target: HTMLElement): () => void {
  const update = () => { target.textContent = viewportDiagText(); };
  const onResize = () => {
    if (firstChangeMs === null && window.innerHeight !== launchInner) firstChangeMs = Math.round(performance.now() - t0);
    update();
  };
  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
  update();
  return update;
}
