// Web sources picker: searches the web with DeepSeek, shows the results as
// pick cards, and hands the pages the person ticked to a writer (a canon
// sheet, a whole character, a world lorebook). Ticked pages stay ticked
// across searches, so several searches can feed one write.

import { $, $$, esc, icon, openDialog, toast } from "./ui.js";
import { stagger } from "./motion.js";
import { getConnections, getActiveConnection } from "./store.js";
import { searchConnection, webSearch } from "./api.js";

const SITES = [
  ["", "Anywhere"],
  ["fandom.com", "Fandom wikis"],
  ["wikipedia.org", "Wikipedia"],
];
const PICK_FIRST = 5;

export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

// The site filter is part of the query, and the whole query may be at most
// 128 characters, so the words give way to the filter, never the other way.
export function canonQuery(words, site) {
  const op = site ? ` site:${site}` : "";
  return String(words ?? "").replace(/\s+/g, " ").trim().slice(0, 128 - op.length).trim() + op;
}

// writeLabel names the button; countLabel is used with the page count
// ("Write from 3 pages"). onWrite(sources, { focus, words, signal }) does the writing; when it
// resolves the dialog closes. It throws to keep the dialog open.
export async function openSourcePicker({
  title, intro, startWords = "", placeholder = "Name and series",
  focusPlaceholder = "For example: as in the main story, no spoilers past the first arc",
  writeLabel = "Write", countLabel = "Write", workLabel = "it", count = 10, onWrite, onClose,
}) {
  const [list, active] = await Promise.all([getConnections(), getActiveConnection()]);
  const conn = searchConnection(list, active);
  const ctrl = new AbortController();
  let results = [];
  const kept = new Set(); // urls ticked so far, across searches

  const dlg = openDialog(`
    <div class="dialog-body canon-dialog">
      <h2>${esc(title)}</h2>
      <p class="hint">${esc(intro)} Searches use DeepSeek (about a tenth of a cent each).</p>
      ${conn ? "" : `<div class="note" role="note">${icon("info")}<span>Web search uses DeepSeek. Add a DeepSeek connection with its key on the
        <a href="#/connection">Connection page</a>. You can keep chatting with any other connection; search picks the DeepSeek one by itself.</span></div>`}
      <form class="canon-search" id="canon-search">
        <div class="field grow">
          <label for="canon-q">Search for</label>
          <input id="canon-q" type="search" value="${esc(startWords)}" placeholder="${esc(placeholder)}" autocomplete="off" ${conn ? "" : "disabled"}>
        </div>
        <div class="field">
          <label for="canon-site">Where</label>
          <select id="canon-site" ${conn ? "" : "disabled"}>${SITES.map(([v, l]) => `<option value="${v}"${v === "fandom.com" ? " selected" : ""}>${l}</option>`).join("")}</select>
        </div>
        <button class="btn" type="submit" id="canon-go" ${conn ? "" : "disabled"}>Search</button>
      </form>
      <p class="work-status" id="canon-status" role="status" hidden></p>
      <div class="canon-results" id="canon-results" aria-live="polite"></div>
      <div class="field" id="canon-focus-wrap" hidden>
        <label for="canon-focus">Anything to focus on? <span class="hint-inline">Optional</span></label>
        <input id="canon-focus" type="text" maxlength="200" placeholder="${esc(focusPlaceholder)}" autocomplete="off">
      </div>
      <ol class="work-steps" id="canon-steps" aria-live="polite" hidden></ol>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" id="canon-cancel">Cancel</button>
        <button class="btn btn-primary" type="button" id="canon-write" disabled>${esc(writeLabel)}</button>
      </div>
    </div>`, { wide: true, label: title, onClose: (how) => { ctrl.abort(); onClose?.(how); } });

  const box = $("#canon-results", dlg);
  const status = $("#canon-status", dlg);
  const stepsEl = $("#canon-steps", dlg);
  // What it is doing while you wait, step by step: the wait feels shorter, and
  // you can see it is reading the pages you picked.
  const showSteps = (list, at) => {
    stepsEl.hidden = false;
    stepsEl.innerHTML = list.map((t, i) => `<li class="${i < at ? "is-done" : i === at ? "is-now" : ""}">${i < at ? icon("check") : '<span class="step-dot" aria-hidden="true"></span>'}<span>${esc(t)}</span></li>`).join("");
  };
  const writeBtn = $("#canon-write", dlg);
  const picked = () => $$("[data-src]", box).filter((c) => c.checked).map((c) => results[Number(c.dataset.src)]);
  const paintCount = () => {
    const n = picked().length;
    kept.clear();
    picked().forEach((r) => kept.add(r.url));
    writeBtn.disabled = !n;
    writeBtn.textContent = n ? `${countLabel} from ${n} page${n === 1 ? "" : "s"}` : writeLabel;
  };

  function paintResults(fresh) {
    $("#canon-focus-wrap", dlg).hidden = !results.length;
    if (!results.length) {
      box.innerHTML = `<p class="hint">Nothing found. Try fewer words, or search Anywhere.</p>`;
      paintCount();
      return;
    }
    // Pages ticked in an earlier search stay ticked. On a first search the best
    // few start ticked: pages the search scores as relevant.
    const order = fresh.map((r) => [r, r.score ?? 0]).sort((a, b) => b[1] - a[1]);
    const noScores = order.every(([, x]) => !x);
    const best = new Set(kept.size ? [] : order.filter(([, s], k) => k < PICK_FIRST && (s >= 1 || noScores)).map(([r]) => r.url));
    box.innerHTML = `
      <p class="hint">Tick the pages to trust. Leave out pages about other characters, fan theories or spoilers you do not want.${kept.size ? " Pages you ticked before stay at the top." : ""}</p>
      <div class="canon-scroll"><div class="pick-list">${results.map((r, i) => `
        <label class="pick-card">
          <input type="checkbox" data-src="${i}" ${kept.has(r.url) || best.has(r.url) ? "checked" : ""}>
          <span class="grow">
            <span class="t">${esc(r.title)}</span>
            <small>${esc([r.site || hostOf(r.url), r.date && r.date.slice(0, 10)].filter(Boolean).join(" · "))}</small>
            ${r.snippet ? `<small class="canon-snippet">${esc(r.snippet)}</small>` : ""}
          </span>
        </label>`).join("")}</div></div>`;
    stagger($$(".pick-card", box));
    paintCount();
  }

  box.addEventListener("change", paintCount);
  $("#canon-cancel", dlg).addEventListener("click", () => dlg.close("cancel"));

  $("#canon-search", dlg).addEventListener("submit", async (e) => {
    e.preventDefault();
    const go = $("#canon-go", dlg);
    const query = canonQuery($("#canon-q", dlg).value, $("#canon-site", dlg).value);
    if (!query.replace(/site:\S+/, "").trim()) { $("#canon-q", dlg).focus(); return; }
    go.classList.add("is-loading"); go.disabled = true;
    box.setAttribute("aria-busy", "true");
    const where = SITES.find(([v]) => v === $("#canon-site", dlg).value)?.[1] ?? "Anywhere";
    status.hidden = false;
    status.innerHTML = `<span class="step-dot" aria-hidden="true"></span>Searching ${where === "Anywhere" ? "the web" : where}…`;
    try {
      const fresh = await webSearch(conn, { query, count, signal: ctrl.signal });
      const keep = results.filter((r) => kept.has(r.url));
      results = [...keep, ...fresh.filter((r) => !kept.has(r.url))];
      paintResults(fresh);
      if (!fresh.length && keep.length) toast("No new pages for that search. Your ticked pages are kept.");
    } catch (err) {
      if (err.name !== "AbortError") toast(err.message, "error");
    } finally {
      go.classList.remove("is-loading"); go.disabled = false;
      box.removeAttribute("aria-busy");
      status.hidden = true;
    }
  });

  writeBtn.addEventListener("click", async () => {
    const sources = picked();
    if (!sources.length) return;
    writeBtn.classList.add("is-loading"); writeBtn.disabled = true;
    const steps = [`Reading ${sources.length} page${sources.length === 1 ? "" : "s"}`, `Writing ${workLabel}`];
    showSteps(steps, 0);
    const next = setTimeout(() => showSteps(steps, 1), 900);
    try {
      await onWrite(sources, { focus: $("#canon-focus", dlg).value.trim(), words: $("#canon-q", dlg).value.trim(), signal: ctrl.signal });
      clearTimeout(next);
      dlg.close("done");
    } catch (err) {
      clearTimeout(next);
      stepsEl.hidden = true;
      if (err.name !== "AbortError") toast(err.message, "error");
      writeBtn.classList.remove("is-loading");
      paintCount();
    }
  });

  if (conn && startWords.trim()) $("#canon-search", dlg).requestSubmit();
  else $(conn ? "#canon-q" : "#canon-cancel", dlg)?.focus();
  return dlg;
}
