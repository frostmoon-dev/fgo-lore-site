// Public Bot Creator Profile Page (#/u/:handle)
import { getSettings } from "../store.js";
import { getSyncState } from "../sync.js";
import { getCreatorProfile, toggleFollowCreator, toggleBotLike, importPublishedBotToSanctuary, creatorUrlForHandle } from "../community.js";
import { communityCardHTML } from "./explore.js";
import { $, esc, icon, toast, safeImgSrc, safeCssUrl, safeHref } from "../ui.js";

export async function render(main, [handleParam]) {
  document.title = `@${handleParam} · MoonPaper`;
  main.innerHTML = `<div class="wrap page" aria-busy="true">
    <span class="skeleton skeleton-title"></span><span class="skeleton skeleton-line"></span>
  </div>`;

  let data;
  try {
    data = await getCreatorProfile({ handle: handleParam });
  } catch (err) {
    main.innerHTML = `<div class="wrap page page-narrow"><div class="empty">
      <h1>Creator not found</h1>
      <p>${esc(err.message)}</p>
      <div class="actions"><a class="btn btn-primary" href="#/explore">Back to Explore</a></div>
    </div></div>`;
    return;
  }

  const profile = data.profile;
  let following = !!data.following;
  let stats = data.stats || { bots: 0, followers: 0, likes: 0, imports: 0 };
  // Same rating rule as Explore: 18+ characters stay hidden unless Content
  // in Settings allows them. Creators always see their own.
  const settings = await getSettings();
  const level = settings.content?.adult ? settings.content.level : "";
  const allowed = new Set(["sfw", ...(level === "mature" || level === "explicit" ? ["mature"] : []), ...(level === "explicit" ? ["explicit"] : [])]);
  const allBots = Array.isArray(data.bots) ? data.bots : [];
  let botList = data.isMe ? allBots : allBots.filter((b) => allowed.has(b.content_rating || "sfw"));
  const hiddenCount = allBots.length - botList.length;
  document.title = `${profile.display_name} (@${profile.handle}) · MoonPaper`;

  function paint() {
    const initial = (profile.display_name || profile.handle || "?").charAt(0).toUpperCase();
    const bannerCss = safeCssUrl(profile.banner);
    const avatarUrl = safeImgSrc(profile.avatar);
    const websiteUrl = safeHref(profile.website);
    main.innerHTML = `
      <div class="wrap page">
        <div class="comm-crumb">
          <a href="#/explore">${icon("left")} Back to Explore</a>
        </div>

        <section class="card profile-folio" aria-label="Creator profile">
          <div class="profile-banner${bannerCss ? " has-img" : ""}"${bannerCss ? ` style="background-image:${esc(bannerCss)}"` : ""}>
            <div class="profile-banner-veil" aria-hidden="true"></div>
            <div class="profile-banner-actions">
              <button type="button" class="btn btn-sm" id="cr-share">${icon("share")} Copy link</button>
              ${data.isMe
                ? `<a class="btn btn-sm btn-primary" href="#/studio">Creator Studio</a>
                   <a class="btn btn-sm" href="#/account?edit=1">Edit profile</a>`
                : `<button type="button" class="btn btn-sm ${following ? "" : "btn-primary"}" id="cr-follow" aria-pressed="${following ? "true" : "false"}">${following ? "Following" : "Follow"}</button>`}
            </div>
          </div>

          <div class="profile-body">
            <div class="profile-top">
              <span class="avatar profile-avatar">
                ${avatarUrl
                  ? `<img src="${esc(avatarUrl)}" alt="" referrerpolicy="no-referrer">`
                  : `<span class="monogram" aria-hidden="true">${esc(initial)}</span>`}
              </span>
              <div class="profile-ident">
                <div class="profile-name-row">
                  <h1 class="profile-name">${esc(profile.display_name)}</h1>
                  ${profile.pronouns ? `<span class="chip profile-pronouns">${esc(profile.pronouns)}</span>` : ""}
                </div>
                <p class="profile-handle">@${esc(profile.handle)}</p>
                ${websiteUrl ? `<p class="hint" style="margin-top:4px"><a href="${esc(websiteUrl)}" target="_blank" rel="noopener noreferrer">${esc(websiteUrl.replace(/^https?:\/\//, ""))}</a></p>` : ""}
              </div>
            </div>

            ${profile.bio ? `<p class="profile-bio">${esc(profile.bio)}</p>` : ""}

            <div class="auth-stats" aria-label="Creator statistics">
              <div class="usage-tile"><span class="usage-k">Characters</span><strong class="usage-v">${stats.bots}</strong></div>
              <div class="usage-tile"><span class="usage-k">Followers</span><strong class="usage-v">${stats.followers}</strong></div>
              <div class="usage-tile"><span class="usage-k">Total likes</span><strong class="usage-v">${stats.likes}</strong></div>
              <div class="usage-tile"><span class="usage-k">Imports</span><strong class="usage-v">${stats.imports}</strong></div>
            </div>
          </div>
        </section>

        <section style="margin-top:var(--s6)">
          <div class="comm-strip-head">
            <h2 class="sub">Published characters (${botList.length})</h2>
          </div>
          <div id="cr-grid">
            ${botList.length
              ? `<div class="bot-grid comm-grid">${botList.map(communityCardHTML).join("")}</div>`
              : hiddenCount ? "" : `<div class="empty"><h2>No public characters yet</h2><p>${esc(profile.display_name)} hasn't published any public characters yet.</p></div>`}
          </div>
          ${hiddenCount ? `<p class="muted">${hiddenCount} more ${hiddenCount === 1 ? "character is" : "characters are"} rated 18+ and hidden by your Content setting.</p>` : ""}
        </section>
      </div>`;

    $("#cr-share", main)?.addEventListener("click", async () => {
      const link = creatorUrlForHandle(profile.handle);
      try { await navigator.clipboard.writeText(link); toast("Creator link copied.", "ok"); }
      catch { toast(link); }
    });

    $("#cr-follow", main)?.addEventListener("click", async (e) => {
      if (!getSyncState().user) {
        toast("Sign in to follow creators.", "info");
        location.hash = "#/account";
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const res = await toggleFollowCreator(profile.user_id);
        following = res.following;
        stats.followers = res.followers;
        paint();
      } catch (err) {
        toast(err.message, "error");
        btn.disabled = false;
      }
    });

    $("#cr-grid", main)?.addEventListener("click", async (e) => {
      const likeBtn = e.target.closest("[data-like]");
      if (likeBtn) {
        if (!getSyncState().user) { toast("Sign in to like characters.", "info"); location.hash = "#/account"; return; }
        const id = likeBtn.dataset.like;
        likeBtn.disabled = true;
        try {
          const res = await toggleBotLike(id);
          const item = botList.find((x) => x.id === id);
          if (item) { item.liked = res.liked; item.likes_count = res.likes_count; }
          stats.likes = botList.reduce((n, b) => n + (Number(b.likes_count) || 0), 0);
          paint();
        } catch (err) { toast(err.message, "error"); likeBtn.disabled = false; }
        return;
      }
      const chatBtn = e.target.closest("[data-quick-chat]");
      if (chatBtn) {
        chatBtn.disabled = true;
        chatBtn.textContent = "Opening…";
        try {
          const { bot } = await importPublishedBotToSanctuary(chatBtn.dataset.quickChat);
          toast(`Added ${bot.name} to Sanctuary.`, "ok");
          location.hash = `#/chat/${bot.id}`;
        } catch (err) {
          toast(err.message, "error");
          chatBtn.disabled = false;
          chatBtn.textContent = "Chat";
        }
      }
    });
  }

  paint();
}
