import { bots, chats, personas } from "../store.js";
import { currentText, stripBond, applyMacros } from "../prompt.js";
import { $, esc, avatarHTML, debounce, timeAgo } from "../ui.js";

const PAGE_SIZE = 20;

// Finds text across every story on this browser. Opening a result jumps to
// the message and highlights it.
export async function render(main, [query = ""]) {
  const [allBots, allChats, allPersonas] = await Promise.all([bots.all(), chats.all(), personas.all()]);
  const botById = new Map(allBots.map((b) => [b.id, b]));
  const personaName = (c) => allPersonas.find((p) => p.id === c.personaId)?.name || "You";
  const initial = query; // the router has already decoded it
  const botsWithChats = allBots.filter((b) => allChats.some((c) => c.botId === b.id));

  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1>Search stories</h1>
          <p class="lead">Every message across every story in this browser. Select any result to jump straight to it.</p>
        </div>
      </div>
      <div class="toolbar">
        <label class="search search-page grow"><span class="sr-only">Search all stories</span>
          <input type="search" id="q" value="${esc(initial)}" placeholder="A name, a place, a line you remember" autocomplete="off"></label>
        ${botsWithChats.length > 1 ? `
          <label class="sr-only" for="search-bot">Filter by character</label>
          <select id="search-bot" class="w-auto">
            <option value="">All characters</option>
            ${botsWithChats.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}
          </select>` : ""}
      </div>
      <p class="hint" id="count" aria-live="polite"></p>
      <ul class="list" id="results"></ul>
      <div class="actions" id="more-wrap" style="margin-top:var(--s4)" hidden>
        <button class="btn" type="button" id="more-btn">Show more</button>
      </div>
    </div>`;

  const q = $("#q", main);
  const botFilter = $("#search-bot", main);
  const results = $("#results", main);
  const moreWrap = $("#more-wrap", main);
  const moreBtn = $("#more-btn", main);
  let allHits = [];
  let shown = PAGE_SIZE;

  function snippet(text, at, len) {
    const from = Math.max(0, at - 60);
    const to = Math.min(text.length, at + len + 90);
    return `${from > 0 ? "…" : ""}${esc(text.slice(from, at))}<mark>${esc(text.slice(at, at + len))}</mark>${esc(text.slice(at + len, to))}${to < text.length ? "…" : ""}`;
  }

  const totalMessages = allChats.reduce((n, c) => n + c.messages.length, 0);

  function renderHits(term) {
    const slice = allHits.slice(0, shown);
    results.innerHTML = slice.map(({ c, m, host, speaker, who, text, at }) => {
      const ctx = who === host.name ? `in ${c.title}` : `in ${c.title} with ${host.name}`;
      return `
      <li class="list-item search-hit">
        ${avatarHTML(speaker ? speaker.avatar : null, who, 36)}
        <div class="grow">
          <div class="title">
            <a class="hit-link" href="#/chat/${host.id}/${c.id}?m=${m.id}">${esc(who)}</a>
            <span class="sub-inline">${esc(ctx)} · ${timeAgo(m.at)}</span>
          </div>
          <p class="hit-text">${snippet(text, at, term.length)}</p>
        </div>
        <span class="btn btn-sm" aria-hidden="true">Open</span>
      </li>`;
    }).join("");
    const left = allHits.length - slice.length;
    moreWrap.hidden = left <= 0;
    if (left > 0) moreBtn.textContent = `Show ${Math.min(PAGE_SIZE, left)} more (${left} remaining)`;
  }

  function paint() {
    const term = q.value.trim();
    const filterId = botFilter?.value || "";
    shown = PAGE_SIZE;
    history.replaceState(history.state, "", term ? `#/search?q=${encodeURIComponent(term)}` : "#/search");
    if (term.length < 2) {
      allHits = [];
      results.innerHTML = "";
      moreWrap.hidden = true;
      $("#count", main).textContent = term
        ? "Type at least two letters."
        : allChats.length
          ? `Searching ${totalMessages.toLocaleString()} message${totalMessages === 1 ? "" : "s"} across ${allChats.length} stor${allChats.length === 1 ? "y" : "ies"}.`
          : "No stories to search yet.";
      return;
    }
    const lower = term.toLowerCase();
    allHits = [];
    for (const c of [...allChats].sort((a, b) => b.updatedAt - a.updatedAt)) {
      if (filterId && c.botId !== filterId) continue;
      const host = botById.get(c.botId);
      if (!host) continue;
      for (const m of c.messages) {
        const speaker = m.role === "assistant" ? botById.get(m.botId ?? c.botId) ?? host : null;
        const who = m.role === "chapter" ? "Chapter" : m.role === "narrator" ? "Narrator" : speaker ? speaker.name : personaName(c);
        const text = applyMacros(stripBond(currentText(m)), { char: speaker?.name ?? host.name, user: personaName(c) }).replace(/\s+/g, " ");
        const at = text.toLowerCase().indexOf(lower);
        if (at === -1) continue;
        allHits.push({ c, m, host, speaker, who, text, at });
      }
    }
    $("#count", main).textContent = allHits.length
      ? `${allHits.length.toLocaleString()} message${allHits.length === 1 ? "" : "s"} found`
      : "Nothing found. Try another word.";
    renderHits(term);
  }

  q.addEventListener("input", debounce(paint, 200));
  botFilter?.addEventListener("change", paint);
  moreBtn.addEventListener("click", () => { shown += PAGE_SIZE; renderHits(q.value.trim()); });
  paint();
  q.focus();
}
