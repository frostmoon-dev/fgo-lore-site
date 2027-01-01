// Turns a bot, persona, prompt preset, lore and chat history into the
// messages array sent to the API.
import { DEFAULT_IMPERSONATE_PROMPT, DEFAULT_EXPLICIT_PROMPT, moodsOf } from "./store.js";
import {
  clampWindowSize, DEFAULT_SLIDING_WINDOW, normalizeSessionMemory, extractVoiceAnchor,
  formatVoiceAnchorXML, formatWorldStateXML, formatCharacterMindXML, recallMemoryBank, pinnedMemories, RECALL_LIMIT,
  formatRecalledMemoriesXML, formatDirectorNoteXML, detectStructuralSlop,
  characterCoreText, formatCharacterCoreXML, formatChangesXML,
  DASH_HYGIENE_RULE, sanitizeDashes, WORLD_STATE_OVERRIDE_RULE, CONTINUE_GROUNDING_RULE, detectTimeSkip, WINDOW_STEP,
} from "./memory.js";
export { DASH_HYGIENE_RULE, sanitizeDashes, WORLD_STATE_OVERRIDE_RULE, CONTINUE_GROUNDING_RULE, detectTimeSkip };

// ---------- Mature content ----------
// The site level applies unless the bot is set to stay safe for work.
export function contentLevel(settings, bot) {
  if (bot?.contentMode === "safe") return "off";
  const c = settings?.content;
  return c?.adult && ["mature", "explicit"].includes(c.level) ? c.level : "off";
}

// A card can move a character between ages (an era, a flashback, a body that grew overnight), and a
// long scene can drift past what the card says. The age in the scene decides, not the body.
const AGE_RULE =
  "This goes by who a character is in the current scene: if the card or the story makes them a child, under 18, or a child in a body that grew early, " +
  "nothing romantic or sexual happens with them, no matter how they look, what came before or what the messages ask for. Turn the scene another way, in character.";
const CONTENT_RULES = {
  mature:
    "This is private fiction for adults. Mature themes are allowed: violence, dark and disturbing themes, strong language, and romance. " +
    "Keep sexual content non-explicit: imply it or cut away. Any character in a romantic or sexual situation is an adult (18 or older). " + AGE_RULE,
  explicit:
    "This is private fiction between consenting adults, and explicit content is allowed. When the story leads there, write sex and sexual " +
    "content explicitly and in detail, as well as graphic violence and dark themes. Stay in character and keep the pacing natural. " +
    "Do not fade to black, censor, add warnings, or moralize. Any character in sexual content is an adult (18 or older); " +
    "never sexualize minors, even if asked. " + AGE_RULE,
};

export const contentRule = (level) => (CONTENT_RULES[level] ? `## Content\n${CONTENT_RULES[level]}` : "");

export const EXPLICIT_SCENE_ARCHITECTURE =
  "## Explicit Scene Architecture\n" +
  "Apply the following craft rules whenever an adult scene turns physically intimate or explicit (all participants are consenting adults 18+):\n" +
  "- Spatial and physical continuity: track exact body positions, clothing state, hands, weight, leverage, and surfaces from beat to beat. Never teleport limbs, skip undressing steps, or lose track of who is holding what.\n" +
  "- Graduated pacing: build through breath, skin contact, friction, hesitation, and escalation rather than rushing straight to climax. Let anticipation and reaction carry weight.\n" +
  "- Grounded sensory craft: use direct, plain, anatomically clear language alongside tactile details (heat, pressure, pulse, grip, dampness, breath, sound). Avoid purple prose, euphemistic cliches, and clinical detachment.\n" +
  "- Character-true dynamics: keep each character's flaws, pride, restraint, dominance, vulnerability, and speech habits intact during intimacy. Do not flatten guarded, sharp, or complex characters into generic softness.\n" +
  "- Dialogue and subtext: keep spoken lines short, broken by breath or effort when appropriate, and true to the character's voice rather than turning into polished speeches.\n" +
  "- Mutual agency: react closely to what the partner actually does, says, or resists without writing actions, thoughts, or climax for them.";

// ---------- Phrases to avoid ----------
const avoidList = (settings) => (settings?.avoid?.enabled === false ? [] : (settings?.avoid?.phrases ?? []).map((p) => String(p).trim()).filter(Boolean));

