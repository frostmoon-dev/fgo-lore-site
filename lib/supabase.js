// Zero-dependency Supabase Auth (PKCE OAuth) + PostgREST helper for MoonPaper.
// Uses only SUPABASE_URL + SUPABASE_ANON_KEY so every database read/write runs
// under the signed-in user's own JWT and is enforced by Postgres RLS.
// Optional AUTH_SECRET encrypts the HttpOnly session cookie and synced API keys.
import crypto from "node:crypto";

export const SESSION_COOKIE = "mp_session";
export const OAUTH_COOKIE = "mp_oauth";
export const ALLOWED_STORES = new Set(["bots", "personas", "chats", "lore", "kv"]);
const ALLOWED_PROVIDERS = new Set(["google", "discord", "github"]);

export function supaConfig() {
  const onVercel = !!process.env.VERCEL;
  const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const anonKey = (process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  const secret = (process.env.AUTH_SECRET ?? "").trim();
  const rawProviders = (process.env.AUTH_PROVIDERS ?? "google")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => ALLOWED_PROVIDERS.has(s));
  const providers = rawProviders.length ? [...new Set(rawProviders)] : ["google"];
  const allowEmail = String(process.env.AUTH_ALLOW_EMAIL ?? "true").trim().toLowerCase() !== "false";
  const secretStrong = secret.length >= 32;
  // On production deployments, refuse plaintext session cookies unless a 32+ char AUTH_SECRET is set.
  const authSecretReady = !onVercel || secretStrong;
  return { configured: !!(url && anonKey), url, anonKey, secret, secretStrong, authSecretReady, providers, allowEmail };
}

export function json(data, status = 200, cookies = []) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify(data), { status, headers });
}

export function redirect(location, cookies = []) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

export function originOf(request) {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host") || url.host;
  return `${proto}://${host}`;
}

export function isSecureRequest(request) {
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (proto) return proto === "https";
  return new URL(request.url).protocol === "https:";
}

export function parseCookies(request) {
  const raw = request.headers.get("cookie") ?? "";
  const out = {};
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function serializeCookie(name, value, { maxAge, secure = true, path = "/" } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, "HttpOnly", "SameSite=Lax"];
  if (secure) parts.push("Secure");
  if (Number.isInteger(maxAge)) parts.push(`Max-Age=${maxAge}`);
  return parts.join("; ");
}

// ---------- Authenticated encryption (AES-256-GCM) ----------

function deriveKey(secret, purpose) {
  return crypto.createHash("sha256").update(`${purpose}:${secret}`).digest();
}

function sealText(plain, secret, purpose) {
  const key = deriveKey(secret, purpose);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

function openText(token, secret, purpose) {
  if (typeof token !== "string" || !token.startsWith("v1.")) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  try {
    const [, ivB64, tagB64, encB64] = parts;
    const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKey(secret, purpose), Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const dec = Buffer.concat([decipher.update(Buffer.from(encB64, "base64url")), decipher.final()]);
    return dec.toString("utf8");
  } catch {
    return null;
  }
}

export function encodeCookiePayload(obj, secret) {
  const raw = JSON.stringify(obj);
  if (process.env.VERCEL && (!secret || secret.length < 32)) {
    throw new Error("AUTH_SECRET (32+ chars) is required in production.");
  }
  if (secret) return sealText(raw, secret, "mp-cookie");
  return `p.${Buffer.from(raw, "utf8").toString("base64url")}`;
}

export function decodeCookiePayload(val, secret) {
  if (!val) return null;
  if (process.env.VERCEL && (!secret || secret.length < 32)) return null;
  try {
    if (val.startsWith("v1.")) {
      if (!secret) return null;
      const plain = openText(val, secret, "mp-cookie");
      return plain ? JSON.parse(plain) : null;
    }
    if (val.startsWith("p.") && !process.env.VERCEL && !secret) {
      return JSON.parse(Buffer.from(val.slice(2), "base64url").toString("utf8"));
    }
  } catch {
    return null;
  }
  return null;
}

// Encrypt/decrypt LLM provider API keys inside kv:connections when AUTH_SECRET is set.
export function protectRecordForStorage(store, recordId, data, secret) {
  if (!secret || store !== "kv" || recordId !== "connections" || !Array.isArray(data?.value)) return data;
  return {
    ...data,
    value: data.value.map((c) => {
      if (!c || typeof c !== "object" || !c.apiKey || String(c.apiKey).startsWith("enc:")) return c;
      return { ...c, apiKey: `enc:${sealText(String(c.apiKey), secret, "mp-apikey")}` };
    }),
  };
}

export function unprotectRecordFromStorage(store, recordId, data, secret) {
  if (store !== "kv" || recordId !== "connections" || !Array.isArray(data?.value)) return data;
  return {
    ...data,
    value: data.value.map((c) => {
      if (!c || typeof c !== "object" || typeof c.apiKey !== "string" || !c.apiKey.startsWith("enc:")) return c;
      if (!secret) return { ...c, apiKey: "" };
      const plain = openText(c.apiKey.slice(4), secret, "mp-apikey");
      return { ...c, apiKey: plain ?? "" };
    }),
  };
}

// ---------- PKCE ----------

export function createPkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(16).toString("base64url");
  return { verifier, challenge, state };
}

