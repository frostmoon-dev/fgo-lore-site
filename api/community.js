// Community Bot Hub API for MoonPaper (Supabase PostgREST + RLS).
// - GET    /api/community                  -> browse/search published bots (?q, ?tag, ?series, ?rating, ?sort, ?creator, ?mine=1, ?limit, ?offset)
// - GET    /api/community?slug=...         -> full character showcase + creator + comments
// - POST   /api/community                  -> action: publish | like | import | comment | delete_comment | report
// - DELETE /api/community?id=<uuid>        -> unpublish creator's own bot
import {
  json, getSession, supaRestFetch, supaPublicRestFetch,
  makeSlug, ensureCreatorProfile, normalizeHandle,
} from "../lib/supabase.js";
import { getClientIp, checkRateLimit } from "../lib/rate-limit.js";
import { verifySameOrigin, readJsonBody, isUuid, safeSearchTerm, sanitizeImageUrl } from "../lib/security.js";

const VALID_RATINGS = new Set(["sfw", "mature", "explicit"]);
const VALID_VIS = new Set(["public", "unlisted"]);
const VALID_REASONS = new Set(["underage", "harassment", "stolen", "spam", "untagged_nsfw", "other"]);
const MAX_PUBLISH_BYTES = 3_200_000;

const LIST_COLS = [
  "id", "slug", "creator_id", "source_bot_id", "name", "tagline", "series", "tags",
  "avatar", "content_rating", "visibility", "definition_visible", "token_count",
  "lore_count", "likes_count", "imports_count", "published_at", "updated_at",
].join(",");

const DETAIL_COLS = `${LIST_COLS},creator_notes,card`;

function sanitizeCardPayload(raw = {}) {
  const str = (v, max = 32000) => String(v ?? "").slice(0, max);
  const tags = (Array.isArray(raw.tags) ? raw.tags : [])
    .map((t) => safeSearchTerm(t, 32))
    .filter(Boolean)
    .slice(0, 12);
  const altGreetings = (Array.isArray(raw.altGreetings) ? raw.altGreetings : [])
    .map((g) => str(g, 12000))
    .filter((g) => g.trim())
    .slice(0, 12);
  const voiceAnchor = (Array.isArray(raw.character_voice_anchor) ? raw.character_voice_anchor : [])
    .map((l) => str(l, 240).trim())
    .filter(Boolean)
    .slice(0, 3);
  const bundledLore = (Array.isArray(raw.bundledLore) ? raw.bundledLore : [])
    .filter((e) => e && typeof e === "object" && String(e.title ?? "").trim() && String(e.content ?? "").trim())
    .slice(0, 80)
    .map((e) => ({
      title: str(e.title, 120).trim(),
      category: str(e.category || "Other", 24).trim(),
      keywords: (Array.isArray(e.keywords) ? e.keywords : [])
        .map((k) => String(k ?? "").trim().toLowerCase().slice(0, 48))
        .filter(Boolean)
        .slice(0, 12),
      content: str(e.content, 6000).trim(),
      always: !!e.always,
    }));

  return {
    name: str(raw.name, 80).trim(),
    tagline: str(raw.tagline, 220).trim(),
    series: str(raw.series, 80).trim(),
    tags,
    avatar: sanitizeImageUrl(raw.avatar, { maxBytes: 700_000 }),
    description: str(raw.description, 32000),
    personality: str(raw.personality, 8000),
    scenario: str(raw.scenario, 16000),
    greeting: str(raw.greeting, 16000),
    altGreetings,
    examples: str(raw.examples, 24000),
    character_voice_anchor: voiceAnchor,
    systemPrompt: str(raw.systemPrompt, 12000),
    postHistory: str(raw.postHistory, 8000),
    creatorNotes: str(raw.creatorNotes, 4000),
    bondEnabled: raw.bondEnabled !== false,
    bondKind: str(raw.bondKind || "affection", 32),
    bondLevels: Array.isArray(raw.bondLevels) ? raw.bondLevels.slice(0, 6) : null,
    bondMilestones: raw.bondMilestones !== false,
    contentMode: raw.contentMode === "safe" ? "safe" : "site",
    realTime: !!raw.realTime,
    thoughts: !!raw.thoughts,
    trackerLines: (Array.isArray(raw.trackerLines) ? raw.trackerLines : []).map((x) => str(x, 40).trim()).filter(Boolean).slice(0, 6),
    look: raw.look && typeof raw.look === "object" ? raw.look : null,
    ambience: raw.ambience && typeof raw.ambience === "object" ? raw.ambience : null,
    bundledLore,
  };
}

