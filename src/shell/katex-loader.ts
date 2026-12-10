// KaTeX 懒加载（外壳的事：引擎不自带 KaTeX，由宿主交给它；不交也行）。
// vendor 在 src/vendor/katex，运行时注入 <script> + <link>，读 window.katex。

let _katexPromise: Promise<KatexStatic> | null = null;
export function ensureKatex(): Promise<KatexStatic> {
  if (_katexPromise) return _katexPromise;
  _katexPromise = new Promise<KatexStatic>((resolve, reject) => {
    if (!document.getElementById("__katex_css")) {
      const link = document.createElement("link");
      link.id = "__katex_css";
      link.rel = "stylesheet";
      link.href = "./src/vendor/katex/katex.min.css";
      document.head.appendChild(link);
    }
    if (window.katex) { resolve(window.katex); return; }
    const s = document.createElement("script");
    s.src = "./src/vendor/katex/katex.min.js";
    s.onload = () => window.katex ? resolve(window.katex) : reject(new Error("KaTeX 没挂上 window"));
    s.onerror = () => reject(new Error("KaTeX 加载失败"));
    document.head.appendChild(s);
  });
  // 失败了下次还能再试（不把失败的 promise 留着）
  _katexPromise.catch(() => { _katexPromise = null; });
  return _katexPromise;
}
