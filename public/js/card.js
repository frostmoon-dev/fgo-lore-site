// Character Card V2/V3 import and export (the format SillyTavern, Chub and
// most roleplay frontends share). PNG cards carry the JSON, base64-encoded,
// in a tEXt chunk named "chara" (V2) or "ccv3" (V3).
import { newBot } from "./store.js";
import { loreFromEntry, toCharacterBookEntry } from "./lorebook-io.js";
import { autoCrop } from "./ui.js";

const utf8ToB64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64ToUtf8 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

// ---------- PNG chunks ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function readTextChunks(buf) {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((b, i) => bytes[i] === b)) throw new Error("That PNG file is damaged or not a PNG.");
  const out = {};
  let pos = 8;
  while (pos + 8 <= bytes.length) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    if (type === "tEXt") {
      const data = bytes.subarray(pos + 8, pos + 8 + len);
      const zero = data.indexOf(0);
      const key = new TextDecoder("latin1").decode(data.subarray(0, zero));
      out[key.toLowerCase()] = new TextDecoder("latin1").decode(data.subarray(zero + 1));
    }
    if (type === "IEND") break;
    pos += 12 + len;
  }
  return out;
}

function withTextChunk(pngBuf, key, text) {
  const bytes = new Uint8Array(pngBuf);
  const payload = new TextEncoder().encode(`${key}\0${text}`);
  const chunk = new Uint8Array(12 + payload.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, payload.length);
  chunk.set([116, 69, 88, 116], 4); // "tEXt"
  chunk.set(payload, 8);
  dv.setUint32(8 + payload.length, crc32(chunk.subarray(4, 8 + payload.length)));
  const iend = bytes.length - 12; // IEND is always the last 12 bytes
  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, iend), 0);
  out.set(chunk, iend);
  out.set(bytes.subarray(iend), iend + chunk.length);
  return out;
}

// ---------- Import ----------

function fromCard(json) {
  const d = json.data ?? json; // V1 cards have the fields at the top level
  if (!d || typeof d !== "object" || !(d.name || d.char_name)) throw new Error("No character found in that file.");
  const ext = d.extensions?.shirus_garden ?? d.extensions?.lore_archive ?? {};
  const bot = newBot({
    name: d.name ?? d.char_name ?? "",
    tagline: ext.tagline ?? (d.creator_notes ?? "").split("\n")[0].slice(0, 140),
    description: d.description ?? d.char_persona ?? "",
    personality: d.personality ?? "",
    scenario: d.scenario ?? d.world_scenario ?? "",
    greeting: d.first_mes ?? d.char_greeting ?? "",
    altGreetings: Array.isArray(d.alternate_greetings) ? d.alternate_greetings.filter(Boolean) : [],
    examples: d.mes_example ?? d.example_dialogue ?? "",
    character_voice_anchor: Array.isArray(ext.character_voice_anchor)
      ? ext.character_voice_anchor.map((s) => String(s ?? "").trim()).filter(Boolean).slice(0, 3)
      : [],
    character_core: typeof ext.character_core === "string" ? ext.character_core.trim().slice(0, 700) : "",
    systemPrompt: d.system_prompt ?? "",
    postHistory: d.post_history_instructions ?? "",
    creatorNotes: d.creator_notes ?? "",
    tags: (Array.isArray(d.tags) ? d.tags.map(String) : []).filter((t) => t.toLowerCase() !== String(ext.series ?? "").toLowerCase()),
    series: typeof ext.series === "string" ? ext.series : "",
    model: ext.model ?? "",
    gen: ext.gen ?? {},
    avatar: ext.avatar ?? null,
    ...(ext.contentMode === "safe" ? { contentMode: "safe" } : {}),
    ...(typeof ext.look?.palette === "string" ? { look: { palette: ext.look.palette, ...(ext.look.season ? { season: String(ext.look.season) } : {}) } } : {}),
    ...(ext.bondKind ? { bondKind: ext.bondKind, bondLevels: ext.bondLevels ?? null, bondMilestones: ext.bondMilestones !== false } : {}),
    ...(typeof ext.canon === "string" && ext.canon.trim() ? {
      canon: ext.canon.trim().slice(0, 4000),
      canonSources: (Array.isArray(ext.canonSources) ? ext.canonSources : [])
        .filter((x) => /^https?:\/\//i.test(String(x?.url ?? ""))).slice(0, 12)
        .map((x) => ({ title: String(x.title ?? x.url).slice(0, 200), url: String(x.url).slice(0, 500) })),
    } : {}),
  });
  const book = d.character_book && typeof d.character_book === "object" ? d.character_book : null;
  const lore = (Array.isArray(book?.entries) ? book.entries : [])
    .map((e, i) => loreFromEntry(e, { category: bot.name || "Imported", fallbackTitle: `${bot.name} entry ${i + 1}` }))
    .filter(Boolean);
  // SillyTavern links a card to a lorebook by name. The book itself travels
  // inside the card only if the character was saved after linking it.
  const world = typeof d.extensions?.world === "string" ? d.extensions.world.trim().slice(0, 120) : "";
  if (world) bot.linkedWorld = world;
  const bookName = String(book?.name ?? "").trim().slice(0, 120) || world || `${bot.name} lore`;
  // Cards exported from this site also carry its own settings (model, bond…).
  return { bot, lore, bookName, world, ownSettings: Object.keys(ext).length > 0 };
}

// What a file really is, from its first bytes rather than its name.
function sniff(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  const at = (i, ...xs) => xs.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "png";
  if (at(0, 0xff, 0xd8, 0xff)) return "jpg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  if (at(0, 0x47, 0x49, 0x46)) return "gif";
  if (at(0, 0x50, 0x4b, 0x03, 0x04)) return "zip";
  return "text";
}

// A PNG card, or a JSON card as text. `name` only helps the error messages.
export async function importCardBytes(buffer, name = "", type = "image/png") {
  const kind = sniff(buffer);
  if (kind === "png") {
    const chunks = readTextChunks(buffer);
    const raw = chunks.ccv3 ?? chunks.chara;
    if (!raw) throw new Error(`${name || "This picture"} is a plain picture with no character inside. On the site, download the character card (PNG card or JSON), not the image.`);
    let card;
    try { card = JSON.parse(b64ToUtf8(raw)); } catch { throw new Error(`${name || "This card"} has a damaged character inside. Download it again.`); }
    const result = fromCard(card);
    result.bot.avatar = await autoCrop(new Blob([buffer], { type }));
    return result;
  }
  if (kind === "jpg" || kind === "webp" || kind === "gif") {
    throw new Error(`${name || "This file"} is a ${kind.toUpperCase()} picture. Character cards are PNG or JSON files; download the card version from the site.`);
  }
  if (kind === "zip") throw new Error(`${name || "This file"} is a CHARX or ZIP file, which is not supported yet. Download the PNG or JSON version instead.`);
  let json;
  try { json = JSON.parse(new TextDecoder().decode(buffer)); }
  catch { throw new Error(`${name || "This file"} is not a character card. Use a PNG card or a JSON file.`); }
  try { return fromCard(json); }
  catch { throw new Error(`${name || "This JSON file"} has no character in it. It may be a chat, preset or lorebook export.`); }
}

export async function importCardFile(file) {
  return importCardBytes(await file.arrayBuffer(), file.name, file.type || "image/png");
}

// A Chub character page: chub.ai/characters/<creator>/<name>, also on
// venus.chub.ai and characterhub.org. Returns null for anything else.
export function chubRef(link) {
  let url;
  try { url = new URL(String(link).trim()); } catch { return null; }
  if (!/(^|\.)(chub\.ai|characterhub\.org)$/i.test(url.hostname)) return null;
  const m = url.pathname.match(/^\/characters\/([\w.-]+)\/([\w.-]+)/);
  return m ? { creator: m[1], slug: m[2] } : null;
}

// Fetched through this site's server, which only ever asks Chub's card
// store for that one card, so the browser needs no special permission.
export async function importChubLink(link) {
  const ref = chubRef(link);
  if (!ref) throw new Error("That is not a Chub character link. It should look like chub.ai/characters/creator/name.");
  let res;
  try {
    res = await fetch("/api/card", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ref) });
  } catch { throw new Error("Could not reach Chub. Check your connection, or download the card and import the file."); }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Chub did not send the card. Download it from the page and import the file instead.");
  }
  return importCardBytes(await res.arrayBuffer(), `${ref.slug}.png`);
}

