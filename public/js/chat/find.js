// Collapsible in-chat search bar ("Find in this chat").
// Searches across all messages (expanding earlier pages automatically via onJump).
import { debounce } from "../ui.js";

export function createChatFind({ bar, input, countEl, prevBtn, nextBtn, closeBtn, getMessages, textOf, onJump, onClose }) {
  let matches = [];
  let active = -1;

  function updateUI() {
    const q = input.value.trim();
    if (!q) {
      countEl.textContent = "";
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }
    if (!matches.length) {
      countEl.textContent = "0 matches";
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }
    countEl.textContent = `${active + 1} / ${matches.length}`;
    prevBtn.disabled = matches.length < 2;
    nextBtn.disabled = matches.length < 2;
  }

  function jumpToCurrent() {
    if (active < 0 || !matches[active]) return;
    onJump(matches[active].id);
  }

  function runSearch({ jump = true } = {}) {
    const q = input.value.trim().toLowerCase();
    matches = [];
    active = -1;
    if (q) {
      const msgs = getMessages();
      for (const m of msgs) {
        const hay = m.role === "chapter"
          ? `${m.title ?? ""} ${m.subtitle ?? ""}`
          : textOf(m);
        if (String(hay).toLowerCase().includes(q)) matches.push(m);
      }
      if (matches.length) active = matches.length - 1; // start at most recent match
    }
    updateUI();
    if (jump && active >= 0) jumpToCurrent();
  }

  function step(delta) {
    if (!matches.length) return;
    active = (active + delta + matches.length) % matches.length;
    updateUI();
    jumpToCurrent();
  }

  function open(initial = "") {
    bar.hidden = false;
    if (initial) input.value = initial;
    input.focus();
    input.select();
    runSearch({ jump: !!input.value.trim() });
  }

  function close({ restoreFocus = true } = {}) {
    if (bar.hidden) return;
    bar.hidden = true;
    matches = [];
    active = -1;
    updateUI();
    if (restoreFocus) onClose?.();
  }

  const debouncedSearch = debounce(() => runSearch({ jump: true }), 140);
  input.addEventListener("input", debouncedSearch);
  bar.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); close({ restoreFocus: true }); }
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
  });
  prevBtn.addEventListener("click", () => step(-1));
  nextBtn.addEventListener("click", () => step(1));
  closeBtn.addEventListener("click", () => close({ restoreFocus: true }));

  return {
    open,
    close,
    isOpen: () => !bar.hidden,
    refresh: () => { if (!bar.hidden) runSearch({ jump: false }); },
  };
}
