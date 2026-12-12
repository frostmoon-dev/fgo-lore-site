// Creator Studio Dashboard (#/studio)
// Manage published bots, publish drafts from Sanctuary, edit public creator handle & bio, and track likes/imports.
import { bots, getSettings, saveSettings } from "../store.js";
import { initSync, getSyncState } from "../sync.js";
import {
  listPublishedBots, getMyCreatorProfile, savePublicCreatorProfile,
  publishBotToCommunity, unpublishBotFromCommunity, shareUrlForSlug, normalizeCreatorHandle,
} from "../community.js";
import { $, esc, icon, avatarHTML, timeAgo, toast, confirmDialog, openDialog } from "../ui.js";

export function openPublishDialog(bot, existingPublished = null, { onPublished } = {}) {
  const curVis = existingPublished?.visibility || bot.published?.visibility || "public";
  const curRating = existingPublished?.content_rating || bot.published?.contentRating || (bot.contentMode === "safe" ? "sfw" : "sfw");
  const curDefVis = existingPublished ? existingPublished.definition_visible !== false : (bot.published?.definitionVisible !== false);

  const dlg = openDialog(`
    <form method="dialog" class="dialog-body">
      <h2>${existingPublished || bot.published ? `Update “${esc(bot.name)}”` : `Publish “${esc(bot.name)}”`}</h2>
      <p class="hint">Share this character with the MoonPaper community. Your private chats, personas, and API keys are never included. Publishing means it follows the <a href="#/rules" target="_blank" rel="noopener">content rules</a>.</p>
      <div class="form-grid" style="margin-top:var(--s3)">
        <div class="form-row">
          <div class="field">
            <label for="pub-vis">Visibility</label>
            <select id="pub-vis">
              <option value="public" ${curVis === "public" ? "selected" : ""}>Public (listed in Explore)</option>
              <option value="unlisted" ${curVis === "unlisted" ? "selected" : ""}>Unlisted (shareable link only)</option>
            </select>
          </div>
          <div class="field">
            <label for="pub-rating">Content rating</label>
            <select id="pub-rating">
              <option value="sfw" ${curRating === "sfw" ? "selected" : ""}>Safe for work (SFW)</option>
              <option value="mature" ${curRating === "mature" ? "selected" : ""}>Mature (18+ dark/romance)</option>
              <option value="explicit" ${curRating === "explicit" ? "selected" : ""}>Explicit (18+ adult)</option>
            </select>
          </div>
        </div>
        <label class="check">
          <input type="checkbox" id="pub-def-vis" ${curDefVis ? "checked" : ""}>
          <span>Show full definition publicly<small>Turn off to hide your internal definition text while still letting users chat with the character.</small></span>
        </label>
        <label class="check">
          <input type="checkbox" id="pub-lore" checked>
          <span>Bundle linked world lorebooks<small>Includes entries from lorebooks attached to this character so players get the full world.</small></span>
        </label>
      </div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" value="cancel" formnovalidate>Cancel</button>
        <button class="btn btn-primary" value="ok">${existingPublished || bot.published ? "Update listing" : "Publish character"}</button>
      </div>
    </form>`, {
    onClose: async (v) => {
      if (v !== "ok") return;
      try {
        const res = await publishBotToCommunity(bot, {
          visibility: $("#pub-vis", dlg).value,
          contentRating: $("#pub-rating", dlg).value,
          definitionVisible: $("#pub-def-vis", dlg).checked,
          bundleLore: $("#pub-lore", dlg).checked,
        });
        const link = shareUrlForSlug(res.bot.slug);
        toast(res.updated ? `Updated ${bot.name} on Explore.` : `Published ${bot.name}!`, "ok", {
          action: "Copy link",
          timeout: 9000,
          onAction: async () => {
            try { await navigator.clipboard.writeText(link); toast("Share link copied.", "ok"); }
            catch { toast(link); }
          },
        });
        if (onPublished) onPublished(res.bot);
      } catch (err) {
        toast(err.message, "error");
      }
    },
  });
}

