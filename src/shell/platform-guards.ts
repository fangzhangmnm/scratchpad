// platform-guards — ScratchPad 全屏外壳的页面级护栏。
// 系统手势屏蔽（页面缩放、三指、双击选词、长按菜单）的代码只有一份，在引擎里（guardSystemGestures）；
// 引擎对白板那一块已经挂了，全屏外壳的工具条、菜单也要同样的屏蔽，所以这里对整个页面再挂一次。
// 白板工单第 2 件（2026-12-10）之前这些规则直接写在这里；行为不变。
// edited by Claude Opus 5.5 2026-12-10

import { guardSystemGestures } from "../engine/index.js";

export function installPlatformGuards({ onLostPointers }: { onLostPointers?: () => void } = {}): void {
  guardSystemGestures(document);

  // 失焦 / 切后台 → 丢弃所有在途指针。iOS 常吞 pointerup，残留 ghost 会假装多指误撤销。
  if (onLostPointers) {
    window.addEventListener("blur", onLostPointers);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) onLostPointers();
    });
  }
}