function estimateCardTokens(card) {
  const chars = [
    card.name, card.description, card.personality, card.scenario,
    card.greeting, card.examples, card.systemPrompt, card.postHistory,
    ...(card.character_voice_anchor || []),
  ].reduce((n, s) => n + String(s ?? "").length, 0);
  return Math.max(1, Math.ceil(chars / 4));
}

async function fetchProfilesMap(cfg, userIds) {
  const unique = [...new Set((userIds || []).filter((id) => isUuid(id)))];
  if (!unique.length) return new Map();
  const inList = unique.map((id) => `"${id}"`).join(",");
  const res = await supaPublicRestFetch(cfg, `/mp_profiles?user_id=in.(${encodeURIComponent(inList)})&select=user_id,handle,display_name,avatar,pronouns`);
  if (!res.ok) return new Map();
  const rows = await res.json().catch(() => []);
  return new Map((Array.isArray(rows) ? rows : []).map((p) => [p.user_id, p]));
}

function attachCreator(bot, profileMap) {
  const p = profileMap.get(bot.creator_id);
  return {
    ...bot,
    creator: p
      ? { user_id: p.user_id, handle: p.handle, display_name: p.display_name, avatar: p.avatar, pronouns: p.pronouns }
      : { user_id: bot.creator_id, handle: "", display_name: "Creator", avatar: "", pronouns: "" },
  };
}

function redactHiddenCard(card) {
  if (!card || typeof card !== "object") return {};
  return {
    name: card.name,
    tagline: card.tagline,
    series: card.series,
    tags: card.tags ?? [],
    avatar: card.avatar ?? "",
    greeting: card.greeting ?? "",
    altGreetingsCount: Array.isArray(card.altGreetings) ? card.altGreetings.length : 0,
    creatorNotes: card.creatorNotes ?? "",
    bundledLoreTitles: (card.bundledLore ?? []).map((e) => e.title),
    definitionHidden: true,
  };
}

