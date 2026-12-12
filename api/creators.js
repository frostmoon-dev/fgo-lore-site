// Public Creator Profiles & Follow API for MoonPaper (Supabase PostgREST + RLS).
// - GET  /api/creators?handle=<handle>   -> public creator profile, stats & published bots
// - GET  /api/creators?id=<uuid>         -> lookup creator by user_id
// - GET  /api/creators?me=1              -> caller's own public profile (bootstrapped if needed)
// - GET  /api/creators?featured=1        -> directory of active bot creators
// - POST /api/creators                   -> action: profile | follow
import {
  json, getSession, supaRestFetch, supaPublicRestFetch,
  normalizeHandle, ensureCreatorProfile,
} from "../lib/supabase.js";
import { checkRateLimit } from "../lib/rate-limit.js";
import { verifySameOrigin, readJsonBody, isUuid, sanitizeImageUrl } from "../lib/security.js";

const BOT_COLS = [
  "id", "slug", "creator_id", "source_bot_id", "name", "tagline", "series", "tags",
  "avatar", "content_rating", "visibility", "definition_visible", "token_count",
  "lore_count", "likes_count", "imports_count", "published_at", "updated_at",
].join(",");

function safeWebsite(raw) {
  const s = String(raw ?? "").trim().slice(0, 200);
  if (!s) return "";
  try {
    const u = new URL(s.startsWith("http://") || s.startsWith("https://") ? s : `https://${s}`);
    if (!["https:", "http:"].includes(u.protocol)) return "";
    return u.toString();
  } catch {
    return "";
  }
}

async function handleGet(request, { session, cookies, cfg }) {
  const url = new URL(request.url);

  if (url.searchParams.get("me") === "1") {
    if (!session) return json({ error: "Sign in to view your creator profile." }, 401, cookies);
    const profile = await ensureCreatorProfile(cfg, session);
    return json({ configured: true, profile }, 200, cookies);
  }

  if (url.searchParams.get("featured") === "1") {
    // Only people who have shared at least one public character: signing up
    // doesn't make someone a creator.
    const botsRes = await supaPublicRestFetch(cfg, "/mp_published_bots?visibility=eq.public&select=creator_id&order=published_at.desc&limit=500");
    const rows = botsRes.ok ? await botsRes.json().catch(() => []) : [];
    const ids = [...new Set((Array.isArray(rows) ? rows : []).map((r) => r.creator_id).filter(isUuid))].slice(0, 24);
    if (!ids.length) return json({ configured: true, creators: [] }, 200, cookies);
    const res = await supaPublicRestFetch(cfg, `/mp_profiles?user_id=in.(${ids.join(",")})&select=user_id,handle,display_name,bio,avatar,pronouns,updated_at`);
    if (!res.ok) return json({ configured: true, creators: [] }, 200, cookies);
    const found = await res.json().catch(() => []);
    const byId = new Map((Array.isArray(found) ? found : []).map((p) => [p.user_id, p]));
    return json({ configured: true, creators: ids.map((id) => byId.get(id)).filter(Boolean) }, 200, cookies);
  }

  const rawHandle = url.searchParams.get("handle") || "";
  const rawId = String(url.searchParams.get("id") || "").trim();
  const handle = normalizeHandle(rawHandle);
  const id = isUuid(rawId) ? rawId : "";
  if (!handle && !id) return json({ error: "Specify a valid creator handle or id." }, 400, cookies);

  const filter = handle ? `handle=eq.${encodeURIComponent(handle)}` : `user_id=eq.${encodeURIComponent(id)}`;
  const pRes = await supaPublicRestFetch(cfg, `/mp_profiles?${filter}&select=user_id,handle,display_name,bio,avatar,banner,pronouns,website,created_at&limit=1`);
  if (!pRes.ok) return json({ error: "Could not load creator profile." }, 502, cookies);
  const pRows = await pRes.json().catch(() => []);
  const profile = Array.isArray(pRows) ? pRows[0] : null;
  if (!profile) return json({ error: "Creator not found." }, 404, cookies);

  const isMe = !!(session?.user?.id && session.user.id === profile.user_id);
  const cid = encodeURIComponent(profile.user_id);
  const visFilter = isMe ? "" : "&visibility=eq.public";

  const [botsRes, followersRes, followingMeRes] = await Promise.all([
    supaPublicRestFetch(cfg, `/mp_published_bots?creator_id=eq.${cid}${visFilter}&select=${BOT_COLS}&order=likes_count.desc,published_at.desc&limit=60`, {
      accessToken: isMe ? session.at : "",
    }),
    supaPublicRestFetch(cfg, `/mp_creator_follows?creator_id=eq.${cid}&select=follower_id`),
    session?.user?.id && !isMe
      ? supaRestFetch(cfg, session.at, `/mp_creator_follows?follower_id=eq.${encodeURIComponent(session.user.id)}&creator_id=eq.${cid}&select=creator_id&limit=1`)
      : Promise.resolve(null),
  ]);

  const botsList = botsRes.ok ? await botsRes.json().catch(() => []) : [];
  const followers = followersRes.ok ? await followersRes.json().catch(() => []) : [];
  const followingRows = followingMeRes?.ok ? await followingMeRes.json().catch(() => []) : [];
  const list = Array.isArray(botsList) ? botsList : [];

  return json({
    configured: true,
    profile,
    isMe,
    following: Array.isArray(followingRows) && followingRows.length > 0,
    stats: {
      bots: list.length,
      followers: Array.isArray(followers) ? followers.length : 0,
      likes: list.reduce((n, b) => n + (Number(b.likes_count) || 0), 0),
      imports: list.reduce((n, b) => n + (Number(b.imports_count) || 0), 0),
    },
    bots: list.map((b) => ({
      ...b,
      creator: {
        user_id: profile.user_id,
        handle: profile.handle,
        display_name: profile.display_name,
        avatar: profile.avatar,
        pronouns: profile.pronouns,
      },
      isOwner: isMe,
    })),
  }, 200, cookies);
}

