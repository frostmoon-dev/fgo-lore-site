// Community Bot Hub & Creator Profiles client for MoonPaper.
import { bots, lore, newBot, newLore, newLorebook, getLorebooks, saveLorebooks, loreForBot } from "./store.js";

async function req(url, opts = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: opts.body ? { "Content-Type": "application/json", ...(opts.headers || {}) } : (opts.headers || {}),
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  }).catch(() => { throw new Error("MoonPaper couldn't be reached. Check your connection and try again."); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `The server didn't answer properly (${res.status}). Try again in a moment.`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function normalizeCreatorHandle(raw) {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 30);
}

export function shareUrlForSlug(slug) {
  return `${location.origin}${location.pathname}#/c/${encodeURIComponent(slug)}`;
}

export function creatorUrlForHandle(handle) {
  return `${location.origin}${location.pathname}#/u/${encodeURIComponent(handle)}`;
}

// ---- Community Hub API ----

export function listPublishedBots({ q = "", tag = "", series = "", rating = "sfw", sort = "popular", creator = "", mine = false, limit = 24, offset = 0 } = {}) {
  const p = new URLSearchParams();
  if (q.trim()) p.set("q", q.trim());
  if (tag.trim()) p.set("tag", tag.trim());
  if (series.trim()) p.set("series", series.trim());
  if (rating) p.set("rating", rating);
  if (sort) p.set("sort", sort);
  if (creator) p.set("creator", creator);
  if (mine) p.set("mine", "1");
  p.set("limit", String(limit));
  p.set("offset", String(offset));
  return req(`/api/community?${p.toString()}`);
}

export function getPublishedBot({ slug = "", id = "" } = {}) {
  const p = new URLSearchParams();
  if (slug) p.set("slug", slug);
  else if (id) p.set("id", id);
  return req(`/api/community?${p.toString()}`);
}

export async function publishBotToCommunity(bot, { visibility = "public", contentRating = "sfw", definitionVisible = true, bundleLore = true } = {}) {
  const linkedLore = bundleLore ? await loreForBot(bot) : [];
  const card = {
    name: bot.name,
    tagline: bot.tagline ?? "",
    series: bot.series ?? "",
    tags: bot.tags ?? [],
    avatar: bot.avatar ?? "",
    description: bot.description ?? "",
    personality: bot.personality ?? "",
    scenario: bot.scenario ?? "",
    greeting: bot.greeting ?? "",
    altGreetings: bot.altGreetings ?? [],
    examples: bot.examples ?? "",
    character_voice_anchor: bot.character_voice_anchor ?? [],
    systemPrompt: bot.systemPrompt ?? "",
    postHistory: bot.postHistory ?? "",
    creatorNotes: bot.creatorNotes ?? "",
    bondEnabled: bot.bondEnabled !== false,
    bondKind: bot.bondKind ?? "affection",
    bondLevels: bot.bondLevels ?? null,
    bondMilestones: bot.bondMilestones !== false,
    contentMode: contentRating === "sfw" && bot.contentMode === "safe" ? "safe" : (bot.contentMode ?? "site"),
    realTime: !!bot.realTime,
    thoughts: !!bot.thoughts,
    trackerLines: bot.trackerLines ?? [],
    look: bot.look ?? null,
    ambience: bot.ambience ?? null,
    bundledLore: linkedLore.map((e) => ({
      title: e.title,
      category: e.category,
      keywords: e.keywords ?? [],
      content: e.content,
      always: !!e.always,
    })),
  };
  const result = await req("/api/community", {
    method: "POST",
    body: {
      action: "publish",
      sourceBotId: bot.id,
      visibility,
      contentRating,
      definitionVisible,
      card,
    },
  });
  // Persist publish metadata locally on the creator's bot so updates & share links stay effortless.
  if (result?.bot?.slug) {
    const fresh = (await bots.get(bot.id)) ?? bot;
    fresh.published = {
      id: result.bot.id,
      slug: result.bot.slug,
      visibility: result.bot.visibility,
      contentRating: result.bot.content_rating,
      definitionVisible: result.bot.definition_visible !== false,
      updatedAt: Date.now(),
    };
    await bots.save(fresh);
  }
  return result;
}

export async function unpublishBotFromCommunity({ id = "", sourceBotId = "" } = {}) {
  const p = new URLSearchParams();
  if (id) p.set("id", id);
  else if (sourceBotId) p.set("sourceBotId", sourceBotId);
  const res = await req(`/api/community?${p.toString()}`, { method: "DELETE" });
  if (sourceBotId) {
    const local = await bots.get(sourceBotId);
    if (local?.published) {
      delete local.published;
      await bots.save(local);
    }
  }
  return res;
}

export function toggleBotLike(botId) {
  return req("/api/community", { method: "POST", body: { action: "like", botId } });
}

export function postBotComment(botId, body) {
  return req("/api/community", { method: "POST", body: { action: "comment", botId, body } });
}

export function deleteBotComment(commentId) {
  return req("/api/community", { method: "POST", body: { action: "delete_comment", commentId } });
}

export function reportPublishedBot(botId, { reason, details = "" }) {
  return req("/api/community", { method: "POST", body: { action: "report", botId, reason, details } });
}

// Imports a published community character (and any bundled lorebook) directly into local Sanctuary.
export async function importPublishedBotToSanctuary(publishedBotId) {
  const res = await req("/api/community", { method: "POST", body: { action: "import", botId: publishedBotId } });
  const c = res.card || {};
  const lorebookIds = [];
  if (Array.isArray(c.bundledLore) && c.bundledLore.length) {
    const books = await getLorebooks();
    const book = newLorebook({ name: `${c.name || "Character"} lore`, global: false });
    await saveLorebooks([...books, book]);
    for (const entry of c.bundledLore) {
      await lore.save(newLore({
        bookId: book.id,
        title: entry.title,
        category: entry.category || "Other",
        keywords: entry.keywords ?? [],
        content: entry.content,
        always: !!entry.always,
      }));
    }
    lorebookIds.push(book.id);
  }
  const saved = await bots.save(newBot({
    name: c.name || "Character",
    tagline: c.tagline ?? "",
    series: c.series ?? "",
    tags: Array.isArray(c.tags) ? c.tags : [],
    avatar: c.avatar || null,
    description: c.description ?? "",
    personality: c.personality ?? "",
    scenario: c.scenario ?? "",
    greeting: c.greeting ?? "",
    altGreetings: Array.isArray(c.altGreetings) ? c.altGreetings : [],
    examples: c.examples ?? "",
    character_voice_anchor: Array.isArray(c.character_voice_anchor) ? c.character_voice_anchor : [],
    systemPrompt: c.systemPrompt ?? "",
    postHistory: c.postHistory ?? "",
    creatorNotes: c.creatorNotes ?? "",
    bondEnabled: c.bondEnabled !== false,
    bondKind: c.bondKind ?? "affection",
    bondLevels: c.bondLevels ?? null,
    bondMilestones: c.bondMilestones !== false,
    contentMode: c.contentMode === "safe" ? "safe" : "site",
    realTime: !!c.realTime,
    thoughts: !!c.thoughts,
    trackerLines: Array.isArray(c.trackerLines) ? c.trackerLines : [],
    look: c.look ?? null,
    ambience: c.ambience ?? null,
    lorebookIds,
    communitySource: {
      id: res.published?.id || publishedBotId,
      slug: res.published?.slug || "",
      creatorHandle: res.published?.creator?.handle || "",
      creatorName: res.published?.creator?.display_name || "Creator",
      importedAt: Date.now(),
    },
  }));
  return { bot: saved, imports_count: res.imports_count, loreCount: c.bundledLore?.length || 0 };
}

// ---- Creator Profiles & Follows ----

export function getMyCreatorProfile() {
  return req("/api/creators?me=1");
}

export function getCreatorProfile({ handle = "", id = "" } = {}) {
  const p = new URLSearchParams();
  if (handle) p.set("handle", handle);
  else if (id) p.set("id", id);
  return req(`/api/creators?${p.toString()}`);
}

export function listFeaturedCreators() {
  return req("/api/creators?featured=1");
}

export function savePublicCreatorProfile(profile) {
  return req("/api/creators", { method: "POST", body: { action: "profile", ...profile } });
}

export function toggleFollowCreator(creatorId) {
  return req("/api/creators", { method: "POST", body: { action: "follow", creatorId } });
}