// ---------- Session formatting & refresh ----------

export function publicUser(u) {
  if (!u) return null;
  const meta = u.user_metadata ?? {};
  const appMeta = u.app_metadata ?? {};
  return {
    id: u.id,
    email: u.email ?? "",
    name: meta.full_name || meta.name || meta.user_name || (u.email ? u.email.split("@")[0] : "Account"),
    avatar: meta.avatar_url || meta.picture || "",
    provider: appMeta.provider || "google",
  };
}

export function packSession(authJson) {
  const u = publicUser(authJson.user);
  const expiresAt = authJson.expires_at
    ? Number(authJson.expires_at)
    : Math.floor(Date.now() / 1000) + Number(authJson.expires_in ?? 3600);
  return {
    at: authJson.access_token,
    rt: authJson.refresh_token,
    exp: expiresAt,
    user: u,
  };
}

export async function supaAuthFetch(cfg, path, { method = "GET", body, accessToken } = {}) {
  const headers = { apikey: cfg.anonKey, Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(`${cfg.url}/auth/v1${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
}

// Reads the HttpOnly session cookie and refreshes the Supabase access token if
// close to expiry. Always returns any Set-Cookie headers the caller should emit.
export async function getSession(request) {
  const cfg = supaConfig();
  if (!cfg.configured) return { session: null, cookies: [], cfg };
  const cookies = parseCookies(request);
  const raw = decodeCookiePayload(cookies[SESSION_COOKIE], cfg.secret);
  if (!raw?.at || !raw?.rt || !raw?.user?.id) return { session: null, cookies: [], cfg };

  const secure = isSecureRequest(request);
  const nowSec = Math.floor(Date.now() / 1000);
  if (raw.exp && raw.exp - nowSec > 60) {
    return { session: raw, cookies: [], cfg };
  }

  // Refresh the access token transparently.
  try {
    const res = await supaAuthFetch(cfg, "/token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: raw.rt },
    });
    if (!res.ok) {
      const clear = serializeCookie(SESSION_COOKIE, "", { maxAge: 0, secure });
      return { session: null, cookies: [clear], cfg };
    }
    const refreshed = packSession(await res.json());
    const setCookie = serializeCookie(SESSION_COOKIE, encodeCookiePayload(refreshed, cfg.secret), {
      maxAge: 60 * 60 * 24 * 30,
      secure,
    });
    return { session: refreshed, cookies: [setCookie], cfg };
  } catch {
    return { session: null, cookies: [], cfg };
  }
}

export async function supaRestFetch(cfg, accessToken, path, { method = "GET", body, prefer } = {}) {
  const headers = {
    apikey: cfg.anonKey,
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  return fetch(`${cfg.url}/rest/v1${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
}

// Public (anonymous or signed-in) read/RPC helper for Community Hub & Creator pages.
export async function supaPublicRestFetch(cfg, path, { method = "GET", body, prefer, accessToken = "" } = {}) {
  return supaRestFetch(cfg, accessToken || cfg.anonKey, path, { method, body, prefer });
}

export function normalizeHandle(raw) {
  const clean = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 30);
  if (clean.length < 3) return "";
  return /^[a-z0-9][a-z0-9_-]{1,28}[a-z0-9]$/.test(clean) ? clean : "";
}

export function makeSlug(name, suffix = "") {
  const base = String(name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "character";
  const tail = suffix || crypto.randomBytes(3).toString("hex");
  const full = `${base}-${tail}`.replace(/^-+|-+$/g, "");
  return full.length >= 3 ? full : `bot-${tail}`;
}

export function defaultHandleForUser(user) {
  const fromName = normalizeHandle(user?.name || user?.email?.split("@")[0] || "");
  const shortId = String(user?.id ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase() || crypto.randomBytes(3).toString("hex");
  if (fromName && fromName.length <= 22) return `${fromName}-${shortId}`;
  return `creator-${shortId}`;
}

// Ensures a signed-in user has a row in mp_profiles before publishing or commenting.
export async function ensureCreatorProfile(cfg, session) {
  const uid = encodeURIComponent(session.user.id);
  const existing = await supaRestFetch(cfg, session.at, `/mp_profiles?user_id=eq.${uid}&select=user_id,handle,display_name,bio,avatar,banner,pronouns,website&limit=1`);
  if (existing.ok) {
    const rows = await existing.json();
    if (Array.isArray(rows) && rows[0]) return rows[0];
  }
  const row = {
    user_id: session.user.id,
    handle: defaultHandleForUser(session.user),
    display_name: String(session.user.name || "Creator").trim().slice(0, 60) || "Creator",
    avatar: String(session.user.avatar || "").slice(0, 500),
    updated_at: new Date().toISOString(),
  };
  const created = await supaRestFetch(cfg, session.at, "/mp_profiles?on_conflict=user_id", {
    method: "POST",
    body: row,
    prefer: "resolution=merge-duplicates,return=representation",
  });
  if (created.ok) {
    const rows = await created.json().catch(() => []);
    if (Array.isArray(rows) && rows[0]) return rows[0];
  }
  return row;
}
