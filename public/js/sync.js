// Local-first cloud sync client for MoonPaper.
// IndexedDB stays the fast local source of truth; when signed in with Google
// (via Supabase OAuth + RLS), local writes are debounced and synced per-record,
// and remote changes are pulled on load, tab focus, and reconnect.
import { db, onWrite } from "./db.js";
import { notifyChange, wipeAll, seed, mergeClipboard } from "./store.js";

const SYNC_STORES = ["bots", "personas", "chats", "lore"];
const SYNC_KV_KEYS = new Set(["settings", "connections", "presets", "lorebooks", "botPersonas", "clipboard"]);
const MAX_BATCH_BYTES = 2_400_000; // safely below Vercel's 4.5 MB request body cap
const MAX_BATCH_COUNT = 80;
const PUSH_DEBOUNCE_MS = 700;
const FOCUS_THROTTLE_MS = 30_000;

let state = {
  ready: false,
  configured: false,
  providers: ["google"],
  emailAuth: true,
  keyEncryption: false,
  user: null,
  status: "idle", // idle | syncing | synced | error | offline
  lastSyncedAt: 0,
  syncKeys: false,
  error: "",
};

const listeners = new Set();
export function onSyncChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getSyncState() { return { ...state }; }
function setState(patch) {
  state = { ...state, ...patch };
  const snap = getSyncState();
  listeners.forEach((fn) => fn(snap));
}

async function readSyncMeta() {
  return (await db.getKV("syncState", null)) ?? { userId: null, lastSyncedAt: 0, syncKeys: false };
}

async function writeSyncMeta(patch) {
  const next = { ...(await readSyncMeta()), ...patch };
  await db.setKV("syncState", next, { silent: true });
  return next;
}

function recordTimestamp(store, value) {
  if (!value || typeof value !== "object") return Date.now();
  return Number(value.updatedAt || value.lastChatAt || value.createdAt) || Date.now();
}

function sanitizeForPush(store, id, value, syncKeys) {
  if (store !== "kv" || id !== "connections" || syncKeys || !Array.isArray(value?.value)) return value;
  return {
    ...value,
    value: value.value.map((c) => (c && typeof c === "object" ? { ...c, apiKey: "" } : c)),
  };
}

// ---------- Pending push queue ----------

const pending = new Map(); // `${store}:${id}` -> sync record
let pushTimer = null;
let flushing = null;
let syncing = null;
let lastFocusPull = 0;

function enqueueWrite({ op, store, id, value }) {
  if (!state.user) return;
  if (store === "kv" && !SYNC_KV_KEYS.has(id)) return;
  if (store !== "kv" && !SYNC_STORES.includes(store)) return;
  const nowMs = Date.now();
  const key = `${store}:${id}`;
  if (op === "delete") {
    pending.set(key, { store, record_id: id, data: null, updated_at: nowMs, deleted_at: nowMs });
  } else {
    pending.set(key, {
      store,
      record_id: id,
      data: sanitizeForPush(store, id, value, state.syncKeys),
      updated_at: Math.max(nowMs, recordTimestamp(store, value)),
      deleted_at: null,
    });
  }
  scheduleFlush();
}

function scheduleFlush() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { pushTimer = null; flushPending(); }, PUSH_DEBOUNCE_MS);
}

async function postRecords(records) {
  if (!records.length) return;
  const batches = [];
  let batch = [];
  let bytes = 32;
  for (const r of records) {
    const size = new Blob([JSON.stringify(r)]).size + 2;
    if (size > 4_000_000) {
      throw new Error(`One item (${r.store}) is too large to sync (over 4 MB). Try a smaller portrait image.`);
    }
    if (batch.length && (batch.length >= MAX_BATCH_COUNT || bytes + size > MAX_BATCH_BYTES)) {
      batches.push(batch);
      batch = [];
      bytes = 32;
    }
    batch.push(r);
    bytes += size;
  }
  if (batch.length) batches.push(batch);

  for (const chunk of batches) {
    const res = await fetch("/api/sync", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ records: chunk }),
    });
    if (res.status === 401) {
      setState({ user: null, status: "idle", error: "Session expired. Sign in again to keep syncing." });
      throw new Error("Session expired.");
    }
    if (!res.ok) {
      let msg = `Sync upload failed (${res.status}).`;
      try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
      throw new Error(msg);
    }
  }
}

