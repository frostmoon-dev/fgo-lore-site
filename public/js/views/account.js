import { bots, personas, chats, lore, getSettings, saveSettings, DEFAULT_SETTINGS } from "../store.js";
import {
  $, $$, esc, icon, avatarHTML, timeAgo, toast, confirmDialog, openDialog,
  imagePicker, imagePickerHTML, safeImgSrc, safeCssUrl,
} from "../ui.js";
import {
  getSyncState, onSyncChange, syncNow, signOut, emailSignIn, emailSignUp, setSyncKeys, deleteCloudData,
  requestPasswordReset, resendConfirmation, updatePassword,
} from "../sync.js";
import { savePublicCreatorProfile, normalizeCreatorHandle } from "../community.js";
import { allThemes, HEAD_FONTS, CHAT_FONTS, fontShortLabel, getLook, getCustomThemes, captureLookSnapshot } from "../looks.js";

const PROVIDER_META = {
  google: {
    label: "Continue with Google",
    short: "Google",
    icon: `<svg class="oauth-ico" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"/>
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.94-2.85l-3.88-3.01c-1.08.72-2.46 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24Z"/>
      <path fill="#FBBC05" d="M5.28 14.33A7.2 7.2 0 0 1 4.9 12c0-.81.14-1.6.38-2.33V6.56H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.44l3.99-3.11Z"/>
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.56l3.99 3.11c.95-2.85 3.6-4.92 6.72-4.92Z"/>
    </svg>`,
  },
  discord: {
    label: "Continue with Discord",
    short: "Discord",
    icon: `<svg class="oauth-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.25a18.27 18.27 0 0 0-5.48 0c-.17-.39-.41-.87-.62-1.25a.08.08 0 0 0-.08-.04A19.74 19.74 0 0 0 3.67 4.37a.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.22-2a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13c.13-.09.25-.19.37-.29a.08.08 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.07 0a.08.08 0 0 1 .08.01c.12.1.24.2.37.29a.08.08 0 0 1-.01.13 12.3 12.3 0 0 1-1.87.89.08.08 0 0 0-.04.11c.36.7.77 1.37 1.22 2a.08.08 0 0 0 .08.03 19.84 19.84 0 0 0 6-3.03.08.08 0 0 0 .03-.06c.5-5.18-.84-9.68-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z"/></svg>`,
  },
  github: {
    label: "Continue with GitHub",
    short: "GitHub",
    icon: `<svg class="oauth-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.03c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.08 1.85 1.24 1.85 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.66-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.17 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.24 2.87.12 3.17.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.62-5.49 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.22.7.83.58A12 12 0 0 0 12 .5Z"/></svg>`,
  },
};

const PRONOUN_PRESETS = ["she/her", "he/him", "they/them", "she/they", "he/they", "any"];

function queryParams() {
  const q = location.hash.split("?")[1] ?? "";
  return new URLSearchParams(q);
}

function syncBadge(st) {
  if (st.status === "syncing") return { cls: "is-syncing", text: "Syncing…" };
  if (st.status === "synced") return { cls: "is-ok", text: "Synced" };
  if (st.status === "offline") return { cls: "is-warn", text: "Offline" };
  if (st.status === "error") return { cls: "is-bad", text: "Sync issue" };
  return { cls: "", text: "Ready" };
}

function cloneProfile(p) {
  return {
    ...DEFAULT_SETTINGS.profile,
    ...(p ?? {}),
    favoriteBotIds: Array.isArray(p?.favoriteBotIds) ? [...p.favoriteBotIds] : [],
  };
}

function profilesEqual(a, b) {
  return JSON.stringify(cloneProfile(a)) === JSON.stringify(cloneProfile(b));
}

function lookSummary() {
  const dark = document.documentElement.dataset.theme === "dark";
  const pal = allThemes().find((x) => x.key === getLook("palette"))?.label ?? "Dark Magic Academia";
  const head = fontShortLabel(HEAD_FONTS, getLook("headFont"));
  const chat = fontShortLabel(CHAT_FONTS, getLook("chatFont"));
  return `${dark ? "Dark" : "Light"} · ${pal} · ${head} · ${chat}`;
}

// A password box with a show/hide button. The button only changes how the
// text is drawn; it never leaves the form or submits it.
function passwordInputHTML(id, autocomplete, describedBy) {
  return `<div class="pass-wrap">
    <input type="password" id="${id}" required minlength="8" maxlength="128" autocomplete="${autocomplete}"
      spellcheck="false" autocapitalize="off" aria-describedby="${describedBy}">
    <button type="button" class="pass-toggle" data-pass-toggle="${id}" aria-label="Show password" aria-pressed="false">${icon("eye")}</button>
  </div>`;
}

function wirePasswordToggles(root) {
  root.querySelectorAll("[data-pass-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = root.querySelector(`#${btn.dataset.passToggle}`);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", String(show));
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.innerHTML = icon(show ? "eyeOff" : "eye");
    });
  });
}