export async function render(main) {
  document.title = "Creator Studio · MoonPaper";
  const st = await initSync();

  if (!st.configured) {
    main.innerHTML = `<div class="wrap page page-narrow">
      <div class="page-head">
        <div>
          <h1>Creator Studio</h1>
          <p class="lead">Publish characters, build a public creator profile, and share direct links with readers.</p>
        </div>
      </div>
      <div class="card">
        <h2>Connect Supabase to launch Creator Studio</h2>
        <p class="lead">Once Supabase is connected on this server, signed-in creators can publish characters directly from Sanctuary, track likes &amp; imports, and share <code>#/c/…</code> and <code>#/u/…</code> links.</p>
        <div class="actions" style="margin-top:var(--s4)">
          <a class="btn btn-primary" href="#/account">Setup &amp; Account</a>
          <a class="btn" href="#/bot/new">Build a character locally</a>
        </div>
      </div>
    </div>`;
    return;
  }

  if (!st.user) {
    main.innerHTML = `<div class="wrap page page-narrow">
      <div class="page-head">
        <div>
          <h1>Creator Studio</h1>
          <p class="lead">Publish your characters to Explore, claim your @handle, and share playable links.</p>
        </div>
      </div>
      <div class="card">
        <h2>Sign in to publish characters</h2>
        <p class="lead">Create a free MoonPaper account to publish characters and manage your creator page.</p>
        <div class="actions" style="margin-top:var(--s4)">
          <a class="btn btn-primary" href="#/account">Sign in or create account</a>
          <a class="btn" href="#/explore">Browse Explore</a>
        </div>
      </div>
    </div>`;
    return;
  }

  main.innerHTML = `<div class="wrap page" aria-busy="true"><span class="skeleton skeleton-title"></span><span class="skeleton skeleton-line"></span></div>`;

  let myProfile = null;
  let published = [];
  let localBots = [];

  async function load() {
    const [pRes, pubRes, locals] = await Promise.all([
      getMyCreatorProfile().catch(() => ({ profile: null })),
      listPublishedBots({ mine: true, sort: "updated", limit: 48 }).catch(() => ({ items: [] })),
      bots.all(),
    ]);
    myProfile = pRes.profile;
    published = Array.isArray(pubRes.items) ? pubRes.items : [];
    localBots = locals.filter((b) => !b.builtin);
  }

  await load();

  function paint() {
    const pubBySource = new Map(published.map((p) => [p.source_bot_id, p]));
    const drafts = localBots.filter((b) => !pubBySource.has(b.id));
    const totalLikes = published.reduce((n, b) => n + (Number(b.likes_count) || 0), 0);
    const totalImports = published.reduce((n, b) => n + (Number(b.imports_count) || 0), 0);

    main.innerHTML = `
      <div class="wrap page">
        <div class="page-head">
          <div>
            <h1>Creator Studio</h1>
            <p class="lead">Publish characters to Explore, update listings anytime, and manage your public creator profile.</p>
          </div>
          <div class="actions">
            ${myProfile?.handle ? `<a class="btn" href="#/u/${encodeURIComponent(myProfile.handle)}">View @${esc(myProfile.handle)}</a>` : ""}
            <a class="btn btn-primary" href="#/bot/new">New character</a>
          </div>
        </div>

        <div class="auth-stats" style="margin-bottom:var(--s5)">
          <div class="usage-tile"><span class="usage-k">Published</span><strong class="usage-v">${published.length}</strong></div>
          <div class="usage-tile"><span class="usage-k">Total likes</span><strong class="usage-v">${totalLikes}</strong></div>
          <div class="usage-tile"><span class="usage-k">Total imports</span><strong class="usage-v">${totalImports}</strong></div>
          <div class="usage-tile"><span class="usage-k">Local drafts</span><strong class="usage-v">${drafts.length}</strong></div>
        </div>

        <section class="card" style="margin-bottom:var(--s5)">
          <h2 class="card-title">Public creator identity</h2>
          <p class="hint" style="margin-bottom:var(--s3)">Shown on every character you publish and at your shareable creator page.</p>
          <form class="form-grid" id="studio-profile-form">
            <div class="form-row">
              <div class="field">
                <label for="st-handle">Public handle</label>
                <input type="text" id="st-handle" value="${esc(myProfile?.handle || "")}" placeholder="e.g. frostmoon" maxlength="30" autocomplete="off">
                <p class="hint">3–30 lowercase letters, numbers, hyphens, or underscores. URL: <code>#/u/${esc(myProfile?.handle || "your-handle")}</code></p>
              </div>
              <div class="field">
                <label for="st-name">Display name</label>
                <input type="text" id="st-name" value="${esc(myProfile?.display_name || st.user.name || "")}" maxlength="60" required>
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label for="st-bio">Creator bio</label>
                <input type="text" id="st-bio" value="${esc(myProfile?.bio || "")}" maxlength="320" placeholder="What worlds or characters do you write?">
              </div>
              <div class="field">
                <label for="st-web">Website / Carrd / Ko-fi <span class="count">optional</span></label>
                <input type="url" id="st-web" value="${esc(myProfile?.website || "")}" maxlength="200" placeholder="https://…">
              </div>
            </div>
            <div class="actions">
              <button type="submit" class="btn btn-primary btn-sm" id="st-save-profile">Save creator profile</button>
              <a class="btn btn-sm btn-quiet" href="#/account?edit=1">Edit avatar &amp; banner</a>
            </div>
          </form>
        </section>

        <section class="card" style="margin-bottom:var(--s5)">
          <h2 class="card-title">Published characters <span class="count">${published.length}</span></h2>
          ${published.length ? `
            <div class="studio-list">
              ${published.map((b) => {
                const local = localBots.find((x) => x.id === b.source_bot_id);
                return `
                  <div class="studio-row" data-pub-id="${esc(b.id)}">
                    <div class="studio-row-main">
                      ${avatarHTML(b.avatar, b.name, 48)}
                      <div>
                        <div class="studio-row-title">
                          <a href="#/c/${encodeURIComponent(b.slug)}"><strong>${esc(b.name)}</strong></a>
                          <span class="chip">${esc(b.visibility)}</span>
                          <span class="chip">${esc(b.content_rating.toUpperCase())}</span>
                        </div>
                        <p class="hint">${Number(b.likes_count) || 0} likes · ${Number(b.imports_count) || 0} imports · Updated ${esc(timeAgo(new Date(b.updated_at).getTime()))}</p>
                      </div>
                    </div>
                    <div class="actions">
                      <button type="button" class="btn btn-sm btn-quiet" data-copy-slug="${esc(b.slug)}">Copy link</button>
                      ${local ? `<button type="button" class="btn btn-sm" data-update-bot="${esc(local.id)}">Push update</button>` : ""}
                      ${local ? `<a class="btn btn-sm btn-quiet" href="#/bot/${encodeURIComponent(local.id)}">Edit</a>` : ""}
                      <button type="button" class="btn btn-sm btn-danger" data-unpub-id="${esc(b.id)}" data-source-id="${esc(b.source_bot_id)}">Unpublish</button>
                    </div>
                  </div>`;
              }).join("")}
            </div>` : `<p class="hint">None of your characters are published yet. Pick one below or create a new character.</p>`}
        </section>

        <section class="card">
          <h2 class="card-title">Ready to publish from Sanctuary <span class="count">${drafts.length}</span></h2>
          ${drafts.length ? `
            <div class="studio-list">
              ${drafts.map((b) => `
                <div class="studio-row">
                  <div class="studio-row-main">
                    ${avatarHTML(b.avatar, b.name, 44)}
                    <div>
                      <strong>${esc(b.name || "Unnamed")}</strong>
                      <p class="hint">${esc(b.tagline || b.series || "Private draft in your Sanctuary")}</p>
                    </div>
                  </div>
                  <div class="actions">
                    <a class="btn btn-sm btn-quiet" href="#/bot/${encodeURIComponent(b.id)}">Edit</a>
                    <button type="button" class="btn btn-sm btn-primary" data-publish-bot="${esc(b.id)}">Publish</button>
                  </div>
                </div>`).join("")}
            </div>` : `<p class="hint">All your custom Sanctuary characters are already published! <a href="#/bot/new">Create a new character</a>.</p>`}
        </section>
      </div>`;

    wire();
  }

  function wire() {
    $("#studio-profile-form", main)?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("#st-save-profile", main);
      const handle = normalizeCreatorHandle($("#st-handle", main).value);
      const displayName = $("#st-name", main).value.trim();
      const bio = $("#st-bio", main).value.trim();
      const website = $("#st-web", main).value.trim();
      if (handle.length < 3) { toast("Handle must be at least 3 characters (letters, numbers, - or _).", "error"); return; }
      btn.disabled = true;
      try {
        const s = await getSettings();
        const res = await savePublicCreatorProfile({
          handle,
          display_name: displayName,
          bio,
          website,
          pronouns: s.profile?.pronouns || "",
          avatar: s.profile?.avatar || myProfile?.avatar || st.user.avatar || "",
          banner: s.profile?.banner || myProfile?.banner || "",
        });
        myProfile = res.profile;
        await saveSettings({
          profile: {
            ...(s.profile || {}),
            displayName,
            creatorHandle: handle,
            bio,
            website,
          },
        });
        toast(`Saved public creator profile @${handle}.`, "ok");
        paint();
      } catch (err) {
        toast(err.message, "error");
        btn.disabled = false;
      }
    });
  }

  // One click handler for the page's lifetime. It used to be added on every
  // repaint, so after a repaint one click opened the publish window twice.
  async function onClick(e) {
    const copyBtn = e.target.closest("[data-copy-slug]");
    if (copyBtn) {
      const url = shareUrlForSlug(copyBtn.dataset.copySlug);
      try { await navigator.clipboard.writeText(url); toast("Share link copied.", "ok"); }
      catch { toast(url); }
      return;
    }
    const pubBtn = e.target.closest("[data-publish-bot], [data-update-bot]");
    if (pubBtn) {
      const id = pubBtn.dataset.publishBot || pubBtn.dataset.updateBot;
      const bot = localBots.find((b) => b.id === id);
      if (!bot) return;
      const existing = published.find((p) => p.source_bot_id === id) || null;
      openPublishDialog(bot, existing, {
        onPublished: async () => { await load(); paint(); },
      });
      return;
    }
    const unpubBtn = e.target.closest("[data-unpub-id]");
    if (unpubBtn) {
      const ok = await confirmDialog({
        title: "Unpublish this character?",
        body: "It will be removed from Explore, while your local copy in Sanctuary stays safe.",
        confirm: "Unpublish",
        danger: true,
      });
      if (!ok) return;
      try {
        await unpublishBotFromCommunity({ id: unpubBtn.dataset.unpubId, sourceBotId: unpubBtn.dataset.sourceId });
        toast("Character unpublished.", "ok");
        await load();
        paint();
      } catch (err) {
        toast(err.message, "error");
      }
    }
  }

  const listeners = new AbortController();
  main.addEventListener("click", onClick, { signal: listeners.signal });
  paint();
  return { cleanup: () => listeners.abort() };
}
