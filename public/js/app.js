import { seed, onChange, getActiveConnection } from "./store.js";
import { $, $$, esc, confirmDialog, toast } from "./ui.js";
import { registerServiceWorker } from "./install.js";
import { openPalette, goToSettings } from "./palette.js";
import { maybeShowTour } from "./help.js";
import { applyLooks } from "./looks.js";
import { initSync, onSyncChange, getSyncState } from "./sync.js";

// ---------- Routes ----------
// Each view module exports render(main, params) and may return
// { cleanup(), isDirty() } so the router can warn about unsaved changes.
const routes = [
  [/^\/?$/, "home", () => import("./views/home.js")],
  [/^\/bot\/new(?:\?paste)?$/, "home", () => import("./views/bot-edit.js")],
  [/^\/bot\/([^/]+)$/, "home", () => import("./views/bot-edit.js")],
  [/^\/chat\/([^/?]+)(?:\/([^/?]+))?(?:\?m=([^/?]+))?$/, "home", () => import("./views/chat.js")],
  [/^\/search(?:\?q=(.*))?$/, "search", () => import("./views/search.js")],
  [/^\/personas$/, "personas", () => import("./views/personas.js")],
  [/^\/prompt$/, "settings", () => import("./views/prompt.js")],
  [/^\/lore(?:\/([^/]+))?$/, "lore", () => import("./views/lore.js")],
  [/^\/connection$/, "settings", () => import("./views/connection.js")],
  [/^\/settings$/, "settings", () => import("./views/settings.js")],
  [/^\/account(?:\?.*)?$/, "account", () => import("./views/account.js")],
  [/^\/scrapbook\/([^/]+)$/, "home", () => import("./views/scrapbook.js")],
];