// Shows or clears the message under one field, and marks the field for
// screen readers. Returns false when there was an error, for chaining.
function setFieldError(root, inputId, msg) {
  const input = root.querySelector(`#${inputId}`);
  const out = root.querySelector(`#${inputId}-err`);
  if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
  if (out) { out.textContent = msg || ""; out.hidden = !msg; }
  return !msg;
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function emailProblem(value) {
  if (!value) return "Enter your email.";
  if (!EMAIL_OK.test(value)) return "Enter an email like name@example.com.";
  return "";
}

export async function render(main) {
  document.title = "Profile & Account · MoonPaper";
  const params = queryParams();
  const authError = params.get("auth_error") || "";
  const justSignedIn = params.get("signed_in") === "1";
  // Set by takeAuthReturn (sync.js) after a link from a confirm or reset email.
  const authReturn = params.get("auth_return") || "";
  let resetPending = authReturn === "recovery";

  if (authError || justSignedIn || authReturn) {
    history.replaceState(history.state, "", "#/account");
  }
  if (justSignedIn) {
    toast("Signed in. Syncing your MoonPaper library.", "ok");
  }
  if (authReturn === "confirmed") {
    toast("Email confirmed. You're signed in.", "ok");
  }

  let settings = await getSettings();
  let savedProfile = cloneProfile(settings.profile);
  let draft = cloneProfile(settings.profile);
  let editing = params.get("edit") === "1";
  // Signed out on a site with accounts, this page is only the sign-in page: the profile
  // belongs to an account. (Before the first session check, assume accounts exist.)
  const isGuest = (st) => !st.user && (st.configured || !st.ready);
  if (isGuest(getSyncState())) editing = false;

  let allBots = [];
  let counts = { bots: 0, chats: 0, messages: 0, personas: 0, lore: 0 };

  async function loadData() {
    const [b, c, p, l, s] = await Promise.all([bots.all(), chats.all(), personas.all(), lore.all(), getSettings()]);
    allBots = b.sort((x, y) => (y.lastChatAt || y.updatedAt || 0) - (x.lastChatAt || x.updatedAt || 0));
    counts = {
      bots: b.length,
      chats: c.length,
      messages: c.reduce((n, x) => n + (x.messages?.length ?? 0), 0),
      personas: p.length,
      lore: l.length,
    };
    settings = s;
    if (profilesEqual(draft, savedProfile)) {
      savedProfile = cloneProfile(s.profile);
      draft = cloneProfile(s.profile);
    } else {
      savedProfile = cloneProfile(s.profile);
    }
  }
  await loadData();

  function effectiveIdentity(st, p) {
    const u = st.user;
    const displayName = (p.displayName || "").trim() || u?.name || "Traveler";
    const avatar = p.avatar || u?.avatar || "";
    const initial = displayName.trim().charAt(0).toUpperCase() || "?";
    return { displayName, avatar, initial };
  }

  function favoriteBotsFor(p) {
    const byId = new Map(allBots.map((b) => [b.id, b]));
    return (p.favoriteBotIds || []).map((id) => byId.get(id)).filter(Boolean).slice(0, 4);
  }

  // After a reset link: the link signed you in; this finishes the reset.
  function newPasswordCardHTML(st) {
    return `
      <section class="card new-pass-card" id="new-pass-card" aria-labelledby="new-pass-title">
        <h2 class="card-title" id="new-pass-title" tabindex="-1">Set a new password</h2>
        <p class="lead">Your reset link signed you in. Choose a new password to finish.</p>
        <form class="form-grid" id="new-pass-form" novalidate>
          <input type="email" class="sr-only" autocomplete="username" value="${esc(st.user.email || "")}" tabindex="-1" aria-hidden="true" readonly>
          <div class="field">
            <label for="new-pass">New password</label>
            ${passwordInputHTML("new-pass", "new-password", "new-pass-hint new-pass-err")}
            <p class="hint" id="new-pass-hint">At least 8 characters. A few words together are easy to remember and hard to guess.</p>
            <p class="field-error" id="new-pass-err" hidden></p>
          </div>
          <div class="note bad" id="new-pass-fail" role="alert" hidden></div>
          <div class="actions">
            <button type="submit" class="btn btn-primary" id="new-pass-save">Save new password</button>
            <button type="button" class="btn btn-ghost" id="new-pass-later">Not now</button>
          </div>
        </form>
      </section>`;
  }

  // Updates ONLY the live Profile Folio Card above the editor so typing never loses focus.
  function paintHeroCard() {
    const host = $("#profile-hero-slot", main);
    if (!host) return;
    const st = getSyncState();
    const p = editing ? draft : savedProfile;
    const { displayName, avatar, initial } = effectiveIdentity(st, p);
    const badge = syncBadge(st);
    const providerName = st.user ? (PROVIDER_META[st.user.provider]?.short || "Account") : "";
    const favs = favoriteBotsFor(p);
    const bio = (p.bio || "").trim();
    const handle = (p.handle || "").trim();
    const pronouns = (p.pronouns || "").trim();
    const studyTitle = (p.sanctuaryTitle || "").trim();

    const bannerCss = safeCssUrl(p.banner);
    const safeAvatar = safeImgSrc(avatar);

    host.innerHTML = `
      <section class="card profile-folio" aria-label="Your profile">
        <div class="profile-banner${bannerCss ? " has-img" : ""}"${bannerCss ? ` style="background-image:${esc(bannerCss)}"` : ""}>
          <div class="profile-banner-veil" aria-hidden="true"></div>
          <div class="profile-banner-actions">
            ${st.user ? `<a class="btn btn-sm" href="#/studio">Creator Studio</a>` : ""}
            ${st.user && p.creatorHandle ? `<a class="btn btn-sm" href="#/u/${encodeURIComponent(p.creatorHandle)}">@${esc(p.creatorHandle)}</a>` : ""}
            ${st.user ? `<button class="btn btn-sm" type="button" id="btn-sync-now" ${st.status === "syncing" ? "disabled" : ""}>${st.status === "syncing" ? "Syncing…" : "Sync now"}</button>` : ""}
            <button class="btn btn-sm ${editing ? "" : "btn-primary"}" type="button" id="btn-toggle-edit" aria-expanded="${editing}">
              ${editing ? "Close editor" : "Edit profile"}
            </button>
          </div>
        </div>

        <div class="profile-body">
          <div class="profile-top">
            <span class="avatar profile-avatar">
              ${safeAvatar ? `<img src="${esc(safeAvatar)}" alt="" referrerpolicy="no-referrer">` : `<span class="monogram" aria-hidden="true">${esc(initial)}</span>`}
            </span>
            <div class="profile-ident">
              <div class="profile-name-row">
                <h2 class="profile-name">${esc(displayName)}</h2>
                ${pronouns ? `<span class="chip profile-pronouns">${esc(pronouns)}</span>` : ""}
              </div>
              ${handle ? `<p class="profile-handle">${esc(handle)}</p>` : ""}
              <div class="auth-badges">
                ${st.user
                  ? `<span class="sync-pill ${badge.cls}" id="sync-pill"><span class="sync-dot" aria-hidden="true"></span>${esc(badge.text)}</span>
                     <span class="hint">${esc(st.user.email || `Signed in with ${providerName}`)}</span>`
                  : `<span class="sync-pill"><span class="sync-dot" aria-hidden="true"></span>Local profile</span>
                     <span class="hint">Saved in this browser${st.configured ? " · sign in below to sync" : ""}</span>`}
              </div>
            </div>
          </div>

          ${bio ? `<p class="profile-bio">${esc(bio)}</p>` : `<p class="hint profile-bio-empty">Add a short bio, epithet, or cover scene to make your profile yours.</p>`}
          ${studyTitle ? `<p class="hint profile-study-note">Sanctuary title: <strong>${esc(studyTitle)}</strong></p>` : ""}

          ${favs.length ? `
            <div class="profile-favs" aria-label="Favorite characters">
              <span class="profile-sub-label">Pinned favorites</span>
              <div class="profile-fav-row">
                ${favs.map((b) => `
                  <a class="profile-fav-chip" href="#/chat/${b.id}" title="Open story with ${esc(b.name)}">
                    ${avatarHTML(b.avatar, b.name, 26)}
                    <span>${esc(b.name || "Unnamed")}</span>
                  </a>`).join("")}
              </div>
            </div>` : ""}

          ${st.error ? `<div class="note bad" role="alert" style="margin-top:var(--s4)">${esc(st.error)}</div>` : ""}

          <div class="auth-stats" aria-label="Library summary">
            <div class="usage-tile"><span class="usage-k">Characters</span><strong class="usage-v">${counts.bots}</strong></div>
            <div class="usage-tile"><span class="usage-k">Stories</span><strong class="usage-v">${counts.chats}</strong></div>
            <div class="usage-tile"><span class="usage-k">Messages</span><strong class="usage-v">${counts.messages.toLocaleString()}</strong></div>
            <div class="usage-tile"><span class="usage-k">Personas</span><strong class="usage-v">${counts.personas}</strong></div>
          </div>
        </div>
      </section>`;

    const img = $(".profile-avatar img", host);
    img?.addEventListener("error", () => {
      img.replaceWith(Object.assign(document.createElement("span"), { className: "monogram", textContent: initial }));
    });

    $("#btn-toggle-edit", host)?.addEventListener("click", async () => {
      if (editing && !profilesEqual(draft, savedProfile)) {
        const discard = await confirmDialog({
          title: "Discard unsaved profile changes?",
          body: "Your edits haven't been saved yet.",
          confirm: "Discard changes",
          danger: true,
        });
        if (!discard) return;
      }
      editing = !editing;
      if (!editing) draft = cloneProfile(savedProfile);
      paint();
      if (editing) $("#prof-name", main)?.focus();
    });

    $("#btn-sync-now", host)?.addEventListener("click", async () => {
      const ok = await syncNow({ forceFull: true });
      await loadData();
      paint();
      if (ok) toast("Library synced.", "ok");
    });
  }

  function cloudSectionHTML(st, { bare = false } = {}) {
    if (st.user) {
      return `
        <div class="card">
          <h2 class="card-title">Cloud sync &amp; session</h2>
          <p class="hint" style="margin-bottom:var(--s4)">
            ${st.lastSyncedAt ? `Last synced ${esc(timeAgo(st.lastSyncedAt))}.` : "Waiting for first sync."}
            Your profile, characters, personas, stories, and worlds sync automatically.
          </p>
          <div class="form-grid">
            <label class="check">
              <input type="checkbox" id="sync-keys" ${st.syncKeys ? "checked" : ""}>
              <span>Sync API keys to your account
                <small>${st.keyEncryption
                  ? "AUTH_SECRET is active on this server. Synced API keys are encrypted at rest with AES-256-GCM."
                  : "Off by default so API keys stay only on this device. Set AUTH_SECRET on your server to encrypt synced keys at rest."}</small>
              </span>
            </label>
            <div class="actions" style="margin-top:var(--s2)">
              <a class="btn btn-primary" href="#/studio">Open Creator Studio</a>
              <button class="btn" type="button" id="btn-sign-out">Sign out</button>
              <button class="btn btn-danger" type="button" id="btn-delete-cloud">Delete cloud copy</button>
            </div>
            <p class="hint">Deleting the cloud copy removes your synced records from Supabase while leaving your local copy in this browser intact.</p>
          </div>
        </div>`;
    }

    const unconfigured = st.ready && !st.configured;
    const providerBtns = (st.providers?.length ? st.providers : ["google"])
      .filter((p) => PROVIDER_META[p])
      .map((p) => {
        const meta = PROVIDER_META[p];
        return `<a class="btn oauth-btn" href="/api/auth?action=login&amp;provider=${encodeURIComponent(p)}&amp;next=/account">${meta.icon}<span>${esc(meta.label)}</span></a>`;
      })
      .join("");

    return `
      <div class="card">
        <h2 class="card-title">${unconfigured ? "Local Sanctuary" : "Sign in or create an account"}</h2>
        ${bare ? "" : `<p class="lead">${unconfigured
          ? "Multi-user accounts aren't enabled on this deployment yet. Your profile, characters, stories, and worlds stay safely in this browser."
          : "Sign in to sync your devices and publish characters."}</p>`}
        ${authError ? `<div class="note bad" role="alert" style="margin-bottom:var(--s3)">${esc(authError)}</div>` : ""}
        ${unconfigured ? `
          <details class="more auth-setup-details" open>
            <summary>Multi-user &amp; Creator Hub setup (Supabase + Vercel)</summary>
            <div class="auth-setup" role="status">
              <ol class="auth-steps">
                <li>Create a free Supabase project, open <strong>SQL Editor</strong>, and run <code>supabase/schema.sql</code>.</li>
                <li>Under Supabase <em>Authentication → Providers</em>, enable <strong>Email</strong> and/or <strong>Google, Discord, GitHub</strong>. Add <code>${esc(location.origin)}/api/auth?action=callback</code> to <em>Redirect URLs</em>.</li>
                <li>Add <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, <code>AUTH_SECRET</code>, and <code>AUTH_PROVIDERS</code> in Vercel Environment Variables, then redeploy.</li>
              </ol>
            </div>
          </details>
        ` : `
          <div class="auth-grid">
            ${st.emailAuth !== false ? `
              <form class="auth-email-form form-grid" id="email-auth-form" data-mode="signin" novalidate>
                <div class="segmented" role="radiogroup" aria-label="Account mode" id="auth-mode-switch" style="align-self:start">
                  <label><input type="radio" name="auth-mode" value="signin" checked><span>Sign in</span></label>
                  <label><input type="radio" name="auth-mode" value="signup"><span>Create account</span></label>
                </div>
                <div class="auth-reset-head" id="auth-reset-head" hidden>
                  <h3 class="auth-reset-title" id="auth-reset-title" tabindex="-1">Reset your password</h3>
                  <p class="hint">Enter the email you signed up with. We'll send a link to choose a new password.</p>
                </div>
                <div class="field" id="email-name-field" hidden>
                  <label for="auth-name">Display name <span class="label-optional">(optional)</span></label>
                  <input type="text" id="auth-name" maxlength="60" autocomplete="nickname" aria-describedby="auth-name-hint">
                  <p class="hint" id="auth-name-hint">How other people see you. You can change it later.</p>
                </div>
                <div class="field">
                  <label for="auth-email">Email</label>
                  <input type="email" id="auth-email" required maxlength="254" autocomplete="username" inputmode="email"
                    spellcheck="false" autocapitalize="off" placeholder="you@example.com" aria-describedby="auth-email-err">
                  <p class="field-error" id="auth-email-err" hidden></p>
                </div>
                <div class="field" id="auth-pass-field">
                  <div class="field-head">
                    <label for="auth-pass">Password</label>
                    <button type="button" class="link-btn" id="auth-forgot">Forgot password?</button>
                  </div>
                  ${passwordInputHTML("auth-pass", "current-password", "auth-pass-hint auth-pass-err")}
                  <p class="hint" id="auth-pass-hint" hidden>At least 8 characters. A few words together are easy to remember and hard to guess.</p>
                  <p class="field-error" id="auth-pass-err" hidden></p>
                </div>
                <div class="note bad" id="email-auth-err" role="alert" hidden></div>
                <div class="note ok" id="email-auth-ok" role="status" hidden></div>
                <button type="submit" class="btn btn-primary" id="email-auth-submit">Sign in</button>
                <div class="auth-after">
                  <button type="button" class="link-btn" id="auth-resend" hidden>Send the confirmation email again</button>
                  <button type="button" class="link-btn" id="auth-back" hidden>Back to sign in</button>
                </div>
              </form>
            ` : ""}
            ${providerBtns ? `
              <div class="auth-oauth-col">
                ${st.emailAuth !== false ? `<p class="hint auth-divider"><span>Or continue with</span></p>` : ""}
                <div class="auth-actions">
                  ${providerBtns}
                </div>
              </div>
            ` : ""}
          </div>
          <p class="hint" style="margin-top:var(--s4)">
            Prefer to stay local? You can use MoonPaper without an account and download JSON backups anytime in <a href="#/settings">Settings → Your data</a>.
          </p>
        `}
      </div>`;
  }

  function editorSectionHTML(st) {
    if (!editing) return "";
    const bioLen = (draft.bio || "").length;
    const favSet = new Set(draft.favoriteBotIds || []);
    return `
      <form class="card profile-editor" id="profile-form" aria-labelledby="edit-profile-heading">
        <div class="profile-editor-head">
          <div>
            <h2 class="card-title" id="edit-profile-heading" style="margin:0">Edit profile</h2>
            <p class="hint" style="margin-top:2px">Changes preview live on your card above. Save when ready.</p>
          </div>
          <span class="chip" id="prof-dirty-chip" ${profilesEqual(draft, savedProfile) ? "hidden" : ""}>Unsaved changes</span>
        </div>

        <div class="form-grid" style="margin-top:var(--s4)">
          <div class="form-row">
            <div class="field">
              <label for="prof-name">Display name</label>
              <input type="text" id="prof-name" maxlength="48" autocomplete="nickname"
                value="${esc(draft.displayName)}" placeholder="${esc(st.user?.name || "Traveler")}">
              <p class="hint">Shown in the top bar, on your profile card, and on bots you publish.</p>
            </div>
            <div class="field">
              <label for="prof-handle">Title or epithet</label>
              <input type="text" id="prof-handle" maxlength="64"
                value="${esc(draft.handle)}" placeholder="e.g. Archivist of the Frostmoon">
              <p class="hint">Optional subtitle under your name.</p>
            </div>
          </div>

          <div class="form-row">
            <div class="field">
              <label for="prof-creator-handle">Public creator handle <span class="count">@handle</span></label>
              <input type="text" id="prof-creator-handle" maxlength="30" autocomplete="username"
                value="${esc(draft.creatorHandle || "")}" placeholder="e.g. frostmoon">
              <p class="hint">Your shareable creator URL: <code>#/u/${esc(draft.creatorHandle || "your-handle")}</code></p>
            </div>
            <div class="field">
              <label for="prof-website">Website or tip link <span class="count">optional</span></label>
              <input type="url" id="prof-website" maxlength="200"
                value="${esc(draft.website || "")}" placeholder="https://…">
              <p class="hint">Shown on your public creator profile.</p>
            </div>
          </div>

          <div class="field">
            <label for="prof-pronouns">Pronouns</label>
            <input type="text" id="prof-pronouns" maxlength="28"
              value="${esc(draft.pronouns)}" placeholder="e.g. she/her, they/them">
            <div class="chips" style="margin-top:var(--s2)" role="group" aria-label="Common pronouns">
              ${PRONOUN_PRESETS.map((pr) => `<button type="button" class="chip" data-pronoun="${esc(pr)}" aria-pressed="${draft.pronouns === pr}">${esc(pr)}</button>`).join("")}
            </div>
          </div>

          <div class="field">
            <div class="field-head">
              <label for="prof-bio">Bio or personal motto</label>
              <span class="hint" id="prof-bio-count">${bioLen}/240</span>
            </div>
            <textarea id="prof-bio" maxlength="240" rows="3" placeholder="A line about your stories or worlds…">${esc(draft.bio)}</textarea>
          </div>

          <div class="profile-media-grid">
            <div class="field">
              <span class="field-label">Profile avatar</span>
              <div id="prof-avatar-picker">${imagePickerHTML("prof-avatar-file", {
                label: "Upload avatar",
                hint: "Square crop. Overrides your sign-in photo.",
              })}</div>
            </div>

            <div class="field">
              <span class="field-label">Cover banner</span>
              <div id="prof-banner-picker">${imagePickerHTML("prof-banner-file", {
                label: "Upload cover",
                hint: "Wide banner shown behind your profile card.",
                cls: "bg-edit",
              })}</div>
            </div>
          </div>

          <details class="more" ${(draft.sanctuaryTitle || draft.showBioOnHome || favSet.size) ? "open" : ""}>
            <summary>Sanctuary display &amp; pinned favorites <span class="count" id="prof-fav-count">${favSet.size}/4</span></summary>
            <div class="form-grid" style="margin-top:var(--s3)">
              <div class="form-row">
                <div class="field">
                  <label for="prof-sanctuary">Sanctuary heading</label>
                  <input type="text" id="prof-sanctuary" maxlength="44"
                    value="${esc(draft.sanctuaryTitle)}" placeholder="Sanctuary">
                  <p class="hint">Personalize the main title on your home page (leave blank for “Sanctuary”).</p>
                </div>
                <div class="field" style="justify-content:center">
                  <label class="check" style="margin-top:var(--s4)">
                    <input type="checkbox" id="prof-show-bio" ${draft.showBioOnHome ? "checked" : ""}>
                    <span>Show my bio on Sanctuary<small>Replaces the default subtitle under your Sanctuary heading.</small></span>
                  </label>
                </div>
              </div>

              ${allBots.length ? `
                <fieldset class="field">
                  <legend class="field-label">Pinned favorite characters</legend>
                  ${allBots.length > 8 ? `<label class="sr-only" for="prof-fav-q">Filter characters</label>
                    <input type="search" id="prof-fav-q" placeholder="Filter characters…" autocomplete="off" style="margin-bottom:var(--s2)">` : ""}
                  <div class="profile-fav-picker" id="prof-fav-picker">
                    ${allBots.map((b) => `
                      <button type="button" class="chip profile-fav-opt${favSet.has(b.id) ? " is-picked" : ""}" data-fav-bot="${esc(b.id)}" data-fav-name="${esc((b.name || "").toLowerCase())}" aria-pressed="${favSet.has(b.id)}">
                        ${avatarHTML(b.avatar, b.name, 20)}
                        <span>${esc(b.name || "Unnamed")}</span>
                      </button>`).join("")}
                  </div>
                  <p class="hint">Showcase up to 4 favorite characters on your profile card for quick access.</p>
                </fieldset>` : ""}
            </div>
          </details>
        </div>

        <div class="save-bar profile-editor-foot">
          <button class="btn btn-sm btn-quiet" type="button" id="prof-reset">Reset to defaults</button>
          <div class="actions">
            <button class="btn" type="button" id="prof-cancel">Cancel</button>
            <button class="btn btn-primary" type="submit" id="prof-save">Save profile</button>
          </div>
        </div>
      </form>`;
  }

  function paint() {
    const st = getSyncState();
    const customThemesCount = getCustomThemes().length;
    // A repaint replaces every node; keep the reset title focused if it was (or nothing else was).
    const prevFocus = document.activeElement;
    const keepTitleFocus = !paint.newPassFocused || prevFocus?.id === "new-pass-title" || prevFocus === document.body || prevFocus === main;

    if (isGuest(st)) {
      editing = false;
      document.title = "Sign in · MoonPaper";
      main.innerHTML = `<div class="wrap page page-narrow">
        <header class="page-head">
          <div>
            <h1>Sign in</h1>
            <p class="lead">Keep your characters and stories on all your devices, and share characters on Explore. You can use MoonPaper without an account too: everything stays in this browser.</p>
          </div>
        </header>
        ${cloudSectionHTML(st, { bare: true })}
      </div>`;
    } else {
      document.title = "Profile & Account · MoonPaper";
      main.innerHTML = `<div class="wrap page page-narrow">
      <header class="page-head">
        <div>
          <h1>Profile &amp; Account</h1>
          <p class="lead">Your profile, preferences, and sync across devices.</p>
        </div>
      </header>

      ${resetPending && st.user ? newPasswordCardHTML(st) : ""}
      <div id="profile-hero-slot"></div>
      ${editorSectionHTML(st)}

      <div class="card">
        <div class="studio-bar-inner">
          <div>
            <h2 class="card-title" style="margin:0">Appearance &amp; preferences</h2>
            <p class="hint" style="margin-top:4px">Current look: <strong>${esc(lookSummary())}</strong>${customThemesCount ? ` · ${customThemesCount} custom theme${customThemesCount === 1 ? "" : "s"}` : ""}</p>
          </div>
          <div class="actions">
            <a class="btn" href="#/settings">Customize appearance</a>
            <a class="btn" href="#/personas">Personas</a>
          </div>
        </div>
        <label class="check" style="margin-top:var(--s4)">
          <input type="checkbox" id="sync-looks" ${settings.appearance?.syncLooks !== false ? "checked" : ""}>
          <span>Sync appearance &amp; reading preferences across devices
            <small>Keeps your color theme, imported custom themes, custom accent, fonts, reading width, and surface style in sync with your library.</small>
          </span>
        </label>
      </div>

      ${cloudSectionHTML(st)}
    </div>`;
    }

    paintHeroCard();

    // Wire appearance sync toggle
    $("#sync-looks", main)?.addEventListener("change", async (e) => {
      const enabled = e.target.checked;
      const patch = enabled
        ? { syncLooks: true, snapshot: captureLookSnapshot(), customThemes: getCustomThemes(), updatedAt: Date.now() }
        : { syncLooks: false };
      settings = await saveSettings({ appearance: patch });
      toast(enabled ? "Appearance preferences will sync across devices." : "Appearance preferences stay on this device only.", "ok");
    });

    // Wire Profile Editor if open
    const form = $("#profile-form", main);
    if (form) {
      const markDirty = () => {
        const chip = $("#prof-dirty-chip", form);
        if (chip) chip.hidden = profilesEqual(draft, savedProfile);
        paintHeroCard();
      };

      $("#prof-name", form).addEventListener("input", (e) => { draft.displayName = e.target.value; markDirty(); });
      $("#prof-handle", form).addEventListener("input", (e) => { draft.handle = e.target.value; markDirty(); });
      $("#prof-pronouns", form).addEventListener("input", (e) => {
        draft.pronouns = e.target.value;
        $$("[data-pronoun]", form).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pronoun === draft.pronouns.trim())));
        markDirty();
      });
      $$("[data-pronoun]", form).forEach((btn) => btn.addEventListener("click", () => {
        const val = btn.dataset.pronoun;
        draft.pronouns = draft.pronouns === val ? "" : val;
        $("#prof-pronouns", form).value = draft.pronouns;
        $$("[data-pronoun]", form).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pronoun === draft.pronouns)));
        markDirty();
      }));
      $("#prof-bio", form).addEventListener("input", (e) => {
        draft.bio = e.target.value;
        $("#prof-bio-count", form).textContent = `${draft.bio.length}/240`;
        markDirty();
      });
      $("#prof-creator-handle", form)?.addEventListener("input", (e) => { draft.creatorHandle = e.target.value; markDirty(); });
      $("#prof-website", form)?.addEventListener("input", (e) => { draft.website = e.target.value; markDirty(); });
      $("#prof-sanctuary", form).addEventListener("input", (e) => { draft.sanctuaryTitle = e.target.value; markDirty(); });
      $("#prof-show-bio", form).addEventListener("change", (e) => { draft.showBioOnHome = e.target.checked; markDirty(); });

      imagePicker($("#prof-avatar-picker", form), {
        get: () => draft.avatar,
        set: (v) => { draft.avatar = v; markDirty(); },
        name: () => draft.displayName || st.user?.name || "You",
        crop: { round: true, outW: 384, outH: 384, quality: 0.86, title: "Crop profile avatar" },
      });

      imagePicker($("#prof-banner-picker", form), {
        get: () => draft.banner,
        set: (v) => { draft.banner = v; markDirty(); },
        crop: { aspect: 16 / 5, outW: 1440, outH: 450, quality: 0.82, title: "Crop profile cover banner" },
        preview: (url) => {
          const safe = safeImgSrc(url);
          return safe
            ? `<span class="bg-thumb"><img src="${esc(safe)}" alt="" referrerpolicy="no-referrer"></span>`
            : `<span class="bg-thumb is-empty">Default cover</span>`;
        },
      });

      $("#prof-fav-q", form)?.addEventListener("input", (e) => {
        const term = e.target.value.trim().toLowerCase();
        $$("[data-fav-bot]", form).forEach((b) => {
          b.hidden = !!term && !(b.dataset.favName || "").includes(term);
        });
      });

      $("#prof-fav-picker", form)?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-fav-bot]");
        if (!btn) return;
        const id = btn.dataset.favBot;
        const cur = new Set(draft.favoriteBotIds || []);
        if (cur.has(id)) {
          cur.delete(id);
        } else {
          if (cur.size >= 4) { toast("You can pin up to 4 favorite characters."); return; }
          cur.add(id);
        }
        draft.favoriteBotIds = [...cur];
        btn.classList.toggle("is-picked", cur.has(id));
        btn.setAttribute("aria-pressed", String(cur.has(id)));
        $("#prof-fav-count", form).textContent = `${cur.size}/4`;
        markDirty();
      });

      $("#prof-cancel", form).addEventListener("click", async () => {
        if (!profilesEqual(draft, savedProfile)) {
          const discard = await confirmDialog({
            title: "Discard unsaved profile changes?",
            body: "Your edits haven't been saved yet.",
            confirm: "Discard changes",
            danger: true,
          });
          if (!discard) return;
        }
        draft = cloneProfile(savedProfile);
        editing = false;
        paint();
        window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      });

      $("#prof-reset", form).addEventListener("click", async () => {
        const ok = await confirmDialog({
          title: "Reset your custom profile?",
          body: "Clears your custom name, epithet, pronouns, bio, avatar, cover banner, and pinned favorites. Your characters and stories stay untouched.",
          confirm: "Reset profile",
          danger: true,
        });
        if (!ok) return;
        const fresh = cloneProfile(DEFAULT_SETTINGS.profile);
        settings = await saveSettings({ profile: fresh });
        savedProfile = cloneProfile(settings.profile);
        draft = cloneProfile(settings.profile);
        editing = false;
        paint();
        window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        toast("Profile reset to defaults.", "ok");
      });

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const creatorHandle = normalizeCreatorHandle(draft.creatorHandle || "");
        const cleaned = {
          displayName: (draft.displayName || "").trim().slice(0, 48),
          handle: (draft.handle || "").trim().slice(0, 64),
          creatorHandle,
          website: (draft.website || "").trim().slice(0, 200),
          pronouns: (draft.pronouns || "").trim().slice(0, 28),
          bio: (draft.bio || "").trim().slice(0, 240),
          avatar: draft.avatar || null,
          banner: draft.banner || null,
          sanctuaryTitle: (draft.sanctuaryTitle || "").trim().slice(0, 44),
          showBioOnHome: !!draft.showBioOnHome,
          favoriteBotIds: (draft.favoriteBotIds || []).slice(0, 4),
        };
        if (st.user && creatorHandle) {
          try {
            await savePublicCreatorProfile({
              handle: creatorHandle,
              display_name: cleaned.displayName || st.user.name || "Creator",
              bio: cleaned.bio,
              website: cleaned.website,
              pronouns: cleaned.pronouns,
              avatar: cleaned.avatar || st.user.avatar || "",
              banner: cleaned.banner || "",
            });
          } catch (err) {
            toast(err.message, "error");
            return;
          }
        }
        settings = await saveSettings({ profile: cleaned });
        savedProfile = cloneProfile(settings.profile);
        draft = cloneProfile(settings.profile);
        editing = false;
        paint();
        window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        toast(st.user && creatorHandle ? `Profile & @${creatorHandle} creator page saved.` : "Profile saved.", "ok");
      });
    }

    // Wire Email + Password sign-in / sign-up / reset form
    const emailForm = $("#email-auth-form", main);
    if (emailForm) {
      wirePasswordToggles(emailForm);
      const el = (id) => $(`#${id}`, emailForm);
      const errBox = el("email-auth-err");
      const okBox = el("email-auth-ok");
      const submitBtn = el("email-auth-submit");
      const resendBtn = el("auth-resend");
      const LABELS = {
        signin: ["Sign in", "Signing in…"],
        signup: ["Create account", "Creating account…"],
        reset: ["Send reset link", "Sending…"],
      };
      let resendTimer = 0;

      const clearMessages = () => {
        errBox.hidden = true;
        okBox.hidden = true;
        resendBtn.hidden = true;
        setFieldError(emailForm, "auth-email", "");
        setFieldError(emailForm, "auth-pass", "");
      };
      const setMode = (mode, { focus = false } = {}) => {
        emailForm.dataset.mode = mode;
        const isSignup = mode === "signup";
        const isReset = mode === "reset";
        el("auth-mode-switch").hidden = isReset;
        el("auth-reset-head").hidden = !isReset;
        el("email-name-field").hidden = !isSignup;
        el("auth-pass-field").hidden = isReset;
        el("auth-pass").disabled = isReset;
        el("auth-forgot").hidden = mode !== "signin";
        el("auth-pass-hint").hidden = !isSignup;
        el("auth-pass").setAttribute("autocomplete", isSignup ? "new-password" : "current-password");
        el("auth-back").hidden = !isReset;
        submitBtn.textContent = LABELS[mode][0];
        if (!isReset) emailForm.querySelector(`input[name="auth-mode"][value="${mode}"]`).checked = true;
        clearMessages();
        if (focus) (isReset ? el("auth-reset-title") : el("auth-email")).focus();
      };
      const showError = (err) => {
        errBox.textContent = err.message;
        errBox.hidden = false;
        if (err.code === "email_not_confirmed") resendBtn.hidden = false;
      };
      const startResendCooldown = () => {
        let left = 60;
        resendBtn.disabled = true;
        resendBtn.textContent = `Send again in ${left}s`;
        clearInterval(resendTimer);
        resendTimer = setInterval(() => {
          left -= 1;
          if (left <= 0 || !resendBtn.isConnected) {
            clearInterval(resendTimer);
            resendBtn.disabled = false;
            resendBtn.textContent = "Send the confirmation email again";
            return;
          }
          resendBtn.textContent = `Send again in ${left}s`;
        }, 1000);
      };

      emailForm.querySelectorAll('input[name="auth-mode"]').forEach((r) => r.addEventListener("change", () => setMode(r.value)));
      el("auth-forgot").addEventListener("click", () => setMode("reset", { focus: true }));
      el("auth-back").addEventListener("click", () => setMode("signin", { focus: true }));
      // A field's message clears as soon as you start fixing it.
      ["auth-email", "auth-pass"].forEach((id) => el(id).addEventListener("input", () => {
        if (el(id).getAttribute("aria-invalid") === "true") setFieldError(emailForm, id, "");
      }));

      resendBtn.addEventListener("click", async () => {
        const email = el("auth-email").value.trim();
        if (!setFieldError(emailForm, "auth-email", emailProblem(email))) { el("auth-email").focus(); return; }
        resendBtn.disabled = true;
        try {
          const res = await resendConfirmation(email);
          errBox.hidden = true;
          okBox.textContent = res.message;
          okBox.hidden = false;
          startResendCooldown();
        } catch (err) {
          resendBtn.disabled = false;
          showError(err);
        }
      });

      emailForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const mode = emailForm.dataset.mode;
        clearMessages();
        const email = el("auth-email").value.trim();
        const password = el("auth-pass").value;
        const emailOk = setFieldError(emailForm, "auth-email", emailProblem(email));
        let passOk = true;
        if (mode !== "reset") {
          passOk = setFieldError(emailForm, "auth-pass",
            !password ? (mode === "signup" ? "Choose a password." : "Enter your password.")
              : mode === "signup" && password.length < 8 ? "Use at least 8 characters."
                : "");
        }
        if (!emailOk || !passOk) {
          (!emailOk ? el("auth-email") : el("auth-pass")).focus();
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = LABELS[mode][1];
        emailForm.setAttribute("aria-busy", "true");
        try {
          if (mode === "reset") {
            const res = await requestPasswordReset(email);
            okBox.textContent = res.message;
            okBox.hidden = false;
            return;
          }
          const displayName = el("auth-name").value.trim();
          const res = mode === "signup"
            ? await emailSignUp({ email, password, displayName })
            : await emailSignIn({ email, password });
          if (res.needsEmailConfirm) {
            el("auth-pass").value = "";
            okBox.textContent = `We sent a confirmation link to ${email}. Open it to finish creating your account, then you're signed in.`;
            okBox.hidden = false;
            resendBtn.hidden = false;
            return;
          }
          toast(mode === "signup" ? "Welcome to MoonPaper!" : "Signed in. Syncing your Sanctuary.", "ok");
          await loadData();
          paint();
        } catch (err) {
          showError(err);
          if (err.code === "invalid_credentials") el("auth-pass").select();
        } finally {
          if (submitBtn.isConnected) {
            submitBtn.disabled = false;
            submitBtn.textContent = LABELS[emailForm.dataset.mode][0];
            emailForm.removeAttribute("aria-busy");
          }
        }
      });
    }

    // Wire the "Set a new password" card (after a reset link)
    const newPassForm = $("#new-pass-form", main);
    if (newPassForm) {
      wirePasswordToggles(newPassForm);
      const input = $("#new-pass", newPassForm);
      const saveBtn = $("#new-pass-save", newPassForm);
      const fail = $("#new-pass-fail", newPassForm);
      input.addEventListener("input", () => { if (input.getAttribute("aria-invalid") === "true") setFieldError(newPassForm, "new-pass", ""); });
      $("#new-pass-later", newPassForm).addEventListener("click", () => { resetPending = false; paint(); });
      if (keepTitleFocus) {
        paint.newPassFocused = true;
        const focusTitle = () => {
          const a = document.activeElement;
          if (a === document.body || a === main || !a) $("#new-pass-title", main)?.focus();
        };
        $("#new-pass-title", main)?.focus();
        setTimeout(focusTitle, 0); // after the router's own focus on <main>
      }
      newPassForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        fail.hidden = true;
        const pw = input.value;
        if (!setFieldError(newPassForm, "new-pass", !pw ? "Choose a new password." : pw.length < 8 ? "Use at least 8 characters." : "")) {
          input.focus();
          return;
        }
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving…";
        try {
          await updatePassword(pw);
          resetPending = false;
          toast("New password saved. Use it next time you sign in.", "ok");
          paint();
        } catch (err) {
          fail.textContent = err.message;
          fail.hidden = false;
          saveBtn.disabled = false;
          saveBtn.textContent = "Save new password";
        }
      });
    }

    // Wire signed-in cloud controls
    $("#sync-keys", main)?.addEventListener("change", async (e) => {
      await setSyncKeys(e.target.checked);
      toast(e.target.checked ? "API keys will sync with your account." : "API keys will stay on this device only.", "ok");
    });

    $("#btn-sign-out", main)?.addEventListener("click", async () => {
      const choice = await new Promise((resolve) => {
        let settled = false;
        const finish = (val) => { if (!settled) { settled = true; resolve(val); } };
        const dlg = openDialog(`
          <div class="dialog-body">
            <h2>Sign out of MoonPaper?</h2>
            <p class="hint">Your synced library stays safely in your account. Choose what to do with the local copy on this browser:</p>
            <div class="dialog-actions">
              <button class="btn btn-ghost" type="button" data-out="cancel">Cancel</button>
              <button class="btn" type="button" data-out="keep">Keep local copy</button>
              <button class="btn btn-danger" type="button" data-out="clear">Sign out &amp; clear browser</button>
            </div>
          </div>`, { onClose: () => finish("cancel") });
        dlg.addEventListener("click", (ev) => {
          const btn = ev.target.closest("[data-out]");
          if (!btn) return;
          const val = btn.dataset.out;
          finish(val);
          dlg.close();
        });
      });
      if (choice === "cancel") return;
      await signOut({ clearLocal: choice === "clear" });
      await loadData();
      toast(choice === "clear" ? "Signed out and cleared local browser data." : "Signed out.", "ok");
      paint();
    });

    $("#btn-delete-cloud", main)?.addEventListener("click", async () => {
      const ok = await confirmDialog({
        title: "Delete your cloud copy?",
        body: "This removes all synced bots, chats, personas, and lore from the database. Your local data in this browser will stay.",
        confirm: "Delete cloud copy",
        danger: true,
      });
      if (!ok) return;
      try {
        await deleteCloudData();
        toast("Cloud copy deleted.", "ok");
        paint();
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }

  paint();
  const off = onSyncChange(async () => {
    if (editing) {
      paintHeroCard();
      return;
    }
    await loadData();
    paint();
  });

  return {
    cleanup() { off(); },
    isDirty() { return editing && !profilesEqual(draft, savedProfile); },
  };
}
