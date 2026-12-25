import {
  bots, chats, personas, getConnections, seriesGroups,
  getMeta, setMeta, exportAll, markBackedUp, getSettings, bondPoints,
} from "../store.js";
import { whatsNewCardHTML, showWhatsNew, APP_VERSION } from "../help.js";
import { importCardFile, importChubLink } from "../card.js";
import { saveImportedBook, findBookNamed, importLorebookJson, lorebookSummary, readJsonIfLorebook } from "../lorebook-io.js";
import { $, $$, esc, icon, avatarHTML, botCardHTML, lookMarkHTML, lookArt, toast, timeAgo, download, openDialog } from "../ui.js";
import { currentText, stripBond, applyMacros } from "../prompt.js";
import { previewHTML, renderMarkdown } from "../markdown.js";
import { epigraph } from "../looks.js";
import { stagger } from "../motion.js";

function sceneWhisperOf(chat) {
  const txt = chat?.scene?.text ?? "";
  if (!txt) return "";
  const pick = (label) => {
    const m = txt.match(new RegExp(`^\\s*${label}\\s*:\\s*(.+)$`, "im"));
    const v = m ? m[1].trim() : "";
    return !v || /^(unknown|none|n\/a|-|—|\?)$/i.test(v) ? "" : v;
  };
  return [pick("Location"), pick("Time"), pick("Mood")].filter(Boolean).slice(0, 2).join(" · ");
}