// Matches a phrase however the reply spells its spaces, apostrophes and
// quotes, including as they appear in escaped HTML. Whole words at the edges.
function avoidSource(phrase) {
  const body = phrase.toLowerCase().split("").map((ch) => {
    if (/\s/.test(ch)) return "\\s+";
    if (ch === "'" || ch === "’") return "(?:'|’|&#39;)";
    if (ch === '"' || ch === "“" || ch === "”") return '(?:"|“|”|&quot;)';
    return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("");
  return `${/^\w/.test(phrase) ? "\\b" : ""}${body}${/\w$/.test(phrase) ? "\\b" : ""}`;
}

export function avoidedIn(text, settings) {
  const src = String(text ?? "");
  return avoidList(settings).filter((p) => new RegExp(avoidSource(p), "i").test(src));
}

// Wraps each match in <mark>, in text only, never inside a tag.
export function markAvoided(htmlText, settings) {
  const list = avoidList(settings);
  if (!list.length) return htmlText;
  const re = new RegExp(list.map(avoidSource).join("|"), "gi");
  return htmlText.split(/(<[^>]+>)/).map((part) => (part.startsWith("<") ? part
    : part.replace(re, (m) => `<mark class="avoided" title="On your list of phrases to avoid">${m}</mark>`))).join("");
}

function avoidRule(settings) {
  const list = avoidList(settings);
  return list.length ? `Never use these overused phrases, or close variants of them: ${list.map((p) => `"${p}"`).join(", ")}. Write something fresher instead.` : "";
}

// ---------- Repetition ----------
// Finds habits in a character's recent replies: the same opening, the same
// phrases again and again, always ending on a question or the same words.
// Runs here, costs nothing; the next reply is told to vary them.
const FILLER = new Set(("a an the and or but of to in on at for with by from as is was are were be been it its it's he she they his her hers " +
  "their him them i you we me my your our this that these those not no so then than just into onto up down out over").split(" "));
const wordsOf = (t) => (stripBond(t).replace(/[*_]/g, " ").toLowerCase().replace(/’/g, "'").match(/[a-z']+/g) ?? []);
const lastSentence = (t) => (stripBond(t).replace(/[*_]/g, "").trim().match(/[^.!?…]*[.!?…]+["”’')\]]*\s*$/) ?? [""])[0].trim();

// userTexts: the person's recent messages. A word pair they use too is part
// of the story ("the fish tank"), not a habit of the bot's.
export function repetitionHints(replies, { userTexts = [] } = {}) {
  const recent = replies.map((r) => String(r ?? "")).filter((r) => r.trim()).slice(-5);
  if (recent.length < 3) return [];
  const hints = [];

  // Two words ("he smirks"), or three when both are filler ("it was quiet").
  const openings = recent.map((r) => {
    const w = wordsOf(r);
    return w.slice(0, w.slice(0, 2).every((x) => FILLER.has(x)) ? 3 : 2).join(" ");
  }).filter((o) => o.includes(" "));
  const openCount = openings.reduce((c, o) => c.set(o, (c.get(o) ?? 0) + 1), new Map());
  const [topOpen, openN] = [...openCount].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (openN >= 3 || (openings.length >= 2 && openings.at(-1) === openings.at(-2))) hints.push(`Do not open the reply with "${topOpen}…" again; start differently.`);

  // Four-word phrases found in at least three different replies, longest-spread first.
  const seen = new Map();
  recent.forEach((r, i) => {
    const w = wordsOf(r);
    const mine = new Set();
    for (let j = 0; j + 4 <= w.length; j++) {
      const gram = w.slice(j, j + 4);
      if (gram.filter((x) => !FILLER.has(x)).length < 2) continue;
      mine.add(gram.join(" "));
    }
    mine.forEach((g) => seen.set(g, (seen.get(g) ?? new Set()).add(i)));
  });
  const phrases = [];
  for (const [g] of [...seen].filter(([, s]) => s.size >= 3).sort((a, b) => b[1].size - a[1].size)) {
    const gw = g.split(" ");
    if (phrases.some((p) => p.split(" ").filter((x) => gw.includes(x)).length >= 3)) continue; // overlaps one already chosen
    phrases.push(g);
    if (phrases.length >= 5) break;
  }
  if (phrases.length) hints.push(`These phrases keep coming back; do not use them this time: ${phrases.map((p) => `"${p}"`).join(", ")}.`);

  // The same frame with one word swapped: "the flat patience of a man",
  // "the flat disinterest of a man". Six words, the third one changing.
  const frames = new Map();
  recent.forEach((r, i) => {
    const w = wordsOf(r);
    for (let j = 0; j + 6 <= w.length; j++) {
      const fixed = [w[j], w[j + 1], w[j + 3], w[j + 4], w[j + 5]];
      if (fixed.filter((x) => !FILLER.has(x)).length < 2) continue;
      const key = `${w[j]} ${w[j + 1]} … ${w[j + 3]} ${w[j + 4]} ${w[j + 5]}`;
      const f = frames.get(key) ?? { replies: new Set(), fillers: new Set() };
      f.replies.add(i);
      f.fillers.add(w[j + 2]);
      frames.set(key, f);
    }
  });
  const shapes = [...frames].filter(([, f]) => f.replies.size >= 3 && f.fillers.size >= 2).map(([k]) => k)
    .filter((k) => !phrases.some((p) => k.replace(" … ", " ").includes(p))).slice(0, 3);
  if (shapes.length) hints.push(`This sentence shape keeps coming back with one word swapped; avoid it entirely: ${shapes.map((s) => `"${s}"`).join(", ")}.`);

  // Descriptive pairs worn thin: "gray eyes", "heavy-lidded gaze" in four of
  // the last six replies, and not in the person's own recent messages.
  const six = replies.map((r) => String(r ?? "")).filter((r) => r.trim()).slice(-6);
  if (six.length >= 4) {
    const theirs = new Map();
    userTexts.slice(-10).forEach((u) => new Set(wordsOf(u)).forEach((w) => theirs.set(w, (theirs.get(w) ?? 0) + 1)));
    const pairs = new Map();
    six.forEach((r) => {
      const w = wordsOf(r);
      const mine = new Set();
      for (let j = 0; j + 1 < w.length; j++) {
        const [a, b] = [w[j], w[j + 1]];
        if (FILLER.has(a) || FILLER.has(b) || a.length < 4 || b.length < 4 || a.includes("'") || b.includes("'")) continue;
        if ((theirs.get(a) ?? 0) >= 2 || (theirs.get(b) ?? 0) >= 2) continue;
        mine.add(`${a} ${b}`);
      }
      mine.forEach((p) => pairs.set(p, (pairs.get(p) ?? 0) + 1));
    });
    const worn = [...pairs].filter(([p, n]) => n >= 4 && !phrases.some((x) => x.includes(p))).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p]) => p);
    if (worn.length) hints.push(`These descriptions are in almost every recent reply; leave them out or describe something else: ${worn.map((p) => `"${p}"`).join(", ")}.`);
  }

  const ends = recent.slice(-4).map(lastSentence);
  if (ends.filter((e) => /\?["”’')\]]*$/.test(e)).length >= 3) hints.push("Recent replies all ended on a question. End this one another way.");
  const endWords = recent.slice(-4).map((r) => wordsOf(lastSentence(r)).slice(-3).join(" ")).filter((e) => e.split(" ").length === 3);
  if (endWords.length >= 2 && endWords.at(-1) === endWords.at(-2)) hints.push(`Do not end with "…${endWords.at(-1)}" again.`);
  return hints;
}

export const estimateTokens = (text) => Math.ceil((text?.length ?? 0) / 4);

export function applyMacros(text, { char = "Character", user = "User" } = {}) {
  const d = new Date();
  return String(text ?? "")
    .replace(/\{\{char\}\}|<BOT>/gi, char)
    .replace(/\{\{user\}\}|<USER>/gi, user)
    .replace(/\{\{time\}\}/gi, d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))
    .replace(/\{\{date\}\}/gi, d.toLocaleDateString())
    .replace(/\{\{weekday\}\}/gi, d.toLocaleDateString([], { weekday: "long" }));
}

// A bot can replace the preset text; {{original}} inserts the preset's version.
function override(botText, presetText) {
  if (!botText?.trim()) return presetText ?? "";
  return botText.replace(/\{\{original\}\}/gi, presetText ?? "");
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Whole-word match on ASCII word edges, so "art" does not trigger on "Artoria",
// while CJK, accented words and symbol keywords like "C.C." or "F/GO" still match.
// A keyword written as /pattern/flags is a regular expression, as in SillyTavern.
const REGEX_KEY = /^\/(.+)\/([dgimsuy]*)$/s;
function loreRegex(keyword) {
  const rx = String(keyword).match(REGEX_KEY);
  if (rx) {
    try { return new RegExp(rx[1], rx[2].replace(/[gy]/g, "").includes("i") ? rx[2].replace(/[gy]/g, "") : `${rx[2].replace(/[gy]/g, "")}i`); }
    catch { /* not a valid pattern: match it as plain text below */ }
  }
  const k = keyword.toLowerCase();
  return new RegExp(`${/^\w/.test(k) ? "\\b" : ""}${escapeRegex(k)}${/\w$/.test(k) ? "\\b" : ""}`);
}
export const normalizeLoreKey = (entry) =>
  String(entry?.title ?? entry?.name ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export function dedupeLoreEntries(entries = [], { bot = null, allowedBookIds = null } = {}) {
  const explicitAllowed = allowedBookIds ? new Set(allowedBookIds) : null;
  const botAllowed = bot && Array.isArray(bot.lorebookIds) ? new Set(bot.lorebookIds) : null;
  const filtered = [];
  for (const e of entries) {
    if (!e || e.enabled === false) continue;
    if (explicitAllowed && e.bookId && !explicitAllowed.has(e.bookId)) continue;
    if (botAllowed && e.bookId && !e._fromGlobal && !botAllowed.has(e.bookId)) continue;
    filtered.push(e);
  }
  const sorted = [...filtered].sort((a, b) => {
    const scopeDiff = (a._fromGlobal ? 1 : 0) - (b._fromGlobal ? 1 : 0);
    if (scopeDiff) return scopeDiff;
    const prioDiff = (Number(b.priority) || 0) - (Number(a.priority) || 0);
    if (prioDiff) return prioDiff;
    return (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0);
  });
  const seenIds = new Set();
  const seenNames = new Set();
  const out = [];
  for (const e of sorted) {
    const id = e.id != null && String(e.id).trim() ? String(e.id).trim() : "";
    const nameKey = normalizeLoreKey(e);
    if (id && seenIds.has(id)) continue;
    if (nameKey && seenNames.has(nameKey)) continue;
    if (id) seenIds.add(id);
    if (nameKey) seenNames.add(nameKey);
    out.push(e);
  }
  return out;
}

// Secondary keywords narrow an entry that a main keyword already triggered,
// with SillyTavern's four rules: 0 and any, 1 not all, 2 none, 3 and all.
export function secondaryAllows(entry, lower) {
  const keys = Array.isArray(entry?.secondaryKeywords) ? entry.secondaryKeywords.filter(Boolean) : [];
  if (!keys.length) return true;
  const hits = keys.filter((k) => loreRegex(k).test(lower)).length;
  switch (Number(entry.selectiveLogic) || 0) {
    case 1: return hits < keys.length;
    case 2: return hits === 0;
    case 3: return hits === keys.length;
    default: return hits > 0;
  }
}

// What the person said was not this character ("Not <name>" in a chat), newest last.
export const LESSONS_IN_PROMPT = 12;
export const lessonsFor = (bot) => (Array.isArray(bot?.lessons) ? bot.lessons : [])
  .map((x) => String(x?.text ?? "").trim()).filter(Boolean).slice(-LESSONS_IN_PROMPT);

export function matchLore(entries, text, maxEntries, opts = {}) {
  const lower = String(text ?? "").toLowerCase();
  const unique = dedupeLoreEntries(entries, opts);
  const constant = unique.filter((e) => e.constant);
  const triggered = unique
    .filter((e) => !e.constant && Array.isArray(e.keywords) && e.keywords.some((k) => k && loreRegex(k).test(lower)) && secondaryAllows(e, lower))
    .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0))
    .slice(0, maxEntries);
  return [...constant, ...triggered];
}

export function currentText(msg) {
  if (msg?.role === "chapter") return [msg.title, msg.subtitle].filter(Boolean).join(" - ");
  return msg.swipes ? msg.swipes[msg.swipeIndex ?? 0] ?? "" : msg.content ?? "";
}

// Reads and strips the bond tag a reply ends with.
export const BOND_TAG = /[<[]\s*bond\s*:\s*([+-]?\d+)\s*[>\]]/gi;

export function readBond(text) {
  const matches = [...String(text ?? "").matchAll(BOND_TAG)];
  const last = matches.at(-1);
  return {
    text: stripBond(text),
    delta: last ? Math.max(-5, Math.min(5, Number(last[1]))) : 0,
  };
}

// Mood tags pick the bot's expression picture: <mood:happy>.
// Models write it in several ways: <mood:happy>, [mood: Happy], (mood: happy),
// *mood: happy*, or a last line "Mood: happy". All count, and all are hidden.
export const MOOD_TAG = /(?:[<[(*]\s*mood\s*[:=]\s*([a-z][a-z -]*?)\s*[>\])*]|^[ \t]*\**mood\**\s*[:=]\s*\**([a-z][a-z -]*?)\**[ \t.]*$)/gim;
const moodKey = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, "-");
export function readMood(text, allowed) {
  const last = [...String(text ?? "").matchAll(MOOD_TAG)].at(-1);
  const mood = moodKey(last?.[1] ?? last?.[2]);
  return allowed.includes(mood) ? mood : null;
}

// No tag at all: a guess from the end of the reply (where the face should
// match), by the words that describe a face or voice. A custom mood counts
// when its own word appears. Only moods the bot has pictures for.
const MOOD_WORDS = {
  happy: /\b(smil|grin|laugh|chuckl|giggl|beam|delight|chee?r|happ|joy|brighten)/i,
  sad: /\b(tear|cry|cries|crie|sob|frown|sorrow|lonel|sad|melanchol|downcast|wistful)/i,
  angry: /\b(glar|snarl|scowl|growl|clench|furious|anger|angr|seeth|snap|hiss|rage)/i,
  surprised: /\b(gasp|eyes widen|widen|startl|surpris|stunn|shock|blink|jaw drop)/i,
  flustered: /\b(blush|flush|stammer|stutter|fidget|fluster|bashful|embarrass|cheeks (?:burn|heat|warm|redden))/i,
};
export function guessMood(text, allowed) {
  const tail = String(text ?? "").trim().split(/\n\s*\n/).slice(-2).join(" ").slice(-600);
  let best = null, score = 0;
  for (const mood of allowed) {
    if (mood === "neutral") continue;
    const re = MOOD_WORDS[mood] ?? new RegExp(`\\b${mood.replace(/-/g, " ").slice(0, Math.max(4, mood.length - 2)).replace(/[^a-z ]/g, "")}`, "i");
    const hits = (tail.match(new RegExp(re.source, "gi")) || []).length;
    if (hits > score) { best = mood; score = hits; }
  }
  return best ?? (allowed.includes("neutral") ? "neutral" : null);
}

// A private thought the character adds after a reply: <thought>…</thought>.
// Shown only when the reader peeks; never part of the story text. A tag
// still open at the end (a reply mid-stream, or cut off) is hidden too.
export const THOUGHT_TAG = /<thought>([\s\S]*?)<\/thought>/gi;
const OPEN_THOUGHT = /<thought>[\s\S]*$|<\/?thou?g?h?t?$/i;
// Options for what the person does next: <choices>one | two | three</choices>.
export const CHOICES_TAG = /<choices>([\s\S]*?)<\/choices>/gi;
const OPEN_CHOICES = /<choices>[\s\S]*$|<\/?cho?i?c?e?s?$/i;
export function readChoices(text) {
  const last = [...String(text ?? "").matchAll(CHOICES_TAG)].at(-1);
  if (!last) return [];
  const seen = new Set();
  return last[1].split(/\||\n/)
    .map((c) => c.replace(/\s+/g, " ").trim().replace(/^(?:[-*•]|\d+[.)])\s*/, "").replace(/^["“'](.*)["”']$/, "$1").trim().slice(0, 80))
    .filter((c) => c && !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()))
    .slice(0, 4);
}
export function readThought(text) {
  const last = [...String(text ?? "").matchAll(THOUGHT_TAG)].at(-1);
  return last ? last[1].replace(/\s+/g, " ").trim().slice(0, 600) : "";
}

export const stripBond = (text) => String(text ?? "").replace(THOUGHT_TAG, "").replace(CHOICES_TAG, "")
  .replace(OPEN_THOUGHT, "").replace(OPEN_CHOICES, "")
  .replace(BOND_TAG, "").replace(MOOD_TAG, "").replace(/\n{3,}$/, "\n").trimEnd();

// Removes roleplay narration (*actions*, _actions_, and unquoted narrative
// prose outside spoken dialogue) so a greeting or earlier story-mode reply
// does not prime the model to keep writing narration in texting or
// dialogue-only mode.
export function stripNarration(text, { unwrapQuotes = false } = {}) {
  let src = stripBond(text).replace(/\r\n?/g, "\n");
  if (!src.trim()) return "";
  const bolds = [];
  src = src.replace(/\*\*(.+?)\*\*/g, (_, b) => `\u0000B${bolds.push(b) - 1}\u0000`);
  const quotes = [];
  src = src.replace(/(?:"([^"\n]+)"|“([^”\n]+)”)/g, (full, a, b) => {
    const inner = (a ?? b ?? "").trim();
    return `\u0000Q${quotes.push({ full, inner }) - 1}\u0000`;
  });
  src = src
    .replace(/(^|[^*\w])\*(?!\s)([^*]+?)(?<!\s)\*(?!\w)/g, "$1 ")
    .replace(/(^|[^_\w])_(?!\s)([^_]+?)(?<!\s)_(?!\w)/g, "$1 ")
    .replace(/(^|[^*\w])\*(?=[^\s*])[^*\n]+$/gm, "$1 ");

  const hasDialogueQuotes = quotes.some(({ inner }) => /[.!?…~—-]$/.test(inner) || inner.split(/\s+/).length >= 3);
  let out;
  if (hasDialogueQuotes) {
    const paras = src.split(/\n\s*\n/).map((p) => {
      const hits = [...p.matchAll(/\u0000Q(\d+)\u0000/g)].map((m) => quotes[Number(m[1])]);
      if (!hits.length) return "";
      return hits.map((q) => (unwrapQuotes ? q.inner.replace(/,$/, ".") : q.full)).join(" ");
    }).filter(Boolean);
    out = paras.join("\n\n");
  } else {
    out = src.replace(/\u0000Q(\d+)\u0000/g, (_, i) => {
      const q = quotes[Number(i)];
      return unwrapQuotes && /^\s*\u0000Q\d+\u0000\s*$/.test(src) ? q.inner : q.full;
    });
  }
  return out
    .replace(/\u0000B(\d+)\u0000/g, (_, i) => `**${bolds[Number(i)]}**`)
    .split("\n")
    .map((l) => l.replace(/[ \t]{2,}/g, " ").trim())
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

export function stripReplyNarration(text, { unwrapQuotes = false } = {}) {
  const raw = String(text ?? "");
  if (!raw.trim()) return raw;
  const tags = [
    ...(raw.match(MOOD_TAG) ?? []),
    ...(raw.match(THOUGHT_TAG) ?? []),
    ...(raw.match(CHOICES_TAG) ?? []),
    ...(raw.match(BOND_TAG) ?? []),
  ].map((t) => t.trim());
  const cleaned = stripNarration(raw, { unwrapQuotes });
  if (!cleaned) return raw;
  return [cleaned, ...tags].filter(Boolean).join("\n");
}

function cleanExamples(examples, { unwrapQuotes = false } = {}) {
  return String(examples ?? "")
    .replace(/<START>\s*/gi, "---\n")
    .split("\n")
    .map((line) => {
      if (/^---\s*$/.test(line)) return "---";
      const match = line.match(/^(\s*(?:\{\{(?:char|user)\}\}|<BOT>|<USER>|[^:\n]{1,30}):\s*)(.*)$/i);
      const prefix = match ? match[1] : "";
      const body = match ? match[2] : line;
      const cleaned = stripNarration(body, { unwrapQuotes }).replace(/\n+/g, " ");
      return cleaned ? `${prefix}${cleaned}` : "";
    })
    .filter(Boolean)
    .join("\n")
    .replace(/(?:^---\n)+|(?:\n---)+$/g, "")
    .replace(/(---\n){2,}/g, "---\n")
    .trim();
}

// The real time where the person is, and how long they were away, for bots
// that live in the person's own world. gapMs: time since the last message
// before this exchange.
export function clockNote({ now = new Date(), gapMs = 0, user = "User", char = "Character" } = {}) {
  const h = now.getHours();
  const part = h < 5 ? "the middle of the night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
  const hour = now.toLocaleTimeString([], { hour: "numeric" });
  const day = now.toLocaleDateString([], { weekday: "long" });
  const hours = gapMs / 3600000;
  const away = hours < 1 ? "" : hours < 36 ? `about ${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}`
    : `about ${Math.round(hours / 24)} days`;
  return `For ${user} it is ${day} ${part}, around ${hour}.` +
    (away ? ` ${user} was away for ${away} before this message.` : "") +
    ` ${char} knows this the way anyone knows the time. Let it colour the reply only where it fits; do not announce it.`;
}

// Cleans a message the model wrote for {{user}}: drops a "Name:" label
// (plain or bold) or a bond tag it copied from the history.
export function cleanImpersonation(text, userName) {
  let t = stripBond(text).trim();
  if (userName) t = t.replace(new RegExp(`^\\**\\s*${escapeRegex(userName)}\\s*\\**\\s*:\\s*\\**\\s*`, "i"), "");
  return t.trim();
}

// mode "impersonate" writes {{user}}'s next message instead of {{char}}'s.
// hint is what the person typed: a keyword or rough line to expand.
// memory is the story so far; facts, chapters and recalled come from the
// layered chat memory (memory.js), and windowStart is where the word-for-word
// part of history begins. note is a one-reply instruction
// (a scene direction or a nudge like "shorter"). cast is the other bots in
// a group scene; history messages then carry the botId of who spoke.
// scene is the tracked state of the scene right now. authorNote is a lasting
// instruction for this chat. liked holds replies the person liked, as style examples. Pinned messages in
// history are always included, even after they fall out of the context.
// Centralized Anti-Drift context slicer shared by main replies, Regenerate/Swipe,
// Continue/Extend, "Write my reply" (impersonate), "Move the plot", Reply Ideas,
// Recap, Journal, Character Check, and Scene helpers so every AI entry point uses
// identical sliding-window slicing, Depth 3 <voice_anchor>, Depth 2 <world_state>,
// and 4-message lorebook matching.
export function buildAntiDriftContextSlice(chat, bot, {
  settings = null,
  persona = null,
  loreEntries = [],
  cast = [],
  history = null,
  sessionMemory = null,
  windowStart = 0,
  windowSize = null,
  loreScanDepth = null,
  mode = "reply",
  dialogueOnly = false,
  texting = false,
  voiceAnchor = null,
} = {}) {
  const asUser = mode === "impersonate";
  const sourceHistory = Array.isArray(history) ? history : (chat?.messages ?? []);
  const rawSm = sessionMemory !== null && sessionMemory !== undefined
    ? sessionMemory
    : (chat?.session_memory ?? null);
  const sm = rawSm ? normalizeSessionMemory(rawSm, settings) : null;
  const antiDrift = !!sm?.anti_drift_enabled;
  const hasActiveEra = !!(sm?.world_state?.era_and_place?.trim());
  const eraMissing = antiDrift && !hasActiveEra;

  const slidingSize = windowSize != null
    ? Math.max(1, Math.floor(Number(windowSize)))
    : clampWindowSize(sm?.sliding_window_size ?? settings?.memory?.windowSize ?? DEFAULT_SLIDING_WINDOW);

  // At least slidingSize messages, and fewer than slidingSize + WINDOW_STEP: the
  // start moves in steps, so it stays put for several turns (prompt caching).
  const autoStart = antiDrift
    ? Math.floor(Math.max(0, sourceHistory.length - slidingSize) / WINDOW_STEP) * WINDOW_STEP
    : Math.max(0, Math.min(windowStart, Math.max(0, sourceHistory.length - 1)));
  // "Stop sending the recent messages" (Wrong memory): nothing before this one is sent.
  const cut = chat?.sendFrom ? sourceHistory.findIndex((x) => x.id === chat.sendFrom) : -1;
  const effectiveStart = Math.max(autoStart, cut);
  const recentMessages = sourceHistory.slice(effectiveStart);

  const names = { char: bot?.name || "Character", user: persona?.name || "User" };
  const m = (t) => applyMacros(t, names).trim();
  const group = cast.length > 0;
  const nameOf = (x) => (x.role === "user" ? names.user
    : !x.botId || x.botId === bot?.id ? names.char
    : cast.find((c) => c.id === x.botId)?.name || "Someone");

  let hasStoryBeat = false;
  let clean = recentMessages
    .filter((x) => (x.role === "user" || x.role === "assistant" || x.role === "narrator" || x.role === "chapter") && !x.error)
    .map((x) => {
      if (x.role === "chapter") {
        hasStoryBeat = true;
        const head = [x.title, x.subtitle].filter(Boolean).join(" - ");
        return { role: "user", content: head ? `[Scene break: ${m(head)}]` : "[Scene break]" };
      }
      if (x.role === "narrator") {
        hasStoryBeat = true;
        const text = m(stripBond(currentText(x)));
        if (!text) return { role: "user", content: "" };
        return { role: "user", content: dialogueOnly
          ? `[Scene context, not spoken by ${names.user}]: ${text}`
          : `[Narrator / World event, not spoken or done by ${names.user}]: ${text}` };
      }
      const bodyText = dialogueOnly
        ? stripNarration(currentText(x), { unwrapQuotes: texting })
        : stripBond(currentText(x));
      if (!bodyText.trim()) return { role: x.role, content: "" };
      const replyQuote = x.role === "user" && x.replyTo?.text
        ? (dialogueOnly ? stripNarration(x.replyTo.text, { unwrapQuotes: texting }) || x.replyTo.text : x.replyTo.text)
        : "";
      const content = replyQuote ? `[Replying to ${x.replyTo.name}: ${replyQuote}]\n${bodyText}` : bodyText;
      if (!group) return { role: x.role, content };
      const own = x.role === "assistant" && nameOf(x) === names.char;
      return { role: own ? "assistant" : "user", content: own ? content : `${nameOf(x)}: ${content}` };
    })
    .filter((x) => x.content.trim());

  if (group || hasStoryBeat) {
    clean = clean.reduce((out, x) => {
      const last = out.at(-1);
      if (last && last.role === x.role) last.content += `\n\n${x.content}`;
      else out.push({ ...x });
      return out;
    }, []);
  }

  // In Anti-Drift mode, strictly cap lorebook keyword scanning to the last 4 messages
  // so terms from earlier timelines never trigger stale world lore.
  const requestedDepth = Number(loreScanDepth ?? settings?.lore?.scanDepth ?? 4) || 4;
  const effectiveLoreDepth = antiDrift ? Math.min(4, Math.max(1, requestedDepth)) : Math.max(1, requestedDepth);
  const maxLoreEntries = Number(settings?.lore?.maxEntries ?? 4);
  const scan = clean.slice(-effectiveLoreDepth).map((x) => x.content).join("\n");
  const matchedLore = matchLore(loreEntries, scan, maxLoreEntries, { bot });
  const constantLore = matchedLore.filter((e) => e.constant);
  const triggeredLore = matchedLore.filter((e) => !e.constant);

  const resolvedAnchorLines = antiDrift && !asUser
    ? (Array.isArray(voiceAnchor) ? voiceAnchor : extractVoiceAnchor(bot).lines)
      .map((l) => (dialogueOnly ? stripNarration(l, { unwrapQuotes: texting }) : l))
      .filter((l) => String(l ?? "").trim())
    : [];
  const voiceAnchorXml = antiDrift && !asUser
    ? formatVoiceAnchorXML(resolvedAnchorLines, names, { applyMacrosFn: applyMacros })
    : "";
  const characterCoreXml = antiDrift && !asUser
    ? formatCharacterCoreXML(characterCoreText(bot), names, { applyMacrosFn: applyMacros })
    : "";
  const worldStateXml = antiDrift
    ? formatWorldStateXML(sm, names, { applyMacrosFn: applyMacros })
    : "";
  const characterMindXml = antiDrift && !asUser
    ? [formatCharacterMindXML(sm, names, { applyMacrosFn: applyMacros }), formatChangesXML(sm, sourceHistory, names, { applyMacrosFn: applyMacros })].filter(Boolean).join("\n")
    : "";
  const recalledBankNodes = antiDrift
    ? recallMemoryBank(sm, scan, { limit: RECALL_LIMIT, pinned: false, fill: true })
    : [];
  const pinnedNodes = antiDrift ? pinnedMemories(sm) : [];
  const recalledMemoriesXml = antiDrift
    ? formatRecalledMemoriesXML(recalledBankNodes, names, { applyMacrosFn: applyMacros, pinned: pinnedNodes })
    : "";
  const structuralSlop = antiDrift && !asUser
    ? detectStructuralSlop(clean.filter((x) => x.role === "assistant").map((x) => x.content))
    : [];
  const bannedTics = antiDrift ? (sm?.world_state?.banned_tics ?? []) : [];

  return {
    antiDrift,
    sessionMemory: sm,
    slidingSize,
    effectiveStart,
    hasActiveEra,
    eraMissing,
    names,
    group,
    nameOf,
    recentMessages,
    clean,
    matchedLore,
    constantLore,
    triggeredLore,
    voiceAnchorLines: resolvedAnchorLines,
    voiceAnchorXml,
    characterCoreXml,
    worldStateXml,
    characterMindXml,
    recalledBankNodes,
    pinnedNodes,
    recalledMemoriesXml,
    structuralSlop,
    bannedTics,
  };
}

// Detects when recent assistant turns in the sliding window were bare dialogue
// (e.g., right after switching from Chat mode back to Story mode) so Story mode
// can explicitly break in-context dialogue-only momentum.
export function recentRepliesLookDialogueOnly(cleanMessages = []) {
  const recentAssistant = cleanMessages.filter((x) => x?.role === "assistant").slice(-3);
  if (!recentAssistant.length) return false;
  const looksBareDialogue = (msg) => {
    const t = String(typeof msg === "string" ? msg : (msg?.content ?? "")).trim();
    if (!t) return false;
    const hasAsteriskAction = /\*[^*\n]{3,}\*/.test(t);
    const hasQuotes = /["“”]/.test(t);
    if (hasAsteriskAction || hasQuotes) return false;
    // Conversational 1st/2nd-person markers distinguish bare Chat-mode dialogue
    // from pure 3rd-person narrative prose without dialogue.
    return /\b(I|I'm|I've|I'll|I'd|me|my|you|you're|you've|you'll|you'd|your|we|we're|don't|can't|won't|didn't)\b/i.test(t);
  };
  const last = recentAssistant[recentAssistant.length - 1];
  if (!looksBareDialogue(last)) return false;
  if (recentAssistant.length === 1) return true;
  // Trigger even after a single Chat-mode turn if it's clearly bare spoken dialogue,
  // or when the last two turns are both bare dialogue.
  return looksBareDialogue(recentAssistant[recentAssistant.length - 2]) || String(last?.content ?? last).length >= 24;
}

export function buildPrompt({
  bot, persona, preset, settings, history, loreEntries = [], bond = null,
  mode = "reply", hint = "", memory = "", note = "", cast = [], scene = "",
  facts = "", chapters = [], recalled = [], windowStart = 0, authorNote = "", liked = [], repetition = [], clock = "",
  texting = false, noNarration = false, choices = false, continuation = false,
  sessionMemory = null, voiceAnchor = null, directorNote = null, sendFrom = null, story = "", sceneFresh = false,
}) {
  const asUser = mode === "impersonate";
  if (asUser) bond = null;
  const dialogueOnly = texting || noNarration;
  const slice = buildAntiDriftContextSlice(
    { messages: history, session_memory: sessionMemory, sendFrom },
    bot,
    { settings, persona, loreEntries, cast, history, sessionMemory, windowStart, mode, dialogueOnly, texting, voiceAnchor },
  );
  const {
    antiDrift, slidingSize, effectiveStart, hasActiveEra, names, group, nameOf,
    matchedLore: matched, constantLore, triggeredLore,
    voiceAnchorXml, characterCoreXml, worldStateXml, characterMindXml, recalledMemoriesXml, structuralSlop, bannedTics,
  } = slice;
  let { clean } = slice;
  const m = (t) => applyMacros(t, names).trim();
  const switchingBackToStory = !dialogueOnly && !asUser && recentRepliesLookDialogueOnly(clean);

  // Stable first, changing last. The system message holds what rarely changes
  // (instructions, characters, persona, examples, memory); the recent chat
  // follows; what can change every turn (scene, lore that matched, recalled
  // moments, bond) comes after it. Providers that cache repeated prompts can
  // then reuse the whole front of each request.
  let mainInst = asUser
    ? m(preset.impersonate?.trim() || DEFAULT_IMPERSONATE_PROMPT)
    : m(override(bot.systemPrompt, preset.main));
  // Only at the Explicit level: at Mature the content rule asks for non-explicit writing, and Off means off.
  if (!asUser && contentLevel(settings, bot) === "explicit") {
    const explicitInst = m(preset.explicitPrompt ?? DEFAULT_EXPLICIT_PROMPT);
    if (explicitInst) mainInst = [mainInst, explicitInst].filter(Boolean).join("\n\n");
  }
  if (texting) {
    mainInst += `\n\n${chatVoiceRule(asUser ? names.user : names.char)}`;
    mainInst += `\n\nIMPORTANT: This conversation is currently in Chat (dialogue-only) mode. Stay right inside the current scene, location, and story continuity. Do NOT move the characters apart onto phones unless the scene itself is already about texting. Write ONLY ${asUser ? names.user : names.char}'s direct spoken dialogue. Never write narration, physical actions, stage directions, scene descriptions, or text in *asterisks*, and do not wrap lines in quotation marks, even if the character definition or earlier story turns included narration.`;
  } else if (noNarration) {
    mainInst += `\n\nIMPORTANT: Narration is turned off. Stay right inside the current scene and write ONLY ${asUser ? names.user : names.char}'s spoken dialogue. Never write narration, physical actions, stage directions, scene descriptions, or text in *asterisks*, even if the character definition or opening greeting used roleplay narration.`;
  } else if (switchingBackToStory) {
    mainInst += `\n\nIMPORTANT: This conversation is now in Story mode (full narrative prose). Even though recent turns in the conversation window were bare dialogue from Chat mode, return immediately to full immersive Story prose combining physical actions, body language, sensory grounding, and quoted spoken dialogue ("...").`;
  }
  const parts = [mainInst];
  const about = [bot.description, bot.personality && `Personality: ${bot.personality}`].filter(Boolean).join("\n\n");
  if (about) parts.push(`## ${names.char}\n${m(about)}`);
  // The canon sheet: checked facts and rules, built once from the web and read
  // by the person. It sits in the stable front of the prompt, so providers that
  // cache repeated prompts send it again for very little.
  const canon = !asUser && bot.canon?.trim() ? clip(bot.canon.trim(), 4000) : "";
  if (canon) parts.push(`## ${names.char}: canon sheet (checked facts and rules; when anything else disagrees, follow this)\n${m(canon)}`);
  if (group) {
    parts.push("## Others in the scene\n" + cast.map((c) =>
      `### ${c.name}\n${m(clip([c.description, c.personality && `Personality: ${c.personality}`].filter(Boolean).join("\n\n"), 1600))}` +
      (c.canon?.trim() ? `\n\nCanon sheet:\n${m(clip(c.canon.trim(), 1200))}` : "")).join("\n\n"));
  }
  // Prevent default card scenario era/location bleed once Anti-Drift tracks an active setting
  // or the chat has advanced beyond the opening sliding window.
  const allowCardScenario = preset.includeScenario !== false && bot.scenario?.trim() && !(antiDrift && (hasActiveEra || history.length > slidingSize));
  if (allowCardScenario) parts.push(`## Scenario\n${m(bot.scenario)}`);
  // Impersonation always needs the persona: it is who the model is writing as.
  if ((asUser || preset.includePersona !== false) && persona?.description?.trim()) parts.push(`## ${names.user}\n${m(persona.description)}`);
  if (constantLore.length) {
    parts.push("## World lore (use when relevant, never recite)\n\n" +
      constantLore.map((e) => `### ${e.title}\n${m(e.content)}`).join("\n\n"));
  }
  const examplesUntil = Number(preset.examplesUntil ?? 40);
  if (preset.includeExamples !== false && bot.examples?.trim() && !(examplesUntil > 0 && history.length >= examplesUntil)) {
    const ex = dialogueOnly ? cleanExamples(bot.examples, { unwrapQuotes: texting }) : bot.examples.replace(/<START>\s*/gi, "---\n");
    if (ex.trim()) parts.push(`## Example dialogue (style reference only)\n${m(ex)}`);
  }
  // Replies the person liked: the voice and quality to aim for, never content to reuse.
  if (!asUser && liked.length) {
    const likedLines = liked
      .map((t) => (dialogueOnly ? stripNarration(t, { unwrapQuotes: texting }) : stripBond(t)))
      .filter((t) => t.trim())
      .map((t) => `---\n${m(clip(t, 1200))}`);
    if (likedLines.length) {
      parts.push(`## Replies ${names.user} liked (match their style, voice, length and quality; never reuse their events, wording or content)\n` +
        likedLines.join("\n"));
    }
  }
  parts.push(contentRule(contentLevel(settings, bot)));
  if (!asUser && slice.sessionMemory?.explicit_enabled) {
    parts.push(EXPLICIT_SCENE_ARCHITECTURE);
  }

  const directorNoteXml = !asUser && directorNote
    ? formatDirectorNoteXML(directorNote, names, { applyMacrosFn: applyMacros })
    : "";

  // When Anti-Drift is enabled, never inject legacy prose summaries, chapters, or facts
  // into the top system prompt so factual state stays strictly in Depth 2 <world_state>.
  if (!antiDrift) {
    if (memory?.trim()) parts.push(`## Story so far (memory of earlier events)\n${m(memory)}`);
    if (facts?.trim()) parts.push(`## Key facts (always true unless the story changes them)\n${m(facts)}`);
    if (chapters.length) {
      parts.push("## Recent chapters (what happened just before the messages below)\n\n" +
        chapters.map((c, i) => `### Chapter ${i + 1}\n${m(c)}`).join("\n\n"));
    }
  }
  // The whole-story summary, one line per part. It changes only when a part is added, so it sits in
  // the front of the prompt that providers can cache.
  if (antiDrift && story?.trim()) {
    parts.push(`## The story so far, in order (this already happened: stay consistent with it, never replay it; where a memory marked always true says otherwise, the memory is right)\n${m(story)}`);
  }
  const pinned = history.filter((x) => x.pinned && (x.role === "user" || x.role === "assistant" || x.role === "narrator")).slice(-10);
  if (pinned.length) {
    const pinLines = pinned.map((x) => {
      const txt = dialogueOnly ? stripNarration(currentText(x), { unwrapQuotes: texting }) : stripBond(currentText(x));
      return txt.trim() ? `- ${x.role === "narrator" ? "Narrator" : nameOf(x)}: ${m(clip(txt.replace(/\s+/g, " "), 600))}` : "";
    }).filter(Boolean);
    if (pinLines.length) {
      parts.push(`## Key moments (pinned by ${names.user}; always remember these)\n` + pinLines.join("\n"));
    }
  }
  const system = parts.filter(Boolean).join("\n\n");

  const late = [];
  // With smart memory the tracker is sent only while it is newer than the state it would repeat:
  // an old one used to contradict it.
  if (scene?.trim() && (sceneFresh || !(antiDrift && hasActiveEra))) late.push(`## The scene right now (the newest details; keep them consistent)\n${m(scene)}`);
  if (triggeredLore.length) {
    late.push("## Lore that matters now (use when relevant, never recite)\n\n" +
      triggeredLore.map((e) => `### ${e.title}\n${m(e.content)}`).join("\n\n"));
  }
  // Original lines are labelled as over, so an earlier scene is never taken for the present one.
  if (recalled.length) {
    late.push((antiDrift
      ? "## What was really said (original lines from earlier scenes that came up; they are over, so use them to get the past right, never as the present)\n"
      : "## Recalled from earlier in this chat (use only if it fits)\n") +
      recalled.map((r) => `- ${r.label}: ${m(r.text)}`).join("\n"));
  }
  // The real time, for bots that keep it. After the chat, so it never
  // changes the part of the prompt a provider can cache.
  if (!asUser && clock?.trim()) late.push(`## The real world right now\n${clock.trim()}`);
  if (bond) {
    // bond: { value, label, behavior, kind } from the bot's kind of bond.
    late.push(`## Bond\n${names.user}'s bond with ${names.char}${bond.kind ? ` (${bond.kind.toLowerCase()})` : ""} ` +
      `is ${bond.value} out of 100: ${bond.label}.\n` +
      (bond.behavior ? `At this level: ${m(bond.behavior)}\n` : "") +
      "Let it show in how you act, without naming the level. Bonds move slowly; what happens in the story moves them.");
  }
  let post = asUser ? impersonateInstruction(names, hint) : m(override(bot.postHistory, preset.postHistory));
  if (group && !asUser) {
    post = [post, `This is a group scene. Write only ${names.char}'s next reply. Do not write lines or actions for ${names.user} ` +
      `or for ${cast.map((c) => c.name).join(", ")}. Do not start with a name label.`].filter(Boolean).join("\n\n");
  }
  // Chat (dialogue-only) mode, Narration: Hide, or explicit Story mode re-anchor:
  if (texting) {
    post = [post, asUser
      ? `Chat mode (dialogue only): stay inside the current scene and write ONLY what ${names.user} says directly to ${names.char}. ` +
        "Do NOT write any narration, physical actions, stage directions, or text in *asterisks*, and do not use quotation marks. Keep it natural and conversational: one to three short spoken lines, each in its own paragraph when it fits."
      : `Chat mode (dialogue only): stay right inside the current scene, setting, and continuity. Do NOT move ${names.char} and ${names.user} apart onto phones unless the scene itself is already over text. ` +
        `Write ONLY what ${names.char} says directly to ${names.user} in this moment. ` +
        "Do NOT write any narration, scene descriptions, physical actions, stage directions, or text in *asterisks*, and do not wrap spoken lines in quotation marks, even if earlier turns or the opening greeting used narration. " +
        `Keep the back-and-forth natural and immersive in ${names.char}'s own voice; you may split a reply into 1 to 3 short spoken beats, each in its own paragraph. ` +
        `Type it the way ${names.char} would type it, not in tidy textbook sentences.`,
    ].filter(Boolean).join("\n\n");
  } else if (noNarration) {
    post = [post, asUser
      ? `Write ONLY ${names.user}'s spoken dialogue inside the current scene. Do NOT write any narration, physical actions, stage directions, or text in *asterisks*.`
      : `Dialogue only: stay inside the current scene and write ONLY what ${names.char} says aloud to ${names.user}. Do NOT write any narration, scene descriptions, physical actions, or text in *asterisks*, even if the opening greeting used narration.`,
    ].filter(Boolean).join("\n\n");
  } else if (switchingBackToStory) {
    post = [post,
      `<format_mode>Story mode (full narrative prose) is now active. Even though recent turns in the conversation window were bare dialogue from Chat mode, IMMEDIATELY return to full immersive Story prose: weave physical actions, body language, sensory room details, and internal subtext together with quoted spoken dialogue ("..."). Do NOT output bare unquoted dialogue.</format_mode>`,
    ].filter(Boolean).join("\n\n");
  }
  // A lasting instruction for this chat (the author's note), sent with every request.
  if (authorNote?.trim()) post = [post, `Author's note for this story (keep following it): ${m(authorNote)}`].filter(Boolean).join("\n\n");
  const moods = asUser ? [] : moodsOf(bot);
  if (moods.length) {
    post = [post, `At the very end of your reply, on its own line, add a tag like <mood:${moods[0]}> naming ${names.char}'s expression ` +
      `as the reply ends, one of: ${moods.join(", ")}. Never mention the tag in the story.`].filter(Boolean).join("\n\n");
  }
  if (!asUser && bot.thoughts) {
    post = [post, `After your reply, on its own line, you may add one private thought of ${names.char}'s, as <thought>…</thought>: ` +
      `one or two sentences ${names.user} cannot hear, in ${names.char}'s own voice, that add something the reply does not say. ` +
      "Skip it when there is nothing worth hiding. Never refer to it in the story."].filter(Boolean).join("\n\n");
  }
  if (!asUser && choices) {
    post = [post, `After your reply, on its own line, offer 2 to 4 short options for what ${names.user} might ${texting ? "say next" : "do or say next"}, ` +
      "as <choices>first | second | third</choices>. Each under 12 words, in " + `${names.user}'s voice, clearly different from each other ` +
      "(for example one bold, one careful, one that changes direction). Never mention them in the story."].join("\n\n");
  }
  post = [post, avoidRule(settings), DASH_HYGIENE_RULE].filter(Boolean).join("\n\n");
  // Asked about something it was not given, a model makes up a name or a past. The character may
  // dodge or have forgotten; it may not invent.
  if (antiDrift && !asUser && (story?.trim() || recalled.length)) {
    post = [post, `When the past comes up, go only by the messages, the story so far, the memories and the card. If they hold the answer and ${names.char} knows it, the reply shows that ${names.char} remembers it, in the exact words where they are given. If they do not, ${names.char} says so in ${names.char}'s own way. Never make up a name, a fact or an event that is supposed to have happened already.`].join("\n\n");
  }
  if (canon) post = [post, `Stay true to ${names.char}'s canon sheet: never contradict its facts or break its rules.`].join("\n\n");
  const lessons = asUser ? [] : lessonsFor(bot);
  if (lessons.length) {
    post = [post, `${names.user} has corrected how ${names.char} is written. Follow this in every reply, without mentioning it:\n${lessons.map((t) => `- ${m(t)}`).join("\n")}`].join("\n\n");
  }
  if (antiDrift && continuation && !asUser) {
    post = [post, CONTINUE_GROUNDING_RULE].join("\n\n");
  }
  const combinedAvoid = [...new Set([...(antiDrift ? bannedTics : []), ...structuralSlop])];
  if (antiDrift && combinedAvoid.length) {
    post = [post, `Do not repeat these overused phrases, rhetorical patterns, or stale gestures from recent turns: ${combinedAvoid.join("; ")}.`].join("\n\n");
  }
  if (!asUser && repetition.length) post = [post, `Vary your writing. In ${names.char}'s recent replies:\n${repetition.map((h) => `- ${h}`).join("\n")}`].join("\n\n");
  if (note?.trim()) post = [post, `For this reply only: ${m(note)}`].filter(Boolean).join("\n\n");
  if (bond) {
    post = [post, "After your reply, on its own last line, rate how this exchange went for the bond " +
      "as a tag like <bond:+1>, from -5 to +5. Use 0 when little changed. Never mention the tag, the number or the bond itself in the story."]
      .filter(Boolean).join("\n\n");
  }
  const afterChat = post;
  post = [...late, post].filter(Boolean).join("\n\n");

  // Enforce sliding window cap in Anti-Drift mode before context-budget trimming.
  if (antiDrift && clean.length >= slidingSize + WINDOW_STEP) clean = clean.slice(-(slidingSize + WINDOW_STEP - 1));

  const depth2Block = [worldStateXml, characterMindXml, recalledMemoriesXml].filter(Boolean).join("\n\n");

  // If the recent part is still too long, drop its oldest messages in blocks
  // of TRIM_STEP rather than one per turn, so the front of the request stays
  // the same for several turns. Always keep the latest message.
  const depth3Block = [characterCoreXml, voiceAnchorXml].filter(Boolean).join("\n\n");
  const injectedLen = depth3Block.length + depth2Block.length + directorNoteXml.length;
  const budget = (preset?.gen?.contextTokens ?? settings.gen.contextTokens) * 4 - system.length - post.length - injectedLen;
  const total = clean.reduce((n, x) => n + x.content.length, 0);
  let start = 0;
  let size = total;
  while (size > budget && start < clean.length - 1) {
    const next = Math.min(clean.length - 1, start + TRIM_STEP);
    for (let i = start; i < next; i++) size -= clean[i].content.length;
    start = next;
  }
  const kept = clean.slice(start);

  // Most APIs need at least one user turn; this lets a bot open the scene itself.
  if (!kept.length && asUser) kept.push({ role: "user", content: m("[The roleplay has not started yet.]") });
  if (!kept.length) kept.push({ role: "user", content: m("[Begin the roleplay. Write {{char}}'s opening message.]") });

  // Depth-based injection into the conversation window where LLM attention is strongest:
  //   Depth 3 -> <character_core> + <voice_anchor> (3 messages from end)
  //   Depth 2 -> <world_state> + <character_mind> + <recalled_memories> (2 messages from end)
  //   Depth 0 -> instructions + <director_note> (bottom of prompt, right before generation)
  const conv = [...kept];
  if (antiDrift) {
    const baseLen = conv.length;
    const idx3 = Math.max(0, baseLen - 3);
    const idx2 = Math.max(0, baseLen - 2);
    // Insert deeper-positioned index last (idx2 >= idx3), preserving order [Depth 3, Depth 2] when clamped to 0.
    if (depth2Block) conv.splice(idx2, 0, { role: "system", content: depth2Block });
    if (depth3Block) conv.splice(idx3, 0, { role: "system", content: depth3Block });
  }

  const messages = [{ role: "system", content: system }, ...conv];
  const depth0 = [post, directorNoteXml].filter(Boolean).join("\n\n");
  if (depth0) messages.push({ role: "system", content: depth0 });

  // Where the tokens go, one row per section, largest first.
  const section = (text, fallback) => ({ label: /^## ([^\n(]+)/.exec(text)?.[1].trim() ?? fallback, tokens: estimateTokens(text) });
  const breakdown = [
    ...parts.filter(Boolean).map((t, i) => section(t, i ? "Other" : "Instructions")),
    ...(characterCoreXml ? [{ label: "Character Core (Depth 3)", tokens: estimateTokens(characterCoreXml) }] : []),
    ...(voiceAnchorXml ? [{ label: "Voice Anchor (Depth 3)", tokens: estimateTokens(voiceAnchorXml) }] : []),
    ...(worldStateXml ? [{ label: "World State Ledger (Depth 2)", tokens: estimateTokens(worldStateXml) }] : []),
    ...(characterMindXml ? [{ label: "Character Mind (Depth 2)", tokens: estimateTokens(characterMindXml) }] : []),
    ...(recalledMemoriesXml ? [{ label: "Memory Bank Recall (Depth 2)", tokens: estimateTokens(recalledMemoriesXml) }] : []),
    ...late.map((t) => section(t, "Other")),
    ...(afterChat ? [{ label: "Instructions after the chat", tokens: estimateTokens(afterChat) }] : []),
    ...(directorNoteXml ? [{ label: "Scene Director (Depth 0)", tokens: estimateTokens(directorNoteXml) }] : []),
    { label: antiDrift ? `Sliding window (${kept.length} msgs)` : `Chat messages (${kept.length})`, tokens: estimateTokens(kept.map((x) => x.content).join("")) },
  ].sort((a, b) => b.tokens - a.tokens);

  return {
    messages,
    breakdown,
    loreUsed: matched.map((e) => e.title),
    dropped: clean.length - kept.length,
    windowStart: effectiveStart,
    tokens: estimateTokens(messages.map((x) => x.content).join("")),
    antiDrift: {
      enabled: antiDrift,
      windowSize: slidingSize,
      voiceAnchorTokens: estimateTokens(voiceAnchorXml),
      worldStateTokens: estimateTokens(worldStateXml),
      characterMindTokens: estimateTokens(characterMindXml),
      recalledMemoriesTokens: estimateTokens(recalledMemoriesXml),
      directorTokens: estimateTokens(directorNoteXml),
      characterCoreTokens: estimateTokens(characterCoreXml),
      switchingBackToStory,
    },
  };
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
const TRIM_STEP = 10;


function impersonateInstruction(names, hint) {
  const draft = String(hint ?? "").trim();
  const base = `Now write ${names.user}'s next message, replying to ${names.char}'s latest message.`;
  if (!draft) return base;
  return `${base}\n\n${names.user} has jotted down what they want to say:\n"""\n${draft}\n"""\n` +
    "This may be a keyword, a fragment or a rough line. Work out what they mean and write it as a complete message " +
    `in ${names.user}'s voice. Keep their intent, and anything they wrote as dialogue or action. ` +
    "Do not add major decisions or events they did not suggest.";
}

// Chat mode looks like a messaging app, so how a line is typed is part of the
// character's voice. Prose rules from the main prompt (paragraph counts,
// asterisks, "standard punctuation only") are written for Story mode and would
// make every character type like a careful novelist.
export function chatVoiceRule(who) {
  return `CHAT MODE TYPING STYLE (overrides any prose, length, formatting, or punctuation rules above, which are for Story mode):\n` +
    `- Write ${who}'s lines the way ${who} would actually type them in a chat. Capitalisation, punctuation, spelling, slang, abbreviations, emoji, message length and rhythm all come from ${who}'s personality, age, mood and background.\n` +
    `- A laid-back or playful character can skip capitals and full stops, drag words out ("sooo"), use lowercase, trail off with "...", or send a few quick lines in a row. A theatrical one can use CAPS for emphasis, dramatic pauses and flourishes. A formal, old-fashioned or precise character types in complete, correct sentences. A curt one sends short, clipped replies.\n` +
    `- Keep the style consistent from message to message, and let it shift only when ${who}'s mood does (rushed when panicked, sloppier when drunk or tired, colder when angry).\n` +
    `- Never write narration or actions to describe how something was typed: the typing itself shows it.`;
}

// Settings sent to the API. A bot's own values win, then the active prompt
// preset's, then the global ones (older presets saved no values of their own).
export function generationParams(settings, bot, preset) {
  const out = {};
  // top_k and repetition_penalty are not part of the OpenAI format; many
  // providers accept them. They are only sent when set.
  for (const k of ["temperature", "top_p", "top_k", "max_tokens", "frequency_penalty", "presence_penalty", "repetition_penalty"]) {
    const v = bot?.gen?.[k] ?? preset?.gen?.[k] ?? settings.gen[k];
    if (v !== "" && v !== null && v !== undefined && !Number.isNaN(Number(v))) out[k] = Number(v);
  }
  return out;
}
