// Reading and writing lorebooks in the formats other roleplay apps use.
// SillyTavern keeps a lorebook ("World Info") as its own file, and a character
// card either carries one inside (character_book) or only names one
// (data.extensions.world). Both are read here, with secondary keys kept.

import { newLore, newLorebook, getLorebooks, saveLorebooks, lore, bots } from "./store.js";

// SillyTavern's selectiveLogic numbers, in its own order.
export const SELECTIVE = { AND_ANY: 0, NOT_ALL: 1, NOT_ANY: 2, AND_ALL: 3 };
export const SELECTIVE_LABELS = [
  [SELECTIVE.AND_ANY, "and any of these"],
  [SELECTIVE.AND_ALL, "and all of these"],
  [SELECTIVE.NOT_ANY, "and none of these"],
  [SELECTIVE.NOT_ALL, "and not all of these"],
];

const MAX_ENTRIES = 2000;
const list = (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [])
  .map((k) => String(k ?? "").trim()).filter(Boolean);
const logicOf = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : SELECTIVE.AND_ANY;
};
const num = (...xs) => {
  for (const x of xs) { const n = Number(x); if (x !== undefined && x !== null && x !== "" && Number.isFinite(n)) return n; }
  return 0;
};

// One entry, from any of: a SillyTavern World Info entry (key, keysecondary,
// comment, disable, order), a card's character_book entry (keys,
// secondary_keys, enabled, insertion_order, extensions.selectiveLogic), or
// this site's own export (keywords, secondaryKeywords, title).
export function loreFromEntry(e, { bookId, category = "Imported", fallbackTitle = "Imported entry" } = {}) {
  if (!e || typeof e !== "object") return null;
  const ext = e.extensions && typeof e.extensions === "object" ? e.extensions : {};
  const keywords = list(e.keywords ?? e.keys ?? e.key);
  const secondary = list(e.secondaryKeywords ?? e.secondary_keys ?? e.keysecondary);
  // Secondary keys only filter when the entry is "selective" (SillyTavern's
  // default). An entry marked not selective ignores them.
  const selective = e.selective !== false;
  const enabled = e.enabled !== undefined ? e.enabled !== false : !e.disable;
  const title = String(e.title ?? e.comment ?? e.name ?? "").trim()
    || (keywords[0] ? keywords[0] : fallbackTitle);
  const entry = newLore({
    ...(bookId ? { bookId } : {}),
    title: title.slice(0, 200),
    category: String(e.category ?? category).slice(0, 80) || category,
    keywords,
    priority: num(e.priority, e.order, e.insertion_order),
    content: String(e.content ?? e.entry ?? ""), // Agnai calls it "entry"
    enabled,
    constant: !!e.constant,
  });
  if (selective && secondary.length) {
    entry.secondaryKeywords = secondary;
    entry.selectiveLogic = logicOf(e.selectiveLogic ?? ext.selectiveLogic);
  }
  return entry;
}

// What kind of lorebook file this is, or null when it isn't one.
export function lorebookKind(json) {
  if (!json || typeof json !== "object") return null;
  if (json.spec || json.data?.name || json.name && (json.first_mes !== undefined || json.char_name)) return null; // a character
  if (json.format === "shirus-garden-lorebook" && Array.isArray(json.entries)) return "moonpaper";
  if (json.type === "risu") return "risu";
  if (json.entries && typeof json.entries === "object" && !Array.isArray(json.entries)) return "sillytavern";
  if (json.lorebookVersion !== undefined && Array.isArray(json.entries)) return "novelai";
  if (json.kind === "memory" && Array.isArray(json.entries)) return "agnai";
  if (Array.isArray(json.entries)) return "character_book";
  if (Array.isArray(json)) return "list";
  return null;
}

// A whole lorebook file. Returns { name, entries } or throws a plain message.
export function parseLorebook(json, fileName = "") {
  const kind = lorebookKind(json);
  if (!kind) throw new Error(`${fileName || "This file"} is not a lorebook this site can read.`);
  const base = String(fileName).replace(/\.[^.]+$/, "").trim();
  const name = String(json.name ?? "").trim() || base || "Imported lorebook";
  const rows = kind === "risu" ? (Array.isArray(json.data) ? json.data : Object.values(json.entries ?? {}))
    : kind === "list" ? json
    : Array.isArray(json.entries) ? json.entries
    : Object.values(json.entries);
  // SillyTavern lists entries by uid; its own order is displayIndex, then uid.
  const ordered = kind === "sillytavern"
    ? [...rows].sort((a, b) => num(a?.extensions?.display_index, a?.displayIndex, a?.uid) - num(b?.extensions?.display_index, b?.displayIndex, b?.uid))
    : rows;
  const entries = ordered.slice(0, MAX_ENTRIES)
    .map((r, i) => loreFromEntry(kind === "risu" ? fromRisu(r) : kind === "novelai" ? fromNovelAI(r) : r, { category: name.slice(0, 80), fallbackTitle: `${name} entry ${i + 1}` }))
    .filter((e) => e && e.content.trim());
  if (!entries.length) throw new Error(`${fileName || "This lorebook"} has no entries with text in them.`);
  return { name: name.slice(0, 120), entries, kind };
}

