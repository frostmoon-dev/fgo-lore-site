import { seed, onChange, getActiveConnection, getSettings, saveSettings } from "./store.js";
import { $, $$, esc, confirmDialog, toast, storageToast, safeImgSrc } from "./ui.js";
import { registerServiceWorker } from "./install.js";
import { openPalette, goToSettings } from "./palette.js";
import { maybeShowTour } from "./help.js";
import { applyLooks, captureLookSnapshot, applyLookSnapshot, getCustomThemes, setCustomThemes } from "./looks.js";
import { initSync, onSyncChange, getSyncState, takeAuthReturn } from "./sync.js";
import { inject } from "./vendor/analytics.js";

// ---------- Routes ----------
// Each view module exports render(main, params) and may return
// { cleanup(), isDirty() } so the router can warn about unsaved changes.
const routes = [
  [/^\/?$/, "home", "home", () => import("./views/home.js")],
  [/^\/explore(?:\?.*)?$/, "explore", "explore", () => import("./views/explore.js")],
  [/^\/studio(?:\?.*)?$/, "explore", "studio", () => import("./views/studio.js")],
  [/^\/c\/([^/?]+)$/, "explore", "character-public", () => import("./views/character-public.js")],
  [/^\/u\/([^/?]+)$/, "explore", "creator", () => import("./views/creator.js")],
  [/^\/bot\/new(?:\?paste)?$/, "home", "bot-edit", () => import("./views/bot-edit.js")],
  [/^\/bot\/([^/]+)$/, "home", "bot-edit", () => import("./views/bot-edit.js")],
  [/^\/chat\/([^/?]+)(?:\/([^/?]+))?(?:\?m=([^/?]+))?$/, "home", "chat", () => import("./views/chat.js")],
  [/^\/search(?:\?q=(.*))?$/, "search", "search", () => import("./views/search.js")],
  [/^\/personas$/, "personas", "personas", () => import("./views/personas.js")],
  [/^\/prompt$/, "settings", "prompt", () => import("./views/prompt.js")],
  [/^\/lore(?:\/([^/]+))?$/, "lore", "lore", () => import("./views/lore.js")],
  [/^\/connection$/, "settings", "connection", () => import("./views/connection.js")],
  [/^\/settings(?:\/(appearance|chat|story|usage|data))?$/, "settings", "settings", () => import("./views/settings.js")],
  [/^\/account(?:\?.*)?$/, "account", "account", () => import("./views/account.js")],
  [/^\/scrapbook\/([^/]+)$/, "home", "scrapbook", () => import("./views/scrapbook.js")],
];

// Where the Back button goes when there is no earlier page in this visit.
const parents = [
  [/^\/(?:c|u|studio)(?:\/.+)?$/, "#/explore"],
  [/^\/lore\/.+/, "#/lore"],
  [/^\/(?:prompt|connection)$/, "#/settings"],
  [/./, "#/"],
];
const parentOf = (path) => parents.find(([re]) => re.test(path))[1];

// Every history entry made in this visit gets a depth, so Back knows
// whether stepping back stays inside the site or would leave it.
let depth = -1;
function trackDepth() {
  if (Number.isInteger(history.state?.depth)) depth = history.state.depth;
  else { depth += 1; history.replaceState({ ...history.state, depth }, ""); }
}

const main = $("#main");
let current = null;
let currentHash = location.hash;
let skipNext = false;