export async function flushPending() {
  if (!state.user || !pending.size) return;
  if (!navigator.onLine) { setState({ status: "offline", error: "" }); return; }
  if (flushing) return flushing;
  const snapshot = new Map(pending);
  pending.clear();
  flushing = (async () => {
    setState({ status: "syncing", error: "" });
    try {
      await postRecords([...snapshot.values()]);
      const t = Date.now();
      await writeSyncMeta({ lastSyncedAt: t });
      setState({ status: "synced", lastSyncedAt: t, error: "" });
    } catch (err) {
      // Put unsent items back in queue unless newer edits already replaced them.
      for (const [k, v] of snapshot) {
        if (!pending.has(k)) pending.set(k, v);
      }
      setState({ status: navigator.onLine ? "error" : "offline", error: err.message });
    } finally {
      flushing = null;
      if (pending.size && state.user && navigator.onLine && state.status === "synced") scheduleFlush();
    }
  })();
  return flushing;
}

// ---------- Full / incremental pull + first-login merge ----------

async function applyRemoteRecords(records) {
  let changed = false;
  for (const r of records) {
    if (r.deleted_at) {
      await db.delete(r.store, r.record_id, { silent: true });
      changed = true;
      continue;
    }
    if (!r.data) continue;
    if (r.store === "kv") {
      if (!SYNC_KV_KEYS.has(r.record_id)) continue;
      let nextVal = r.data.value;
      // Preserve locally saved API keys if remote connections arrived without keys.
      if (r.record_id === "connections" && Array.isArray(nextVal)) {
        const existing = await db.getKV("connections", []);
        const localById = new Map(existing.map((c) => [c.id, c]));
        nextVal = nextVal.map((c) => ({ ...c, apiKey: c.apiKey || localById.get(c.id)?.apiKey || "" }));
      }
      // The clipboard merges instead of replacing, so saves made on two devices
      // both survive. If the merge holds something the cloud lacks, push it back.
      if (r.record_id === "clipboard") {
        const merged = mergeClipboard(await db.getKV("clipboard", null), nextVal);
        const same = JSON.stringify(merged) === JSON.stringify(mergeClipboard(nextVal, null));
        await db.setKV("clipboard", merged, { silent: same });
        changed = true;
        continue;
      }
      await db.setKV(r.record_id, nextVal, { silent: true });
      changed = true;
    } else if (SYNC_STORES.includes(r.store)) {
      const local = await db.get(r.store, r.record_id);
      const localTs = local ? recordTimestamp(r.store, local) : 0;
      if (!local || r.updated_at >= localTs) {
        await db.put(r.store, r.data, { silent: true });
        changed = true;
      }
    }
  }
  return changed;
}

async function gatherLocalRecords(skipSet = new Set()) {
  const out = [];
  const nowMs = Date.now();
  for (const store of SYNC_STORES) {
    const rows = await db.all(store);
    for (const row of rows) {
      if (!row?.id) continue;
      if (skipSet.has(`${store}:${row.id}`)) continue;
      out.push({
        store,
        record_id: String(row.id),
        data: row,
        updated_at: recordTimestamp(store, row),
        deleted_at: null,
      });
    }
  }
  for (const key of SYNC_KV_KEYS) {
    if (skipSet.has(`kv:${key}`)) continue;
    const row = await db.get("kv", key);
    if (!row) continue;
    out.push({
      store: "kv",
      record_id: key,
      data: sanitizeForPush("kv", key, row, state.syncKeys),
      updated_at: nowMs,
      deleted_at: null,
    });
  }
  return out;
}

