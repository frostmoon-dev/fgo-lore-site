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

  // iOS Safari keeps 100dvh at full screen height while the virtual keyboard
  // slides over the bottom of the page. Track visualViewport so body.in-chat
  // shrinks and pins cleanly inside the visible area above the keyboard.
  const rootStyle = document.documentElement.style;
  let vvRaf = 0;
  const kbTimers = new Set();
  let baselineH = Math.max(window.visualViewport?.height || 0, window.innerHeight);
  let lastOrientW = window.innerWidth;

  function clearViewportVars() {
    rootStyle.removeProperty("--vvh");
    rootStyle.removeProperty("--vvt");
    document.body.classList.remove("kb-open");
  }

  function isFieldFocused() {
    const ae = document.activeElement;
    return !!(ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT" || ae.isContentEditable));
  }

  function syncVisualViewport() {
    if (isGone()) return;
    const vv = window.visualViewport;
    if (!vv || (vv.scale ?? 1) > 1.02) return;
    if (Math.abs(window.innerWidth - lastOrientW) > 80) {
      lastOrientW = window.innerWidth;
      baselineH = Math.max(vv.height, window.innerHeight);
    }
    if (vv.height > baselineH) baselineH = vv.height;

    const isMobile = window.innerWidth <= 900 || matchMedia("(pointer: coarse)").matches;
    const overlayInset = window.innerHeight - vv.height;
    const shrinkInset = baselineH - vv.height;
    const kbOpen = isMobile && (overlayInset > 110 || (isFieldFocused() && shrinkInset > 110));

    if (kbOpen) {
      const h = Math.max(240, Math.round(vv.height));
      const t = Math.max(0, Math.round(vv.offsetTop));
      rootStyle.setProperty("--vvh", `${h}px`);
      rootStyle.setProperty("--vvt", `${t}px`);
      document.body.classList.add("kb-open");
    } else {
      clearViewportVars();
    }
  }

  const scheduleVisualViewport = () => {
    if (vvRaf) return;
    vvRaf = requestAnimationFrame(() => {
      vvRaf = 0;
      syncVisualViewport();
    });
  };

  function scrollEditingIntoView() {
    if (isGone() || !log.clientHeight) return;
    const box = $("#edit-box", logInner);
    if (!box) return;
    const card = box.closest(".msg") ?? box;
    const logRect = log.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const pad = 12;
    if (cardRect.height >= logRect.height - pad * 2) {
      // Taller than the visible log: align the edit header cleanly at the top.
      const delta = cardRect.top - (logRect.top + pad);
      if (Math.abs(delta) > 2) applyScroll(() => { log.scrollTop += delta; });
    } else if (cardRect.bottom > logRect.bottom - pad) {
      applyScroll(() => { log.scrollTop += cardRect.bottom - (logRect.bottom - pad); });
    } else if (cardRect.top < logRect.top + pad) {
      applyScroll(() => { log.scrollTop -= (logRect.top + pad) - cardRect.top; });
    }
  }

  const queueKbCheck = (delay) => {
    const id = setTimeout(() => {
      kbTimers.delete(id);
      syncVisualViewport();
      if (isEditing()) scrollEditingIntoView();
      if (!document.body.classList.contains("kb-open")) settlePage();
    }, delay);
    kbTimers.add(id);
  };

  const onFocusIn = (e) => {
    if (isGone()) return;
    const t = e.target;
    if (!(t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable))) return;
    scheduleVisualViewport();
    queueKbCheck(120);
    queueKbCheck(320);
    if (isEditing()) {
      requestAnimationFrame(() => scrollEditingIntoView());
      return;
    }
    if (pinnedToBottom || nearBottom()) scheduleRestore({ delay: 180 });
  };
  const onFocusOut = () => {
    if (isGone()) return;
    queueKbCheck(80);
    queueKbCheck(280);
  };

  const onViewportShift = () => {
    if (isGone()) return;
    if ((window.visualViewport?.scale ?? 1) > 1.02) return;
    syncVisualViewport();
    if (!document.body.classList.contains("kb-open")) settlePage();
    if (isEditing()) {
      requestAnimationFrame(() => scrollEditingIntoView());
      return;
    }
    scheduleRestore({ delay: 180 });
  };
  const onOrientation = () => {
    if (isGone()) return;
    lastOrientW = window.innerWidth;
    baselineH = Math.max(window.visualViewport?.height || 0, window.innerHeight);
    onViewportShift();
  };
  const onVisibilityChange = () => {
    if (!isGone() && document.visibilityState === "visible") onViewportShift();
  };
  const onPageShow = () => { if (!isGone()) onViewportShift(); };
  window.addEventListener("orientationchange", onOrientation);
  window.screen?.orientation?.addEventListener?.("change", onOrientation);
  window.visualViewport?.addEventListener?.("resize", onViewportShift);
  window.visualViewport?.addEventListener?.("scroll", scheduleVisualViewport);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pageshow", onPageShow);
  syncVisualViewport();

  function cleanup() {
    cancelSettle();
    if (restoringRaf) { cancelAnimationFrame(restoringRaf); restoringRaf = 0; }
    if (vvRaf) { cancelAnimationFrame(vvRaf); vvRaf = 0; }
    kbTimers.forEach((id) => clearTimeout(id));
    kbTimers.clear();
    clearViewportVars();
    ro?.disconnect();
    attrObserver.disconnect();
    window.removeEventListener("orientationchange", onOrientation);
    window.screen?.orientation?.removeEventListener?.("change", onOrientation);
    window.visualViewport?.removeEventListener?.("resize", onViewportShift);
    window.visualViewport?.removeEventListener?.("scroll", scheduleVisualViewport);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", onFocusOut);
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
    scrollEditingIntoView,
    takeAttrRecords: () => attrObserver.takeRecords(),
    isPinned: () => pinnedToBottom,
    setPlace: (place) => { pinnedToBottom = !!place.bottom; scrollAnchor = place.anchor ?? null; },
    setAnchor: (a) => { scrollAnchor = a; pinnedToBottom = false; },
    cleanup,
  };
}
