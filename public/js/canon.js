// Canon sheet builder: searches the web with DeepSeek, lets the person pick
// the pages to trust, and has the model boil them down into a short sheet of
// checked facts and rules. The sheet lands in the character page's box for the
// person to read and edit; nothing is saved until they save the character.

import { $, $$, esc, openDialog, toast } from "./ui.js";
import { getConnections, getActiveConnection, getSettings } from "./store.js";
import { searchConnection, webSearch } from "./api.js";
import { writeCanonSheet } from "./ai.js";

const SITES = [
  ["", "Anywhere"],
  ["fandom.com", "Fandom wikis"],
  ["wikipedia.org", "Wikipedia"],
];
const PICK_FIRST = 5;

// The site filter is part of the query, and the whole query may be at most
// 128 characters, so the words give way to the filter, never the other way.
export function canonQuery(words, site) {
  const op = site ? ` site:${site}` : "";
  return String(words ?? "").replace(/\s+/g, " ").trim().slice(0, 128 - op.length).trim() + op;
}

export async function openCanonBuilder({ bot, onDone }) {
  const [list, active, settings] = await Promise.all([getConnections(), getActiveConnection(), getSettings()]);
  const conn = searchConnection(list, active);
  const ctrl = new AbortController();
  let results = [];

  const startWords = [bot.name, bot.series].filter((s) => s?.trim()).join(" ");
  const dlg = openDialog(`
    <div class="dialog-body canon-dialog">
      <h2>Build a canon sheet</h2>
      <p class="hint">Searches the web with DeepSeek (about a tenth of a cent a search), then writes a short sheet from the pages you pick. You read it before it is saved.</p>
      ${conn ? "" : `<div class="note" role="note">Web search uses DeepSeek. Add a DeepSeek connection with its key on the
        <a href="#/connection">Connection page</a>. You can keep chatting with any other connection; search picks the DeepSeek one by itself.</div>`}
      <form class="canon-search" id="canon-search">
        <div class="field grow">
          <label for="canon-q">Search for</label>
          <input id="canon-q" type="search" value="${esc(startWords)}" placeholder="Character name and series" autocomplete="off" ${conn ? "" : "disabled"}>
        </div>
        <div class="field">
          <label for="canon-site">Where</label>
          <select id="canon-site" ${conn ? "" : "disabled"}>${SITES.map(([v, l]) => `<option value="${v}"${v === "fandom.com" ? " selected" : ""}>${l}</option>`).join("")}</select>
        </div>
        <button class="btn" type="submit" id="canon-go" ${conn ? "" : "disabled"}>Search</button>
      </form>
      <div class="canon-results" id="canon-results" aria-live="polite"></div>
      <div class="field" id="canon-focus-wrap" hidden>
        <label for="canon-focus">Anything to focus on? <span class="hint-inline">Optional</span></label>
        <input id="canon-focus" type="text" maxlength="200" placeholder="For example: as in the main story, no spoilers past the first arc" autocomplete="off">
      </div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" id="canon-cancel">Cancel</button>
        <button class="btn btn-primary" type="button" id="canon-write" disabled>Write canon sheet</button>
      </div>
    </div>`, { wide: true, label: "Build a canon sheet", onClose: () => ctrl.abort() });

  const box = $("#canon-results", dlg);
  const writeBtn = $("#canon-write", dlg);
  const picked = () => $$("[data-src]", box).filter((c) => c.checked).map((c) => results[Number(c.dataset.src)]);
  const paintCount = () => {
    const n = picked().length;
    writeBtn.disabled = !n;
    writeBtn.textContent = n ? `Write from ${n} page${n === 1 ? "" : "s"}` : "Write canon sheet";
  };

  function paintResults() {
    $("#canon-focus-wrap", dlg).hidden = !results.length;
    if (!results.length) {
      box.innerHTML = `<p class="hint">Nothing found. Try the name alone, or search Anywhere.</p>`;
      paintCount();
      return;
    }
    // The best few start ticked: pages the search scores as relevant first.
    const order = results.map((r, i) => [i, r.score ?? 0]).sort((a, b) => b[1] - a[1]);
    const start = new Set(order.filter(([, s], k) => k < PICK_FIRST && (s >= 1 || order.every(([, x]) => !x))).map(([i]) => i));
    box.innerHTML = `
      <p class="hint">Tick the pages to trust. Leave out pages about other characters, fan theories or spoilers you do not want.</p>
      <div class="canon-scroll"><div class="pick-list">${results.map((r, i) => `
        <label class="pick-card">
          <input type="checkbox" data-src="${i}" ${start.has(i) ? "checked" : ""}>
          <span class="grow">
            <span class="t">${esc(r.title)}</span>
            <small>${esc([r.site || hostOf(r.url), r.date && r.date.slice(0, 10)].filter(Boolean).join(" · "))}</small>
            ${r.snippet ? `<small class="canon-snippet">${esc(r.snippet)}</small>` : ""}
          </span>
        </label>`).join("")}</div></div>`;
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
    try {
      results = await webSearch(conn, { query, count: 10, signal: ctrl.signal });
      paintResults();
    } catch (err) {
      if (err.name !== "AbortError") toast(err.message, "error");
    } finally {
      go.classList.remove("is-loading"); go.disabled = false;
      box.removeAttribute("aria-busy");
    }
  });

  writeBtn.addEventListener("click", async () => {
    const sources = picked();
    if (!sources.length) return;
    writeBtn.classList.add("is-loading"); writeBtn.disabled = true;
    try {
      const sheet = await writeCanonSheet({
        bot, sources, focus: $("#canon-focus", dlg).value,
        model: String(settings.memory?.utilityModel ?? "").trim(), signal: ctrl.signal,
      });
      onDone?.(sheet, sources.map((s) => ({ title: s.title, url: s.url })));
      dlg.close("done");
    } catch (err) {
      if (err.name !== "AbortError") toast(err.message, "error");
      writeBtn.classList.remove("is-loading");
      paintCount();
    }
  });

  if (conn && startWords) $("#canon-search", dlg).requestSubmit();
  else $(conn ? "#canon-q" : "#canon-cancel", dlg)?.focus();
}

export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
