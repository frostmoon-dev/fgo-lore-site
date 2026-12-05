// A character's living dossier: active timelines & branches, bond arc, pinned
// moments, liked replies, journal entries, chapters, and hidden thoughts.
import { bots, chats, personas, getSettings, bondLevels, bondPoints } from "../store.js";
import { currentText, stripBond, applyMacros } from "../prompt.js";
import { liveChapters } from "../memory.js";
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
      <img class="spirit-cat" src="logo.png?v=9" alt="" width="96" height="96" aria-hidden="true">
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
  const days = Math.max(1, Math.round((Date.now() - first) / DAY));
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

  const section = (key, title, count, body, empty, { counted = true } = {}) => `
    <section class="card scrap-section" id="scrap-${key}" aria-labelledby="scrap-${key}-h">
      <h2 class="card-title" id="scrap-${key}-h">${title}${count && counted ? ` <span class="n">${count}</span>` : ""}</h2>
      ${count ? body : `<p class="hint">${empty}</p>`}
    </section>`;
  const item = ({ c, m, text, at, label, full = false }) => {
    const ctx = [label, c?.title].filter(Boolean).join(" in ");
    return `
    <li class="scrap-item">
      ${full ? `<div class="scrap-text">${renderMarkdown(fill(text), { quotes: true })}</div>` : `<p class="scrap-text">${previewHTML(fill(text), 320, { quotes: true })}</p>`}
      <p class="scrap-meta">${label ? `${esc(label)} · ` : ""}${c ? `${esc(c.title ?? "A story")} · ` : ""}${at ? timeHTML(at) : ""}
        ${c && m ? ` · <a href="${jump(c, m)}">Open in the story${ctx ? `<span class="sr-only"> (${esc(ctx)})</span>` : ""}</a>` : ""}</p>
    </li>`;
  };

  const timelinesBody = `
    <ul class="dossier-timelines">
      ${orderedTimelines.map(({ chat: c, depth, childCount }) => {
        const last = c.messages.at(-1);
        const line = last ? previewHTML(fill(stripBond(currentText(last))), 140, { quotes: true }) : "An unopened page.";
        return `<li class="${depth > 0 ? "is-branch" : ""}"${depth > 0 ? ` data-depth="${depth}"` : ""}>
          <a href="#/chat/${bot.id}/${c.id}">
            <div class="dossier-tl-head">
              <strong>${depth > 0 ? '<span class="branch-glyph" aria-hidden="true">└</span> ' : ""}${esc(c.title)}</strong>
              <span class="hint">${c.messages.length} entr${c.messages.length === 1 ? "y" : "ies"}${childCount ? ` · ${childCount} branch${childCount === 1 ? "" : "es"}` : ""} · ${timeAgo(c.updatedAt)}</span>
            </div>
            <p class="dossier-tl-preview">${line}</p>
          </a>
        </li>`;
      }).join("")}
    </ul>`;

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
              ? `${list.length} timeline${list.length === 1 ? "" : "s"} · ${messages.toLocaleString()} entr${messages === 1 ? "y" : "ies"} · together since ${when(first)} (${days} day${days === 1 ? "" : "s"})`
              : "No memories kept yet. Step into a story to start filling this dossier."}</p>
          </div>
        </div>
        <div class="actions">
          <a class="btn btn-primary" href="${latestChat ? `#/chat/${bot.id}/${latestChat.id}` : `#/chat/${bot.id}`}">${latestChat ? "Step into story →" : "Begin story →"}</a>
          <a class="btn" href="#/bot/${bot.id}">Edit definition</a>
        </div>
      </div>
      ${!list.length ? `
        <div class="card empty">
          <img class="spirit-cat" src="logo.png?v=9" alt="" width="96" height="96" aria-hidden="true">
          <h2>An untouched dossier</h2>
          <p>Your timelines, branches, bond chart, pinned quotes, and ${esc(bot.name)}'s private journal entries will gather here as your story unfolds.</p>
          <div class="actions"><a class="btn btn-primary" href="#/chat/${bot.id}">Begin first story</a></div>
        </div>` : `
      <div class="scrap-grid">
        ${section("timelines", "Timelines &amp; branches", orderedTimelines.length, timelinesBody, "Start a story to begin your first timeline.")}
        ${bondOn ? section("bond", "The bond", points.length ? 1 : 0,
          `<p class="hint">In ${esc(bondChat?.title ?? "your latest story")}.</p>
           <div data-chart>${bondChartHTML({ id: `scrap-${bot.id}`, name: bot.name, points, levels: bondLevels(bot) })}</div>`,
          "The chart fills in as the bond moves in a story.", { counted: false }) : ""}
        ${section("pinned", "Pinned moments", pinned.length,
          `<ul class="scrap-list">${pinned.sort(newest).map((p) => item({ ...p, text: stripBond(currentText(p.m)), label: p.m.role === "user" ? "You" : p.m.role === "narrator" ? "Narrator" : bot.name })).join("")}</ul>`,
          "Pin a message in a story (the pin under it) to keep it here, and always remembered.")}
        ${section("liked", "Liked replies", liked.length,
          `<ul class="scrap-list">${[...liked].sort(newest).map((l) => item({ c: l.c, m: l.m, text: l.text, at: l.at })).join("")}</ul>`,
          "Tap the heart under a reply you love. Liked replies also teach the style you want.")}
        ${section("thoughts", "Things left unsaid", thoughts.length,
          `<ul class="scrap-list">${thoughts.sort(newest).map((t) => item({ ...t })).join("")}</ul>`,
          bot.thoughts ? "Hidden thoughts added after replies gather here." : "Turn on Hidden thoughts in the character editor, and private thoughts will gather here.")}
        ${section("journal", `${esc(bot.name)}'s journal`, journal.length,
          `<ul class="scrap-list">${journal.sort(newest).map((e) => `
            <li class="journal-entry"><header><a href="#/chat/${bot.id}/${e.c.id}">${esc(e.c.title ?? "A story")}</a>${timeHTML(e.at)}</header>
              <div class="prose">${renderMarkdown(fill(e.text), { quotes: true })}</div></li>`).join("")}</ul>`,
          "After a stretch of story, the character writes a short private diary entry when you leave. They gather here.")}
        ${(() => {
          const breaks = list.flatMap((c) => c.messages.filter((m) => m.role === "chapter").map((m) => ({ c, m, text: currentText(m), at: m.at ?? 0, label: "Story chapter", full: false })));
          const allChapters = [...chapters.map((ch) => ({ c: ch.c, text: ch.text, at: ch.at, label: `Chapter ${ch.n}`, full: true })), ...breaks].sort(newest);
          return section("chapters", "Chapters", allChapters.length,
            `<ul class="scrap-list">${allChapters.map((ch) => item(ch)).join("")}</ul>`,
            "Long stories are summed up in chapters by memory, and chapter breaks you add appear here too.");
        })()}
      </div>`}
    </div>`;
  if (points.length) wireBondChart($("[data-chart]", main), points);
  document.title = `${bot.name} · Dossier · MoonPaper`;
  return { cleanup: () => setBotLook(null) };
}
