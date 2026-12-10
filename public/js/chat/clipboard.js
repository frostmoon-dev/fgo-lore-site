// Clipboard: replies saved from any chat, pasted into the message box of another.
// Saved items live in store.js (one kv record that syncs between devices).
import { $, esc, icon, openDialog, timeAgo, toast } from "../ui.js";
import { getClipboard, removeFromClipboard } from "../store.js";

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whole words only, so "Ann" never touches "Anne", "Annabel" or "Ann-Marie".
const wordRe = (name) => new RegExp(`(?<![\\p{L}\\p{N}_-])${escRe(name)}(?![\\p{L}\\p{N}_]|-\\p{L})`, "gu");
const words = (name) => name.trim().split(/\s+/).filter(Boolean);
const firstName = (name) => words(name)[0] || "";
const lastName = (name) => (words(name).length > 1 ? words(name).at(-1) : "");

// The parts of `from` to look for, longest first, each paired with its
// replacement: the full name, then the first name, then the surname.
// A title like "Mr." or "Dr." is never swapped on its own.
function namePairs(from, to) {
  const pairs = [[from, to]];
  const isTitle = (w) => /\.$/.test(w);
  const f = firstName(from), t = firstName(to);
  if (f !== from && f.length > 1 && f !== t && !isTitle(f)) pairs.push([f, t]);
  const l = lastName(from), lt = lastName(to) || t;
  if (l && l.length > 1 && l !== lt && l !== f) pairs.push([l, lt]);
  return pairs;
}

// "Michael Langdon" → "Cordelia Goode", then "Michael" → "Cordelia", then
// "Langdon" → "Goode", in one pass so a swapped name is never swapped again.
export function swapNames(text, from, to) {
  from = (from || "").trim(); to = (to || "").trim();
  if (!from || !to || from === to) return text;
  const pairs = namePairs(from, to);
  const map = new Map(pairs);
  const re = new RegExp(pairs.map(([n]) => wordRe(n).source).join("|"), "gu");
  return text.replace(re, (m) => map.get(m) ?? m);
}

export function countName(text, from) {
  from = (from || "").trim();
  if (!from) return 0;
  const re = new RegExp(namePairs(from, "\u0000").map(([n]) => wordRe(n).source).join("|"), "gu");
  return (text.match(re) || []).length;
}

/**
 * Opens the clipboard. `current` is the name the swap changes to (this chat's
 * character); `onPaste(text)` puts the chosen text in the message box.
 */
export async function openClipboard({ current, onPaste }) {
  let items = await getClipboard();
  const swappable = (i) => i.fromRole !== "user" && i.from && i.from !== current && countName(i.text, i.from) > 0;

  const dlg = openDialog(`
    <form method="dialog" class="dialog-body clip-dialog">
      <h2>Paste from clipboard</h2>
      <p class="hint">Replies you saved from any chat. Pick one to put it in your message box; nothing is sent until you press Send.</p>
      <label class="check clip-swap" hidden>
        <input type="checkbox" id="clip-swap" checked>
        <span>Swap names<small>Changes the original character's name to ${esc(current)} in what you paste.</small></span>
      </label>
      <div class="clip-scroll"><ul class="clip-list" role="list"></ul></div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" value="cancel">Close</button>
      </div>
    </form>`, { label: "" });
  const list = $(".clip-list", dlg);
  const swapRow = $(".clip-swap", dlg);
  const swapBox = $("#clip-swap", dlg);

  function paint() {
    swapRow.hidden = !items.some(swappable);
    if (!items.length) {
      list.innerHTML = `<li class="clip-empty"><p class="clip-empty-title">Nothing saved yet</p>
        <p class="hint">On any message, open its ⋯ menu and choose Save to clipboard. It shows up here in every chat, on every device you sign in on.</p></li>`;
      return;
    }
    list.innerHTML = items.map((i) => {
      const swaps = swappable(i);
      return `
      <li class="clip-item" data-id="${esc(i.id)}">
        <button type="button" class="clip-use" data-use="${esc(i.id)}">
          <span class="clip-text">${esc(i.text.replace(/\n\s*\n+/g, "\n"))}</span>
          <span class="clip-meta">${esc(i.from || "Unknown")}${i.chatTitle ? ` · ${esc(i.chatTitle)}` : ""} · ${esc(timeAgo(i.savedAt))}${swaps ? `<span class="clip-swap-note"> · ${esc(firstName(i.from))} → ${esc(firstName(current))}</span>` : ""}</span>
        </button>
        <button type="button" class="icon-btn clip-del" data-del="${esc(i.id)}" aria-label="Remove from clipboard" title="Remove">${icon("trash")}</button>
      </li>`;
    }).join("");
  }
  // The swap note on each item follows the checkbox.
  swapBox.addEventListener("change", () => dlg.classList.toggle("no-swap", !swapBox.checked));
  paint();

  list.addEventListener("click", async (e) => {
    const use = e.target.closest("[data-use]");
    const del = e.target.closest("[data-del]");
    if (use) {
      const item = items.find((i) => i.id === use.dataset.use);
      if (!item) return;
      const text = swapBox.checked && swappable(item) ? swapNames(item.text, item.from, current) : item.text;
      dlg.close("ok");
      onPaste(text);
    } else if (del) {
      const id = del.dataset.del;
      const at = items.findIndex((i) => i.id === id);
      await removeFromClipboard(id);
      items = items.filter((i) => i.id !== id);
      paint();
      // Keep keyboard focus in the list: the next item's remove button, or Close.
      const next = $$del(list)[Math.min(at, items.length - 1)];
      (next || $(".dialog-actions .btn", dlg)).focus();
      toast("Removed from clipboard.");
    }
  });
  $(".clip-use", dlg)?.focus();
}

const $$del = (root) => [...root.querySelectorAll("[data-del]")];
