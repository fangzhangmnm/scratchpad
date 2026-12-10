// 离线壳的更新：四条检测路径 + 手动检测 + 「刷新」+ 「强制更新（清缓存重启）」。
// 参考 docs/20260529-pwa-update-detection.md (WebPaint 范式)。
//   路径 1: registration.waiting (开机检查)
//   路径 2: updatefound + statechange === "installed"
//   路径 3: SW 主动 postMessage({ type: "asset-updated" })
//   路径 4: visibilitychange / focus / 10min interval → registration.update()

type SetStatus = (text: string, persist?: boolean) => void;

const LOCAL_DEV_HOSTS = new Set(["localhost", "127.0.0.1", "::1", ""]);
// 前缀 = service-worker.js 的壳缓存名 scratchpad-<hash> / scratchpad-boot。
const SHELL_CACHE_PREFIX = "scratchpad-";

let registration: ServiceWorkerRegistration | null = null;

// 优先用模块级 registration (iPad save-to-home-screen 模式下
// navigator.serviceWorker.getRegistration() 偶尔返 undefined)
async function currentRegistration(): Promise<ServiceWorkerRegistration | null | undefined> {
  return registration || await navigator.serviceWorker?.getRegistration();
}

export function installUpdateFlow(els: {
  toast: HTMLElement;
  reload: HTMLElement;
  dismiss: HTMLElement;
  versionLabel: HTMLElement | null;
  setStatus: SetStatus;
}): void {
  const { setStatus } = els;
  const version = window.SCRATCHPAD_VERSION || "v?";
  let dismissed = false;
  const showUpdate = () => { if (!dismissed) els.toast.classList.remove("hidden"); };

  // 版本号：点击 = 手动检测更新
  if (els.versionLabel) {
    els.versionLabel.textContent = version;
    els.versionLabel.addEventListener("click", async () => {
      setStatus("检测更新中…", true);
      try {
        const reg = await currentRegistration();
        if (!reg) { setStatus("Service Worker 未注册"); return; }
        await reg.update();
        setTimeout(() => {
          if (reg.waiting) setStatus("有新版本，点 toast 刷新");
          else setStatus(`已是最新（${version}）`);
        }, 1500);
      } catch (e) {
        const err = e as { message?: string } | null;
        setStatus("检测失败：" + (err?.message || err));
      }
    });
  }

  // 模块顶层 register — 不放 window.load 里 (dynamic import 导致 load 已 fire 完，
  // listener 永不触发；详见 docs/20260529-pwa-update-detection.md §0)
  if ("serviceWorker" in navigator && !LOCAL_DEV_HOSTS.has(location.hostname)) {
    // 路径 3: SW 报告 asset 变了
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data?.type === "asset-updated") showUpdate();
    });

    navigator.serviceWorker.register("./service-worker.js").then((reg) => {
      registration = reg;

      // 路径 1: 开机检查有没有 waiting 的新 SW
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate();

      // 路径 2: 本 session 内装到了新 SW
      reg.addEventListener("updatefound", () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) showUpdate();
        });
      });

      // 路径 4: 主动 poke 浏览器去 check (反 iOS PWA 不主动)
      const pokeUpdate = () => { reg.update().catch(() => {}); };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") pokeUpdate();
      });
      window.addEventListener("focus", pokeUpdate);
      setInterval(pokeUpdate, 10 * 60 * 1000);
    }).catch((err) => {
      console.warn("SW register failed", err);
    });
  }

  // "刷新" 按钮: 推 reg.waiting (不是 controller — 后者是旧 SW，自己已 active，
  // skipWaiting 无意义)。听 controllerchange 后再 reload，让新 SW 接管后从新 cache 服务。
  // 兜底 5s timeout 防 iOS 偶发不 fire controllerchange。
  els.reload.addEventListener("click", async () => {
    const reg = await currentRegistration();
    if (!reg || !reg.waiting) { location.reload(); return; }
    let reloaded = false;
    const doReload = () => { if (reloaded) return; reloaded = true; location.reload(); };
    navigator.serviceWorker.addEventListener("controllerchange", doReload, { once: true });
    reg.waiting.postMessage({ type: "skip-waiting" });
    setTimeout(doReload, 5000);
  });
  els.dismiss.addEventListener("click", () => {
    dismissed = true;
    els.toast.classList.add("hidden");
  });
}

// 强制更新：注销管着当前页面的那个 SW + 清自己前缀（scratchpad-）的缓存后硬重载 (抄 WebPaint menuForcePwaReset)。
// 只清缓存/SW，不动 IndexedDB → 画不会丢。藏在菜单里，误触风险低，故不加二次确认。
// 只动自己的（家族 CLAUDE.md「共享模型库 · 命名与共享规矩」第 2 条；user 2026-10-01「四个项目清缓存修一下」；edited by Claude Fable 5.1 2026-10-01）：
//   家族的 app 几乎都挂在同一个域名下，缓存和 service worker 是按域名算的——「全部注销 / 全部删除」会把兄弟 app 的离线壳、
//   家族共享的模型缓存 pwa-models 一起清掉。
export async function forceUpdate(setStatus: SetStatus): Promise<void> {
  setStatus("清缓存重启中…", true);
  try {
    if (navigator.serviceWorker) {
      const r = await navigator.serviceWorker.getRegistration();
      if (r) await r.unregister().catch(() => {});
    }
    if (typeof caches !== "undefined") {
      const keys = await caches.keys();
      for (const k of keys) { if (k.startsWith(SHELL_CACHE_PREFIX)) await caches.delete(k).catch(() => {}); }
    }
    setTimeout(() => location.reload(), 200);
  } catch (e) {
    const err = e as { message?: string } | null;
    setStatus("清缓存失败：" + (err?.message || err), true);
  }
}