let hasRouted = false;
let routeSeq = 0;
let lastPageKey = null;
let slideSeq = 0;
const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Page slide between routes, using the browser's view transitions. Only <main>
// moves; the header and footer stay still. Browsers without view transitions,
// and anyone who asks for less motion, keep the plain fade (.route-in).
const canSlide = () => typeof document.startViewTransition === "function" && !prefersReducedMotion() && !document.hidden;
async function slidePage(dir, update) {
  const root = document.documentElement;
  const mine = ++slideSeq;
  const clear = () => { if (mine === slideSeq) delete root.dataset.pageSlide; };
  root.dataset.pageSlide = dir;
  let t;
  try { t = document.startViewTransition(update); }
  catch { clear(); await update(); return null; }
  t.finished.catch(() => {}).finally(clear);
  t.ready.catch(() => {});
  await t.updateCallbackDone.catch(() => {});
  return t;
}
// The character's picture carries over between pages: a card's portrait
// grows into the Dossier or chat avatar, and back again. Both ends are named
// for the one transition only, and only when both are on screen.
let clickedBot = null;
document.addEventListener("click", (e) => {
  const link = e.target.closest?.('a[href^="#/"]');
  clickedBot = link?.closest("[data-bot]")?.dataset.bot ?? null;
}, true);
const botOfPath = (path) => path.match(/^\/(?:chat|scrapbook|bot)\/([^/?]+)/)?.[1] ?? null;
function botPicture(id) {
  if (!id) return null;
  const card = [...main.querySelectorAll("[data-bot]")].find((el) => el.dataset.bot === id);
  const list = [
    card?.querySelector(".portrait, .avatar"),
    main.querySelector(".scrap-head .avatar"),
    main.querySelector(".chat-sidebar-bot .avatar"),
    main.querySelector(".chat-topbar > .avatar"),
  ];
  return list.find((el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  }) ?? null;
}
const SHARED = "shared-picture";

const announceRoute = (text) => {
  const el = $("#route-announce");
  if (!el) return;
  el.textContent = "";
  requestAnimationFrame(() => { el.textContent = text; });
};

// Skip link focuses <main> directly instead of changing location.hash to #main (which would 404).
$(".skip-link")?.addEventListener("click", (e) => {
  e.preventDefault();
  main.focus();
  main.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
});