async function handlePost(request, { session, cookies, cfg }) {
  if (!session) return json({ error: "Sign in to continue." }, 401, cookies);
  const parsed = await readJsonBody(request, { maxBytes: 1_800_000 });
  if (parsed.error) return json({ error: parsed.error }, parsed.status, cookies);
  const body = parsed.data;
  const action = String(body?.action || "");

  if (action === "profile") {
    const rl = checkRateLimit(`creator:profile:${session.user.id}`, { limit: 20, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Too many profile saves. Wait a moment." }, 429, cookies);

    const handle = normalizeHandle(body?.handle);
    if (!handle) {
      return json({ error: "Choose a handle (3 to 30 letters, numbers, hyphens, or underscores)." }, 400, cookies);
    }
    const displayName = String(body?.display_name ?? body?.displayName ?? "").trim().slice(0, 60);
    if (!displayName) return json({ error: "Enter a display name." }, 400, cookies);

    const row = {
      user_id: session.user.id,
      handle,
      display_name: displayName,
      bio: String(body?.bio ?? "").trim().slice(0, 320),
      avatar: sanitizeImageUrl(body?.avatar, { maxBytes: 600_000 }),
      banner: sanitizeImageUrl(body?.banner, { maxBytes: 900_000 }),
      pronouns: String(body?.pronouns ?? "").trim().slice(0, 32),
      website: safeWebsite(body?.website),
      updated_at: new Date().toISOString(),
    };

    const res = await supaRestFetch(cfg, session.at, "/mp_profiles?on_conflict=user_id", {
      method: "POST",
      body: row,
      prefer: "resolution=merge-duplicates,return=representation",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (/23505|duplicate key|unique/i.test(text)) {
        return json({ error: `The handle @${handle} is already taken. Try another one.` }, 409, cookies);
      }
      return json({ error: text || `Could not save creator profile (${res.status}).` }, 502, cookies);
    }
    const rows = await res.json().catch(() => []);
    return json({ ok: true, profile: Array.isArray(rows) && rows[0] ? rows[0] : row }, 200, cookies);
  }

  if (action === "follow") {
    const rl = checkRateLimit(`creator:follow:${session.user.id}`, { limit: 40, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Slow down a little." }, 429, cookies);
    const creatorId = String(body?.creatorId ?? "").trim();
    if (!isUuid(creatorId)) return json({ error: "Invalid creatorId." }, 400, cookies);
    if (creatorId === session.user.id) return json({ error: "You cannot follow yourself." }, 400, cookies);

    const fid = encodeURIComponent(session.user.id);
    const cid = encodeURIComponent(creatorId);
    const check = await supaRestFetch(cfg, session.at, `/mp_creator_follows?follower_id=eq.${fid}&creator_id=eq.${cid}&select=creator_id&limit=1`);
    const found = check.ok ? await check.json().catch(() => []) : [];
    let following = false;
    if (Array.isArray(found) && found.length) {
      await supaRestFetch(cfg, session.at, `/mp_creator_follows?follower_id=eq.${fid}&creator_id=eq.${cid}`, {
        method: "DELETE",
        prefer: "return=minimal",
      });
      following = false;
    } else {
      const ins = await supaRestFetch(cfg, session.at, "/mp_creator_follows", {
        method: "POST",
        body: { follower_id: session.user.id, creator_id: creatorId },
        prefer: "return=minimal",
      });
      if (!ins.ok) return json({ error: "Could not follow creator." }, 502, cookies);
      following = true;
    }
    const countRes = await supaPublicRestFetch(cfg, `/mp_creator_follows?creator_id=eq.${cid}&select=follower_id`);
    const rows = countRes.ok ? await countRes.json().catch(() => []) : [];
    return json({ ok: true, following, followers: Array.isArray(rows) ? rows.length : 0 }, 200, cookies);
  }

  return json({ error: "Unknown creator action." }, 400, cookies);
}

async function handle(request) {
  const csrfErr = verifySameOrigin(request);
  if (csrfErr) return json({ error: csrfErr }, 403);

  const { session, cookies, cfg } = await getSession(request);
  if (!cfg.configured) {
    if (request.method === "GET") return json({ configured: false, creators: [], bots: [] }, 200);
    return json({ error: "Creator profiles require Supabase to be configured on this server." }, 503);
  }
  if (request.method === "GET") return handleGet(request, { session, cookies, cfg });
  if (request.method === "POST") return handlePost(request, { session, cookies, cfg });
  return json({ error: "Use GET or POST." }, 405, cookies);
}

export default { fetch: handle };
