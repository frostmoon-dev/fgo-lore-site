// Explore: MoonPaper Community Bot Hub (#/explore)
// Browse, search, filter, like, and import characters published by creators.
import { getSettings } from "../store.js";
import { getSyncState } from "../sync.js";
import {
  listPublishedBots, listFeaturedCreators, toggleBotLike, importPublishedBotToSanctuary,
} from "../community.js";
import { $, $$, esc, icon, avatarHTML, toast, debounce, safeImgSrc, lookArt } from "../ui.js";

const RATING_LABELS = { sfw: "SFW", mature: "18+ Mature", explicit: "18+ Explicit" };

export function communityCardHTML(b) {
  const creator = b.creator || {};
  const creatorHref = creator.handle ? `#/u/${encodeURIComponent(creator.handle)}` : "";
  const ratingBadge = b.content_rating && b.content_rating !== "sfw"
    ? `<span class="chip comm-rating is-${esc(b.content_rating)}">${esc(RATING_LABELS[b.content_rating] || b.content_rating)}</span>`
    : "";
  const tags = (b.tags || []).slice(0, 4);
  const safeAvatar = safeImgSrc(b.avatar);

  return `
    <article class="bot-card comm-card" data-pub-id="${esc(b.id)}" data-slug="${esc(b.slug)}" data-art="${lookArt(b.name)}">
      <a class="portrait comm-card-media" href="#/c/${encodeURIComponent(b.slug)}" aria-label="View ${esc(b.name)}">
        ${safeAvatar
          ? `<img src="${esc(safeAvatar)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
          : `<span class="monogram" aria-hidden="true">${esc((b.name || "?").charAt(0).toUpperCase())}</span>`}
        ${ratingBadge}
      </a>
      <div class="bot-card-body">
        ${b.series ? `<span class="plate-line">${esc(b.series)}</span>` : ""}
        <a class="bot-card-name" href="#/c/${encodeURIComponent(b.slug)}">${esc(b.name)}</a>
        ${creatorHref
          ? `<a class="comm-creator-link" href="${creatorHref}">by ${esc(creator.display_name || `@${creator.handle}`)}</a>`
          : `<span class="comm-creator-link">by ${esc(creator.display_name || "Creator")}</span>`}
        ${b.tagline ? `<p class="bot-card-tagline">${esc(b.tagline)}</p>` : ""}
        ${tags.length ? `<div class="comm-tags">${tags.map((t) => `<button type="button" class="chip" data-filter-tag="${esc(t)}">${esc(t)}</button>`).join("")}</div>` : ""}
        <div class="comm-card-foot">
          <div class="comm-stats">
            <button type="button" class="comm-stat-btn${b.liked ? " is-liked" : ""}" data-like="${esc(b.id)}" aria-pressed="${b.liked ? "true" : "false"}" aria-label="Like ${esc(b.name)}" title="${b.liked ? "Unlike" : "Like"}">
              ${icon("heart")}<span data-like-count>${Number(b.likes_count) || 0}</span>
            </button>
            <span class="comm-stat" title="Added to Sanctuary">${icon("download")}<span>${Number(b.imports_count) || 0}</span></span>
            <span class="comm-stat" title="Approximate definition tokens">~${Number(b.token_count) || 0}t</span>
          </div>
          <div class="comm-card-actions">
            <button type="button" class="btn btn-sm btn-primary" data-quick-chat="${esc(b.id)}">Chat</button>
          </div>
        </div>
      </div>
    </article>`;
}

export async function render(main) {
  document.title = "Explore · MoonPaper";
  const settings = await getSettings();
  const adultOn = !!(settings.content?.adult && ["mature", "explicit"].includes(settings.content.level));

  let query = "";
  let tag = "";
  let sort = "popular";
  let rating = adultOn ? (settings.content.level === "explicit" ? "all" : "mature") : "sfw";
  let offset = 0;
  let items = [];
  let hasMore = false;
  let loading = false;

  main.innerHTML = `
    <div class="wrap page">
      <div class="page-head">
        <div>
          <h1>Explore</h1>
          <p class="lead">Characters other people have shared.</p>
        </div>
      </div>

      <section class="comm-toolbar" aria-label="Filter shared characters">
        <div class="comm-toolbar-row">
          <div class="field comm-search-field">
            <label for="comm-q">Search</label>
            <input type="search" id="comm-q" placeholder="Name, tagline or series" autocomplete="off">
          </div>
          <div class="field comm-select-field">
            <label for="comm-sort">Sort by</label>
            <select id="comm-sort">
              <option value="popular">Most liked</option>
              <option value="imports">Most imported</option>
              <option value="newest">Newest</option>
            </select>
          </div>
          <div class="field comm-select-field">
            <label for="comm-rating">Rating</label>
            <select id="comm-rating">
              <option value="sfw" ${rating === "sfw" ? "selected" : ""}>SFW only</option>
              ${adultOn ? `<option value="mature" ${rating === "mature" ? "selected" : ""}>SFW + Mature</option>` : ""}
              ${adultOn && settings.content.level === "explicit" ? `<option value="all" ${rating === "all" ? "selected" : ""}>All ratings (18+)</option>` : ""}
              ${adultOn && settings.content.level === "explicit" ? `<option value="explicit">Explicit only (18+)</option>` : ""}
            </select>
          </div>
        </div>
        <div class="comm-active-filters" id="comm-active-filters" hidden></div>
      </section>

      <div id="comm-grid-slot" aria-live="polite"></div>
      <div class="actions comm-more-wrap" id="comm-more-wrap" hidden>
        <button type="button" class="btn" id="comm-load-more">Load more characters</button>
      </div>
      <div id="comm-creators-slot"></div>
      <p class="hint comm-share-note">Made a character you'd like others to meet? <a href="#/studio">Share it from Creator Studio</a>.</p>
    </div>`;

  const gridSlot = $("#comm-grid-slot", main);
  const creatorsSlot = $("#comm-creators-slot", main);
  const activeFilters = $("#comm-active-filters", main);
  const moreWrap = $("#comm-more-wrap", main);
  const loadMoreBtn = $("#comm-load-more", main);

  function paintActiveFilters() {
    if (!tag) {
      activeFilters.hidden = true;
      activeFilters.innerHTML = "";
      return;
    }
    activeFilters.hidden = false;
    activeFilters.innerHTML = `
      <span class="hint">Filtered by tag:</span>
      <button type="button" class="chip" id="comm-clear-tag">${esc(tag)} ×</button>`;
    $("#comm-clear-tag", activeFilters)?.addEventListener("click", () => {
      tag = "";
      paintActiveFilters();
      load({ reset: true });
    });
  }

  function renderUnconfigured(schemaMissing = false) {
    creatorsSlot.innerHTML = "";
    moreWrap.hidden = true;
    gridSlot.innerHTML = `
      <div class="card comm-setup-card">
        <h2>${schemaMissing ? "Finish database setup to open Explore" : "Community Hub is ready to activate"}</h2>
        <p class="lead">${schemaMissing
          ? "Supabase is connected, but the new community tables aren't installed yet."
          : "Connect a free Supabase project so everyone can sign in, publish characters, follow creators, and browse this Explore gallery."}</p>
        <ol class="auth-steps" style="margin-top:var(--s3)">
          <li>Open your Supabase Dashboard → <strong>SQL Editor</strong> and run <code>supabase/schema.sql</code>.</li>
          <li>Under <strong>Authentication → Providers</strong>, enable <strong>Email</strong> and/or <strong>Google / Discord / GitHub</strong>, and add <code>${esc(location.origin)}/api/auth?action=callback</code> to Redirect URLs.</li>
          <li>Add <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, and <code>AUTH_SECRET</code> to Vercel Environment Variables, then redeploy.</li>
        </ol>
        <div class="actions" style="margin-top:var(--s4)">
          <a class="btn btn-primary" href="#/account">Account &amp; Sync status</a>
          <a class="btn" href="#/bot/new">Create a character locally</a>
          <a class="btn" href="#/">Back to Sanctuary</a>
        </div>
      </div>`;
  }

  function paintGrid() {
    if (!items.length) {
      // 18+ characters are hidden unless you pick them, so an empty list
      // under a narrower rating isn't the same as nothing published.
      const narrowed = rating !== "all";
      const ratingHint = !adultOn
        ? "Characters rated 18+ only appear here once Mature or Explicit is turned on in Settings, under Story."
        : "Some characters may be under another rating. Try the rating menu above.";
      gridSlot.innerHTML = `
        <div class="empty">
          <h2>${query || tag ? "No matching characters" : narrowed ? "No characters at this rating yet" : "No published characters yet"}</h2>
          <p>${query || tag
            ? "Try a broader search or clear the tag filter."
            : narrowed
              ? ratingHint
              : "Nobody has shared a character yet."}</p>
          ${query || tag ? `<div class="actions"><button type="button" class="btn" id="comm-reset-filters">Clear filters</button></div>` : ""}
        </div>`;
      $("#comm-reset-filters", gridSlot)?.addEventListener("click", () => {
        query = "";
        tag = "";
        $("#comm-q", main).value = "";
        paintActiveFilters();
        load({ reset: true });
      });
      moreWrap.hidden = true;
      return;
    }
    gridSlot.innerHTML = `<div class="bot-grid comm-grid">${items.map(communityCardHTML).join("")}</div>`;
    moreWrap.hidden = !hasMore;
  }

  async function loadCreators() {
    try {
      const res = await listFeaturedCreators();
      if (!res.configured || !res.creators?.length) { creatorsSlot.innerHTML = ""; return; }
      creatorsSlot.innerHTML = `
        <section class="comm-creators-strip" aria-labelledby="comm-creators-title">
          <div class="comm-strip-head">
            <h2 class="sub" id="comm-creators-title">Shared by</h2>
          </div>
          <div class="comm-creator-chips">
            ${res.creators.slice(0, 12).map((c) => `
              <a class="comm-creator-pill" href="#/u/${encodeURIComponent(c.handle)}">
                ${avatarHTML(c.avatar, c.display_name || c.handle, 26)}
                <span><strong>${esc(c.display_name || c.handle)}</strong><small>@${esc(c.handle)}</small></span>
              </a>`).join("")}
          </div>
        </section>`;
    } catch {
      creatorsSlot.innerHTML = "";
    }
  }

  async function load({ reset = false } = {}) {
    if (loading) return;
    loading = true;
    if (reset) {
      offset = 0;
      gridSlot.innerHTML = `<div class="bot-grid comm-grid">${'<span class="skeleton skeleton-card"></span>'.repeat(6)}</div>`;
    } else {
      loadMoreBtn.disabled = true;
      loadMoreBtn.textContent = "Loading…";
    }
    try {
      const res = await listPublishedBots({ q: query, tag, rating, sort, limit: 24, offset });
      if (!res.configured) {
        renderUnconfigured(false);
        return;
      }
      if (res.schemaMissing) {
        renderUnconfigured(true);
        return;
      }
      const next = Array.isArray(res.items) ? res.items : [];
      items = reset ? next : [...items, ...next];
      hasMore = !!res.hasMore;
      offset = items.length;
      paintGrid();
    } catch (err) {
      // More pages failing keeps the characters already shown, and the button to try again.
      if (!reset) { toast(err.message, "error"); return; }
      gridSlot.innerHTML = `
        <div class="empty" role="alert">
          <h2>Shared characters didn't load</h2>
          <p>${esc(err.message)}</p>
          <div class="actions">
            <button type="button" class="btn btn-primary" id="comm-retry">Try again</button>
            <a class="btn" href="#/">Your characters</a>
          </div>
        </div>`;
      moreWrap.hidden = true;
      $("#comm-retry", gridSlot).addEventListener("click", () => { load({ reset: true }); loadCreators(); });
    } finally {
      loading = false;
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = "Load more characters";
    }
  }

  gridSlot.addEventListener("click", async (e) => {
    const tagBtn = e.target.closest("[data-filter-tag]");
    if (tagBtn) {
      tag = tagBtn.dataset.filterTag;
      paintActiveFilters();
      load({ reset: true });
      return;
    }

    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) {
      const id = likeBtn.dataset.like;
      if (!getSyncState().user) {
        toast("Sign in to like characters.", "info");
        location.hash = "#/account";
        return;
      }
      likeBtn.disabled = true;
      try {
        const res = await toggleBotLike(id);
        const item = items.find((x) => x.id === id);
        if (item) { item.liked = res.liked; item.likes_count = res.likes_count; }
        likeBtn.classList.toggle("is-liked", res.liked);
        likeBtn.setAttribute("aria-pressed", String(res.liked));
        const cnt = $("[data-like-count]", likeBtn);
        if (cnt) cnt.textContent = String(res.likes_count);
      } catch (err) {
        toast(err.message, "error");
      } finally {
        likeBtn.disabled = false;
      }
      return;
    }

    const chatBtn = e.target.closest("[data-quick-chat]");
    if (chatBtn) {
      const id = chatBtn.dataset.quickChat;
      chatBtn.disabled = true;
      chatBtn.textContent = "Opening…";
      try {
        const { bot, loreCount } = await importPublishedBotToSanctuary(id);
        toast(`Added ${bot.name}${loreCount ? ` (+${loreCount} lore entries)` : ""} to your Sanctuary.`, "ok");
        location.hash = `#/chat/${bot.id}`;
      } catch (err) {
        toast(err.message, "error");
        chatBtn.disabled = false;
        chatBtn.textContent = "Chat";
      }
    }
  });

  const onSearch = debounce(() => {
    query = $("#comm-q", main).value.trim();
    load({ reset: true });
  }, 260);
  $("#comm-q", main).addEventListener("input", onSearch);
  $("#comm-sort", main).addEventListener("change", (e) => { sort = e.target.value; load({ reset: true }); });
  $("#comm-rating", main).addEventListener("change", (e) => { rating = e.target.value; load({ reset: true }); });
  loadMoreBtn.addEventListener("click", () => load({ reset: false }));

  await Promise.all([load({ reset: true }), loadCreators()]);
}
