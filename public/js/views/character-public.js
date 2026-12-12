// Public Published Character Showcase Page (#/c/:slug)
import { getSyncState } from "../sync.js";
import {
  getPublishedBot, toggleBotLike, importPublishedBotToSanctuary,
  postBotComment, deleteBotComment, reportPublishedBot, unpublishBotFromCommunity,
  shareUrlForSlug,
} from "../community.js";
import { cardPng } from "../card.js";
import { renderMarkdown } from "../markdown.js";
import { $, esc, icon, avatarHTML, timeAgo, toast, confirmDialog, openDialog, download, slug as makeFileSlug, safeImgSrc } from "../ui.js";

const RATING_LABELS = { sfw: "Safe for work", mature: "18+ Mature", explicit: "18+ Explicit" };

export async function render(main, [slugParam]) {
  document.title = "Character · MoonPaper";
  main.innerHTML = `<div class="wrap page page-narrow" aria-busy="true">
    <span class="skeleton skeleton-title"></span><span class="skeleton skeleton-line"></span>
  </div>`;

  let data;
  try {
    data = await getPublishedBot({ slug: slugParam });
  } catch (err) {
    main.innerHTML = `<div class="wrap page page-narrow"><div class="empty">
      <h1>Character not found</h1>
      <p>${esc(err.message)}</p>
      <div class="actions"><a class="btn btn-primary" href="#/explore">Back to Explore</a></div>
    </div></div>`;
    return;
  }

  let bot = data.bot;
  let comments = Array.isArray(data.comments) ? data.comments : [];
  const card = bot.card || {};
  const creator = bot.creator || {};
  document.title = `${bot.name} · MoonPaper`;

  function paint() {
    const st = getSyncState();
    const creatorHref = creator.handle ? `#/u/${encodeURIComponent(creator.handle)}` : "";
    const defHidden = !bot.definition_visible && !bot.isOwner;
    const altCount = card.definitionHidden
      ? (card.altGreetingsCount || 0)
      : (Array.isArray(card.altGreetings) ? card.altGreetings.length : 0);
    const loreTitles = card.definitionHidden
      ? (card.bundledLoreTitles || [])
      : (Array.isArray(card.bundledLore) ? card.bundledLore.map((e) => e.title) : []);
    const safeAvatar = safeImgSrc(bot.avatar);

    main.innerHTML = `
      <div class="wrap page page-narrow">
        <div class="comm-crumb">
          <a href="#/explore">${icon("left")} Back to Explore</a>
          ${bot.visibility === "unlisted" ? `<span class="chip">Unlisted link</span>` : ""}
        </div>

        <section class="card comm-hero">
          <div class="comm-hero-media">
            ${safeAvatar
              ? `<img src="${esc(safeAvatar)}" alt="${esc(bot.name)}" referrerpolicy="no-referrer">`
              : `<span class="monogram" aria-hidden="true">${esc((bot.name || "?").charAt(0).toUpperCase())}</span>`}
          </div>
          <div class="comm-hero-body">
            <div class="comm-hero-badges">
              ${bot.series ? `<span class="chip">${esc(bot.series)}</span>` : ""}
              <span class="chip comm-rating is-${esc(bot.content_rating || "sfw")}">${esc(RATING_LABELS[bot.content_rating] || "SFW")}</span>
              ${defHidden ? `<span class="chip">Protected definition</span>` : ""}
            </div>
            <h1 class="comm-hero-title">${esc(bot.name)}</h1>
            <p class="comm-hero-creator">
              Created by ${creatorHref
                ? `<a href="${creatorHref}"><strong>${esc(creator.display_name || `@${creator.handle}`)}</strong> <span class="hint">@${esc(creator.handle)}</span></a>`
                : `<strong>${esc(creator.display_name || "Creator")}</strong>`}
              <span class="hint"> · Updated ${esc(timeAgo(new Date(bot.updated_at).getTime()))}</span>
            </p>
            ${bot.tagline ? `<p class="comm-hero-tagline">${esc(bot.tagline)}</p>` : ""}
            ${bot.tags?.length ? `<div class="comm-tags" style="margin-top:var(--s3)">${bot.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>` : ""}

            <div class="comm-hero-stats">
              <span><strong>${Number(bot.likes_count) || 0}</strong> likes</span>
              <span><strong>${Number(bot.imports_count) || 0}</strong> imports</span>
              <span><strong>~${Number(bot.token_count) || 0}</strong> tokens</span>
              ${bot.lore_count ? `<span><strong>${bot.lore_count}</strong> lore entries</span>` : ""}
              ${altCount ? `<span><strong>+${altCount}</strong> alt openings</span>` : ""}
            </div>

            <div class="actions comm-hero-actions">
              <button type="button" class="btn btn-primary" id="pub-chat">${icon("message")} Chat now</button>
              <button type="button" class="btn" id="pub-save">${icon("download")} Add to Sanctuary</button>
              <button type="button" class="btn${bot.liked ? " is-liked" : ""}" id="pub-like" aria-pressed="${bot.liked ? "true" : "false"}">
                ${icon("heart")} <span id="pub-like-label">${bot.liked ? "Liked" : "Like"}</span>
              </button>
              <button type="button" class="btn btn-quiet" id="pub-share">${icon("share")} Share link</button>
              ${!defHidden ? `<button type="button" class="btn btn-quiet" id="pub-png">PNG card</button>` : ""}
              ${bot.isOwner ? `
                <a class="btn btn-quiet" href="#/bot/${encodeURIComponent(bot.source_bot_id)}">Edit character</a>
                <button type="button" class="btn btn-danger btn-sm" id="pub-unpublish">Unpublish</button>
              ` : `
                <button type="button" class="icon-btn" id="pub-report" title="Report character" aria-label="Report character">${icon("flag")}</button>
              `}
            </div>
          </div>
        </section>

        ${bot.creator_notes ? `
          <section class="card">
            <h2 class="card-title">Creator's notes</h2>
            <div class="prose">${renderMarkdown(bot.creator_notes)}</div>
          </section>` : ""}

        ${card.greeting ? `
          <section class="card">
            <h2 class="card-title">First message</h2>
            <div class="prose comm-greeting">${renderMarkdown(card.greeting, { quotes: true })}</div>
          </section>` : ""}

        <section class="card">
          <details class="more" ${defHidden ? "" : "open"}>
            <summary>Character definition &amp; scenario <span class="count">${defHidden ? "Hidden by creator" : `~${Number(bot.token_count) || 0} tokens`}</span></summary>
            <div style="margin-top:var(--s3)">
              ${defHidden ? `
                <p class="hint">The creator chose to keep this character's internal definition private. You can still click <strong>Chat now</strong> or <strong>Add to Sanctuary</strong> to start a story with them.</p>
              ` : `
                ${card.scenario ? `<h3 class="comm-subhead">Scenario</h3><div class="prose">${renderMarkdown(card.scenario)}</div>` : ""}
                ${card.description ? `<h3 class="comm-subhead">Definition</h3><pre class="comm-def-pre">${esc(card.description)}</pre>` : ""}
                ${card.personality ? `<h3 class="comm-subhead">Personality</h3><p class="hint">${esc(card.personality)}</p>` : ""}
              `}
            </div>
          </details>
          ${loreTitles.length ? `
            <details class="more" style="margin-top:var(--s3)">
              <summary>Bundled world lore <span class="count">${loreTitles.length} ${loreTitles.length === 1 ? "entry" : "entries"}</span></summary>
              <ul class="comm-lore-list" style="margin-top:var(--s3)">
                ${loreTitles.map((t) => `<li>${esc(t)}</li>`).join("")}
              </ul>
            </details>` : ""}
        </section>

        <section class="card" id="comm-comments">
          <h2 class="card-title">Comments <span class="count">${comments.length}</span></h2>
          ${st.user ? `
            <form class="comm-comment-form" id="comment-form">
              <label class="sr-only" for="comment-body">Leave a comment for the creator</label>
              <textarea id="comment-body" rows="2" maxlength="1200" placeholder="Share feedback, favourite scenes, or a thank-you note…"></textarea>
              <div class="actions" style="justify-content:flex-end">
                <button type="submit" class="btn btn-sm btn-primary" id="comment-submit">Post comment</button>
              </div>
            </form>
          ` : `
            <p class="hint" style="margin-bottom:var(--s3)"><a href="#/account">Sign in</a> to leave a comment or star this character.</p>
          `}
          <div class="comm-comment-list" id="comment-list">
            ${comments.length ? comments.map((c) => `
              <article class="comm-comment" data-cid="${esc(c.id)}">
                <div class="comm-comment-head">
                  ${avatarHTML(c.author?.avatar, c.author?.display_name || "Member", 28)}
                  <div>
                    ${c.author?.handle
                      ? `<a class="comm-comment-author" href="#/u/${encodeURIComponent(c.author.handle)}">${esc(c.author.display_name || `@${c.author.handle}`)}</a>`
                      : `<strong class="comm-comment-author">${esc(c.author?.display_name || "Member")}</strong>`}
                    <span class="hint"> · ${esc(timeAgo(new Date(c.created_at).getTime()))}</span>
                  </div>
                  ${c.canDelete ? `<button type="button" class="link-btn comm-comment-del" data-del-comment="${esc(c.id)}">Delete</button>` : ""}
                </div>
                <p class="comm-comment-body">${esc(c.body)}</p>
              </article>`).join("") : `<p class="hint">No comments yet. Be the first to say hello.</p>`}
          </div>
        </section>
      </div>`;

    wireEvents();
  }

  function wireEvents() {
    $("#pub-chat", main)?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Opening story…";
      try {
        const { bot: localBot, loreCount } = await importPublishedBotToSanctuary(bot.id);
        toast(`Added ${localBot.name}${loreCount ? ` (+${loreCount} lore entries)` : ""} to Sanctuary.`, "ok");
        location.hash = `#/chat/${localBot.id}`;
      } catch (err) {
        toast(err.message, "error");
        btn.disabled = false;
        btn.innerHTML = `${icon("message")} Chat now`;
      }
    });

    $("#pub-save", main)?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const { bot: localBot, imports_count, loreCount } = await importPublishedBotToSanctuary(bot.id);
        bot.imports_count = imports_count;
        toast(`Saved ${localBot.name}${loreCount ? ` (+${loreCount} lore entries)` : ""} to Sanctuary.`, "ok");
        paint();
      } catch (err) {
        toast(err.message, "error");
        btn.disabled = false;
      }
    });

    $("#pub-like", main)?.addEventListener("click", async (e) => {
      if (!getSyncState().user) {
        toast("Sign in to like characters.", "info");
        location.hash = "#/account";
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const res = await toggleBotLike(bot.id);
        bot.liked = res.liked;
        bot.likes_count = res.likes_count;
        paint();
      } catch (err) {
        toast(err.message, "error");
        btn.disabled = false;
      }
    });

    $("#pub-share", main)?.addEventListener("click", async () => {
      const shareUrl = shareUrlForSlug(bot.slug);
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast("Share link copied to clipboard.", "ok");
      } catch {
        toast(shareUrl);
      }
    });

    $("#pub-png", main)?.addEventListener("click", async () => {
      try {
        const png = await cardPng(card, card.bundledLore || []);
        download(`${makeFileSlug(bot.name)}.png`, png);
      } catch (err) {
        toast(`Could not export PNG: ${err.message}`, "error");
      }
    });

    $("#pub-unpublish", main)?.addEventListener("click", async () => {
      const ok = await confirmDialog({
        title: `Unpublish ${bot.name}?`,
        body: "This removes the public listing from Explore. Your local copy in Sanctuary stays intact.",
        confirm: "Unpublish",
        danger: true,
      });
      if (!ok) return;
      try {
        await unpublishBotFromCommunity({ id: bot.id, sourceBotId: bot.source_bot_id });
        toast("Character unpublished.", "ok");
        location.hash = "#/studio";
      } catch (err) {
        toast(err.message, "error");
      }
    });

    $("#pub-report", main)?.addEventListener("click", () => {
      if (!getSyncState().user) {
        toast("Sign in to report a character.", "info");
        location.hash = "#/account";
        return;
      }
      const dlg = openDialog(`
        <form method="dialog" class="dialog-body">
          <h2>Report ${esc(bot.name)}</h2>
          <p class="hint">Reports are private and reviewed by the developer. See the <a href="#/rules" target="_blank" rel="noopener">content rules</a>.</p>
          <div class="field">
            <label for="rep-reason">Reason</label>
            <select id="rep-reason">
              <option value="underage">Underage sexual content (strictly prohibited)</option>
              <option value="untagged_nsfw">Untagged mature or explicit content</option>
              <option value="stolen">Reuploaded / stolen creator card</option>
              <option value="harassment">Harassment or hate content</option>
              <option value="spam">Spam or broken card</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div class="field">
            <label for="rep-details">Details <span class="count">optional</span></label>
            <textarea id="rep-details" rows="3" maxlength="1000" placeholder="Add context that helps moderators review this quickly…"></textarea>
          </div>
          <div class="dialog-actions">
            <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
            <button class="btn btn-danger" value="ok">Submit report</button>
          </div>
        </form>`, {
        onClose: async (v) => {
          if (v !== "ok") return;
          try {
            await reportPublishedBot(bot.id, {
              reason: $("#rep-reason", dlg).value,
              details: $("#rep-details", dlg).value.trim(),
            });
            toast("Report submitted. Thank you for helping keep MoonPaper safe.", "ok");
          } catch (err) {
            toast(err.message, "error");
          }
        },
      });
    });

    $("#comment-form", main)?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ta = $("#comment-body", main);
      const text = ta.value.trim();
      if (!text) return;
      const btn = $("#comment-submit", main);
      btn.disabled = true;
      try {
        const res = await postBotComment(bot.id, text);
        if (res.comment) comments = [res.comment, ...comments];
        toast("Comment posted.", "ok");
        paint();
      } catch (err) {
        toast(err.message, "error");
        btn.disabled = false;
      }
    });

    $("#comment-list", main)?.addEventListener("click", async (e) => {
      const del = e.target.closest("[data-del-comment]");
      if (!del) return;
      const cid = del.dataset.delComment;
      const ok = await confirmDialog({ title: "Delete this comment?", confirm: "Delete", danger: true });
      if (!ok) return;
      try {
        await deleteBotComment(cid);
        comments = comments.filter((c) => c.id !== cid);
        paint();
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }

  paint();
}