function cleanSlugParam(raw) {
  const s = String(raw ?? "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{2,80}$/.test(s) ? s : "";
}

async function handleGet(request, { session, cookies, cfg }) {
  const url = new URL(request.url);
  const slug = cleanSlugParam(url.searchParams.get("slug"));
  const rawId = String(url.searchParams.get("id") || "").trim();
  const id = isUuid(rawId) ? rawId : "";

  if ((url.searchParams.has("slug") && !slug) || (url.searchParams.has("id") && !id)) {
    return json({ error: "Invalid character identifier." }, 400, cookies);
  }

  // ---- Single character detail ----
  if (slug || id) {
    const filter = slug ? `slug=eq.${encodeURIComponent(slug)}` : `id=eq.${encodeURIComponent(id)}`;
    const res = await supaPublicRestFetch(cfg, `/mp_published_bots?${filter}&select=${DETAIL_COLS}&limit=1`, {
      accessToken: session?.at,
    });
    if (!res.ok) {
      return json({ error: "Could not load this character." }, res.status === 404 ? 404 : 502, cookies);
    }
    const rows = await res.json().catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return json({ error: "Character not found." }, 404, cookies);

    const isOwner = !!(session?.user?.id && session.user.id === row.creator_id);
    const [commentsRes, likedRes] = await Promise.all([
      supaPublicRestFetch(cfg, `/mp_bot_comments?bot_id=eq.${encodeURIComponent(row.id)}&select=id,bot_id,user_id,body,created_at&order=created_at.desc&limit=50`),
      session?.user?.id
        ? supaRestFetch(cfg, session.at, `/mp_bot_likes?user_id=eq.${encodeURIComponent(session.user.id)}&bot_id=eq.${encodeURIComponent(row.id)}&select=bot_id&limit=1`)
        : Promise.resolve(null),
    ]);

    const rawComments = commentsRes.ok ? await commentsRes.json().catch(() => []) : [];
    const likedRows = likedRes?.ok ? await likedRes.json().catch(() => []) : [];
    const liked = Array.isArray(likedRows) && likedRows.length > 0;

    const profileIds = [row.creator_id, ...(Array.isArray(rawComments) ? rawComments.map((c) => c.user_id) : [])];
    const profiles = await fetchProfilesMap(cfg, profileIds);

    const comments = (Array.isArray(rawComments) ? rawComments : []).map((c) => {
      const author = profiles.get(c.user_id);
      return {
        ...c,
        author: author
          ? { user_id: author.user_id, handle: author.handle, display_name: author.display_name, avatar: author.avatar }
          : { user_id: c.user_id, handle: "", display_name: "Member", avatar: "" },
        canDelete: !!(session?.user?.id && (session.user.id === c.user_id || isOwner)),
      };
    });

    const visibleCard = row.definition_visible || isOwner ? row.card : redactHiddenCard(row.card);
    return json({
      configured: true,
      bot: {
        ...attachCreator(row, profiles),
        card: visibleCard,
        isOwner,
        liked,
      },
      comments,
    }, 200, cookies);
  }

  // ---- List / browse / search ----
  const mine = url.searchParams.get("mine") === "1";
  if (mine && !session) return json({ error: "Sign in to view your published characters." }, 401, cookies);

  const q = safeSearchTerm(url.searchParams.get("q"), 80);
  const tag = safeSearchTerm(url.searchParams.get("tag"), 32).toLowerCase();
  const series = safeSearchTerm(url.searchParams.get("series"), 80);
  const rating = String(url.searchParams.get("rating") || "sfw").toLowerCase();
  const sort = String(url.searchParams.get("sort") || "popular").toLowerCase();
  const creatorParam = String(url.searchParams.get("creator") || "").trim().slice(0, 60);
  const limit = Math.max(1, Math.min(48, Number(url.searchParams.get("limit")) || 24));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);

  const params = [`select=${LIST_COLS}`, `limit=${limit}`, `offset=${offset}`];

  if (mine) {
    params.push(`creator_id=eq.${encodeURIComponent(session.user.id)}`);
  } else {
    params.push("visibility=eq.public");
    if (creatorParam) {
      let creatorId = creatorParam;
      if (!/^[0-9a-f-]{36}$/i.test(creatorParam)) {
        const h = normalizeHandle(creatorParam);
        if (!h) return json({ configured: true, items: [], hasMore: false }, 200, cookies);
        const pRes = await supaPublicRestFetch(cfg, `/mp_profiles?handle=eq.${encodeURIComponent(h)}&select=user_id&limit=1`);
        const pRows = pRes.ok ? await pRes.json().catch(() => []) : [];
        creatorId = pRows?.[0]?.user_id || "";
        if (!creatorId) return json({ configured: true, items: [], hasMore: false }, 200, cookies);
      }
      params.push(`creator_id=eq.${encodeURIComponent(creatorId)}`);
    }
    if (rating === "sfw") params.push("content_rating=eq.sfw");
    else if (rating === "mature") params.push("content_rating=in.(sfw,mature)");
    else if (rating === "explicit") params.push("content_rating=eq.explicit");
    // rating === "all" returns all ratings
  }

  if (q) {
    const pat = `*${q}*`;
    params.push(`or=(name.ilike.${encodeURIComponent(pat)},tagline.ilike.${encodeURIComponent(pat)},series.ilike.${encodeURIComponent(pat)})`);
  }
  if (tag) params.push(`tags=cs.${encodeURIComponent(`{${tag}}`)}`);
  if (series) params.push(`series=ilike.${encodeURIComponent(series)}`);

  const order = sort === "newest"
    ? "published_at.desc"
    : sort === "imports"
      ? "imports_count.desc,likes_count.desc,published_at.desc"
      : sort === "updated"
        ? "updated_at.desc"
        : "likes_count.desc,imports_count.desc,published_at.desc";
  params.push(`order=${order}`);

  const res = await supaPublicRestFetch(cfg, `/mp_published_bots?${params.join("&")}`, {
    accessToken: mine ? session.at : "",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (/42P01|relation .* does not exist/i.test(text)) {
      return json({
        configured: true,
        schemaMissing: true,
        items: [],
        error: "Community tables are not installed yet. Run the latest supabase/schema.sql in your Supabase SQL Editor.",
      }, 200, cookies);
    }
    return json({ error: text || `Could not load community bots (${res.status}).` }, 502, cookies);
  }
  const rows = await res.json().catch(() => []);
  const list = Array.isArray(rows) ? rows : [];
  const profiles = await fetchProfilesMap(cfg, list.map((b) => b.creator_id));

  let likedIds = new Set();
  if (session?.user?.id && list.length) {
    const inIds = list.map((b) => `"${b.id}"`).join(",");
    const lRes = await supaRestFetch(cfg, session.at, `/mp_bot_likes?user_id=eq.${encodeURIComponent(session.user.id)}&bot_id=in.(${encodeURIComponent(inIds)})&select=bot_id`);
    if (lRes.ok) {
      const lRows = await lRes.json().catch(() => []);
      likedIds = new Set((Array.isArray(lRows) ? lRows : []).map((x) => x.bot_id));
    }
  }

  return json({
    configured: true,
    items: list.map((b) => ({
      ...attachCreator(b, profiles),
      liked: likedIds.has(b.id),
      isOwner: !!(session?.user?.id && session.user.id === b.creator_id),
    })),
    hasMore: list.length === limit,
  }, 200, cookies);
}

async function handlePost(request, { session, cookies, cfg }) {
  const ip = getClientIp(request);
  const parsed = await readJsonBody(request, { maxBytes: MAX_PUBLISH_BYTES });
  if (parsed.error) return json({ error: parsed.error }, parsed.status, cookies);
  const body = parsed.data;
  const action = String(body?.action || "");

  // ---- Import published bot into user's Sanctuary (works signed-in or guest) ----
  if (action === "import") {
    const rl = checkRateLimit(`comm:import:${ip}`, { limit: 40, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Too many imports in a short time. Wait a moment." }, 429, cookies);
    const botId = String(body?.botId ?? "").trim();
    if (!isUuid(botId)) return json({ error: "Invalid botId." }, 400, cookies);

    const res = await supaPublicRestFetch(cfg, `/mp_published_bots?id=eq.${encodeURIComponent(botId)}&select=${DETAIL_COLS}&limit=1`, {
      accessToken: session?.at,
    });
    if (!res.ok) return json({ error: "Could not fetch character." }, 502, cookies);
    const rows = await res.json().catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return json({ error: "Character not found." }, 404, cookies);

    let nextImports = row.imports_count + 1;
    try {
      const rpc = await supaPublicRestFetch(cfg, "/rpc/mp_record_bot_import", {
        method: "POST",
        body: { target_bot_id: row.id },
        accessToken: session?.at,
      });
      if (rpc.ok) {
        const n = await rpc.json().catch(() => null);
        if (Number.isFinite(Number(n))) nextImports = Number(n);
      }
    } catch { /* non-fatal */ }

    const profiles = await fetchProfilesMap(cfg, [row.creator_id]);
    const creator = profiles.get(row.creator_id);
    return json({
      ok: true,
      imports_count: nextImports,
      published: {
        id: row.id,
        slug: row.slug,
        content_rating: row.content_rating,
        definition_visible: row.definition_visible,
        creator: creator
          ? { handle: creator.handle, display_name: creator.display_name }
          : { handle: "", display_name: "Creator" },
      },
      card: row.card,
    }, 200, cookies);
  }

  // All remaining POST actions require a signed-in user.
  if (!session) return json({ error: "Sign in to continue." }, 401, cookies);

  // ---- Publish or update a bot ----
  if (action === "publish") {
    const rl = checkRateLimit(`comm:publish:${session.user.id}`, { limit: 20, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Publishing too quickly. Please wait a moment." }, 429, cookies);

    const sourceBotId = String(body?.sourceBotId ?? "").trim().slice(0, 80);
    if (!sourceBotId || !/^[\w.-]{1,80}$/.test(sourceBotId)) return json({ error: "Invalid character ID." }, 400, cookies);

    const card = sanitizeCardPayload(body?.card ?? {});
    if (!card.name) return json({ error: "Give your character a name before publishing." }, 400, cookies);
    if (!card.description.trim() && !card.greeting.trim()) {
      return json({ error: "Add a definition or first message before publishing." }, 400, cookies);
    }

    const contentRating = VALID_RATINGS.has(body?.contentRating) ? body.contentRating : "sfw";
    const visibility = VALID_VIS.has(body?.visibility) ? body.visibility : "public";
    const definitionVisible = body?.definitionVisible !== false;

    await ensureCreatorProfile(cfg, session);

    // Reuse existing slug if creator is updating an already-published bot.
    const existingRes = await supaRestFetch(
      cfg,
      session.at,
      `/mp_published_bots?creator_id=eq.${encodeURIComponent(session.user.id)}&source_bot_id=eq.${encodeURIComponent(sourceBotId)}&select=id,slug&limit=1`,
    );
    const existingRows = existingRes.ok ? await existingRes.json().catch(() => []) : [];
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    const slug = existing?.slug || makeSlug(card.name);

    const row = {
      slug,
      creator_id: session.user.id,
      source_bot_id: sourceBotId,
      name: card.name,
      tagline: card.tagline,
      series: card.series,
      tags: card.tags.map((t) => t.toLowerCase()),
      avatar: card.avatar,
      content_rating: contentRating,
      visibility,
      definition_visible: definitionVisible,
      creator_notes: card.creatorNotes,
      token_count: estimateCardTokens(card),
      lore_count: card.bundledLore.length,
      card,
      updated_at: new Date().toISOString(),
    };

    const saveRes = await supaRestFetch(cfg, session.at, "/mp_published_bots?on_conflict=creator_id,source_bot_id", {
      method: "POST",
      body: row,
      prefer: "resolution=merge-duplicates,return=representation",
    });
    if (!saveRes.ok) {
      const text = await saveRes.text().catch(() => "");
      return json({ error: text || `Could not publish character (${saveRes.status}).` }, 502, cookies);
    }
    const savedRows = await saveRes.json().catch(() => []);
    const saved = Array.isArray(savedRows) ? savedRows[0] : row;
    return json({ ok: true, updated: !!existing, bot: saved }, 200, cookies);
  }

  // ---- Toggle like ----
  if (action === "like") {
    const rl = checkRateLimit(`comm:like:${session.user.id}`, { limit: 60, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Slow down a little." }, 429, cookies);
    const botId = String(body?.botId ?? "").trim();
    if (!isUuid(botId)) return json({ error: "Invalid botId." }, 400, cookies);

    const uid = encodeURIComponent(session.user.id);
    const bid = encodeURIComponent(botId);
    const check = await supaRestFetch(cfg, session.at, `/mp_bot_likes?user_id=eq.${uid}&bot_id=eq.${bid}&select=bot_id&limit=1`);
    const found = check.ok ? await check.json().catch(() => []) : [];
    let liked = false;
    if (Array.isArray(found) && found.length) {
      await supaRestFetch(cfg, session.at, `/mp_bot_likes?user_id=eq.${uid}&bot_id=eq.${bid}`, { method: "DELETE", prefer: "return=minimal" });
      liked = false;
    } else {
      const ins = await supaRestFetch(cfg, session.at, "/mp_bot_likes", {
        method: "POST",
        body: { user_id: session.user.id, bot_id: botId },
        prefer: "return=minimal",
      });
      if (!ins.ok) return json({ error: "Could not save like." }, 502, cookies);
      liked = true;
    }
    const countRes = await supaPublicRestFetch(cfg, `/mp_published_bots?id=eq.${bid}&select=likes_count&limit=1`);
    const countRows = countRes.ok ? await countRes.json().catch(() => []) : [];
    const likes_count = Number(countRows?.[0]?.likes_count ?? 0);
    return json({ ok: true, liked, likes_count }, 200, cookies);
  }

  // ---- Post a comment ----
  if (action === "comment") {
    const rl = checkRateLimit(`comm:comment:${session.user.id}`, { limit: 15, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Too many comments in a minute. Wait a moment." }, 429, cookies);
    const botId = String(body?.botId ?? "").trim();
    const text = String(body?.body ?? "").trim().slice(0, 1200);
    if (!isUuid(botId) || !text) return json({ error: "Write a comment first." }, 400, cookies);

    const profile = await ensureCreatorProfile(cfg, session);
    const ins = await supaRestFetch(cfg, session.at, "/mp_bot_comments", {
      method: "POST",
      body: { bot_id: botId, user_id: session.user.id, body: text },
      prefer: "return=representation",
    });
    if (!ins.ok) return json({ error: "Could not post comment." }, 502, cookies);
    const rows = await ins.json().catch(() => []);
    const row = Array.isArray(rows) ? rows[0] : null;
    return json({
      ok: true,
      comment: {
        ...row,
        author: {
          user_id: session.user.id,
          handle: profile.handle,
          display_name: profile.display_name,
          avatar: profile.avatar,
        },
        canDelete: true,
      },
    }, 200, cookies);
  }

  // ---- Delete a comment (author or bot creator) ----
  if (action === "delete_comment") {
    const commentId = String(body?.commentId ?? "").trim();
    if (!isUuid(commentId)) return json({ error: "Invalid commentId." }, 400, cookies);
    const del = await supaRestFetch(cfg, session.at, `/mp_bot_comments?id=eq.${encodeURIComponent(commentId)}`, {
      method: "DELETE",
      prefer: "return=minimal",
    });
    if (!del.ok) return json({ error: "Could not delete comment." }, 502, cookies);
    return json({ ok: true }, 200, cookies);
  }

  // ---- Report a character ----
  if (action === "report") {
    const rl = checkRateLimit(`comm:report:${session.user.id}`, { limit: 8, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Too many reports submitted. Wait a moment." }, 429, cookies);
    const botId = String(body?.botId ?? "").trim();
    const reason = VALID_REASONS.has(body?.reason) ? body.reason : "other";
    const details = String(body?.details ?? "").trim().slice(0, 1000);
    if (!isUuid(botId)) return json({ error: "Invalid botId." }, 400, cookies);

    const ins = await supaRestFetch(cfg, session.at, "/mp_bot_reports", {
      method: "POST",
      body: { bot_id: botId, reporter_id: session.user.id, reason, details },
      prefer: "return=minimal",
    });
    if (!ins.ok) return json({ error: "Could not submit report." }, 502, cookies);
    return json({ ok: true }, 200, cookies);
  }

  return json({ error: "Unknown community action." }, 400, cookies);
}

async function handleDelete(request, { session, cookies, cfg }) {
  if (!session) return json({ error: "Sign in to unpublish a character." }, 401, cookies);
  const url = new URL(request.url);
  const rawId = String(url.searchParams.get("id") || "").trim();
  const id = isUuid(rawId) ? rawId : "";
  const rawSource = String(url.searchParams.get("sourceBotId") || "").trim();
  const sourceBotId = /^[\w.-]{1,80}$/.test(rawSource) ? rawSource : "";
  if (!id && !sourceBotId) return json({ error: "Invalid character id." }, 400, cookies);

  const filter = id
    ? `id=eq.${encodeURIComponent(id)}&creator_id=eq.${encodeURIComponent(session.user.id)}`
    : `source_bot_id=eq.${encodeURIComponent(sourceBotId)}&creator_id=eq.${encodeURIComponent(session.user.id)}`;

  const res = await supaRestFetch(cfg, session.at, `/mp_published_bots?${filter}`, {
    method: "DELETE",
    prefer: "return=minimal",
  });
  if (!res.ok) return json({ error: "Could not unpublish character." }, 502, cookies);
  return json({ ok: true }, 200, cookies);
}

async function handle(request) {
  const csrfErr = verifySameOrigin(request);
  if (csrfErr) return json({ error: csrfErr }, 403);

  const { session, cookies, cfg } = await getSession(request);
  if (!cfg.configured) {
    if (request.method === "GET") return json({ configured: false, items: [], hasMore: false }, 200);
    return json({ error: "Community hub requires Supabase to be configured on this server." }, 503);
  }
  if (request.method === "GET") return handleGet(request, { session, cookies, cfg });
  if (request.method === "POST") return handlePost(request, { session, cookies, cfg });
  if (request.method === "DELETE") return handleDelete(request, { session, cookies, cfg });
  return json({ error: "Use GET, POST or DELETE." }, 405, cookies);
}

export default { fetch: handle };
