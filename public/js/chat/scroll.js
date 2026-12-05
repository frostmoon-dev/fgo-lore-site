// Scroll anchor & bottom-pin controller for MoonPaper's chat log.
// Keeps the reader's exact place across Story/Chat mode toggles, look changes,
// orientation/viewport resizes, and returning from screen sleep or another app:
// - At the bottom stays pinned to the latest message.
// - Scrolled up stays anchored to the same message (by data-id) and offset.
import { $, $$ } from "../ui.js";

export function createScrollAnchor({ log, logInner, getMessages, isGone, isEditing, onScrollState }) {
  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  let pinnedToBottom = true;
  let scrollAnchor = null; // { id, index, share } when scrolled up
  let lastLogW = 0;
  let lastLogH = 0;
  let lastScrollH = 0;
  let lastScrollTop = 0;
  let lastUserInteract = 0;
  let restoring = false;
  let restoringRaf = 0;
  let settleRaf = 0;
  let settleTimer = 0;

  // iPhones scroll the whole page up to make room for the keyboard and can
  // leave it there. The chat page never scrolls, so put it back.
  const settlePage = () => setTimeout(() => {
    if (!isGone() && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
  }, 50);

  function emitState() {
    if (!onScrollState) return;
    const dist = Math.max(0, log.scrollHeight - log.scrollTop - log.clientHeight);
    onScrollState({ pinned: pinnedToBottom, distFromBottom: dist });
  }

  function syncScrollMetrics() {
    lastLogW = log.clientWidth;
    lastLogH = log.clientHeight;
    lastScrollH = log.scrollHeight;
    lastScrollTop = log.scrollTop;
    emitState();
  }

  function captureAnchor() {
    const top = log.getBoundingClientRect().top;
    const el = $$(":scope > [data-id]", logInner).find((m) => {
      const r = m.getBoundingClientRect();
      return r.height > 0 && r.bottom > top + 1;
    });
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const share = r.height ? Math.max(0, Math.min(1, (top - r.top) / r.height)) : 0;
    const id = el.dataset.id;
    const index = getMessages().findIndex((m) => m.id === id);
    return { id, index, share };
  }

  function capturePlace() {
    if (pinnedToBottom || nearBottom()) return { bottom: true, anchor: null };
    return { bottom: false, anchor: captureAnchor() ?? scrollAnchor };
  }

  function applyScroll(fn) {
    restoring = true;
    try { fn(); } finally {
      syncScrollMetrics();
      if (restoringRaf) cancelAnimationFrame(restoringRaf);
      restoringRaf = requestAnimationFrame(() => { restoringRaf = 0; restoring = false; });
    }
  }

  const toBottom = ({ smooth = false } = {}) => {
    pinnedToBottom = true;
    scrollAnchor = null;
    if (smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
      emitState();
      return;
    }
    applyScroll(() => { log.scrollTop = log.scrollHeight; });
  };

  function restorePlace(place = { bottom: pinnedToBottom, anchor: scrollAnchor }) {
    if (isGone() || !log.clientHeight) return;
    if (isEditing()) { syncScrollMetrics(); return; }
    if (place.bottom) { toBottom(); return; }
    const a = place.anchor;
    if (!a) { syncScrollMetrics(); return; }
    let el = $(`:scope > [data-id="${CSS.escape(a.id)}"]`, logInner);
    if (!el || el.getBoundingClientRect().height === 0) {
      const items = $$(":scope > [data-id]", logInner).filter((n) => n.getBoundingClientRect().height > 0);
      if (a.index >= 0 && items.length) {
        const msgs = getMessages();
        let best = items[0];
        let bestDist = Infinity;
        for (const item of items) {
          const idx = msgs.findIndex((m) => m.id === item.dataset.id);
          const dist = Math.abs(idx - a.index);
          if (dist < bestDist) { bestDist = dist; best = item; }
        }
        el = best;
      } else {
        el = items[0] ?? null;
      }
    }
    if (!el) { syncScrollMetrics(); return; }
    const share = el.dataset.id === a.id ? a.share : 0;
    applyScroll(() => {
      const after = el.getBoundingClientRect();
      log.scrollTop += after.top + share * after.height - log.getBoundingClientRect().top;
    });
  }

  function cancelSettle() {
    if (settleRaf) { cancelAnimationFrame(settleRaf); settleRaf = 0; }
    if (settleTimer) { clearTimeout(settleTimer); settleTimer = 0; }
  }

  function scheduleRestore({ delay = 0 } = {}) {
    cancelSettle();
    const place = { bottom: pinnedToBottom, anchor: scrollAnchor };
    restorePlace(place);
    settleRaf = requestAnimationFrame(() => {
      settleRaf = 0;
      if (!isGone()) restorePlace(place);
    });
    if (delay > 0) {
      settleTimer = setTimeout(() => {
        settleTimer = 0;
        if (!isGone()) restorePlace(place);
      }, delay);
    }
  }

  function keepPlace(change) {
    const place = capturePlace();
    pinnedToBottom = place.bottom;
    scrollAnchor = place.anchor;
    change();
    attrObserver?.takeRecords();
    restorePlace(place);
  }

  const markUserScroll = () => {
    lastUserInteract = performance.now();
    cancelSettle();
  };
  const onKeyScroll = (e) => {
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) markUserScroll();
  };
  log.addEventListener("wheel", markUserScroll, { passive: true });
  log.addEventListener("touchstart", markUserScroll, { passive: true });
  log.addEventListener("touchmove", markUserScroll, { passive: true });
  log.addEventListener("pointerdown", markUserScroll, { passive: true });
  log.addEventListener("keydown", onKeyScroll);

  const onLogScroll = () => {
    if (isGone() || document.visibilityState === "hidden") return;
    if (restoring && Math.abs(log.scrollTop - lastScrollTop) <= 2) {
      restoring = false;
      return;
    }
    // Ignore browser scroll-clamping events caused by viewport or orientation resizes.
    if (log.clientWidth !== lastLogW || log.clientHeight !== lastLogH) return;
    // Ignore height-reflow scroll shifts unless the user is actively scrolling upward.
    if (log.scrollHeight !== lastScrollH) {
      const userScrollingUp = performance.now() - lastUserInteract < 300 && log.scrollTop < lastScrollTop - 4;
      if (!userScrollingUp) return;
    }
    restoring = false;
    pinnedToBottom = nearBottom();
    scrollAnchor = pinnedToBottom ? null : captureAnchor();
    syncScrollMetrics();
  };
  log.addEventListener("scroll", onLogScroll, { passive: true });

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
    if (isGone() || !log.clientHeight) return;
    const widthChanged = log.clientWidth !== lastLogW;
    const heightChanged = log.clientHeight !== lastLogH;
    const scrollChanged = log.scrollHeight !== lastScrollH;
    if (!widthChanged && !heightChanged && !scrollChanged) return;
    if (isEditing()) { syncScrollMetrics(); return; }
    if (pinnedToBottom) restorePlace({ bottom: true, anchor: null });
    else if (widthChanged) restorePlace({ bottom: false, anchor: scrollAnchor });
    else syncScrollMetrics();
  }) : null;
  ro?.observe(log);
  ro?.observe(logInner);

  // External appearance toggles (e.g. header Light/Dark button) can also reflow text.
  const attrObserver = new MutationObserver(() => {
    if (isGone() || !log.clientHeight) return;
    restorePlace();
  });
  attrObserver.observe(document.documentElement, {
    attributeFilter: [
      "data-theme", "data-palette", "data-season", "data-chat-font",
      "data-chat-layout", "data-chat-narration", "data-chat-text",
      "data-chat-pic", "data-chat-actions", "data-chat-read", "data-chat-sidebar", "data-chat-stage",
    ],
  });

  const onViewportShift = () => {
    if (isGone()) return;
    if ((window.visualViewport?.scale ?? 1) > 1.02) return;
    settlePage();
    scheduleRestore({ delay: 180 });
  };
  const onVisibilityChange = () => {
    if (!isGone() && document.visibilityState === "visible") onViewportShift();
  };
  const onPageShow = () => { if (!isGone()) onViewportShift(); };
  window.addEventListener("orientationchange", onViewportShift);
  window.screen?.orientation?.addEventListener?.("change", onViewportShift);
  window.visualViewport?.addEventListener?.("resize", onViewportShift);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pageshow", onPageShow);

  function cleanup() {
    cancelSettle();
    if (restoringRaf) { cancelAnimationFrame(restoringRaf); restoringRaf = 0; }
    ro?.disconnect();
    attrObserver.disconnect();
    window.removeEventListener("orientationchange", onViewportShift);
    window.screen?.orientation?.removeEventListener?.("change", onViewportShift);
    window.visualViewport?.removeEventListener?.("resize", onViewportShift);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pageshow", onPageShow);
  }

  return {
    nearBottom,
    syncScrollMetrics,
    captureAnchor,
    capturePlace,
    applyScroll,
    toBottom,
    restorePlace,
    scheduleRestore,
    keepPlace,
    cancelSettle,
    settlePage,
    takeAttrRecords: () => attrObserver.takeRecords(),
    isPinned: () => pinnedToBottom,
    setPlace: (place) => { pinnedToBottom = !!place.bottom; scrollAnchor = place.anchor ?? null; },
    setAnchor: (a) => { scrollAnchor = a; pinnedToBottom = false; },
    cleanup,
  };
}