// RisuAI keeps keys as one comma-separated string and "alwaysActive".
function fromRisu(r) {
  return {
    comment: r.comment, content: r.content, key: list(r.key),
    keysecondary: list(r.secondkey), selective: !!r.selective, constant: !!r.alwaysActive,
    order: r.insertorder,
  };
}

// NovelAI: text, displayName, and budget priority in contextConfig.
function fromNovelAI(r) {
  return { comment: r.displayName, content: r.text, keys: r.keys, enabled: r.enabled !== false, order: r.contextConfig?.budgetPriority };
}

// For a card's character_book: SillyTavern reads selectiveLogic from extensions.
export function toCharacterBookEntry(e, i) {
  const secondary = Array.isArray(e.secondaryKeywords) ? e.secondaryKeywords.filter(Boolean) : [];
  return {
    id: i, keys: e.keywords ?? [], secondary_keys: secondary, comment: e.title, name: e.title,
    content: e.content, enabled: e.enabled !== false, constant: !!e.constant,
    selective: secondary.length > 0, insertion_order: i, priority: e.priority ?? 0,
    extensions: secondary.length ? { selectiveLogic: logicOf(e.selectiveLogic) } : {},
  };
}

// Matching names: "Aldmere Lore.json", "aldmere lore" and "Aldmere_Lore" are one book.
export const bookNameKey = (s) => String(s ?? "").replace(/\.json$/i, "").trim().toLowerCase().replace(/[\s_-]+/g, " ");

const entryKey = (e) => `${String(e.title ?? "").trim().toLowerCase()}\u0000${String(e.content ?? "").trim()}`;

// Saves an imported lorebook. A book with the same name is reused, and only
// entries it doesn't already have are added, so three characters from one
// world share one book instead of making three copies.
// Returns { book, added, reused }.
export async function saveImportedBook({ name, entries, description = "Imported." }) {
  const books = await getLorebooks();
  let book = books.find((b) => bookNameKey(b.name) === bookNameKey(name));
  const reused = !!book;
  if (!book) {
    book = newLorebook({ name, description });
    books.push(book);
    await saveLorebooks(books);
  }
  const have = new Set((await lore.all()).filter((e) => e.bookId === book.id).map(entryKey));
  let added = 0;
  for (const e of entries) {
    if (have.has(entryKey(e))) continue;
    have.add(entryKey(e));
    await lore.save({ ...e, bookId: book.id });
    added++;
  }
  return { book, added, reused };
}

// Characters imported from SillyTavern remember the name of the lorebook
// they were linked to (linkedWorld). When a book of that name arrives, they
// are linked to it. Returns the characters that were linked.
export async function linkWaitingBots(book) {
  const key = bookNameKey(book.name);
  const linked = [];
  for (const bot of await bots.all()) {
    if (!bot.linkedWorld || bookNameKey(bot.linkedWorld) !== key) continue;
    if ((bot.lorebookIds ?? []).includes(book.id)) continue;
    bot.lorebookIds = [...(bot.lorebookIds ?? []), book.id];
    await bots.save(bot);
    linked.push(bot);
  }
  return linked;
}

// The book a card names, if this site already has it.
export async function findBookNamed(name) {
  if (!name) return null;
  return (await getLorebooks()).find((b) => bookNameKey(b.name) === bookNameKey(name)) ?? null;
}

// A lorebook file picked or dropped anywhere on the site: saved, then linked
// to every character that was waiting for a book of that name.
// Returns { book, added, reused, linked }.
export async function importLorebookJson(json, fileName = "") {
  const { name, entries } = parseLorebook(json, fileName);
  const saved = await saveImportedBook({ name, entries, description: "Imported lorebook." });
  const linked = await linkWaitingBots(saved.book);
  return { ...saved, linked };
}

// A short, plain summary for a toast.
export function lorebookSummary({ book, added, reused, linked = [] }) {
  const what = reused
    ? (added ? `Added ${added} new ${added === 1 ? "entry" : "entries"} to ${book.name}.` : `${book.name} already had every entry.`)
    : `Imported ${book.name} with ${added} ${added === 1 ? "entry" : "entries"}.`;
  const who = linked.length ? ` Linked to ${linked.map((b) => b.name).join(", ")}.` : "";
  return what + who;
}

// The parsed file when it is a lorebook (JSON), otherwise null, so the
// caller can treat it as a character card instead.
export async function readJsonIfLorebook(file) {
  if (!/\.json$/i.test(file?.name ?? "") && !/json/i.test(file?.type ?? "")) return null;
  let json;
  try { json = JSON.parse(await file.text()); } catch { return null; }
  return lorebookKind(json) ? json : null;
}