export async function render(main) {
  const [allBots, allChats, conns, persona, settings] = await Promise.all([
    bots.all(), chats.all(), getConnections(), personas.active(), getSettings(),
  ]);
  const byId = new Map(allBots.map((b) => [b.id, b]));
  const recent = allChats.filter((c) => byId.has(c.botId) && c.messages.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  // Last time each character's page was open: the newest chat with anything
  // in it, so the card label agrees with "Continue where you left off".
  const lastSeen = new Map();
  for (const c of allChats) if (c.messages.length) lastSeen.set(c.botId, Math.max(lastSeen.get(c.botId) ?? 0, c.updatedAt ?? 0));
  const heroChat = recent[0] ?? null;
  const heroBot = heroChat ? byId.get(heroChat.botId) : null;
  const otherRecent = recent.slice(1);

  // Gather recent journal notes left by characters across stories.
  const letters = allChats
    .filter((c) => byId.has(c.botId) && c.journal?.length)
    .flatMap((c) => {
      const b = byId.get(c.botId);
      return c.journal.map((e, idx) => ({ id: `${c.id}:${idx}`, bot: b, chat: c, text: e.text, at: e.at ?? c.updatedAt }));
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, 3);

  const tags = [...new Set(allBots.flatMap((b) => b.tags))].sort((a, b) => a.localeCompare(b));
  // Series: one per character (the fandom or world), shown as its own filter and as
  // headings on the list. Only offered once some character has one.
  const NONE = "\u0000none";
  const allGroups = seriesGroups(allBots);
  const hasSeries = allGroups.some((g) => g.key);
  const seriesKeyOf = (b) => (b.series ?? "").trim().toLowerCase();

  const steps = [
    { done: conns.length > 0, text: "Connect a model provider", href: "#/connection" },
    { done: !!persona?.name, text: "Choose your persona", href: "#/personas" },
    { done: allChats.some((c) => c.messages.some((m) => m.role === "user")), text: "Begin your first story", href: allBots[0] ? `#/chat/${allBots[0].id}` : "#/bot/new" },
  ];
  const next = steps.find((s) => !s.done);

  const meta = await getMeta();
  const messageCount = allChats.reduce((n, c) => n + c.messages.length, 0);
  const week = 7 * 86400000;
  const needsBackup = messageCount >= 20 && Date.now() > (meta.backupSnoozeUntil ?? 0) &&
    (!meta.lastBackupAt || Date.now() - meta.lastBackupAt > week);
  const newsCard = await whatsNewCardHTML();

  const heroHTML = (() => {
    if (!heroChat || !heroBot) return "";
    const lastMsg = heroChat.messages.at(-1);
    const excerpt = lastMsg
      ? previewHTML(applyMacros(stripBond(currentText(lastMsg)), { char: heroBot.name, user: persona?.name || "You" }), 210, { quotes: true })
      : "An open page waiting for the first word.";
    const whisper = sceneWhisperOf(heroChat);
    const bondOn = settings.bond?.enabled !== false && heroBot.bondEnabled !== false;
    const bondNow = bondOn ? bondPoints(heroChat, heroBot, Number(settings.bond?.start ?? 20)).at(-1)?.label : "";
    const metaBits = [
      heroChat.title,
      `${heroChat.messages.length} entr${heroChat.messages.length === 1 ? "y" : "ies"}`,
      bondNow ? `Bond: ${bondNow}` : "",
      timeAgo(heroChat.updatedAt),
    ].filter(Boolean);
    return `
      <section class="card sanctuary-hero" data-bot="${heroBot.id}" data-art="${lookArt(heroBot.name)}" aria-labelledby="continue-title">
        <span class="look-topper" aria-hidden="true"></span><span class="look-seal" aria-hidden="true"></span>
        <a class="sanctuary-hero-pic" href="#/chat/${heroBot.id}/${heroChat.id}" aria-label="Continue story with ${esc(heroBot.name)}">
          ${avatarHTML(heroBot.avatar, heroBot.name, 80)}${lookMarkHTML(heroChat.updatedAt)}
        </a>
        <div class="sanctuary-hero-body">
          <span class="sanctuary-kicker">Continue where you left off</span>
          <h2 class="sanctuary-hero-title" id="continue-title">${esc(heroBot.name)}</h2>
          <p class="sanctuary-hero-meta">${esc(metaBits.join(" · "))}</p>
          ${whisper ? `<p class="sanctuary-whisper">${icon("map")}<span>${esc(whisper)}</span></p>` : ""}
          <p class="sanctuary-excerpt">${excerpt}</p>
        </div>
        <div class="actions sanctuary-hero-actions">
          <a class="btn btn-primary" href="#/chat/${heroBot.id}/${heroChat.id}">Step back in</a>
          <a class="btn" href="#/scrapbook/${heroBot.id}">Dossier</a>
        </div>
      </section>`;
  })();

  const profile = settings.profile ?? {};
  const studyTitle = (profile.sanctuaryTitle || "").trim() || "Sanctuary";
  const studyLead = profile.showBioOnHome && (profile.bio || "").trim()
    ? profile.bio.trim()
    : "";

  const hasHero = !!heroHTML;
  const showNews = !needsBackup && !!newsCard;

  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1>${esc(studyTitle)}</h1>
          ${(() => { const e = epigraph(); return e ? `<p class="epigraph">“${esc(e.text)}”<span>${esc(e.who)}</span></p>` : ""; })()}
          ${studyLead ? `<p class="lead">${esc(studyLead)}</p>` : ""}
        </div>
        <div class="actions">
          <button class="btn" type="button" id="import" aria-haspopup="dialog">Import</button>
          <a class="btn${hasHero ? "" : " btn-primary"}" href="#/bot/new">New character</a>
        </div>
      </div>

      ${heroHTML}
      ${needsBackup ? `
        <section class="notice-card warn" id="backup-card" aria-labelledby="backup-title">
          <span class="notice-icon" aria-hidden="true">${icon("shield")}</span>
          <div class="grow">
            <h2 class="card-title" id="backup-title">Back up your stories</h2>
            <p class="hint">${meta.lastBackupAt ? `Your last backup was ${timeAgo(meta.lastBackupAt)}.` : "You have not downloaded a local backup yet."}
              Download a JSON copy or sign in to sync your ${messageCount.toLocaleString()} entries automatically.</p>
          </div>
          <div class="actions">
            <button class="btn btn-sm${hasHero ? "" : " btn-primary"}" type="button" id="backup-now">Download backup</button>
            <button class="btn btn-sm btn-quiet" type="button" id="backup-later">Remind me in 3 days</button>
          </div>
        </section>` : ""}
      ${next ? (heroHTML && steps.filter((s) => !s.done).length === 1 ? `
        <div class="setup-ribbon" role="region" aria-label="Next setup step">
          <span class="grow">${esc(next.text)}</span>
          <a class="btn btn-sm" href="${next.href}">Set up</a>
        </div>` : `
        <section class="card setup-card" aria-labelledby="setup-title">
          <span class="look-topper" aria-hidden="true"></span>
          <h2 class="card-title" id="setup-title">Get started</h2>
          <ol class="setup-steps">
            ${steps.map((s, i) => `<li class="${s.done ? "is-done" : ""}">
              <span class="step-mark" aria-hidden="true">${s.done ? icon("check") : i + 1}</span>
              <span class="grow">${esc(s.text)}</span>
              <span class="sr-only">${s.done ? "done" : "still to do"}</span>
              ${s === next ? `<a class="btn btn-sm" href="${s.href}">Continue</a>` : ""}
            </li>`).join("")}
          </ol>
        </section>`) : ""}
      ${showNews ? newsCard : ""}

      ${letters.length ? `
        <details class="more home-disclosure" id="letters-section">
          <summary>Notes left while you were away <span class="count">${letters.length} new</span></summary>
          <div class="letters-grid" id="letters-grid" style="margin-top:var(--s3)">
            ${letters.map((l) => `
              <button type="button" class="letter-card" data-letter="${esc(l.id)}">
                <span class="letter-head">
                  <strong class="letter-from">${esc(l.bot.name)}</strong>
                  <span class="letter-time">${timeAgo(l.at)}</span>
                </span>
                <span class="letter-snippet">${previewHTML(applyMacros(l.text, { char: l.bot.name, user: persona?.name || "You" }), 140, { quotes: true })}</span>
                <span class="letter-foot">From “${esc(l.chat.title)}”</span>
              </button>`).join("")}
          </div>
        </details>` : ""}

      ${otherRecent.length ? `
        <details class="more home-disclosure" id="recent-section">
          <summary>Other open stories <span class="count">${otherRecent.length}</span></summary>
          <ul class="list" id="recent-list" style="margin-top:var(--s3)">
            ${otherRecent.map((c) => {
              const b = byId.get(c.botId);
              return `<li class="list-item">
                <a class="avatar-link" href="#/chat/${b.id}/${c.id}" aria-label="Open story with ${esc(b.name)}" title="Open story">${avatarHTML(b.avatar, b.name, 40)}</a>
                <div class="grow">
                  <div class="title">${esc(b.name)} <span class="sub">· ${esc(c.title)}</span></div>
                  <div class="sub">${previewHTML(applyMacros(stripBond(currentText(c.messages.at(-1))), { char: b.name, user: persona?.name || "You" }))}</div>
                </div>
                <span class="sub">${timeAgo(c.updatedAt)}</span>
                <div class="actions home-story-acts">
                  <a class="btn btn-sm" href="#/chat/${b.id}/${c.id}">Open<span class="sr-only"> story with ${esc(b.name)}</span></a>
                  <button class="btn btn-sm btn-danger" type="button" data-del-chat="${c.id}" aria-label="Delete story with ${esc(b.name)}: ${esc(c.title)}" title="Delete story">${icon("trash")}</button>
                </div>
              </li>`;
            }).join("")}
          </ul>
        </details>` : ""}

      <section class="section" aria-labelledby="bots-title">
        <h2 class="sub" id="bots-title">Your characters</h2>
        <div class="toolbar">
          <div class="field search"><label for="q">Search</label>
            <input type="search" id="q" placeholder="Name, series or tag" autocomplete="off"></div>
          <div class="field"><label for="sort">Sort by</label>
            <select id="sort">
              <option value="updatedAt">Recently edited</option>
              <option value="lastChatAt">Recently visited</option>
              <option value="name">Name A to Z</option>
            </select></div>
          ${tags.length ? `<button type="button" class="btn" id="toggle-tags" aria-expanded="false" aria-controls="tag-filter-bar">Tags <span class="count" id="tag-count" hidden></span></button>` : ""}
        </div>
        ${hasSeries ? `<div class="chips series-filter" role="group" aria-label="Filter by world or series">
          <button type="button" class="chip" data-series="" aria-pressed="true">All <span class="n">${allBots.length}</span></button>
          ${allGroups.map((g) => `<button type="button" class="chip" data-series="${esc(g.key || NONE)}" aria-pressed="false">${esc(g.name || "Standalone")} <span class="n">${g.bots.length}</span></button>`).join("")}
        </div>` : ""}
        ${tags.length ? `<div class="chips tag-filter" id="tag-filter-bar" role="group" aria-label="Filter by tag" hidden>
          ${tags.map((t) => `<button type="button" class="chip" aria-pressed="false" data-tag="${esc(t)}">${esc(t)}</button>`).join("")}
        </div>` : ""}
        <div class="bot-grid" id="grid"></div>
        <p class="sr-only" id="grid-status" aria-live="polite"></p>
      </section>
    </div>`;

  // Letters modal: read the full diary note left by a character and jump back into that story.
  $("#letters-grid", main)?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-letter]");
    if (!btn) return;
    const letter = letters.find((l) => l.id === btn.dataset.letter);
    if (!letter) return;
    const dlg = openDialog(`
      <div class="dialog-body letter-dialog">
        <div class="letter-dialog-head">
          ${avatarHTML(letter.bot.avatar, letter.bot.name, 48)}
          <div>
            <h2>A note from ${esc(letter.bot.name)}</h2>
            <p class="hint">In “${esc(letter.chat.title)}” · ${timeAgo(letter.at)}</p>
          </div>
        </div>
        <div class="prose letter-dialog-body">${renderMarkdown(applyMacros(letter.text, { char: letter.bot.name, user: persona?.name || "You" }), { quotes: true })}</div>
        <div class="dialog-actions">
          <button class="btn btn-ghost" type="button" id="ltr-close">Close</button>
          <a class="btn" href="#/scrapbook/${letter.bot.id}" id="ltr-dossier">Open dossier</a>
          <a class="btn btn-primary" href="#/chat/${letter.bot.id}/${letter.chat.id}" id="ltr-go">Step into story</a>
        </div>
      </div>
    `);
    $("#ltr-close", dlg).addEventListener("click", () => dlg.close());
    $("#ltr-dossier", dlg).addEventListener("click", () => dlg.close());
    $("#ltr-go", dlg).addEventListener("click", () => dlg.close());
  });

  const grid = $("#grid", main);
  const q = $("#q", main);
  const sort = $("#sort", main);
  const activeTags = new Set();
  let activeSeries = "";
  // The series filter lasts for this visit only, so a new visit never opens with characters hidden.
  try { localStorage.removeItem("botSeries"); activeSeries = sessionStorage.getItem("botSeries") ?? ""; } catch { /* private mode */ }
  if (activeSeries && !allGroups.some((g) => (g.key || NONE) === activeSeries)) activeSeries = "";
  const inSeries = (b) => !activeSeries || (activeSeries === NONE ? !seriesKeyOf(b) : seriesKeyOf(b) === activeSeries);

  let lastShown = "";
  function paint(announce = false) {
    const term = q.value.trim().toLowerCase();
    // Tags from other series are hidden, and stop filtering while hidden.
    const shownTags = new Set(allBots.filter(inSeries).flatMap((b) => b.tags));
    $$("[data-tag]", main).forEach((btn) => {
      btn.hidden = !shownTags.has(btn.dataset.tag);
      if (btn.hidden && activeTags.delete(btn.dataset.tag)) btn.setAttribute("aria-pressed", "false");
    });
    $$("[data-series]", main).forEach((btn) => btn.setAttribute("aria-pressed", String((btn.dataset.series || "") === activeSeries)));
    const list = allBots.filter((b) => inSeries(b) &&
      (!term || [b.name, b.tagline, b.series ?? "", ...b.tags].join(" ").toLowerCase().includes(term)) &&
      [...activeTags].every((t) => b.tags.includes(t)));
    const key = sort.value;
    list.sort(key === "name" ? (a, b) => a.name.localeCompare(b.name) : (a, b) => (b[key] ?? 0) - (a[key] ?? 0));
    list.sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite)); // favourites first, order kept within each group

    if (!allBots.length) {
      grid.innerHTML = `<div class="empty span-all">
        <h3>No characters yet</h3>
        <p>Write your first character, or import a character card in PNG or JSON form to begin a story.</p>
        <div class="actions"><a class="btn btn-primary" href="#/bot/new">New character</a></div></div>`;
    } else if (!list.length) {
      grid.innerHTML = `<p class="hint span-all">No characters match. <button class="link-btn" type="button" id="clear">Clear filters</button></p>`;
      $("#clear", grid).addEventListener("click", () => {
        q.value = ""; activeTags.clear(); activeSeries = "";
        $$("[data-tag]", main).forEach((b) => b.setAttribute("aria-pressed", "false"));
        paint(true);
        q.focus();
      });
    } else {
      // Showing every series: a heading over each one, so a large library scans by world.
      // Favourites keep their place at the front, as a section of their own.
      const favs = list.filter((b) => b.favorite);
      let groups = !activeSeries && hasSeries ? seriesGroups(list.filter((b) => !b.favorite)) : [{ key: "", name: "", bots: list }];
      if (!activeSeries && hasSeries && favs.length) groups = [{ key: "\u0000fav", name: "Favourites", bots: favs }, ...groups];
      groups = groups.filter((g) => g.bots.length);
      const heads = groups.length > 1;
      const cardH = heads ? "h4" : "h3";
      grid.innerHTML = groups.map((g) => (heads
        ? `<h3 class="series-head span-all">${esc(g.name || "Standalone")} <span class="n">${g.bots.length}</span></h3>` : "") + g.bots.map((b) => {
          const seenAt = Math.max(b.lastChatAt || 0, lastSeen.get(b.id) ?? 0);
          return botCardHTML(b, { heading: cardH, seenAt, when: seenAt ? timeAgo(seenAt) : "Unopened" });
        }).join("")).join("") +
        // Under series headings it would look like part of the last series; New character is at the top anyway.
        (term || activeTags.size || activeSeries || heads ? "" : `<a class="new-card" href="#/bot/new">New character</a>`);
      // Cards rise in one after another when the set shown changes (first
      // view, a search or a filter), not when a favourite only reorders them.
      const shownKey = list.map((b) => b.id).sort().join();
      if (shownKey !== lastShown) stagger($$(".bot-card", grid));
      lastShown = shownKey;
    }
    // Keep the Tags toggle badge synced with active tags and visible tag availability.
    const tagToggle = $("#toggle-tags", main);
    const tagBar = $("#tag-filter-bar", main);
    if (tagToggle && tagBar) {
      const anyVisible = [...tagBar.querySelectorAll("[data-tag]")].some((b) => !b.hidden);
      tagToggle.hidden = !anyVisible;
      if (!anyVisible) { tagBar.hidden = true; tagToggle.setAttribute("aria-expanded", "false"); }
      const badge = $("#tag-count", main);
      if (badge) { badge.hidden = !activeTags.size; badge.textContent = activeTags.size ? String(activeTags.size) : ""; }
    }
    if (announce) $("#grid-status", main).textContent = `${list.length} of ${allBots.length} characters shown`;
  }

  // Other open stories: delete straight away, with Undo.
  $("#recent-list", main)?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-del-chat]");
    if (!btn) return;
    const gone = allChats.find((c) => c.id === btn.dataset.delChat);
    if (!gone) return;
    const row = btn.closest("li");
    const next = row.nextElementSibling ?? row.previousElementSibling;
    await chats.remove(gone.id);
    row.remove();
    if (!$("#recent-list li", main)) { $("#recent-section", main)?.remove(); q.focus(); }
    else next?.querySelector("[data-del-chat]")?.focus();
    toast(`Deleted “${gone.title}” with ${byId.get(gone.botId)?.name ?? "a character"}.`, "info", {
      action: "Undo", timeout: 8000,
      onAction: async () => { await chats.restore(gone); window.dispatchEvent(new HashChangeEvent("hashchange")); },
    });
  });

  grid.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-fav]");
    if (!btn) return;
    const b = allBots.find((x) => x.id === btn.dataset.fav);
    await bots.setFavorite(b, !b.favorite);
    paint(true);
    $(`[data-fav="${CSS.escape(b.id)}"]`, grid)?.focus();
    toast(b.favorite ? `${b.name} is a favourite. Favourites stay at the front.` : `${b.name} removed from favourites.`);
  });

  $("#backup-now", main)?.addEventListener("click", async (e) => {
    const card = e.currentTarget.closest("section");
    try {
      download(`moonpaper-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportAll({ includeKeys: false }));
    } catch {
      toast("The backup couldn't be made. Your stories are still here. Reload the page and try again.", "error");
      return;
    }
    await markBackedUp().catch(() => {}); // the file is what matters; the date can wait
    card.remove();
    q.focus();
    toast("Backup downloaded. API keys were left out; keep the file somewhere safe.", "ok");
  });
  $("#backup-later", main)?.addEventListener("click", async (e) => {
    const card = e.currentTarget.closest("section");
    await setMeta({ backupSnoozeUntil: Date.now() + 3 * 86400000 });
    card.remove();
    q.focus();
    toast("You will be reminded again in 3 days.");
  });
  $("#news-open", main)?.addEventListener("click", (e) => { e.currentTarget.closest("section").remove(); showWhatsNew(); });
  $("#news-close", main)?.addEventListener("click", async (e) => {
    e.currentTarget.closest("section").remove();
    q.focus();
    await setMeta({ whatsNewSeen: APP_VERSION });
  });

  let announceTimer;
  q.addEventListener("input", () => {
    paint(false);
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      const count = $$(".bot-card", grid).length;
      $("#grid-status", main).textContent = `${count} of ${allBots.length} characters shown`;
    }, 350);
  });
  sort.addEventListener("change", () => {
    try { localStorage.setItem("botSort", sort.value); } catch { /* private mode */ }
    paint(true);
  });
  try { sort.value = localStorage.getItem("botSort") || "updatedAt"; } catch { /* private mode */ }
  $("#toggle-tags", main)?.addEventListener("click", (e) => {
    const bar = $("#tag-filter-bar", main);
    if (!bar) return;
    bar.hidden = !bar.hidden;
    e.currentTarget.setAttribute("aria-expanded", String(!bar.hidden));
  });
  $$("[data-series]", main).forEach((btn) => btn.addEventListener("click", () => {
    activeSeries = btn.dataset.series;
    try { activeSeries ? sessionStorage.setItem("botSeries", activeSeries) : sessionStorage.removeItem("botSeries"); } catch { /* private mode */ }
    paint();
  }));
  $$("[data-tag]", main).forEach((btn) => btn.addEventListener("click", () => {
    const t = btn.dataset.tag;
    activeTags.has(t) ? activeTags.delete(t) : activeTags.add(t);
    btn.setAttribute("aria-pressed", String(activeTags.has(t)));
    paint();
  }));

  // ---------- Import ----------
  // Saves one imported card: the bot, and its lorebook if it came with one.
  async function keep({ bot, lore: entries, bookName = "", world = "" }) {
    let missing = "";
    // A card with no series joins one you already use when a tag names it,
    // e.g. a Chub card tagged "Honkai: Star Rail". The tag then goes.
    if (!bot.series) {
      const known = seriesGroups(await bots.all()).filter((g) => g.key);
      const match = known.find((g) => bot.tags.some((t) => t.trim().toLowerCase() === g.key));
      if (match) { bot.series = match.name; bot.tags = bot.tags.filter((t) => t.trim().toLowerCase() !== match.key); }
    }
    let note = "";
    if (entries.length) {
      const { book, reused } = await saveImportedBook({ name: bookName || `${bot.name} lore`, entries, description: "Came with an imported character card." });
      bot.lorebookIds = [book.id];
      note = reused ? ` and linked to ${book.name}, which you already had` : ` with a lorebook of ${entries.length} ${entries.length === 1 ? "entry" : "entries"}`;
    } else if (world) {
      // The card only names its SillyTavern lorebook.
      const book = await findBookNamed(world);
      if (book) { bot.lorebookIds = [book.id]; note = ` and linked to ${book.name}`; }
      else missing = world;
    }
    await bots.save(bot);
    return { bot, note, missing };
  }
  // Says when a card only names its lorebook, and how to bring the book over.
  const saved = ({ bot, note, missing: m }) => `Imported ${bot.name}${note}.${m
    ? ` It's linked to a SillyTavern lorebook called “${m}” that isn't inside the card. In SillyTavern, open World Info, pick ${m}, export it, then import that file here: it links to ${bot.name} by itself.`
    : ""}`;

  // Several files at once: each one is tried, and every problem is reported.
  async function importFiles(files) {
    files = [...files];
    if (!files.length) return;
    const done = [];
    const books = [];
    for (const file of files) {
      try {
        // A SillyTavern lorebook (or any lorebook file) dropped here too.
        const json = await readJsonIfLorebook(file);
        if (json) { books.push(await importLorebookJson(json, file.name)); continue; }
        done.push(await keep(await importCardFile(file)));
      } catch (err) {
        toast(err.message, "error");
      }
    }
    for (const b of books) toast(lorebookSummary(b), "ok", { timeout: 8000 });
    const waiting = done.filter((d) => d.missing);
    if (done.length === 1) {
      toast(saved(done[0]), "ok", done[0].missing ? { timeout: 15000 } : {});
      if (!books.length) location.hash = `#/bot/${done[0].bot.id}`;
      else window.dispatchEvent(new HashChangeEvent("hashchange"));
    } else if (done.length > 1) {
      toast(`Imported ${done.length} characters: ${done.map((d) => d.bot.name).join(", ")}.`, "ok");
      for (const d of waiting) toast(saved(d), "info", { timeout: 15000 });
      window.dispatchEvent(new HashChangeEvent("hashchange")); // redraw the list
    } else if (books.length) {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  }

  const chooseFiles = () => new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = ".png,.json,application/json,image/png";
    input.onchange = () => resolve(input.files);
    input.click();
  });

  function openImport() {
    const dlg = openDialog(`
      <div class="dialog-body import-dialog">
        <h2>Import a character</h2>
        <section class="import-way" aria-labelledby="imp-file-h">
          <h3 id="imp-file-h">From a card file</h3>
          <p class="hint">PNG or JSON character cards, from Chub, SillyTavern or any site that exports them. SillyTavern lorebook files work here too. You can pick several.</p>
          <button type="button" class="drop-zone" id="imp-drop">
            ${icon("upload")}<span><strong>Choose card files</strong><span class="drop-hint"> or drop them here</span></span>
          </button>
        </section>
        <section class="import-way" aria-labelledby="imp-link-h">
          <h3 id="imp-link-h">From a Chub link</h3>
          <form class="inline-form" id="imp-link-form">
            <label for="imp-link" class="sr-only">Chub character link</label>
            <input type="url" id="imp-link" placeholder="https://chub.ai/characters/…" autocomplete="off" required aria-describedby="imp-link-state">
            <button class="btn btn-primary" type="submit" id="imp-link-go">Import</button>
          </form>
          <p class="hint" id="imp-link-state" aria-live="polite">Paste the address of the character's page.</p>
        </section>
        <section class="import-way" aria-labelledby="imp-paste-h">
          <h3 id="imp-paste-h">Paste a definition</h3>
          <p class="hint">For sites with no card download. Paste the character text you can see, and the model sorts it
            into the right fields without rewriting it.</p>
          <a class="btn" href="#/bot/new?paste" id="imp-paste">Paste a definition</a>
        </section>
        <details class="more import-help">
          <summary>Where do I get character cards?</summary>
          <ol class="steps-list">
            <li>Sites such as Chub share character cards openly. Open a character's page there.</li>
            <li>Use the page's download option and choose PNG or JSON: the card, not the plain picture.</li>
            <li>Import that file here, or paste the page's address above.</li>
          </ol>
          <p class="hint">No card download? Use Paste a definition. If the creator hid the definition, it can't be imported.</p>
        </details>
        <form method="dialog" class="dialog-actions"><button class="btn btn-ghost">Close</button></form>
      </div>`);
    const drop = $("#imp-drop", dlg);
    drop.addEventListener("click", async () => { const files = await chooseFiles(); if (files?.length) { dlg.close(); importFiles(files); } });
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("is-over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); dlg.close(); importFiles(e.dataTransfer.files); });
    $("#imp-paste", dlg).addEventListener("click", () => dlg.close());
    $("#imp-link-form", dlg).addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = $("#imp-link", dlg);
      const btn = $("#imp-link-go", dlg);
      const state = $("#imp-link-state", dlg);
      input.removeAttribute("aria-invalid");
      btn.classList.add("is-loading"); btn.setAttribute("aria-busy", "true");
      state.textContent = "Fetching the card from Chub…";
      state.classList.remove("error-text");
      try {
        const kept = await keep(await importChubLink(input.value));
        dlg.close();
        toast(saved(kept), "ok", kept.missing ? { timeout: 15000 } : {});
        location.hash = `#/bot/${kept.bot.id}`;
      } catch (err) {
        input.setAttribute("aria-invalid", "true");
        state.textContent = err.message;
        state.classList.add("error-text");
        input.focus();
      } finally {
        btn.classList.remove("is-loading"); btn.removeAttribute("aria-busy");
      }
    });
  }
  $("#import", main).addEventListener("click", openImport);

  // Card files dropped anywhere on this page are imported too.
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  let depth = 0;
  const overlay = document.createElement("div");
  overlay.className = "drop-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `<div>${icon("upload")}<p>Drop card files to import them</p></div>`;
  main.append(overlay);
  const onEnter = (e) => { if (!hasFiles(e) || document.querySelector("dialog[open]")) return; depth++; overlay.hidden = false; };
  const onLeave = (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) overlay.hidden = true; };
  const onOver = (e) => { if (hasFiles(e) && !overlay.hidden) e.preventDefault(); };
  const onDrop = (e) => {
    if (!hasFiles(e) || overlay.hidden) return;
    e.preventDefault(); depth = 0; overlay.hidden = true;
    importFiles(e.dataTransfer.files);
  };
  document.addEventListener("dragenter", onEnter);
  document.addEventListener("dragleave", onLeave);
  document.addEventListener("dragover", onOver);
  document.addEventListener("drop", onDrop);

  paint();
  return {
    cleanup() {
      document.removeEventListener("dragenter", onEnter);
      document.removeEventListener("dragleave", onLeave);
      document.removeEventListener("dragover", onOver);
      document.removeEventListener("drop", onDrop);
    },
  };
}