// Where the Back button goes when there is no earlier page in this visit.
const parents = [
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
const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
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
  hasRouted = true;
  currentHash = location.hash;
  trackDepth();
  document.title = "MoonPaper";
  current?.cleanup?.();
  current = null;

  const path = decodeURIComponent(location.hash.replace(/^#/, "")) || "/";
  const match = routes.map(([re, nav, load]) => ({ m: path.match(re), nav, load })).find((r) => r.m);
  paintNavPair(path);
  $$("[data-nav]").forEach((a) => a.toggleAttribute("aria-current", false));
  document.body.classList.remove("in-chat");

  if (!match) {
    main.innerHTML = `<div class="wrap page"><div class="empty">
      <img class="spirit-cat" src="logo.png?v=9" alt="" width="96" height="96" aria-hidden="true">
      <h1>Page not found</h1>
      <p>There is nothing at this address.</p><div class="actions"><a class="btn btn-primary" href="#/">Back to Sanctuary</a></div></div></div>`;
    main.focus({ preventScroll: true });
    announceRoute("Page not found");
    return;
  }
  const activeNav = $(`[data-nav="${match.nav}"]`);
  activeNav?.setAttribute("aria-current", "page");
  activeNav?.scrollIntoView({ inline: "center", block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  main.innerHTML = "";
  // Only show a placeholder when loading is slow enough to notice.
  const slow = setTimeout(() => { main.innerHTML = skeletonHTML(match.nav); }, 120);
  try {
    const view = await match.load();
    current = (await view.render(main, match.m.slice(1))) ?? null;
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="wrap page"><div class="note bad" role="alert">${esc(err.message)}</div></div>`;
  }
  clearTimeout(slow);
  main.firstElementChild?.classList.add("route-in");
  if (!path.startsWith("/chat")) window.scrollTo({ top: 0 });
  if (fromNav || document.activeElement === document.body) main.focus({ preventScroll: true });
  const heading = $("h1", main)?.textContent?.trim() || document.title;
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
  $("#nav-back").disabled = path === "/" && depth <= 0;
  $("#nav-home").toggleAttribute("aria-current", path === "/");
  if (path === "/") $("#nav-home").setAttribute("aria-current", "page");
}
$("#nav-back").addEventListener("click", () => {
  if (depth > 0) history.back();
  else location.hash = parentOf(decodeURIComponent(location.hash.replace(/^#/, "")) || "/");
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
new MutationObserver(paintThemeButton).observe(document.documentElement, { attributeFilter: ["data-theme", "data-palette", "data-season"] });
themeBtn.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch { /* private mode */ }
  paintThemeButton();
});
paintThemeButton();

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
    dot.classList.add("off");
    label.textContent = "Connect API";
    el.setAttribute("aria-label", "Connect API — no connection yet. Set one up.");
    el.title = "Connect API — no connection yet. Set one up.";
    return;
  }
  if (lastResult === true) dot.classList.add("on");
  if (lastResult === false) dot.classList.add("off");
  const model = conn.mode === "server" ? (conn.model || "server default") : (conn.model || "no model chosen");
  // "deepseek-ai/DeepSeek-V3" → "DeepSeek-V3": the provider part rarely fits.
  const shortModel = model.split("/").pop();
  label.textContent = shortModel;
  el.setAttribute("aria-label", `${shortModel} — connection ${conn.name}${lastResult === false ? ", last request failed" : ""}. Open connection settings.`);
  el.title = `${conn.name} · ${model}${lastResult === false ? " · last request failed" : ""}`;
}

// ---------- Account & cloud sync indicator in header ----------
function paintAccount(st = getSyncState()) {
  const el = $("#account-btn");
  const foot = $("#footer-storage");
  if (!el) return;
  if (!st.user) {
    el.classList.remove("is-signed-in");
    el.innerHTML = `<svg class="account-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg><span class="account-label">Sign in</span>`;
    el.setAttribute("aria-label", "Sign in to sync across devices");
    el.title = "Sign in to sync across devices";
    if (foot) foot.textContent = "Your bots, chats and keys stay in this browser.";
    return;
  }
  const u = st.user;
  const initial = esc((u.name || u.email || "?").trim().charAt(0).toUpperCase());
  const dotCls = st.status === "syncing" ? "is-syncing" : st.status === "error" ? "is-bad" : st.status === "offline" ? "is-warn" : "is-ok";
  const statusWord = st.status === "syncing" ? "Syncing" : st.status === "error" ? "Sync issue" : st.status === "offline" ? "Offline" : "Synced";
  el.classList.add("is-signed-in");
  el.innerHTML = `<span class="account-pic">${u.avatar ? `<img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer">` : `<span class="account-monogram" aria-hidden="true">${initial}</span>`}<span class="account-dot ${dotCls}" aria-hidden="true"></span></span><span class="account-label">${esc(u.name.split(" ")[0])}</span>`;
  el.setAttribute("aria-label", `${u.name} — ${statusWord}. Open account and sync settings.`);
  el.title = `${u.name} (${u.email || "Signed in"}) · ${statusWord}`;
  const img = $(".account-pic img", el);
  img?.addEventListener("error", () => {
    img.replaceWith(Object.assign(document.createElement("span"), { className: "account-monogram", textContent: initial }));
  });
  if (foot) foot.textContent = `Synced to ${u.email || u.name} · Local copy in this browser.`;
}


// ---------- Boot ----------
onChange((what) => {
  if (what === "connections") lastResult = null;
  if (["connections", "settings", "all"].includes(what)) paintStatus();
});
onSyncChange(paintAccount);
window.addEventListener("hashchange", route);

try {
  await seed();
} catch (err) {
  toast(`Browser storage is unavailable, so nothing will be saved. (${err.message})`, "error", { timeout: 0 });
}
paintStatus();
paintAccount();
await route();
initSync();
// theme-init.js has set the colours and fonts; this adds what needs the page
// itself, like Horror Story's scratched-title filter.
applyLooks();
registerServiceWorker();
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