// ---------- Export ----------

export function toCard(bot, loreEntries = [], { bookName = "" } = {}) {
  return {
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: {
      name: bot.name,
      description: bot.description,
      personality: bot.personality,
      scenario: bot.scenario,
      first_mes: bot.greeting,
      mes_example: bot.examples,
      creator_notes: bot.creatorNotes || bot.tagline,
      system_prompt: bot.systemPrompt,
      post_history_instructions: bot.postHistory,
      alternate_greetings: bot.altGreetings,
      // Other apps have no series; it travels as a tag too.
      tags: bot.series && !bot.tags.some((t) => t.toLowerCase() === bot.series.toLowerCase()) ? [bot.series, ...bot.tags] : bot.tags,
      creator: "",
      character_version: "",
      character_book: loreEntries.length ? {
        ...(bookName ? { name: bookName } : {}),
        entries: loreEntries.map(toCharacterBookEntry),
        extensions: {},
      } : undefined,
      extensions: {
        // SillyTavern links the character to a lorebook of this name.
        ...(bookName && loreEntries.length ? { world: bookName } : {}),
        shirus_garden: {
        tagline: bot.tagline, series: bot.series ?? "", model: bot.model, gen: bot.gen,
        character_voice_anchor: Array.isArray(bot.character_voice_anchor) ? bot.character_voice_anchor.filter(Boolean).slice(0, 3) : [],
        ...(bot.character_core?.trim() ? { character_core: bot.character_core.trim() } : {}),
        bondKind: bot.bondKind, bondLevels: bot.bondLevels, bondMilestones: bot.bondMilestones, contentMode: bot.contentMode, look: bot.look ?? undefined,
        ...(bot.canon?.trim() ? { canon: bot.canon.trim(), canonSources: bot.canonSources ?? [] } : {}),
      } },
    },
  };
}

async function avatarPng(bot) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (bot.avatar) {
    const img = new Image();
    img.src = bot.avatar;
    await img.decode();
    ctx.drawImage(img, 0, 0, size, size);
  } else {
    ctx.fillStyle = "#f2ebdd"; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#6e1e2b"; ctx.font = "italic 280px Georgia, serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText((bot.name || "?").charAt(0).toUpperCase(), size / 2, size / 2 + 10);
  }
  return new Promise((r) => canvas.toBlob(r, "image/png"));
}

export async function cardPng(bot, loreEntries, opts = {}) {
  const png = await (await avatarPng(bot)).arrayBuffer();
  const out = withTextChunk(png, "chara", utf8ToB64(JSON.stringify(toCard(bot, loreEntries, opts))));
  return new Blob([out], { type: "image/png" });
}
