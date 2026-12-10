// 画一笔的纯函数。渲染层画底图、笔工具画正在写的那一笔、宿主的导出，用的都是这一份。
//
// 自动按存的压感数据选路径：
//   uniform (所有 pressure 都 = 1)  → 单条 Path2D 描边 + quadratic 中点平滑
//                                    完全靠浏览器原生 stroke 抗锯齿，最干净
//   variable (有变化)               → 变宽填充丝带 (左右偏移点 + quadratic + 两头圆 cap)
//                                    压感→宽度: (0.3 + 0.7 * p^0.6)，动态范围 ≈3.3x
//
// 压感开关 = 数据层 (写新笔画时 pressure=1)，不是渲染层。
// "ink" 色按传进来的 inkColor 解析（主题换了重画就跟着换）。

import type { InkStroke, ViewTransform } from "../types.js";

export function drawStroke(ctx: CanvasRenderingContext2D, s: InkStroke, viewport: ViewTransform, inkColor: string): void {
  const { tx, ty, scale } = viewport;
  const color = s.color === "ink" ? inkColor : s.color;
  const p = s.points;
  const N = p.length / 3;
  if (N === 0) return;

  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // 屏幕坐标
  const sx = new Float64Array(N);
  const sy = new Float64Array(N);
  let uniform = true;
  for (let i = 0; i < N; i++) {
    sx[i] = p[i*3]   * scale + tx;
    sy[i] = p[i*3+1] * scale + ty;
    if (p[i*3+2] !== 1) uniform = false;
  }

  if (uniform) {
    const lw = Math.max(0.5, s.width * scale);
    if (N === 1) {
      ctx.beginPath();
      ctx.arc(sx[0], sy[0], lw * 0.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(sx[0], sy[0]);
    for (let i = 1; i < N - 1; i++) {
      const mx = (sx[i] + sx[i+1]) * 0.5;
      const my = (sy[i] + sy[i+1]) * 0.5;
      ctx.quadraticCurveTo(sx[i], sy[i], mx, my);
    }
    ctx.lineTo(sx[N-1], sy[N-1]);
    ctx.stroke();
    return;
  }

  // 压感模式：变宽丝带
  const hw = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const pr = Math.max(0.05, Math.min(1, p[i*3+2]));
    hw[i] = Math.max(0.25, s.width * (0.3 + 0.7 * Math.pow(pr, 0.6)) * scale * 0.5);
  }

  if (N === 1) {
    ctx.beginPath();
    ctx.arc(sx[0], sy[0], hw[0], 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const lx = new Float64Array(N), ly = new Float64Array(N);
  const rx = new Float64Array(N), ry = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let dxT, dyT;
    if (i === 0) { dxT = sx[1] - sx[0]; dyT = sy[1] - sy[0]; }
    else if (i === N - 1) { dxT = sx[N-1] - sx[N-2]; dyT = sy[N-1] - sy[N-2]; }
    else { dxT = sx[i+1] - sx[i-1]; dyT = sy[i+1] - sy[i-1]; }
    const len = Math.hypot(dxT, dyT) || 1;
    const nx = -dyT / len, ny = dxT / len;
    lx[i] = sx[i] + nx * hw[i];
    ly[i] = sy[i] + ny * hw[i];
    rx[i] = sx[i] - nx * hw[i];
    ry[i] = sy[i] - ny * hw[i];
  }

  ctx.beginPath();
  ctx.moveTo(lx[0], ly[0]);
  for (let i = 1; i < N - 1; i++) {
    const mx = (lx[i] + lx[i+1]) * 0.5;
    const my = (ly[i] + ly[i+1]) * 0.5;
    ctx.quadraticCurveTo(lx[i], ly[i], mx, my);
  }
  ctx.lineTo(lx[N-1], ly[N-1]);
  ctx.lineTo(rx[N-1], ry[N-1]);
  for (let i = N - 2; i > 0; i--) {
    const mx = (rx[i] + rx[i-1]) * 0.5;
    const my = (ry[i] + ry[i-1]) * 0.5;
    ctx.quadraticCurveTo(rx[i], ry[i], mx, my);
  }
  ctx.lineTo(rx[0], ry[0]);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(sx[0],   sy[0],   hw[0],   0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx[N-1], sy[N-1], hw[N-1], 0, Math.PI * 2);
  ctx.fill();
}
