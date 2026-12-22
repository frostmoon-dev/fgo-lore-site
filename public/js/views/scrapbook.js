// A character's living dossier: active timelines & branches, bond arc, how they changed, pinned
// moments, liked replies, journal entries, chapters, and hidden thoughts.
import { bots, chats, personas, getSettings, bondLevels, bondPoints } from "../store.js";
import { currentText, stripBond, applyMacros } from "../prompt.js";
import { liveChapters, standingChanges } from "../memory.js";
import { previewHTML, renderMarkdown } from "../markdown.js";
import { bondChartHTML, wireBondChart } from "../chart.js";
import { $, esc, avatarHTML, timeAgo } from "../ui.js";
import { setBotLook } from "../looks.js";
import { orderChatsWithBranches } from "../chat/utils.js";

const DAY = 86400000;

export async function render(main, [id]) {
  const bot = await bots.get(id);
  if (!bot) {
    main.innerHTML = `<div class="wrap page"><div class="empty">
      <h1>Not found</h1>
      <p>That character may have been deleted.</p><div class="actions"><a class="btn btn-primary" href="#/">Back to Sanctuary</a></div></div></div>`;
    return;
  }
  setBotLook(bot.look);
  const [list, settings, persona] = await Promise.all([chats.forBot(bot.id), getSettings(), personas.active()]);
  const names = { char: bot.name, user: persona?.name || "you" };
  const fill = (t) => applyMacros(t, names);
  const when = (t) => new Date(t).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
  const timeHTML = (t) => `<time datetime="${new Date(t).toISOString()}">${when(t)}</time>`;
  const jump = (c, m) => `#/chat/${bot.id}/${c.id}?m=${m.id}`;

  // ---- Gather ----
  const messages = list.reduce((n, c) => n + c.messages.length, 0);
  const first = Math.min(...list.map((c) => c.createdAt ?? c.messages[0]?.at ?? Date.now()), Date.now());
  // Whole days since the first entry; under one day reads as "today".
  const days = Math.floor((Date.now() - first) / DAY);
  const pinned = list.flatMap((c) => c.messages.filter((m) => m.pinned).map((m) => ({ c, m, at: m.at ?? 0 })));
  const thoughts = list.flatMap((c) => c.messages
    .filter((m) => m.role === "assistant" && (m.botId ?? bot.id) === bot.id && m.meta?.[m.swipeIndex ?? 0]?.thought)
    .map((m) => ({ c, m, text: m.meta[m.swipeIndex ?? 0].thought, at: m.at ?? 0 })));
  const journal = list.flatMap((c) => (c.journal ?? []).map((e) => ({ c, ...e })));
  const chapters = list.flatMap((c) => liveChapters(c).map((ch, i) => ({ c, n: i + 1, text: ch.text, at: c.messages[Math.max(0, ch.to - 1)]?.at ?? 0 })));
  // A liked reply's key is "<message id>:<version>".
  const liked = (bot.liked ?? []).map((e) => {
    const c = list.find((x) => x.id === e.chatId);
    const m = c?.messages.find((x) => x.id === String(e.key ?? "").split(":")[0]);
    return { ...e, c, m };
  });
  const newest = (a, b) => b.at - a.at;
  // The bond, from the chat where it moved most recently.
  const bondOn = settings.bond?.enabled !== false && bot.bondEnabled !== false;
  const bondChat = bondOn ? list.find((c) => bondPoints(c, bot, Number(settings.bond?.start ?? 20)).length > 2) : null;
  const points = bondChat ? bondPoints(bondChat, bot, Number(settings.bond?.start ?? 20)) : [];
  const latestChat = list[0] ?? null;
  const orderedTimelines = orderChatsWithBranches(list);

  const breaks = list.flatMap((c) => c.messages.filter((m) => m.role === "chapter").map((m) => ({ c, m, text: currentText(m), at: m.at ?? 0, label: "Story chapter", full: false })));
  const allChapters = [...chapters.map((ch) => ({ c: ch.c, text: ch.text, at: ch.at, label: `Chapter ${ch.n}`, full: true })), ...breaks].sort(newest);
  const pinnedSorted = [...pinned].sort(newest);
  const likedSorted = [...liked].sort(newest);
  const thoughtsSorted = [...thoughts].sort(newest);
  const journalSorted = [...journal].sort(newest);

  // How they changed, story by story. A branch copies the changes it started with,
  // so each one is told once, in the oldest story that has it.
  const told = new Set();
  const arcs = [...list].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)).map((c) => {
    const place = new Map(c.messages.map((m, i) => [m.id, i]));
    const changes = standingChanges(c.session_memory, c.messages).filter((x) => !told.has(x.id))
      .sort((a, b) => place.get(a.messageId) - place.get(b.messageId))
      .map((x) => ({ ...x, m: c.messages[place.get(x.messageId)] }));
    changes.forEach((x) => told.add(x.id));
    return { c, changes, now: c.session_memory?.character_mind?.stance_toward_user ?? "" };
  }).filter((a) => a.changes.length).sort((a, b) => (b.c.updatedAt ?? 0) - (a.c.updatedAt ?? 0));
  const changeCount = arcs.reduce((n, a) => n + a.changes.length, 0);

  const CAP = 4;
  const item = ({ c, m, text, at, label, full = false }, hidden = false) => {
    const ctx = [label, c?.title].filter(Boolean).join(" in ");
    return `
    <li class="scrap-item"${hidden ? " data-extra hidden" : ""}>
      ${full ? `<div class="scrap-text">${renderMarkdown(fill(text), { quotes: true })}</div>` : `<p class="scrap-text">${previewHTML(fill(text), 320, { quotes: true })}</p>`}
      <div class="scrap-meta-row">
        <p class="scrap-meta">${label ? `${esc(label)} · ` : ""}${c ? `${esc(c.title ?? "A story")} · ` : ""}${at ? timeHTML(at) : ""}</p>
        ${c && m ? `<a class="btn btn-sm btn-quiet" href="${jump(c, m)}">Open in story${ctx ? `<span class="sr-only"> (${esc(ctx)})</span>` : ""}</a>` : ""}
      </div>
    </li>`;
  };
  const cappedList = (arr, renderOne, key) => {
    const more = arr.length > CAP
      ? `<button type="button" class="btn btn-sm btn-quiet scrap-more" data-expand="${key}">Show all ${arr.length}</button>` : "";
    return `<ul class="scrap-list">${arr.map((x, i) => renderOne(x, i >= CAP)).join("")}</ul>${more}`;
  };

  // Told in story order, from how they felt at first to how they feel now. A long
  // one opens on its latest steps.
  const ARC_CAP = 6;
  const whoSaid = (m) => (m.role === "user" ? "You" : m.role === "narrator" ? "Narrator"
    : (m.botId ?? bot.id) === bot.id ? bot.name : "Someone else");
  const arcHTML = ({ c, changes, now }) => {
    const early = Math.max(0, changes.length - ARC_CAP);
    return `<section class="arc" data-arc>
      <h3><a href="#/chat/${bot.id}/${c.id}">${esc(c.title ?? "A story")}</a></h3>
      ${early ? `<button type="button" class="btn btn-sm btn-quiet" data-expand="arc">Show ${early} earlier</button>` : ""}
      <ol class="arc-list">
        ${changes[0].from ? `<li class="arc-end"${early ? " data-extra hidden" : ""}><strong>At first</strong><p>${esc(fill(changes[0].from))}</p></li>` : ""}
        ${changes.map((x, i) => `<li${i < early ? " data-extra hidden" : ""}>
          <p class="arc-text">${esc(fill(x.text))}</p>
          <blockquote class="change-quote"><strong>${esc(whoSaid(x.m))}</strong> ${previewHTML(fill(stripBond(currentText(x.m))), 200, { quotes: true })}</blockquote>
          <div class="scrap-meta-row"><p class="scrap-meta">${x.kept ? "Kept · " : ""}${x.m.at ? timeHTML(x.m.at) : ""}</p>
            <a class="btn btn-sm btn-quiet" href="${jump(c, x.m)}">Open in story<span class="sr-only"> (${esc(fill(x.text))})</span></a></div>
        </li>`).join("")}
        ${now ? `<li class="arc-end"><strong>Now</strong><p>${esc(fill(now))}</p></li>` : ""}
      </ol></section>`;
  };

  const timelinesBody = `
    <ul class="dossier-timelines">
      ${orderedTimelines.map(({ chat: c, depth, childCount }) => {
        const last = c.messages.at(-1);
        const line = last ? previewHTML(fill(stripBond(currentText(last))), 140, { quotes: true }) : "An unopened page.";
        return `<li class="${depth > 0 ? "is-branch" : ""}"${depth > 0 ? ` data-depth="${depth}"` : ""}>
          <a href="#/chat/${bot.id}/${c.id}">
            <div class="dossier-tl-head">
              <strong>${esc(c.title)}</strong>
              <span class="hint">${c.messages.length} entr${c.messages.length === 1 ? "y" : "ies"}${childCount ? ` · ${childCount} branch${childCount === 1 ? "" : "es"}` : ""} · ${timeAgo(c.updatedAt)}</span>
            </div>
            <p class="dossier-tl-preview">${line}</p>
          </a>
        </li>`;
      }).join("")}
    </ul>`;

  const defs = [
    { key: "timelines", group: "timelines", title: "Timelines &amp; branches", count: orderedTimelines.length, counted: true, body: timelinesBody, empty: "Start a story to begin your first timeline." },
    {
      key: "changes", group: "timelines", title: `How ${esc(bot.name)} has changed`, count: changeCount, counted: true,
      body: arcs.map(arcHTML).join(""),
      empty: "When something in a story changes them for good, it is told here with the message that did it.",
    },
    ...(bondOn ? [{
      key: "bond", group: "timelines", title: "The bond", count: points.length ? 1 : 0, counted: false,
      body: `<p class="hint">In ${esc(bondChat?.title ?? "your latest story")}.</p>
        <div data-chart>${bondChartHTML({ id: `scrap-${bot.id}`, name: bot.name, points, levels: bondLevels(bot) })}</div>`,
      empty: "The bond chart fills in as your relationship moves in a story.",
    }] : []),
    {
      key: "pinned", group: "moments", title: "Pinned moments", count: pinnedSorted.length, counted: true,
      body: cappedList(pinnedSorted, (p, h) => item({ ...p, text: stripBond(currentText(p.m)), label: p.m.role === "user" ? "You" : p.m.role === "narrator" ? "Narrator" : bot.name }, h), "pinned"),
      empty: "Pin a message in a story to keep it here and always remembered.",
    },
    {
      key: "liked", group: "moments", title: "Liked replies", count: likedSorted.length, counted: true,
      body: cappedList(likedSorted, (l, h) => item({ c: l.c, m: l.m, text: l.text, at: l.at }, h), "liked"),
      empty: "Tap the heart under replies you love to gather them here.",
    },
    {
      key: "thoughts", group: "chronicle", title: "Things left unsaid", count: thoughtsSorted.length, counted: true,
      body: cappedList(thoughtsSorted, (t, h) => item({ ...t }, h), "thoughts"),
      empty: bot.thoughts ? "Hidden thoughts added after replies gather here." : "Turn on Hidden thoughts in the character editor to collect them.",
    },
    {
      key: "journal", group: "chronicle", title: `${esc(bot.name)}'s journal`, count: journalSorted.length, counted: true,
      body: cappedList(journalSorted, (e, h) => `
        <li class="journal-entry"${h ? " data-extra hidden" : ""}><header><a href="#/chat/${bot.id}/${e.c.id}">${esc(e.c.title ?? "A story")}</a>${timeHTML(e.at)}</header>
          <div class="prose">${renderMarkdown(fill(e.text), { quotes: true })}</div></li>`, "journal"),
      empty: "Private diary entries written between sessions gather here.",
    },
    {
      key: "chapters", group: "chronicle", title: "Chapters", count: allChapters.length, counted: true,
      body: cappedList(allChapters, (ch, h) => item(ch, h), "chapters"),
      empty: "Story chapters and memory summaries appear here as stories grow.",
    },
  ];

  const populated = defs.filter((d) => d.count > 0);
  const ungathered = defs.filter((d) => d.count === 0);
  const groupCount = (g) => populated.filter((d) => d.group === g).length;
  const showTabs = populated.length >= 2;

  main.innerHTML = `
    <div class="wrap page scrapbook">
      <div class="page-head">
        <div class="scrap-head">
          ${avatarHTML(bot.avatar, bot.name, 104)}
          <div>
            ${bot.series ? `<span class="sanctuary-kicker">${esc(bot.series)}</span>` : ""}
            <h1>${esc(bot.name)}</h1>
            ${bot.tagline ? `<p class="dossier-tagline">${esc(bot.tagline)}</p>` : ""}
            <p class="lead">${list.length
              ? `${list.length} timeline${list.length === 1 ? "" : "s"} · ${messages.toLocaleString()} entr${messages === 1 ? "y" : "ies"} · together since ${when(first)} (${days < 1 ? "today" : `${days} day${days === 1 ? "" : "s"}`})`
              : "No memories kept yet. Step into a story to start filling this dossier."}</p>
          </div>
        </div>
        <div class="actions">
          <a class="btn btn-primary" href="${latestChat ? `#/chat/${bot.id}/${latestChat.id}` : `#/chat/${bot.id}`}">${latestChat ? "Step into story" : "Begin story"}</a>
          <a class="btn" href="#/bot/${bot.id}">Edit definition</a>
        </div>
      </div>
      ${!list.length ? `
        <div class="card empty">
          <h2>An untouched dossier</h2>
          <p>Your timelines, branches, bond chart, pinned quotes, and ${esc(bot.name)}'s private journal entries will gather here as your story unfolds.</p>
          <div class="actions"><a class="btn btn-primary" href="#/chat/${bot.id}">Begin first story</a></div>
        </div>` : `
      ${showTabs ? `
        <div class="chips ux-tabbar" id="scrap-tabs" role="tablist" aria-label="Dossier sections">
          <button type="button" class="chip" role="tab" data-sg="all" aria-selected="true" aria-pressed="true">Overview <span class="n">${populated.length}</span></button>
          ${groupCount("timelines") ? `<button type="button" class="chip" role="tab" data-sg="timelines" aria-selected="false" aria-pressed="false">Timelines</button>` : ""}
          ${groupCount("moments") ? `<button type="button" class="chip" role="tab" data-sg="moments" aria-selected="false" aria-pressed="false">Moments <span class="n">${pinnedSorted.length + likedSorted.length}</span></button>` : ""}
          ${groupCount("chronicle") ? `<button type="button" class="chip" role="tab" data-sg="chronicle" aria-selected="false" aria-pressed="false">Chronicle <span class="n">${thoughtsSorted.length + journalSorted.length + allChapters.length}</span></button>` : ""}
        </div>` : ""}
      <div class="scrap-grid">
        ${populated.map((d) => `
          <section class="card scrap-section" id="scrap-${d.key}" data-group="${d.group}" aria-labelledby="scrap-${d.key}-h">
            <h2 class="card-title" id="scrap-${d.key}-h">${d.title}${d.count && d.counted ? ` <span class="n">${d.count}</span>` : ""}</h2>
            ${d.body}
          </section>`).join("")}
        ${ungathered.length ? `
          <details class="more scrap-ungathered">
            <summary>Not gathered yet <span class="count">${ungathered.length} section${ungathered.length === 1 ? "" : "s"}</span></summary>
            <ul class="scrap-empty-list">
              ${ungathered.map((d) => `<li><strong>${d.title}</strong> — <span class="hint">${d.empty}</span></li>`).join("")}
            </ul>
          </details>` : ""}
      </div>`}
    </div>`;

  if (points.length) wireBondChart($("[data-chart]", main), points);
  $("#scrap-tabs", main)?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sg]");
    if (!b) return;
    const g = b.dataset.sg;
    main.querySelectorAll("#scrap-tabs [data-sg]").forEach((t) => {
      const on = t.dataset.sg === g;
      t.setAttribute("aria-selected", String(on));
      t.setAttribute("aria-pressed", String(on));
    });
    main.querySelectorAll(".scrap-section").forEach((sec) => {
      sec.hidden = g !== "all" && sec.dataset.group !== g;
    });
  });
  // Removed when you leave, so each visit doesn't add another copy.
  const listeners = new AbortController();
  main.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-expand]");
    if (!btn) return;
    const sec = btn.closest("[data-arc]") ?? btn.closest(".scrap-section");
    sec?.querySelectorAll("[data-extra]").forEach((el) => { el.hidden = false; });
    btn.remove();
  }, { signal: listeners.signal });
  document.title = `${bot.name} · Dossier · MoonPaper`;
  return { cleanup: () => { listeners.abort(); setBotLook(null); } };
}