export async function syncNow({ forceFull = false } = {}) {
  if (!state.user) return false;
  if (!navigator.onLine) { setState({ status: "offline", error: "" }); return false; }
  if (syncing) return syncing;

  syncing = (async () => {
    setState({ status: "syncing", error: "" });
    try {
      // Flush any queued local writes first so we don't overwrite them on pull.
      if (pending.size) {
        const queued = [...pending.values()];
        pending.clear();
        await postRecords(queued);
      }

      const meta = await readSyncMeta();
      const firstForUser = meta.userId !== state.user.id;
      const since = forceFull || firstForUser ? 0 : (meta.lastSyncedAt || 0);

      const res = await fetch(`/api/sync?since=${encodeURIComponent(since)}`, { credentials: "same-origin" });
      if (res.status === 401) {
        setState({ user: null, status: "idle", error: "Session expired. Sign in again." });
        return false;
      }
      if (!res.ok) {
        let msg = `Sync failed (${res.status}).`;
        try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
        throw new Error(msg);
      }

      const { records = [], serverTime } = await res.json();
      const remoteByKey = new Map(records.map((r) => [`${r.store}:${r.record_id}`, r]));
      const changed = await applyRemoteRecords(records);

      // On first sign-in on this device (or explicit full sync), upload any local
      // items that aren't in the cloud yet (or are newer locally).
      if (firstForUser || forceFull) {
        const skip = new Set();
        for (const [k, r] of remoteByKey) {
          if (r.deleted_at) { skip.add(k); continue; }
          if (r.store === "kv") { skip.add(k); continue; }
          const local = await db.get(r.store, r.record_id);
          if (!local || r.updated_at >= recordTimestamp(r.store, local)) skip.add(k);
        }
        const toPush = await gatherLocalRecords(skip);
        if (toPush.length) await postRecords(toPush);
      }

      const syncedAt = Math.max(Number(serverTime) || Date.now(), ...records.map((r) => r.updated_at || 0));
      await writeSyncMeta({ userId: state.user.id, lastSyncedAt: syncedAt });
      setState({ status: "synced", lastSyncedAt: syncedAt, error: "" });
      if (changed) notifyChange("all");
      return true;
    } catch (err) {
      setState({ status: navigator.onLine ? "error" : "offline", error: err.message });
      return false;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

export async function setSyncKeys(enabled) {
  const on = !!enabled;
  await writeSyncMeta({ syncKeys: on });
  setState({ syncKeys: on });
  if (state.user) {
    const conn = await db.get("kv", "connections");
    if (conn) {
      enqueueWrite({ op: "put", store: "kv", id: "connections", value: conn });
      await flushPending();
    }
  }
}

export async function signOut({ clearLocal = false } = {}) {
  if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
  pending.clear();
  try {
    await fetch("/api/auth?action=logout", { method: "POST", credentials: "same-origin" });
  } catch { /* ignore network errors during sign-out */ }
  await writeSyncMeta({ userId: null, lastSyncedAt: 0 });
  setState({ user: null, status: "idle", lastSyncedAt: 0, error: "" });
  if (clearLocal) {
    await wipeAll();
    await seed();
    notifyChange("all");
  }
}

// An Error that also carries the server's code (e.g. "email_not_confirmed"),
// so the sign-in form can offer the right next step.
function authError(data, fallback) {
  const err = new Error(data?.error || fallback);
  err.code = data?.code || "";
  return err;
}

async function postAuth(action, body, fallback) {
  const res = await fetch(`/api/auth?action=${action}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw authError(data, fallback);
  return data;
}

export function requestPasswordReset(email) {
  return postAuth("email_reset", { email }, "Could not send the reset link.");
}

export function resendConfirmation(email) {
  return postAuth("email_resend", { email }, "Could not send the email again.");
}

export async function updatePassword(password) {
  return postAuth("password_update", { password }, "Could not save the new password.");
}

// Links in sign-up and reset emails come back as
//   /#access_token=…&refresh_token=…&type=signup|recovery
// or, when the link is stale, /#error=…&error_description=…
// Run before the first route: swaps the tokens for the session cookie and
// points the address at the account page, so the tokens never sit in the
// address bar or history. Returns the hash to route to, or null.
export async function takeAuthReturn() {
  const raw = location.hash.replace(/^#/, "");
  if (!/(^|&)(access_token|error_description|error_code)=/.test(raw)) return null;
  const p = new URLSearchParams(raw);
  history.replaceState(history.state, "", `${location.pathname}${location.search}#/account`);
  if (!p.get("access_token")) {
    const msg = p.get("error_code") === "otp_expired"
      ? "That email link has expired or was already used. Request a new one below."
      : (p.get("error_description") || "That email link didn't work. Request a new one below.");
    return `#/account?auth_error=${encodeURIComponent(msg)}`;
  }
  const type = p.get("type") === "recovery" ? "recovery" : "confirmed";
  try {
    const data = await postAuth("adopt_session", {
      access_token: p.get("access_token"),
      refresh_token: p.get("refresh_token"),
      expires_in: p.get("expires_in"),
    }, "That link has expired. Request a new one.");
    if (data.user) setState({ user: data.user, error: "" });
    return `#/account?auth_return=${type}`;
  } catch (err) {
    return `#/account?auth_error=${encodeURIComponent(err.message)}`;
  }
}

export async function emailSignIn({ email, password }) {
  const res = await fetch("/api/auth?action=email_signin", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw authError(data, "Could not sign in.");
  if (data.user) {
    setState({ user: data.user, error: "" });
    syncNow({ forceFull: true });
  }
  return data;
}

export async function emailSignUp({ email, password, displayName = "" }) {
  const res = await fetch("/api/auth?action=email_signup", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, displayName }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw authError(data, "Could not create account.");
  if (data.user) {
    setState({ user: data.user, error: "" });
    syncNow({ forceFull: true });
  }
  return data;
}

export async function deleteCloudData() {
  if (!state.user) return false;
  const res = await fetch("/api/sync", { method: "DELETE", credentials: "same-origin" });
  if (!res.ok) {
    let msg = `Could not delete cloud data (${res.status}).`;
    try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
    throw new Error(msg);
  }
  await writeSyncMeta({ lastSyncedAt: 0 });
  setState({ lastSyncedAt: 0, status: "idle" });
  return true;
}

// ---------- Initialization ----------

let initPromise = null;

export function initSync() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    onWrite(enqueueWrite);

    const meta = await readSyncMeta();
    setState({ lastSyncedAt: meta.lastSyncedAt || 0, syncKeys: !!meta.syncKeys });

    try {
      const res = await fetch("/api/auth?action=session", { credentials: "same-origin" });
      if (res.ok) {
        const info = await res.json();
        setState({
          ready: true,
          configured: !!info.configured,
          providers: info.providers?.length ? info.providers : ["google"],
          emailAuth: info.emailAuth !== false,
          keyEncryption: !!info.keyEncryption,
          user: info.user ?? null,
        });
        if (info.user) syncNow();
      } else {
        setState({ ready: true });
      }
    } catch {
      setState({ ready: true, status: navigator.onLine ? "idle" : "offline" });
    }

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || !state.user) return;
      if (Date.now() - lastFocusPull < FOCUS_THROTTLE_MS) return;
      lastFocusPull = Date.now();
      syncNow();
    });
    window.addEventListener("online", () => {
      if (state.user) syncNow();
    });
    window.addEventListener("offline", () => {
      if (state.user) setState({ status: "offline" });
    });
    window.addEventListener("pagehide", () => {
      if (state.user && pending.size) flushPending();
    });

    return getSyncState();
  })();
  return initPromise;
}