async function route() {
  if (skipNext) { skipNext = false; return; }
  if (location.hash === "#main") return;
  if (current?.isDirty?.() && location.hash !== currentHash) {
    const leave = await confirmDialog({
      title: "Leave without saving?",
      body: "You have changes that are not saved yet.",
      confirm: "Discard changes", danger: true,
    });
    if (!leave) { skipNext = true; location.hash = currentHash; return; }
  }
  const fromNav = hasRouted && (document.activeElement === document.body || document.activeElement?.closest(".site-header, .site-footer"));
  const firstRoute = !hasRouted;
  hasRouted = true;
  currentHash = location.hash;
  const seq = ++routeSeq;
  setNavOpen(false);
  const prevDepth = depth;
  trackDepth();
  const dir = depth < prevDepth ? "back" : "forward";
  document.title = "MoonPaper";
  current?.cleanup?.();
  current = null;

  const path = decodeURIComponent(location.hash.replace(/^#/, "")) || "/";
  const match = routes.map(([re, nav, view, load]) => ({ m: path.match(re), nav, view, load })).find((r) => r.m);
  paintNavPair(path);
  $$("[data-nav]").forEach((a) => a.toggleAttribute("aria-current", false));
  document.body.classList.remove("in-chat", "kb-open");
  document.body.dataset.view = match ? match.view : "not-found";
  document.documentElement.style.removeProperty("--vvh");
  document.documentElement.style.removeProperty("--vvt");

  if (!match) {
    main.innerHTML = `<div class="wrap page"><div class="empty">
      <h1>Page not found</h1>
      <p>There is nothing at this address.</p><div class="actions"><a class="btn btn-primary" href="#/">Back to Sanctuary</a></div></div></div>`;
    main.focus({ preventScroll: true });
    announceRoute("Page not found");
    return;
  }
  const activeNav = $(`[data-nav="${match.nav}"]`);
  activeNav?.setAttribute("aria-current", "page");
  activeNav?.scrollIntoView({ inline: "center", block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  // Start loading the page's code. If it arrives quickly, the old page
  // slides out and the new one in; if not, show a placeholder as before.
  const loading = match.load();
  const key = path.replace(/\?.*$/, "");
  const animate = !firstRoute && key !== lastPageKey && canSlide()
    && await Promise.race([loading.then(() => true, () => true), wait(150).then(() => false)]);
  const prevPath = lastPageKey;
  lastPageKey = key;
  if (!animate) clickedBot = null;
  if (seq !== routeSeq) return; // a newer navigation took over while this one waited

  const swap = async () => {
    main.innerHTML = "";
    // Only show a placeholder when loading is slow enough to notice, and only
    // while the page has drawn nothing: many pages draw their frame first and
    // then wait for data, and the placeholder must not wipe that frame.
    const slow = setTimeout(() => { if (!main.firstElementChild) main.innerHTML = skeletonHTML(match.nav); }, 120);
    try {
      const view = await loading;
      current = (await view.render(main, match.m.slice(1))) ?? null;
    } catch (err) {
      console.error(err);
      main.innerHTML = `<div class="wrap page"><div class="empty" role="alert">
        <h1>This page didn't open</h1>
        <p>Your stories are still here. Reload to try again.</p>
        <p class="hint">${esc(err.message)}</p>
        <div class="actions"><button type="button" class="btn btn-primary" id="page-reload">Reload</button></div>
      </div></div>`;
      $("#page-reload", main).addEventListener("click", () => location.reload());
    }
    clearTimeout(slow);
    if (!path.startsWith("/chat")) window.scrollTo({ top: 0 });
  };
  if (animate) {
    let job;
    // Whose picture can carry over: the card that was clicked, or the
    // character whose page this is (on the way back).
    const sharedId = clickedBot ?? botOfPath(prevPath ?? "");
    clickedBot = null;
    const from = botPicture(sharedId);
    let to = null;
    if (from) from.style.viewTransitionName = SHARED;
    // The screen holds still while the update runs, so cap that wait: a slow page
    // slides in with whatever it has shown so far and finishes in place.
    const t = await slidePage(dir, async () => {
      await Promise.race([job = swap(), wait(220)]);
      to = from && botPicture(sharedId);
      if (to) to.style.viewTransitionName = SHARED;
    });
    // Names stay until the transition is over, then go, so the next one starts clean.
    const unname = () => { for (const el of [from, to]) if (el) el.style.viewTransitionName = ""; };
    if (t) t.finished.catch(() => {}).finally(unname); else unname();
    await job;
  } else {
    await swap();
    main.firstElementChild?.classList.add("route-in");
  }
  // On the first page load focus stays at the top, so Tab reaches the skip link and nav first.
  if (fromNav || (!firstRoute && document.activeElement === document.body)) main.focus({ preventScroll: true });
  const heading = $("h1", main)?.textContent?.trim() || document.title;
  // Pages that don't name themselves take their heading as the tab title.
  if (document.title === "MoonPaper" && $("h1", main)) document.title = `${heading} · MoonPaper`;
  if (fromNav && heading) announceRoute(heading);
}

function skeletonHTML(nav) {
  const cards = nav === "home"
    ? `<div class="bot-grid" style="margin-top:var(--s6)">${'<span class="skeleton skeleton-card"></span>'.repeat(4)}</div>` : "";
  return `<div class="wrap page" aria-busy="true" aria-label="Loading">
    <span class="skeleton skeleton-title"></span><span class="skeleton skeleton-line"></span>${cards}</div>`;
}

// ---------- Back and Home ----------
// Always in the same place so the header never shifts. Back is only
// disabled on the home page when there is nowhere earlier to go.
function paintNavPair(path) {
  const atRoot = path === "/" && depth <= 0;
  const pair = $("#nav-pair");
  const back = $("#nav-back");
  if (back) back.disabled = atRoot;
  if (pair) pair.hidden = atRoot;
  scheduleNavSync();
}
$("#nav-back").addEventListener("click", () => {
  if (depth > 0) history.back();
  else location.hash = parentOf(decodeURIComponent(location.hash.replace(/^#/, "")) || "/");
});

// ---------- Adaptive hamburger navigation (collapses only when links cannot fit) ----------
const headerEl = $(".site-header");
const headerInner = $(".header-inner");
const mainNav = $("#main-nav");
const mainNavList = mainNav ? $("ul", mainNav) : null;
const navMenuBtn = $("#nav-menu-btn");
let navSyncRaf = 0;

function setNavOpen(open, { restoreFocus = false } = {}) {
  if (!headerEl || !navMenuBtn) return;
  const next = !!open && headerEl.classList.contains("is-nav-collapsed");
  headerEl.classList.toggle("is-nav-open", next);
  navMenuBtn.setAttribute("aria-expanded", String(next));
  navMenuBtn.setAttribute("aria-label", next ? "Close navigation menu" : "Open navigation menu");
  if (!next && restoreFocus) navMenuBtn.focus();
}

function measureNeededNavWidth() {
  if (!headerEl || !mainNavList) return 0;
  headerEl.classList.add("is-nav-measuring");
  const width = Math.ceil(mainNavList.getBoundingClientRect().width);
  headerEl.classList.remove("is-nav-measuring");
  return width;
}

function syncResponsiveNav() {
  if (!headerEl || !headerInner || !mainNav || !mainNavList || !navMenuBtn) return;
  const cs = getComputedStyle(headerInner);
  const contentWidth = headerInner.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  if (contentWidth <= 0) return;
  const needed = measureNeededNavWidth();
  const mobile = window.innerWidth <= 700;
  let available = contentWidth;

  if (!mobile) {
    // Above 700px, the nav shares a single row with the brand and right-hand utilities.
    const gap = parseFloat(cs.columnGap || cs.gap) || 12;
    let others = 0;
    let visibleCount = 0;
    for (const child of headerInner.children) {
      if (child === mainNav || child === navMenuBtn || child.hidden) continue;
      const r = child.getBoundingClientRect();
      if (r.width <= 0) continue;
      others += r.width;
      visibleCount += 1;
    }
    available = contentWidth - others - gap * visibleCount - 8;
  }

  const shouldCollapse = needed > available;
  headerEl.classList.toggle("is-nav-collapsed", shouldCollapse);
  navMenuBtn.hidden = !shouldCollapse;
  if (!shouldCollapse) setNavOpen(false);
}

function scheduleNavSync() {
  if (navSyncRaf) return;
  navSyncRaf = requestAnimationFrame(() => {
    navSyncRaf = 0;
    syncResponsiveNav();
  });
}

if (headerEl && headerInner && mainNav && navMenuBtn) {
  navMenuBtn.addEventListener("click", () => {
    setNavOpen(!headerEl.classList.contains("is-nav-open"));
  });
  mainNav.addEventListener("click", (e) => {
    if (e.target.closest("a")) setNavOpen(false);
  });
  document.addEventListener("click", (e) => {
    if (headerEl.classList.contains("is-nav-open") && !headerEl.contains(e.target)) {
      setNavOpen(false);
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && headerEl.classList.contains("is-nav-open")) {
      e.preventDefault();
      setNavOpen(false, { restoreFocus: true });
    }
  });
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(scheduleNavSync).observe(headerInner);
  }
  window.addEventListener("resize", scheduleNavSync, { passive: true });
  document.fonts?.ready?.then(scheduleNavSync);
  new MutationObserver(scheduleNavSync).observe(document.documentElement, {
    attributeFilter: ["data-palette", "data-site-font", "data-corners"],
  });
}

// The page scrolls focused fields and jump targets clear of the header, so CSS needs its real height.
if (headerEl && window.ResizeObserver) {
  new ResizeObserver(([entry]) => {
    const h = entry.borderBoxSize?.[0]?.blockSize ?? headerEl.offsetHeight;
    if (!headerEl.classList.contains("is-nav-open")) document.documentElement.style.setProperty("--header-h", `${Math.round(h)}px`);
  }).observe(headerEl);
}

// A chip that is half off the side of its row counts as visible to the browser, so tabbing to
// it does not move the row. Bring it in whole. Keyboard only: moving a row under a finger
// would lose the tap.
document.addEventListener("focusin", (e) => {
  if (!e.target.matches?.(":focus-visible")) return;
  const row = e.target.closest?.(".series-filter, .tag-filter, .ux-tabbar");
  if (row && row.scrollWidth > row.clientWidth) e.target.scrollIntoView({ block: "nearest", inline: "nearest" });
});

window.addEventListener("beforeunload", (e) => { if (current?.isDirty?.()) e.preventDefault(); });

// ---------- Theme ----------
const themeBtn = $("#theme-toggle");
function paintThemeButton() {
  const dark = document.documentElement.dataset.theme === "dark";
  const lbl = dark ? "Switch to light theme" : "Switch to dark theme";
  themeBtn.setAttribute("aria-label", lbl);
  themeBtn.title = lbl;
  // The browser bar matches the page, whichever theme and colours are on.
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  $$('meta[name="theme-color"]').forEach((m) => { m.setAttribute("content", bg); m.removeAttribute("media"); });
}
// Settings changes the theme and colours too; follow them from one place.
new MutationObserver(paintThemeButton).observe(document.documentElement, { attributeFilter: ["data-theme", "data-palette"] });
themeBtn.addEventListener("click", () => {
  const root = document.documentElement;
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.classList.add("theme-switching");
  root.dataset.theme = next;
  void root.offsetHeight;
  requestAnimationFrame(() => root.classList.remove("theme-switching"));
  try { localStorage.setItem("theme", next); } catch { /* private mode */ }
  paintThemeButton();
  syncAppearanceIfEnabled();
});
paintThemeButton();

let cachedProfile = null;
let lastAppliedLookAt = Number(localStorage.getItem("lookSyncedAt") || 0);

async function syncAppearanceIfEnabled() {
  try {
    const s = await getSettings();
    if (s.appearance?.syncLooks === false) return;
    const updatedAt = Date.now();
    lastAppliedLookAt = updatedAt;
    try { localStorage.setItem("lookSyncedAt", String(updatedAt)); } catch {}
    await saveSettings({ appearance: { snapshot: captureLookSnapshot(), customThemes: getCustomThemes(), updatedAt } });
  } catch { /* ignore */ }
}

async function refreshProfileAndLooks({ applyRemoteLooks = false } = {}) {
  try {
    const s = await getSettings();
    cachedProfile = s.profile ?? null;
    if (applyRemoteLooks && s.appearance?.syncLooks !== false) {
      if (Array.isArray(s.appearance.customThemes)) {
        setCustomThemes(s.appearance.customThemes);
      }
      if (s.appearance.snapshot && (s.appearance.updatedAt ?? 0) > lastAppliedLookAt) {
        applyLookSnapshot(s.appearance.snapshot);
        lastAppliedLookAt = s.appearance.updatedAt;
        try { localStorage.setItem("lookSyncedAt", String(lastAppliedLookAt)); } catch {}
        paintThemeButton();
      }
    }
  } catch { /* ignore */ }
  paintAccount();
}

// ---------- Connection status in the header ----------
// Views fire "api-status" after each request: true = worked, false = failed.
let lastResult = null;
window.addEventListener("api-status", (e) => { lastResult = e.detail; paintStatus(); });

async function paintStatus() {
  const el = $("#status");
  const conn = await getActiveConnection();
  const dot = $(".status-dot", el);
  const label = $(".label", el);
  dot.className = "status-dot";
  if (!conn) {
    el.hidden = true;
    scheduleNavSync();
    return;
  }
  el.hidden = false;
  if (lastResult === true) dot.classList.add("on");
  if (lastResult === false) dot.classList.add("off");
  const model = conn.mode === "server" ? (conn.model || "server default") : (conn.model || "no model chosen");
  // "deepseek-ai/DeepSeek-V3" → "DeepSeek-V3": the provider part rarely fits.
  const shortModel = model.split("/").pop();
  label.textContent = shortModel;
  el.setAttribute("aria-label", `${shortModel}, connection ${conn.name}${lastResult === false ? ", last request failed" : ""}. Open connection settings.`);
  el.title = `${conn.name} · ${model}${lastResult === false ? " · last request failed" : ""}`;
  scheduleNavSync();
}

// ---------- Account & cloud sync indicator in header ----------
function paintAccount(st = getSyncState()) {
  const el = $("#account-btn");
  const foot = $("#footer-storage");
  if (!el) return;
  const p = cachedProfile || {};
  const customName = (p.displayName || "").trim();
  const customAvatar = safeImgSrc(p.avatar || "");

  if (!st.user) {
    // Signed out: one plain "Sign in" button, with its label on every screen size.
    // The profile belongs to an account, so a local name or picture is not shown here.
    const ico = `<svg class="account-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`;
    el.classList.remove("is-signed-in");
    if (st.configured || !st.ready) {
      el.classList.add("is-guest");
      el.innerHTML = `${ico}<span class="account-label">Sign in</span>`;
      el.setAttribute("aria-label", "Sign in");
      el.title = "Sign in to keep your characters and stories on every device";
    } else {
      // This deployment has no accounts: the button opens the local profile.
      el.classList.remove("is-guest");
      el.innerHTML = `${ico}<span class="account-label">Profile</span>`;
      el.setAttribute("aria-label", "Profile");
      el.title = "Profile";
    }
    if (foot) foot.textContent = "Your characters, stories, and keys stay in this browser.";
    scheduleNavSync();
    return;
  }
  const u = st.user;
  const shownName = customName || u.name || u.email || "Account";
  const shownAvatar = safeImgSrc(customAvatar || u.avatar || "");
  const initial = esc(shownName.trim().charAt(0).toUpperCase() || "?");
  const dotCls = st.status === "syncing" ? "is-syncing" : st.status === "error" ? "is-bad" : st.status === "offline" ? "is-warn" : "is-ok";
  const statusWord = st.status === "syncing" ? "Syncing" : st.status === "error" ? "Sync issue" : st.status === "offline" ? "Offline" : "Synced";
  el.classList.remove("is-guest");
  el.classList.add("is-signed-in");
  el.innerHTML = `<span class="account-pic">${shownAvatar ? `<img src="${esc(shownAvatar)}" alt="" referrerpolicy="no-referrer">` : `<span class="account-monogram" aria-hidden="true">${initial}</span>`}<span class="account-dot ${dotCls}" aria-hidden="true"></span></span><span class="account-label">${esc(shownName.split(" ")[0])}</span>`;
  el.setAttribute("aria-label", `${shownName}, ${statusWord}. Open profile and sync settings.`);
  el.title = `${shownName} (${u.email || "Signed in"}) · ${statusWord}`;
  const img = $(".account-pic img", el);
  img?.addEventListener("error", () => {
    img.replaceWith(Object.assign(document.createElement("span"), { className: "account-monogram", textContent: initial }));
  });
  if (foot) foot.textContent = `Synced to ${u.email || shownName} · Local copy in this browser.`;
  scheduleNavSync();
}


// ---------- Boot ----------
onChange((what) => {
  if (what === "connections") lastResult = null;
  if (["connections", "settings", "all"].includes(what)) paintStatus();
  if (["settings", "all"].includes(what)) refreshProfileAndLooks({ applyRemoteLooks: what === "all" });
});
onSyncChange(paintAccount);
window.addEventListener("hashchange", route);

// Any save that fails where nothing else reports it.
window.addEventListener("unhandledrejection", (e) => {
  if (e.reason?.name !== "StorageError") return;
  e.preventDefault();
  storageToast(e.reason);
});

try {
  await seed();
} catch (err) {
  if (err.full) storageToast(err);
  else toast(`Browser storage is unavailable, so nothing will be saved. (${err.message})`, "error", { timeout: 0 });
}
paintStatus();
await refreshProfileAndLooks({ applyRemoteLooks: false });
// Arriving from a confirm or reset email: sign in from the link first.
const authReturn = await takeAuthReturn().catch(() => null);
if (authReturn) history.replaceState(history.state, "", authReturn);
await route();
initSync();
// theme-init.js has set the colours and fonts before paint; this applies the
// rest of the saved look (custom accents, per-bot looks) now the page exists.
applyLooks();
syncResponsiveNav();
registerServiceWorker();
inject();
maybeShowTour();

// ---------- Command palette ----------
const isMac = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || "");
const shortcut = isMac ? "⌘K" : "Ctrl+K";
const kbd = document.querySelector(".palette-hint kbd");
if (kbd) kbd.textContent = isMac ? "⌘K" : "Ctrl K";
const palBtn = $("#palette-btn");
if (palBtn) {
  palBtn.setAttribute("aria-label", `Search pages, bots, settings and actions (${shortcut})`);
  palBtn.title = `Search everything (${shortcut})`;
}
palBtn.addEventListener("click", openPalette);
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
    e.preventDefault();
    const openPal = document.querySelector("dialog.palette-dialog[open]");
    if (openPal) { openPal.close(); return; }
    if (!document.querySelector("dialog[open]")) openPalette();
  }
});
$("#footer-backup")?.addEventListener("click", (e) => { e.preventDefault(); goToSettings("data"); });

// iOS Safari only shows :active press colours once a touch listener exists.
document.addEventListener("touchstart", () => {}, { passive: true });
