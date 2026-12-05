import { bots, personas, chats, lore } from "../store.js";
import { $, esc, timeAgo, toast, confirmDialog, openDialog } from "../ui.js";
import { getSyncState, onSyncChange, syncNow, signOut, setSyncKeys, deleteCloudData } from "../sync.js";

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

function logoHTML() {
  return `<div class="auth-logo" aria-hidden="true">
    <img class="auth-logo-img" src="logo.png?v=9" alt="" width="136" height="136">
  </div>`;
}

export async function render(main) {
  document.title = "Account · MoonPaper";
  const params = queryParams();
  const authError = params.get("auth_error") || "";
  const justSignedIn = params.get("signed_in") === "1";

  if (authError || justSignedIn) {
    history.replaceState(history.state, "", "#/account");
  }
  if (justSignedIn) {
    toast("Signed in. Syncing your MoonPaper library.", "ok");
  }

  let counts = { bots: 0, chats: 0, personas: 0, lore: 0 };
  async function loadCounts() {
    const [b, c, p, l] = await Promise.all([bots.all(), chats.all(), personas.all(), lore.all()]);
    counts = { bots: b.length, chats: c.length, personas: p.length, lore: l.length };
  }
  await loadCounts();

  function paint() {
    const st = getSyncState();
    if (!st.user) {
      paintSignedOut(st);
    } else {
      paintSignedIn(st);
    }
  }

  function paintSignedOut(st) {
    const unconfigured = st.ready && !st.configured;
    const providerBtns = (st.providers?.length ? st.providers : ["google"])
      .filter((p) => PROVIDER_META[p])
      .map((p) => {
        const meta = PROVIDER_META[p];
        return `<a class="btn oauth-btn" href="/api/auth?action=login&amp;provider=${encodeURIComponent(p)}&amp;next=/account">${meta.icon}<span>${esc(meta.label)}</span></a>`;
      })
      .join("");

    main.innerHTML = `<div class="wrap page auth-page">
      <section class="card auth-card" aria-labelledby="auth-heading">
        ${logoHTML()}
        <h1 id="auth-heading" class="auth-title">${unconfigured ? "Local Sanctuary" : "Sign in to MoonPaper"}</h1>
        <p class="auth-lead">${unconfigured
          ? "Cloud sync isn't enabled on this deployment yet. Your characters, stories, and worlds stay safely in this browser."
          : "Keep your characters, personas, stories, and worlds synced across every device."}</p>

        ${authError ? `<div class="note bad" role="alert">${esc(authError)}</div>` : ""}
        ${st.error && !authError ? `<div class="note bad" role="alert">${esc(st.error)}</div>` : ""}

        ${unconfigured ? `
          <div class="auth-actions">
            <a class="btn btn-primary auth-local-cta" href="#/">Return to Sanctuary</a>
          </div>
          <details class="more auth-setup-details">
            <summary>Self-host cloud sync setup</summary>
            <div class="auth-setup" role="status">
              <ol class="auth-steps">
                <li>Run <code>supabase/schema.sql</code> in your Supabase SQL Editor.</li>
                <li>Enable <strong>Google</strong> under Supabase <em>Authentication → Providers</em> and add <code>${esc(location.origin)}/api/auth?action=callback</code> to <em>Redirect URLs</em>.</li>
                <li>Add <code>SUPABASE_URL</code>, <code>SUPABASE_ANON_KEY</code>, and <code>AUTH_SECRET</code> in Vercel Environment Variables, then redeploy.</li>
              </ol>
            </div>
          </details>
        ` : `
          <div class="auth-actions">
            ${providerBtns}
          </div>
          <div class="auth-divider" aria-hidden="true"><span>or</span></div>
          <p class="auth-guest">
            Prefer to keep everything on this device?
            <a href="#/">Continue locally without an account</a>
          </p>
        `}
        <p class="hint auth-fine">Your local library currently holds ${counts.bots} characters, ${counts.chats} stories, and ${counts.personas} personas.</p>
      </section>
    </div>`;
  }

  function paintSignedIn(st) {
    const u = st.user;
    const badge = syncBadge(st);
    const providerName = PROVIDER_META[u.provider]?.short || "Account";
    const initial = esc((u.name || u.email || "?").trim().charAt(0).toUpperCase());
    const avatarEl = u.avatar
      ? `<span class="avatar auth-avatar"><img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer"></span>`
      : `<span class="avatar auth-avatar"><span class="monogram" aria-hidden="true">${initial}</span></span>`;

    main.innerHTML = `<div class="wrap page page-narrow">
      <header class="page-head">
        <div>
          <h1>Your account</h1>
          <p class="lead">Cloud sync keeps your library up to date across every device where you sign in.</p>
        </div>
      </header>

      <div class="card auth-profile-card">
        <div class="auth-profile">
          ${avatarEl}
          <div class="auth-profile-meta">
            <h2 class="card-title" style="margin:0">${esc(u.name)}</h2>
            ${u.email ? `<p class="hint">${esc(u.email)}</p>` : ""}
            <div class="auth-badges">
              <span class="sync-pill ${badge.cls}" id="sync-pill"><span class="sync-dot" aria-hidden="true"></span>${esc(badge.text)}</span>
              <span class="hint">Signed in with ${esc(providerName)}</span>
            </div>
          </div>
          <button class="btn btn-primary" type="button" id="btn-sync-now" ${st.status === "syncing" ? "disabled" : ""}>
            ${st.status === "syncing" ? "Syncing…" : "Sync now"}
          </button>
        </div>

        ${st.error ? `<div class="note bad" role="alert" style="margin-top:var(--s4)">${esc(st.error)}</div>` : ""}

        <p class="hint" style="margin-top:var(--s4)">
          ${st.lastSyncedAt ? `Last synced ${esc(timeAgo(st.lastSyncedAt))}.` : "Waiting for first sync."}
        </p>

        <div class="auth-stats" aria-label="Library summary">
          <div class="usage-tile"><span class="usage-k">Bots</span><strong class="usage-v">${counts.bots}</strong></div>
          <div class="usage-tile"><span class="usage-k">Chats</span><strong class="usage-v">${counts.chats}</strong></div>
          <div class="usage-tile"><span class="usage-k">Personas</span><strong class="usage-v">${counts.personas}</strong></div>
          <div class="usage-tile"><span class="usage-k">Lore</span><strong class="usage-v">${counts.lore}</strong></div>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Sync preferences</h2>
        <label class="check">
          <input type="checkbox" id="sync-keys" ${st.syncKeys ? "checked" : ""}>
          <span>Sync API keys to your account
            <small>${st.keyEncryption
              ? "AUTH_SECRET is active on this server. Synced API keys are encrypted at rest with AES-256-GCM."
              : "Off by default so API keys stay only on this device. Set AUTH_SECRET on your server to encrypt synced keys at rest."}</small>
          </span>
        </label>
        <p class="hint" style="margin-top:var(--s2)">
          Need a local file copy too? You can still download or restore a JSON backup anytime in <a href="#/settings">Settings → Your data</a>.
        </p>
      </div>

      <div class="card">
        <h2 class="card-title">Session &amp; cloud data</h2>
        <div class="actions">
          <button class="btn" type="button" id="btn-sign-out">Sign out</button>
          <button class="btn btn-danger" type="button" id="btn-delete-cloud">Delete cloud copy</button>
        </div>
        <p class="hint" style="margin-top:var(--s3)">
          Deleting the cloud copy removes your synced records from Supabase while leaving your local copy in this browser intact.
        </p>
      </div>
    </div>`;

    const img = $(".auth-avatar img", main);
    img?.addEventListener("error", () => {
      img.replaceWith(Object.assign(document.createElement("span"), { className: "monogram", textContent: initial }));
    });

    $("#btn-sync-now", main)?.addEventListener("click", async () => {
      const ok = await syncNow({ forceFull: true });
      await loadCounts();
      paint();
      if (ok) toast("Library synced.", "ok");
    });

    $("#sync-keys", main)?.addEventListener("change", async (e) => {
      await setSyncKeys(e.target.checked);
      toast(e.target.checked ? "API keys will sync with your account." : "API keys will stay on this device only.", "ok");
    });

    $("#btn-sign-out", main)?.addEventListener("click", async () => {
      const choice = await new Promise((resolve) => {
        const dlg = openDialog({
          title: "Sign out of MoonPaper?",
          body: `<p>Your synced library stays safely in your account. Choose what to do with the local copy on this browser:</p>`,
          foot: `
            <button class="btn" type="button" data-out="cancel">Cancel</button>
            <button class="btn" type="button" data-out="keep">Sign out (keep local copy)</button>
            <button class="btn btn-danger" type="button" data-out="clear">Sign out &amp; clear browser</button>
          `,
          onClose: () => resolve("cancel"),
        });
        dlg.addEventListener("click", (ev) => {
          const btn = ev.target.closest("[data-out]");
          if (!btn) return;
          const val = btn.dataset.out;
          dlg.close();
          resolve(val);
        });
      });
      if (choice === "cancel") return;
      await signOut({ clearLocal: choice === "clear" });
      await loadCounts();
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
  const offSync = onSyncChange(async () => {
    await loadCounts();
    paint();
  });
  return { cleanup: offSync };
}
