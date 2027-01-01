// Long-chat memory in layers, so a bot remembers a long story without
// sending all of it every time:
//
//   Recent      every message after the last chapter, word for word
//   Chapters    a short summary per stretch of chat; the latest few are sent
//   Story       older chapters folded into one running summary
//   Facts       lasting facts kept apart, so summaries cannot blur them
//   Recall      old moments found by keyword when the chat touches them again
//
// Chapters only cover messages older than the newest KEEP_RECENT, and the
// recent part starts where the last chapter ends. That start moves once per
// chapter, not once per message, so the front of each request stays the same
// for many turns and providers that cache repeated prompts can reuse it.

export const KEEP_RECENT = 12;   // messages always sent in full
export const KEEP_CHAPTERS = 4;  // chapters sent as they are; older ones are folded
const FOLD_AFTER = 2;            // extra chapters to collect before folding again
const AUTO_CHAPTERS_PER_RUN = 2; // a long chat catches up over a few turns

// Chapters that still match the chat (a rewind can delete what they covered).
export const liveChapters = (chat) => (chat.chapters ?? []).filter((c) => c.to <= chat.messages.length);

// Everything before this index is covered by chapters or the story.
export function coveredUpTo(chat) {
  const last = liveChapters(chat).at(-1);
  return Math.min(chat.messages.length, last?.to ?? chat.memory?.upTo ?? 0);
}

// Where the word-for-word part begins. Never fewer than KEEP_RECENT messages,
// even for chats summarised under the old single-summary memory.
export function windowStart(chat, length = chat.messages.length) {
  return Math.max(0, Math.min(coveredUpTo(chat), length - KEEP_RECENT));
}

// The ranges ready to become chapters: blocks of `every` messages that are
// all older than the recent part. `all` also takes a short last block
// (for Update now).
export function pendingChapters(chat, every, { all = false, max = Infinity } = {}) {
  const out = [];
  let from = coveredUpTo(chat);
  const limit = all ? chat.messages.length : chat.messages.length - KEEP_RECENT;
  while (out.length < max && limit - from >= (all ? 2 : every)) {
    const to = Math.min(limit, from + every);
    out.push({ from, to });
    from = to;
  }
  return out;
}
export const autoChapters = (chat, every) => pendingChapters(chat, every, { max: AUTO_CHAPTERS_PER_RUN });

// Chapters beyond the newest KEEP_CHAPTERS get folded into the story once a
// few have piled up, so folding (which rewrites the story) stays rare.
export function chaptersToFold(chat) {
  const live = liveChapters(chat);
  const folded = Math.min(chat.memory?.folded ?? 0, live.length);
  const open = live.length - folded;
  return open > KEEP_CHAPTERS + FOLD_AFTER ? live.slice(folded, live.length - KEEP_CHAPTERS) : [];
}

// What the prompt gets: story, facts, the chapters not yet folded, and where
// the recent part starts.
export function memoryContext(chat) {
  const live = liveChapters(chat);
  const folded = Math.min(chat.memory?.folded ?? 0, live.length);
  return {
    story: chat.memory?.text ?? "",
    facts: chat.memory?.facts ?? "",
    chapters: live.slice(folded).map((c) => c.text),
    windowStart: windowStart(chat),
  };
}

// ---------- Recall ----------
// Plain keyword search, like the lorebook: no extra request and no special
// API. Scores each old message and folded chapter by the rarer words it
// shares with the last two messages; names count double.

// Words of three letters count too ("cat", "key", "ink"), less the ones that say nothing.
const STOP = new Set(("the and but for not you your are was has had his her him she its our out off all any can did get got " +
  "how let may now old one own put see two too use way who why yet say sat set ask big bit few far lot man men new nor per run " +
  "saw six ten try ago don isn won yes hey huh hmm ever more remember again called about above after again against also always among another anything around because been before being " +
  "below between both came come could does doing done down during each even ever every from have having here hers herself " +
  "himself into itself just know like made make many maybe more most much must myself need never next only other ours over " +
  "really said same says seem should since some something still such take than that their theirs them then there these they " +
  "thing think this those though through time very want well were what when where which while will with without would your " +
  "yours yourself back look looks looked eyes voice turns turned smile smiles hand hands head face little tell told sure okay " +
  "yeah right away going gonna feel felt last first long once").split(" "));

function terms(text) {
  const out = new Map();
  for (const m of String(text).matchAll(/\b([A-Za-z][A-Za-z'-]{2,})\b/g)) {
    const plain = m[1].toLowerCase().replace(/'s$/, "");
    if (STOP.has(plain)) continue;
    const word = plain.length > 4 && /[^su]s$/.test(plain) ? plain.slice(0, -1) : plain; // "lanterns" finds "lantern"
    // A capitalised word mid-sentence is probably a name or place.
    const name = /^[A-Z]/.test(m[1]) && m.index > 0 && !/[.!?"“]\s*$/.test(text.slice(Math.max(0, m.index - 3), m.index));
    out.set(word, Math.max(out.get(word) ?? 1, name ? 2 : 1));
  }
  return out;
}

// An inverted index: for each word, the documents that contain it. Search
// then only looks at documents sharing a word with the query, instead of
// reading every old message each turn. Documents are only ever appended.
function createIndex() { return { size: 0, postings: new Map(), refs: [] }; }
function addDoc(ix, ref, text) {
  const id = ix.size++;
  ix.refs.push(ref);
  for (const w of terms(text).keys()) {
    const p = ix.postings.get(w);
    if (p) p.push(id); else ix.postings.set(w, [id]);
  }
}

// Scores documents across indexes by the rarer words they share with the
// query; names in the query count double. Words found in over a quarter of
// a large chat ("senpai", a character's name) say nothing, so they are skipped.
function search(indexes, query, { limit = 2, skip = () => false, loose = false, asking = false } = {}) {
  const q = terms(query);
  const n = indexes.reduce((sum, ix) => sum + ix.size, 0);
  if (!q.size || !n) return [];
  const found = new Map(); // "index:doc" → { score, hits, named }
  for (const [w, weight] of q) {
    const lists = indexes.map((ix) => ix.postings.get(w) ?? []);
    const df = lists.reduce((sum, l) => sum + l.length, 0);
    if (!df || (n >= 200 && df > n / 4)) continue;
    const idf = Math.log(1 + n / df) * weight;
    lists.forEach((list, k) => {
      for (const id of list) {
        const key = `${k}:${id}`;
        const f = found.get(key) ?? { k, id, score: 0, hits: 0, named: false, rare: false };
        f.score += idf; f.hits += 1; f.named ||= weight > 1; f.rare ||= df <= 3 + n * 0.06;
        found.set(key, f);
      }
    });
  }
  return [...found.values()]
    // One shared name is enough; otherwise two ordinary words, or one rare word of a question.
    .filter((f) => (loose || f.hits >= 2 || f.named || (asking && f.rare)) && !skip(indexes[f.k].refs[f.id]))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((f) => indexes[f.k].refs[f.id]);
}

const clipText = (text, n) => (text.length > n ? `${text.slice(0, n)}…` : text);

// docs: [{ label, text }]. Returns up to `limit` of them, best first.
export function recall(docs, query, { limit = 2, clipTo = 420 } = {}) {
  const ix = createIndex();
  docs.forEach((d) => addDoc(ix, d, d.text));
  return search([ix], query, { limit }).map((d) => ({ label: d.label, text: clipText(d.text, clipTo) }));
}

// The lines that share the rarest words with `query`, best first. One shared word is enough:
// the person is asking about something, so a weak match is better than none.
export function findLines(lines, query, { limit = 12 } = {}) {
  const ix = createIndex();
  lines.forEach((l) => addDoc(ix, l, l.text));
  return search([ix], query, { limit, loose: true });
}

// One index per open chat, kept between turns and extended with messages as
// they leave the recent part. Rebuilt when the indexed messages change under
// it (a rewind, or another chat).
const indexes = new Map();
export function recallFor(chat, { query, asked = "", nameOf, textOf, start = windowStart(chat), limit = 2, clipTo = 420 }) {
  let entry = indexes.get(chat.id);
  const stale = !entry || entry.messages.size > chat.messages.length ||
    (entry.messages.size && chat.messages[entry.messages.size - 1]?.id !== entry.lastId) ||
    entry.chapters.size > (chat.chapters ?? []).length ||
    (entry.chapters.size && chat.chapters[entry.chapters.size - 1]?.id !== entry.lastChapter);
  if (stale) {
    entry = { messages: createIndex(), chapters: createIndex(), lastId: null, lastChapter: null };
    indexes.set(chat.id, entry);
  }
  for (let i = entry.messages.size; i < start; i++) {
    const m = chat.messages[i];
    const ok = m.role === "user" || m.role === "assistant" || m.role === "narrator" || m.role === "chapter";
    addDoc(entry.messages, i, ok ? textOf(m) : "");
    entry.lastId = m.id;
  }
  // Only folded chapters: the others are already in the prompt.
  const live = liveChapters(chat);
  const folded = live.slice(0, Math.min(chat.memory?.folded ?? 0, live.length));
  for (let i = entry.chapters.size; i < folded.length; i++) {
    addDoc(entry.chapters, folded[i], folded[i].text);
    entry.lastChapter = folded[i].id;
  }
  // Pinned messages are always in the prompt already.
  const skip = (ref) => typeof ref === "number" && (ref >= start || chat.messages[ref]?.pinned);
  // asked: what the person just asked about. It comes first, or the words of the longer reply
  // before it would decide what is looked up.
  const own = asked ? search([entry.chapters, entry.messages], asked, { limit: limit + 1, skip, asking: true }) : [];
  const hits = [...new Set([...own, ...search([entry.chapters, entry.messages], query, { limit, skip })])].slice(0, own.length ? limit + 1 : limit);
  return hits.map((ref) => (typeof ref === "number"
    ? { label: `Message ${ref + 1}, ${nameOf(chat.messages[ref])}`, text: clipText(textOf(chat.messages[ref]).replace(/\s+/g, " ").trim(), clipTo) }
    : { label: `Earlier chapter (messages ${ref.from + 1}–${ref.to})`, text: clipText(ref.text, clipTo) }));
}

// ---------- Chapter replies ----------
// The model answers with a CHAPTER section and a FACTS section.
export function parseChapter(text) {
  const s = String(text ?? "");
  const chapter = /CHAPTER:\s*([\s\S]*?)(?:\n\s*FACTS:|$)/i.exec(s)?.[1]?.trim() ?? "";
  const facts = /FACTS:\s*([\s\S]*)$/i.exec(s)?.[1]?.trim() ?? "";
  return { chapter: chapter || (/FACTS:/i.test(s) ? "" : s.trim()), facts };
}

// Tokens the provider reused from its cache, when it says so.
export const cachedTokens = (usage) =>
  usage?.prompt_tokens_details?.cached_tokens ?? usage?.prompt_cache_hit_tokens ?? usage?.cache_read_input_tokens ?? 0;
// Output tokens the model spent reasoning before it answered (billed as output).
export const reasoningTokens = (usage) => usage?.completion_tokens_details?.reasoning_tokens ?? 0;

// Memory for a chat cut back to its first `upTo` messages (rewind, branch).
// Chapters past the cut go; facts go back to how they stood after the last
// chapter that stays; a story that folded in removed chapters is cleared so
// the next update rebuilds it from the chapters that remain.
// Also time-travels Anti-Drift v2 session_memory: clamps last_synced_message_index,
// drops memories created after `upTo`, and restores memories superseded after `upTo`.
export function trimMemory(chat, upTo) {
  const all = chat.chapters ?? [];
  const live = all.filter((c) => c.to <= upTo);
  const mem = chat.memory ? { ...chat.memory } : null;
  const legacyChanged = live.length !== all.length || (mem?.upTo ?? 0) > upTo;
  const sm = chat.session_memory ? structuredClone(chat.session_memory) : null;
  let sessionMemoryStale = !!(sm && (sm.last_synced_message_index ?? 0) > upTo);
  if (sessionMemoryStale) sm.last_synced_message_index = Math.max(0, upTo);
  if (sm && Array.isArray(sm.memory_bank) && sm.memory_bank.length) {
    const beforeLen = sm.memory_bank.length;
    let restored = false;
    sm.memory_bank = sm.memory_bank
      .filter((item) => (Number(item?.created_at_msg) || 0) <= upTo)
      .map((item) => {
        if (item.superseded_at_msg != null && Number(item.superseded_at_msg) > upTo) {
          restored = true;
          return { ...item, superseded_at_msg: null, superseded_by: null };
        }
        return item;
      });
    if (sm.memory_bank.length !== beforeLen || restored) sessionMemoryStale = true;
  }
  // Changes whose message is cut away never happened: the feeling goes back too.
  if (sm?.changes?.length) {
    const left = new Set(chat.messages.slice(0, upTo).map((m) => m.id));
    const undone = sm.changes.filter((c) => c.at_msg > upTo && !left.has(c.messageId));
    if (undone.length) {
      sm.changes = sm.changes.filter((c) => !undone.includes(c));
      const first = undone.find((c) => !c.rejected);
      if (first && sm.character_mind) sm.character_mind.stance_toward_user = first.from;
      sessionMemoryStale = true;
    }
  }
  const changed = legacyChanged || sessionMemoryStale;
  if (!mem || !legacyChanged) return { chapters: live, memory: mem, session_memory: sm, changed, sessionMemoryStale };
  const folded = Math.min(mem.folded ?? 0, all.length);
  if (folded > live.length) { mem.text = ""; mem.folded = 0; }
  if ((mem.upTo ?? 0) > upTo) { mem.text = ""; mem.upTo = 0; mem.folded = 0; }
  mem.facts = live.at(-1)?.factsAfter ?? (live.length ? mem.facts ?? "" : "");
  return { chapters: live, memory: mem, session_memory: sm, changed, sessionMemoryStale };
}

// ==========================================================================
// Long-Chat Anti-Drift Memory Engine v2 (Dual-Stream Bi-Temporal Memory)
// Decouples:
//   1. Objective World State Ledger (<world_state>, Depth 2, < 320 tokens)
//   2. Egocentric Character Mind (<character_mind>, Depth 2, < 160 tokens)
//   3. Bi-Temporal Atomic Memory Bank (<recalled_memories>, Depth 2, < 160 tokens)
//   4. Character Voice Anchor (<voice_anchor>, Depth 3)
//   5. Sliding raw history + Transient Scene Director (<director_note>, Depth 0)
// ==========================================================================

export const DEFAULT_SLIDING_WINDOW = 24;
export const MIN_SLIDING_WINDOW = 6;
export const MAX_SLIDING_WINDOW = 60;
// The window moves forward this many messages at a time, so the start of the
// chat part of the prompt stays the same for several turns and providers that
// cache repeated prompts (DeepSeek, OpenRouter, Claude) can reuse it.
export const WINDOW_STEP = 10;
export const DEFAULT_LEDGER_SYNC_EVERY = 6;
export const MAX_WORLD_STATE_TOKENS = 320;
const MAX_WORLD_STATE_CHARS = (MAX_WORLD_STATE_TOKENS - 1) * 4; // strict < 320 tokens
export const MAX_CHARACTER_MIND_TOKENS = 160;
const MAX_CHARACTER_MIND_CHARS = (MAX_CHARACTER_MIND_TOKENS - 1) * 4;
// Pinned memories have a space of their own, so they never push out the ones that fit the moment.
export const MAX_RECALLED_BANK_TOKENS = 560;
export const MAX_PINNED_TOKENS = 320;
export const MAX_MEMORY_BANK_ITEMS = 400;
export const RECALL_LIMIT = 18;
export const PINNED_LIMIT = 14;
export const MEMORY_KINDS = ["fact", "event", "promise", "insight"];

export const clampWindowSize = (n) => {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return DEFAULT_SLIDING_WINDOW;
  return Math.max(MIN_SLIDING_WINDOW, Math.min(MAX_SLIDING_WINDOW, v));
};

export function defaultWorldState() {
  return {
    era_and_place: "",
    physical_state: "",
    knowledge_and_secrets: "",
    active_friction: "",
    open_threads: "",
    banned_tics: [],
  };
}

export function defaultCharacterMind() {
  return {
    stance_toward_user: "",
    private_agenda: "",
    emotional_anchors: "",
  };
}

export function defaultSessionMemory(settings = null) {
  return {
    anti_drift_enabled: settings?.memory?.antiDrift !== false,
    director_enabled: !!settings?.memory?.director,
    explicit_enabled: false,
    sliding_window_size: clampWindowSize(settings?.memory?.windowSize ?? DEFAULT_SLIDING_WINDOW),
    last_synced_message_index: 0,
    arc_history: "",
    world_state: defaultWorldState(),
    character_mind: defaultCharacterMind(),
    memory_bank: [],
    changes: [],
  };
}

// Everything the story put into smart memory, gone; the chat's own settings stay. What the
// person marked themselves can stay too. Changes they undid always stay on record, so an
// update never reports them again.
export function clearSessionMemory(raw, { keepPinned = true, settings = null } = {}) {
  const sm = normalizeSessionMemory(raw, settings);
  return {
    ...defaultSessionMemory(settings),
    anti_drift_enabled: sm.anti_drift_enabled,
    director_enabled: sm.director_enabled,
    explicit_enabled: sm.explicit_enabled,
    sliding_window_size: sm.sliding_window_size,
    memory_bank: keepPinned ? sm.memory_bank.filter((x) => x.pinned && x.superseded_at_msg == null) : [],
    changes: sm.changes.filter((c) => c.rejected || (keepPinned && c.kept)),
  };
}

// Memories a Clear replaced stay with the chat, newest first, until the person deletes them.
export const MAX_KEPT_MEMORIES = 5;
export const memoryIsEmpty = (x) => !hasWorldState(x?.session_memory) && !hasCharacterMind(x?.session_memory)
  && !activeMemories(x?.session_memory ?? {}).length && !x?.memory?.text?.trim() && !x?.memory?.facts?.trim() && !(x?.chapters ?? []).length;
export function keepMemory(list, was, { id, at, upTo }) {
  const rest = Array.isArray(list) ? list : [];
  if (memoryIsEmpty(was)) return rest;
  const { session_memory = null, memory = null, chapters = [], story = null } = was;
  return [structuredClone({ id, at, upTo, session_memory, memory, chapters, story }), ...rest].slice(0, MAX_KEPT_MEMORIES);
}
// The same cut for the kept ones when a chat goes back to its first `upTo` messages.
export const trimKept = (chat, upTo) => (chat.memoryKept ?? []).map((k) => {
  const t = trimMemory({ messages: chat.messages, session_memory: k.session_memory, memory: k.memory, chapters: k.chapters }, upTo);
  return { ...k, upTo: Math.min(k.upTo, upTo), session_memory: t.session_memory, memory: t.memory, chapters: t.chapters, story: trimStory(k.story, upTo) };
}).filter((k) => !memoryIsEmpty(k));

// ---------- The whole-story summary ----------
// chat.story.parts: [{ from, to, title, points: [{ at, text }], at }], in order, each covering
// messages from+1 to to. Its titles go into every reply as a timeline; the points serve the
// checks, the recap and Wrong memory, where a miss matters more than the length.
export const storyParts = (chat) => (chat?.story?.parts ?? []).filter((p) => p.to <= (chat.messages?.length ?? 0));
export const storyUpTo = (chat) => storyParts(chat).at(-1)?.to ?? 0;
export const trimStory = (story, upTo) => (story ? { ...story, parts: (story.parts ?? []).filter((p) => p.to <= upTo) } : story);

// Without message i: the numbers after it move down by one, as the messages did.
export const storyWithout = (story, i) => (story ? {
  ...story,
  parts: (story.parts ?? []).map((p) => ({
    ...p, from: p.from > i ? p.from - 1 : p.from, to: p.to > i ? p.to - 1 : p.to,
    points: p.points.filter((x) => x.at !== i + 1).map((x) => (x.at > i + 1 ? { ...x, at: x.at - 1 } : x)),
  })).filter((p) => p.to > p.from),
} : story);

// Where the next part starts. A last part that was cut short by the end of the chat (open) is
// written again with what came after it, so a retried last reply is read as it is now.
export const STORY_PART = 30;
export function storyNext(chat) {
  const parts = storyParts(chat), last = parts.at(-1);
  return last?.open && !last.edited ? last.from : storyUpTo(chat);
}
// As text to read and change: what the part comes down to, then one numbered point per line.
export const storyPartText = (p) => [p.title, ...p.points.map((x) => `#${x.at} ${x.text}`)].join("\n");
export function parseStoryPart(text, p) {
  const [title = "", ...rest] = String(text).split("\n").map((l) => l.trim()).filter(Boolean);
  let at = p.from + 1;
  const points = rest.map((l) => {
    const m = /^[-*•\s]*#(\d+)[:.)\s-]*(.+)$/.exec(l);
    if (m) at = Math.min(p.to, Math.max(p.from + 1, Number(m[1])));
    return { at, text: (m ? m[2] : l).trim().slice(0, 300) };
  });
  return { ...p, title: title.slice(0, 160), points, edited: true };
}

// The outline with the points, for the front of every prompt. Points of parts that are still being
// sent as messages are left out, and when there is no room for all, each part gives its first ones.
// It depends only on the story and not on the question, so a provider can keep it cached.
export function storyOutline(chat, { maxChars = 4000, sentFrom = Infinity } = {}) {
  const line = storyTimeline(chat, { maxChars });
  const parts = storyParts(chat).filter((p) => p.from < sentFrom && line.includes(`- Messages ${p.from + 1} to ${p.to}:`));
  const shown = new Map(parts.map((p) => [p, 0]));
  let size = line.length, more = true;
  while (more) {
    more = false;
    for (const p of parts) {
      const next = p.points[shown.get(p)];
      if (!next || next.at > sentFrom || size + next.text.length + 4 > maxChars) continue;
      size += next.text.length + 4;
      shown.set(p, shown.get(p) + 1);
      more = true;
    }
  }
  return line.split("\n").map((l) => {
    const p = parts.find((x) => l.startsWith(`- Messages ${x.from + 1} to ${x.to}:`));
    return p ? [l, ...p.points.slice(0, shown.get(p)).map((x) => `  - ${x.text}`)].join("\n") : l;
  }).join("\n");
}

// One line per part. Too long for its budget: lines are shortened, then the middle of the
// story gives way, since how it began and where it stands are what a reply needs.
export function storyTimeline(chat, { maxChars = 3600 } = {}) {
  const parts = storyParts(chat);
  const write = (list, n) => list.map((p) => (p ? `- Messages ${p.from + 1} to ${p.to}: ${clipClean(p.title, n)}` : "- …")).join("\n");
  for (const n of [160, 110, 80, 60]) if (write(parts, n).length <= maxChars) return write(parts, n);
  for (let keep = parts.length - 1; keep > 4; keep--) {
    const head = Math.max(2, Math.floor(keep / 4));
    const out = write([...parts.slice(0, head), null, ...parts.slice(parts.length - (keep - head))], 60);
    if (out.length <= maxChars) return out;
  }
  return write(parts.slice(-4), 60);
}

// For the checks: every title, with the points of the parts that matter to `query` and of the latest ones.
export function storyDetail(chat, { query = "", maxChars = 8800 } = {}) {
  const parts = storyParts(chat);
  if (!parts.length) return "";
  const open = new Set();
  let size = parts.reduce((n, p) => n + clipClean(p.title, 120).length + 30, 0);
  const points = (p) => p.points.map((x) => `  #${x.at} ${x.text}`).join("\n");
  const take = (p) => {
    const n = points(p).length + 1;
    if (open.has(p) || size + n > maxChars) return;
    open.add(p); size += n;
  };
  parts.slice(-2).forEach(take);
  const docs = parts.map((p) => ({ p, text: `${p.title}\n${p.points.map((x) => x.text).join("\n")}` }));
  findLines(docs, query, { limit: 6 }).forEach((d) => take(d.p));
  [...parts].reverse().forEach(take);
  return clipLong(parts.map((p) => `Messages ${p.from + 1} to ${p.to}: ${clipClean(p.title, 120)}${open.has(p) ? `\n${points(p)}` : ""}`).join("\n"), maxChars);
}
// Keeps the end, which is the newest.
const clipLong = (t, max) => (t.length > max ? `…${t.slice(-max)}` : t);

// The whole story in parts small enough for one request each, oldest first.
// `lines` is [{ at, text }], where `at` is the message's number.
export function rebuildParts(lines, { maxMessages = 40, maxChars = 11000 } = {}) {
  const parts = [];
  let size = 0;
  for (const line of lines) {
    const part = parts.at(-1);
    if (!part || part.length >= maxMessages || size + line.text.length > maxChars) { parts.push([line]); size = line.text.length; }
    else { part.push(line); size += line.text.length + 2; }
  }
  return parts;
}

export function parseBannedTics(raw) {
  const items = Array.isArray(raw)
    ? raw
    : String(raw ?? "")
      .replace(/<\/?tic>/gi, "\n")
      .split(/[\n;,]+/);
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const clean = String(item ?? "")
      .replace(/^[-*•\d.)\s]+/, "")
      .replace(/^["'“”]+|["'“”]+$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 48);
    if (!clean || clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 10) break;
  }
  return out;
}

function extractEntitiesFromText(text) {
  const out = new Set();
  const s = String(text ?? "");
  for (const m of s.matchAll(/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?|\d{4})\b/g)) {
    const w = m[1].toLowerCase().trim();
    if (!STOP.has(w) && w.length >= 3) out.add(w);
  }
  return [...out].slice(0, 8);
}

export function normalizeMemoryItem(raw, fallbackIndex = 0) {
  if (!raw || typeof raw !== "object") return null;
  const text = sanitizeDashes(String(raw.text ?? "")).replace(/\s+/g, " ").trim().slice(0, 220);
  if (!text || text.length < 6) return null;
  const kindRaw = String(raw.kind ?? "fact").toLowerCase().trim();
  const kind = MEMORY_KINDS.includes(kindRaw) ? kindRaw : "fact";
  const rawEntities = Array.isArray(raw.entities)
    ? raw.entities
    : String(raw.entities ?? "").split(/[,;|]+/);
  const entities = [...new Set([
    ...rawEntities.map((e) => String(e ?? "").toLowerCase().trim()).filter((e) => e.length >= 2),
    ...extractEntitiesFromText(text),
  ])].slice(0, 10);
  const imp = Math.max(1, Math.min(5, Math.round(Number(raw.importance) || 3)));
  const created = Math.max(0, Math.floor(Number(raw.created_at_msg ?? fallbackIndex) || 0));
  const sup = raw.superseded_at_msg == null || raw.superseded_at_msg === ""
    ? null
    : Math.max(0, Math.floor(Number(raw.superseded_at_msg) || 0));
  const id = String(raw.id ?? "").trim() || `m${created}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    kind,
    text,
    entities,
    era: sanitizeDashes(String(raw.era ?? "")).replace(/\s+/g, " ").trim().slice(0, 80),
    importance: imp,
    created_at_msg: created,
    superseded_at_msg: sup,
    superseded_by: raw.superseded_by ? String(raw.superseded_by).trim() : null,
    pinned: !!raw.pinned,
  };
}

export function normalizeSessionMemory(raw, settings = null) {
  const base = defaultSessionMemory(settings);
  if (!raw || typeof raw !== "object") return base;
  const ws = raw.world_state && typeof raw.world_state === "object" ? raw.world_state : {};
  const cm = raw.character_mind && typeof raw.character_mind === "object" ? raw.character_mind : {};
  const str = (v, max = 320) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const seenIds = new Set();
  const seenTexts = new Set();
  const bank = [];
  for (const item of Array.isArray(raw.memory_bank) ? raw.memory_bank : []) {
    const n = normalizeMemoryItem(item);
    if (!n) continue;
    const tKey = `${n.kind}:${n.text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
    if (seenIds.has(n.id) || (n.superseded_at_msg == null && seenTexts.has(tKey))) continue;
    seenIds.add(n.id);
    if (n.superseded_at_msg == null) seenTexts.add(tKey);
    bank.push(n);
    if (bank.length >= MAX_MEMORY_BANK_ITEMS) break;
  }
  return {
    anti_drift_enabled: typeof raw.anti_drift_enabled === "boolean" ? raw.anti_drift_enabled : base.anti_drift_enabled,
    director_enabled: typeof raw.director_enabled === "boolean" ? raw.director_enabled : base.director_enabled,
    explicit_enabled: typeof raw.explicit_enabled === "boolean" ? raw.explicit_enabled : base.explicit_enabled,
    sliding_window_size: clampWindowSize(raw.sliding_window_size ?? base.sliding_window_size),
    last_synced_message_index: Math.max(0, Math.floor(Number(raw.last_synced_message_index) || 0)),
    arc_history: str(raw.arc_history, 360),
    world_state: {
      era_and_place: str(ws.era_and_place, 220),
      physical_state: str(ws.physical_state, 260),
      knowledge_and_secrets: str(ws.knowledge_and_secrets, 280),
      active_friction: str(ws.active_friction, 260),
      open_threads: str(ws.open_threads, 220),
      banned_tics: parseBannedTics(ws.banned_tics),
    },
    character_mind: {
      stance_toward_user: str(cm.stance_toward_user, 220),
      private_agenda: str(cm.private_agenda, 220),
      emotional_anchors: str(cm.emotional_anchors, 260),
    },
    memory_bank: bank,
    changes: (Array.isArray(raw.changes) ? raw.changes : []).map(normalizeChange).filter(Boolean).slice(-MAX_CHANGES),
    ...(raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
  };
}

// ---------- Character changes ----------
// One lasting change in the character, tied to the message that caused it:
// { id, text, from, to, messageId, version, at_msg, at, kept, rejected }.
// from and to are how they felt about the user before and after. version is the
// reply version that caused it: another version did not. No cause, no change.
const MAX_CHANGES = 40;
const oneLine = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function normalizeChange(raw) {
  const text = oneLine(sanitizeDashes(String(raw?.text ?? "")), 240);
  if (!text || !raw.messageId) return null;
  return {
    id: String(raw.id || `c${raw.messageId}_${Number(raw.version) || 0}`), text,
    from: oneLine(raw.from, 220), to: oneLine(raw.to, 220),
    messageId: String(raw.messageId), version: Number(raw.version) || 0,
    at_msg: Math.max(0, Math.floor(Number(raw.at_msg) || 0)), at: Number(raw.at) || 0,
    kept: !!raw.kept && !raw.rejected, rejected: !!raw.rejected,
  };
}

/** Changes that still hold: not undone, and their message is there in the version that caused them. */
export function standingChanges(sm, messages = []) {
  const list = (sm?.changes ?? []).filter((c) => !c.rejected);
  if (!list.length) return [];
  const versions = new Map(messages.map((m) => [m.id, m.swipeIndex ?? 0]));
  return list.filter((c) => versions.get(c.messageId) === c.version);
}

/** Reads the one <change message="12"> a memory update may report. causeOf(12) gives that message, or null. */
export function parseChange(src, prev, next, causeOf) {
  const m = /<change\b([^>]*)>([\s\S]*?)<\/change>/i.exec(src);
  const from = prev.character_mind.stance_toward_user;
  if (!m || !causeOf || !from) return null; // with no "before" there is nothing to change from
  const cause = causeOf(Number(/\d+/.exec(m[1])?.[0]));
  if (!cause || prev.changes.some((c) => c.messageId === cause.messageId && c.version === cause.version)) return null;
  return normalizeChange({ ...cause, text: m[2], from, to: next.character_mind.stance_toward_user, at: Date.now() });
}

/** Keep, undo or restore a change. Undoing puts the feeling back too, unless it has moved on since. */
export function applyChangeDecision(sm, id, { kept = false, rejected = false }) {
  const c = sm.changes.find((x) => x.id === id);
  if (!c) return sm;
  const mind = { ...sm.character_mind };
  if (rejected && !c.rejected && mind.stance_toward_user === c.to) mind.stance_toward_user = c.from;
  if (!rejected && c.rejected && mind.stance_toward_user === c.from) mind.stance_toward_user = c.to;
  return { ...sm, character_mind: mind, changes: sm.changes.map((x) => (x === c ? { ...c, kept: kept && !rejected, rejected } : x)) };
}

/** What a reply is told: kept changes and the newest others hold; undone ones never happened. */
export function formatChangesXML(sm, messages = [], names = {}, { applyMacrosFn } = {}) {
  const apply = (s) => xmlSafe(applyMacrosFn ? applyMacrosFn(s, names) : s);
  const standing = standingChanges(sm, messages);
  const recent = new Set([...standing.filter((c) => c.kept).slice(-5), ...standing.filter((c) => !c.kept).slice(-3)]);
  const held = standing.filter((c) => recent.has(c));
  const undone = (sm?.changes ?? []).filter((c) => c.rejected).slice(-3);
  if (!held.length && !undone.length) return "";
  const char = sanitizeDashes(String(names.char || "character")).replace(/["<>]/g, "");
  return [
    `<character_changes character="${char}">`,
    ...(held.length ? [`<rule>The story has changed ${char} in these ways. They hold; do not reset them.</rule>`, ...held.map((c) => `<line>${apply(c.text)}</line>`)] : []),
    ...(undone.length ? [`<rule>These are not true of ${char}. Do not write ${char} this way:</rule>`, ...undone.map((c) => `<line>${apply(c.text)}</line>`)] : []),
    `</character_changes>`,
  ].join("\n");
}

export function activeMemories(sm) {
  return (sm?.memory_bank ?? []).filter((m) => m && m.superseded_at_msg == null);
}

export function hasWorldState(sm) {
  if (!sm) return false;
  const ws = sm.world_state ?? {};
  return !!(
    sm.arc_history?.trim() ||
    ws.era_and_place?.trim() ||
    ws.physical_state?.trim() ||
    ws.knowledge_and_secrets?.trim() ||
    ws.active_friction?.trim() ||
    ws.open_threads?.trim() ||
    (Array.isArray(ws.banned_tics) && ws.banned_tics.length)
  );
}

export function hasCharacterMind(sm) {
  if (!sm) return false;
  const cm = sm.character_mind ?? {};
  return !!(cm.stance_toward_user?.trim() || cm.private_agenda?.trim() || cm.emotional_anchors?.trim());
}

// Counts non-greeting assistant replies starting at `fromIndex`.
export function countAssistantRepliesSince(chat, fromIndex = 0) {
  const msgs = chat?.messages ?? [];
  const start = Math.max(0, Math.min(msgs.length, Math.floor(Number(fromIndex) || 0)));
  let count = 0;
  for (let i = start; i < msgs.length; i++) {
    const m = msgs[i];
    if (m?.role !== "assistant") continue;
    const si = m.swipeIndex ?? 0;
    if (m.meta?.[si]?.greeting) continue;
    const text = (m.swipes ? m.swipes[si] : m.content) ?? "";
    if (String(text).trim()) count++;
  }
  return count;
}

export function shouldSyncStateLedger(chat, { syncEvery = DEFAULT_LEDGER_SYNC_EVERY } = {}) {
  const sm = chat?.session_memory;
  if (!sm?.anti_drift_enabled) return false;
  const every = Math.max(2, Math.min(20, Math.floor(Number(syncEvery) || DEFAULT_LEDGER_SYNC_EVERY)));
  return countAssistantRepliesSince(chat, sm.last_synced_message_index ?? 0) >= every;
}

// ---------- Voice Anchor (Depth 3) ----------

export function normalizeVoiceAnchor(lines) {
  if (!Array.isArray(lines)) return [];
  return lines
    .map((l) => String(l ?? "").replace(/\s+/g, " ").trim().slice(0, 260))
    .filter(Boolean)
    .slice(0, 3);
}

// Extracts up to 3 high-signal lines of character voice from manual pins
// (`bot.character_voice_anchor`), falling back to `bot.examples` (`mes_example`)
// and finally `bot.greeting` / `bot.altGreetings` so every character has a
// crisp Depth 3 voice anchor out of the box.
export function extractVoiceAnchor(bot, { includeFallback = true } = {}) {
  const pinned = normalizeVoiceAnchor(bot?.character_voice_anchor);
  if (pinned.length) return { lines: pinned, source: "pinned" };

  const charName = String(bot?.name ?? "").trim();
  const candidates = [];

  const pushCandidates = (raw, sourceTag) => {
    const cleaned = String(raw ?? "").replace(/\r\n?/g, "\n").trim();
    if (!cleaned) return;
    // Split into lines / distinct beats while keeping *action* and "dialogue" intact.
    const pieces = cleaned.split(/\n+/).flatMap((line) => {
      const t = line.trim();
      if (!t || t.length < 18) return [];
      if (t.length <= 230) return [t];
      // Split long paragraphs into 1–2 sentence beats.
      const sents = t.match(/[^.!?…]+[.!?…]["”'’*)]*/g) ?? [t];
      const out = [];
      for (let i = 0; i < sents.length; i++) {
        const s = sents[i].trim();
        if (s.length >= 22) out.push(s.slice(0, 230));
      }
      return out;
    });
    for (const p of pieces) {
      const hasQuote = /["“”']/.test(p);
      const hasAction = /\*[^*]{4,}\*/.test(p);
      let score = 0;
      if (p.length >= 36 && p.length <= 190) score += 3;
      else if (p.length >= 22 && p.length <= 230) score += 1;
      if (hasQuote) score += 2;
      if (hasAction) score += 1.5;
      if (/[—–…!?]/.test(p)) score += 1;
      // Penalize generic greetings or meta labels.
      if (/^(hello|hi|hey|greetings)[,!. ]*$/i.test(p.replace(/["'“”]/g, "").trim())) score -= 4;
      if (/^<START>$/i.test(p)) score -= 10;
      candidates.push({ text: p, score, hasQuote, hasAction, source: sourceTag });
    }
  };

  // 1. Parse `mes_example` (`bot.examples`) for {{char}} lines.
  const examples = String(bot?.examples ?? "").replace(/\r\n?/g, "\n");
  if (examples.trim()) {
    const escapedName = charName ? charName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "";
    const charRe = new RegExp(`^(?:\\{\\{char\\}\\}|char${escapedName ? `|${escapedName}` : ""})\\s*:\\s*(.*)$`, "i");
    const userRe = /^(?:\{\{user\}\}|user)\s*:/i;
    let inChar = false;
    let buf = [];
    const flush = () => {
      if (buf.length) { pushCandidates(buf.join("\n"), "examples"); buf = []; }
    };
    for (const rawLine of examples.split("\n")) {
      const line = rawLine.trim();
      if (!line || /^<START>$/i.test(line)) { flush(); inChar = false; continue; }
      const cm = charRe.exec(line);
      if (cm) { flush(); inChar = true; if (cm[1].trim()) buf.push(cm[1].trim()); continue; }
      if (userRe.test(line)) { flush(); inChar = false; continue; }
      if (inChar) buf.push(line);
    }
    flush();
  }

  // 2. Fallback to greeting / altGreetings if examples gave fewer than 3 lines.
  if (candidates.length < 3 && includeFallback) {
    const greetings = [bot?.greeting, ...(bot?.altGreetings ?? [])].filter((g) => String(g ?? "").trim());
    for (const g of greetings) pushCandidates(g, "greeting");
  }

  if (!candidates.length) return { lines: [], source: "none" };

  // Deduplicate and pick 3 diverse high-signal beats:
  // prefer at least one dialogue beat and one physical/action beat if available.
  const unique = [];
  const seen = new Set();
  for (const c of candidates.sort((a, b) => b.score - a.score)) {
    const key = c.text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 60);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
  }
  const picked = [];
  const take = (pred) => {
    const idx = unique.findIndex((c) => !picked.includes(c) && pred(c));
    if (idx >= 0) picked.push(unique[idx]);
  };
  take((c) => c.hasQuote && !c.hasAction);
  take((c) => c.hasAction);
  take((c) => c.hasQuote);
  for (const c of unique) {
    if (picked.length >= 3) break;
    if (!picked.includes(c)) picked.push(c);
  }
  const lines = normalizeVoiceAnchor(picked.map((c) => c.text));
  const source = picked.some((c) => c.source === "examples") ? "examples" : "greeting";
  return { lines, source };
}

// Global prose hygiene rule: forbids em-dashes and en-dashes without priming the model with the glyphs.
export const DASH_HYGIENE_RULE =
  "Punctuation rule: Never use em-dashes or en-dashes. Use commas, periods, colons, semicolons, or parentheses instead.";

// Post-processing sanitizer that removes every Unicode em-dash (\u2014) and en-dash (\u2013)
// cleanly while preserving line breaks, quotes, markdown emphasis, and numeric ranges.
export function sanitizeDashes(text) {
  const s = String(text ?? "");
  if (!/[\u2013\u2014]/.test(s)) return s;
  return s
    // 1. Numeric/date ranges: "2015–2016" or "1–4" -> "2015-2016", "1-4"
    .replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, "$1-$2")
    // 2. Cutoff/interrupted dialogue before closing quote, asterisk, or line end -> "..."
    .replace(/[\u2013\u2014]+(?=["”'’*)]|\s*$)/gm, "...")
    // 3. Leading dash at start of line or right after opening quote -> remove cleanly
    .replace(/(^|\n)([ \t"“*]*?)[\u2013\u2014]+\s*/g, "$1$2")
    // 4. Dash immediately after terminal punctuation -> single space
    .replace(/([.!?…])\s*[\u2013\u2014]+\s*/g, "$1 ")
    // 5. Dash immediately after comma/colon/semicolon -> single space
    .replace(/([,:;])\s*[\u2013\u2014]+\s*/g, "$1 ")
    // 6. Spaced or inline dash between clauses/words -> ", "
    .replace(/[ \t]*[\u2013\u2014]+[ \t]*/g, ", ")
    // 7. Tidy accidental double punctuation or horizontal spaces without touching newlines
    .replace(/,[ \t]*,/g, ",")
    .replace(/\.[ \t]*,/g, ".")
    .replace(/[ \t]{2,}/g, " ");
}

export function countDashes(text) {
  return (String(text ?? "").match(/[\u2013\u2014]/g) || []).length;
}

export const CARD_DASH_FIELDS = ["description", "greeting", "scenario", "examples", "personality", "postHistory"];

export function cleanCardDashes(bot) {
  let replaced = 0;
  let fieldsTouched = 0;
  const out = { ...bot };
  for (const k of CARD_DASH_FIELDS) {
    const raw = String(out[k] ?? "");
    const n = countDashes(raw);
    if (n > 0) {
      out[k] = sanitizeDashes(raw);
      replaced += n;
      fieldsTouched++;
    }
  }
  if (Array.isArray(out.altGreetings)) {
    let altHit = false;
    out.altGreetings = out.altGreetings.map((g) => {
      const n = countDashes(g);
      if (n > 0) { replaced += n; altHit = true; return sanitizeDashes(g); }
      return g;
    });
    if (altHit) fieldsTouched++;
  }
  if (Array.isArray(out.character_voice_anchor)) {
    let vaHit = false;
    out.character_voice_anchor = out.character_voice_anchor.map((l) => {
      const n = countDashes(l);
      if (n > 0) { replaced += n; vaHit = true; return sanitizeDashes(l); }
      return l;
    });
    if (vaHit) fieldsTouched++;
  }
  return { bot: out, replaced, fieldsTouched };
}

// Explicit override rule injected inside <world_state> whenever era_and_place is populated,
// ensuring the active timeline supersedes any default character card scenario/NPCs.
export const WORLD_STATE_OVERRIDE_RULE =
  "The <era_and_place> and <knowledge_and_secrets> in <world_state> supersede the character card's default scenario and setting. Never introduce NPCs, locations, or plot threads from the card's original scenario if the chat has moved to a different timeline or location.";

// Strict grounding rule for Continue / empty-input generation and Move the plot.
export const CONTINUE_GROUNDING_RULE =
  "Advance the beat using ONLY characters and props already present in <world_state> and the last 4 messages. Never invent door knocks, phone calls, or arrivals from off-screen character card NPCs.";

// Detects major time skips, year changes, or location jumps in user/narrator messages
// so the State Ledger syncs on Turn 1 of a new era instead of waiting 6 replies.
export function detectTimeSkip(text, currentEra = "") {
  const s = String(text ?? "").trim();
  if (!s) return false;
  if (/\b(?:time\s*[- ]?\s*skip|time\s*jump|flash\s*forward|flashback|fast\s*forward|skip\s+(?:ahead|forward)|scene\s+change|cut\s+to)\b/i.test(s)) {
    return true;
  }
  if (/\b(?:(?:a\s+few|several|many|some|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+)?(?:hours?|days?|weeks?|months?|years?|decades?|centuries)\s+(?:later|earlier|ago|before|after)\b/i.test(s)) {
    return true;
  }
  if (/\b(?:the\s+)?next\s+(?:morning|day|evening|night|week|month|year|summer|winter|autumn|spring)\b/i.test(s)) {
    return true;
  }
  // Explicit 4-digit year (1800-2099) that differs from any year already tracked in era_and_place.
  const eraYears = new Set(String(currentEra ?? "").match(/\b(1[89]\d{2}|20\d{2})\b/g) ?? []);
  const msgYears = s.match(/\b(1[89]\d{2}|20\d{2})\b/g) ?? [];
  if (msgYears.some((y) => !eraYears.has(y))) return true;
  // Explicit location transition to a named place/year (e.g. "Back in Los Angeles", "moved to Tokyo").
  if (/\b(?:[Bb]ack\s+in|[Mm]eanwhile\s+in|[Rr]elocat(?:ed|es|ing)\s+to|[Mm]oved\s+to|[Aa]rrives?\s+in|[Nn]ow\s+in)\s+[A-Z0-9]/.test(s)) {
    return true;
  }
  return false;
}

const xmlSafe = (s) => sanitizeDashes(String(s ?? ""))
  .replace(/<\/?(?:voice_anchor|world_state|character_mind|recalled_memories|always_true|memory_ops|director_note|character_core|character_changes|change|override_rule|era_and_place|physical_state|knowledge_and_secrets|active_friction|open_threads|banned_tics|arc_history|stance_toward_user|private_agenda|emotional_anchors|goal|hidden|blocking|fresh_detail|line|rule|mem|add|supersede)\b[^>]*>/gi, "")
  .trim();

// ---------- Character Core (Depth 3, with the Voice Anchor) ----------
// Who the character is, in a few lines: the voice anchor says how they sound,
// the core says what they want, value and would never do. Written on the
// character page; the card's short Personality field stands in when empty.
export const MAX_CHARACTER_CORE_CHARS = 700;

export function characterCoreText(bot) {
  const own = String(bot?.character_core ?? "").trim();
  if (own) return own.slice(0, MAX_CHARACTER_CORE_CHARS);
  const personality = String(bot?.personality ?? "").replace(/\s+/g, " ").trim();
  if (!personality) return "";
  return personality.length > 420 ? `${personality.slice(0, 419).replace(/\s+\S*$/, "")}…` : personality;
}

export function formatCharacterCoreXML(text, names = {}, { applyMacrosFn } = {}) {
  const apply = (s) => xmlSafe(applyMacrosFn ? applyMacrosFn(s, names) : s);
  const lines = String(text ?? "").split(/\n+/).map((l) => apply(l)).filter(Boolean);
  if (!lines.length) return "";
  const charAttr = sanitizeDashes(String(names.char || "character")).replace(/["<>]/g, "");
  return [
    `<character_core character="${charAttr}">`,
    `<rule>This is who ${charAttr} is, from the first message to the last. Change only when the story gives a reason. When a scene pushes against a line here, ${charAttr} holds it.</rule>`,
    ...lines.map((l) => `<line>${l}</line>`),
    `</character_core>`,
  ].join("\n");
}

export function formatVoiceAnchorXML(lines, names = {}, { applyMacrosFn } = {}) {
  const clean = normalizeVoiceAnchor(lines);
  if (!clean.length) return "";
  const apply = (s) => xmlSafe(applyMacrosFn ? applyMacrosFn(s, names) : s);
  const charAttr = sanitizeDashes(String(names.char || "character")).replace(/["<>]/g, "");
  return [
    `<voice_anchor character="${charAttr}">`,
    `<rule>Match this exact cadence, sentence rhythm, and restraint. Mirror the voice without copying these lines verbatim.</rule>`,
    ...clean.map((l) => `<line>${apply(l)}</line>`),
    `</voice_anchor>`,
  ].join("\n");
}

// ---------- Living State Ledger XML (< 320 tokens) ----------

const clipClean = (s, max) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, Math.max(1, max - 1)).trimEnd()}…` : t;
};

export function formatWorldStateXML(sessionMemory, names = {}, { applyMacrosFn } = {}) {
  if (!hasWorldState(sessionMemory)) return "";
  const ws = sessionMemory.world_state ?? {};
  const apply = (s) => xmlSafe(applyMacrosFn ? applyMacrosFn(s, names) : s);

  const eraText = apply(ws.era_and_place);
  const fields = [
    { tag: "era_and_place", text: eraText, max: 150 },
    { tag: "physical_state", text: apply(ws.physical_state), max: 170 },
    { tag: "knowledge_and_secrets", text: apply(ws.knowledge_and_secrets), max: 185 },
    { tag: "active_friction", text: apply(ws.active_friction), max: 170 },
    { tag: "open_threads", text: apply(ws.open_threads), max: 150 },
    { tag: "banned_tics", text: parseBannedTics(ws.banned_tics).map(apply).join("; "), max: 165 },
    { tag: "arc_history", text: apply(sessionMemory.arc_history), max: 175 },
  ].filter((f) => f.text);

  if (!fields.length) return "";
  for (const f of fields) f.text = clipClean(f.text, f.max);

  const overrideLine = eraText ? `<override_rule>${WORLD_STATE_OVERRIDE_RULE}</override_rule>` : "";

  const render = () => [
    `<world_state>`,
    ...(overrideLine ? [overrideLine] : []),
    ...fields.map((f) => `<${f.tag}>${f.text}</${f.tag}>`),
    `</world_state>`,
  ].join("\n");

  let xml = render();
  // Strictly enforce < 320 tokens (1276 chars @ 4 chars/token) while keeping <override_rule> intact.
  let guard = 0;
  while (xml.length > MAX_WORLD_STATE_CHARS && guard++ < 18) {
    const excess = xml.length - MAX_WORLD_STATE_CHARS;
    const longest = fields.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    if (longest.text.length <= 36) break;
    const cut = Math.min(longest.text.length - 32, Math.max(20, Math.ceil(excess * 0.65)));
    longest.text = clipClean(longest.text, longest.text.length - cut);
    xml = render();
  }
  return xml;
}

export function estimateWorldStateTokens(sessionMemory, names = {}, opts = {}) {
  const xml = formatWorldStateXML(sessionMemory, names, opts);
  return xml ? Math.ceil(xml.length / 4) : 0;
}

// ---------- Dual-Stream Egocentric Character Mind XML (< 160 tokens) ----------
// Based on DualMem (Dec 2026) & SPASM (Apr 2026): separates {{char}}'s subjective
// relational interpretation and private agenda from objective world facts so
// character psychology evolves deeply without collapsing into generic assistant prose.

export function formatCharacterMindXML(sessionMemory, names = {}, { applyMacrosFn } = {}) {
  if (!hasCharacterMind(sessionMemory)) return "";
  const cm = sessionMemory.character_mind ?? {};
  const apply = (s) => xmlSafe(applyMacrosFn ? applyMacrosFn(s, names) : s);
  const charAttr = sanitizeDashes(String(names.char || "character")).replace(/["<>]/g, "");
  const fields = [
    { tag: "stance_toward_user", text: apply(cm.stance_toward_user), max: 185 },
    { tag: "private_agenda", text: apply(cm.private_agenda), max: 175 },
    { tag: "emotional_anchors", text: apply(cm.emotional_anchors), max: 200 },
  ].filter((f) => f.text);
  if (!fields.length) return "";
  for (const f of fields) f.text = clipClean(f.text, f.max);

  const render = () => [
    `<character_mind character="${charAttr}">`,
    ...fields.map((f) => `<${f.tag}>${f.text}</${f.tag}>`),
    `</character_mind>`,
  ].join("\n");

  let xml = render();
  let guard = 0;
  while (xml.length > MAX_CHARACTER_MIND_CHARS && guard++ < 12) {
    const longest = fields.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    if (longest.text.length <= 36) break;
    longest.text = clipClean(longest.text, longest.text.length - 24);
    xml = render();
  }
  return xml;
}

// ---------- Bi-Temporal Entity-Aware Memory Bank Recall ----------
// Replaces noisy raw-message recall in Anti-Drift mode: scores ONLY active
// (non-superseded) atomic memory nodes by entity overlap, keyword relevance,
// current-era affinity, importance, and pinned status.

// Pinned memories, newest first. They are sent whatever the scene is about.
export const pinnedMemories = (sessionMemory, limit = PINNED_LIMIT) => activeMemories(sessionMemory)
  .filter((x) => x.pinned).sort((a, b) => b.created_at_msg - a.created_at_msg).slice(0, limit);

// pinned: false leaves them out, for a prompt that lists them apart.
export function recallMemoryBank(sessionMemory, query = "", { limit = 5, currentEra = "", pinned = true, fill = false } = {}) {
  const pool = activeMemories(sessionMemory).filter((x) => pinned || !x.pinned);
  if (!pool.length) return [];

  const qText = String(query ?? "");
  const qTerms = terms(qText);
  const qLower = qText.toLowerCase();
  const eraText = String(currentEra || sessionMemory?.world_state?.era_and_place || "").toLowerCase();
  const eraYears = new Set(eraText.match(/\b(1[89]\d{2}|20\d{2})\b/g) ?? []);
  const eraTokens = [...terms(eraText).keys()];

  // A word only a few memories share ("lantern") is enough to recall one; a word most of them
  // share says nothing.
  const inPool = new Map();
  const termsOf = new Map(pool.map((node) => [node, terms(node.text)]));
  for (const own of termsOf.values()) for (const w of own.keys()) inPool.set(w, (inPool.get(w) ?? 0) + 1);
  const telling = (w) => inPool.get(w) <= Math.max(3, pool.length * 0.25);

  const scored = pool.map((node) => {
    let score = 0;
    let entityHits = 0;
    let termHits = 0;
    let told = false;

    // 1. Named entity matching (2.5x boost)
    for (const ent of node.entities ?? []) {
      if (ent.length >= 3 && qLower.includes(ent)) {
        score += 3.2;
        entityHits++;
      }
    }

    // 2. Content keyword overlap
    const nodeTerms = termsOf.get(node);
    for (const [w, weight] of qTerms) {
      if (nodeTerms.has(w)) {
        score += weight * 1.1;
        termHits++;
        if (w.length >= 4 && telling(w)) told = true;
      }
    }

    // 3. Era affinity: suppress obsolete-era location/event facts unless explicitly queried
    const nodeEra = (node.era || "").toLowerCase();
    const nodeYears = nodeEra.match(/\b(1[89]\d{2}|20\d{2})\b/g) ?? [];
    const differentYear = eraYears.size > 0 && nodeYears.length > 0 && !nodeYears.some((y) => eraYears.has(y));
    const sameEra = nodeEra && eraTokens.length > 0 && eraTokens.some((t) => nodeEra.includes(t));

    if (differentYear && node.kind !== "insight" && node.kind !== "promise" && !node.pinned) {
      // Only surface a past-era fact/event if the current messages explicitly mention its entity/terms
      if (entityHits === 0 && termHits < 2) return { node, score: -1, past: true };
      score -= 1.5;
    } else if (sameEra) {
      score += 1.2;
    }

    // 4. Pinned & high-importance promises/insights stay salient even without exact keyword overlap
    if (node.pinned) score += 6;
    if (node.kind === "promise" && node.importance >= 4) score += 2.2;
    if (node.kind === "insight" && node.importance >= 4) score += 1.8;
    score += (node.importance - 2) * 0.45;

    // Require either a pin, high-importance promise/insight, or real query match
    const eligible = node.pinned || entityHits > 0 || termHits >= 2 || told || (score >= 2.2 && (node.kind === "promise" || node.kind === "insight"));
    return { node, score: eligible ? score : -1 };
  });

  const byScore = (a, b) => b.score - a.score || b.node.created_at_msg - a.node.created_at_msg;
  const hits = scored.filter((x) => x.score > 0).sort(byScore);
  // "What did I do for a living?" shares no word with "Ren is a clockmaker". Places left over go to
  // the weightiest of the rest, so a short list is sent whole.
  const rest = fill ? scored.filter((x) => x.score <= 0 && !x.past).sort((a, b) => b.node.importance - a.node.importance || b.node.created_at_msg - a.node.created_at_msg) : [];
  return [...hits, ...rest].slice(0, limit).map((x) => x.node);
}

export function formatRecalledMemoriesXML(nodes = [], names = {}, { applyMacrosFn, pinned = [] } = {}) {
  const always = pinned.length ? memoryRows("always_true", pinned, names, applyMacrosFn, MAX_PINNED_TOKENS) : "";
  return [always, memoryRows("recalled_memories", nodes, names, applyMacrosFn, MAX_RECALLED_BANK_TOKENS)].filter(Boolean).join("\n");
}
function memoryRows(tag, nodes, names, applyMacrosFn, maxTokens) {
  if (!Array.isArray(nodes) || !nodes.length) return "";
  const apply = (s) => xmlSafe(applyMacrosFn ? applyMacrosFn(s, names) : s);
  const rows = nodes.map((n) => ({
    kind: n.kind || "fact",
    era: n.era ? apply(n.era) : "",
    text: clipClean(apply(n.text), 160),
  })).filter((r) => r.text);
  if (!rows.length) return "";

  const render = (items) => [
    `<${tag}>`,
    ...items.map((r) => `<mem kind="${r.kind}"${r.era ? ` era="${r.era.replace(/["<>]/g, "")}"` : ""}>${r.text}</mem>`),
    `</${tag}>`,
  ].join("\n");

  const kept = [...rows];
  let xml = render(kept);
  while (xml.length > (maxTokens - 1) * 4 && kept.length > 1) {
    kept.pop();
    xml = render(kept);
  }
  return xml;
}

// ---------- Local Structural & Rhetorical Anti-Slop Detector ----------
// Zero-latency cadence auditor that catches LLM rhetorical crutches, repeated
// sentence openers, and overused micro-gestures between ledger syncs.

const RHETORICAL_PATTERNS = [
  [/\bin the way that\b/i, '"In the way that..." framing'],
  [/\bthe kind (?:of|that)\b[^.?!]{4,40}\b(?:rewires|lingers|leaves|makes)\b/i, '"The kind that..." aphorism'],
  [/\bit(?:'s| is) not\b[^.?!]{3,40}[.,;]\s*(?:it(?:'s| is)|just)\b/i, '"It\'s not X, it\'s Y" antithesis'],
  [/\beither way,\s*(?:that tells|it tells|you)\b/i, '"Either way, that tells me..." closer'],
  [/\bnot [a-z]+\.\s*(?:just |merely )?[a-z]+\./i, 'choppy "Not X. Just Y." fragments'],
  [/\ba beat passes\b|\bfor a long beat\b|\ba quiet beat\b/i, '"a beat" pacing filler'],
  [/\bsomething (?:dark|sharp|cold|warm|unreadable|close to) (?:flickers|flashes|shifts|crosses)\b/i, '"something X flickers/shifts" cliché'],
  [/\bthe air between (?:them|us)\b/i, '"the air between them" cliché'],
];

const MICRO_GESTURE_PATTERNS = [
  [/\bjaw (?:tightens|clenches|sets|ticks)\b/i, "jaw tightens/clenches"],
  [/\beyes? (?:narrow|darkens?|glints?|flicks?)\b/i, "eyes narrow/darken"],
  [/\bbreath (?:hitches|catches|stutters)\b/i, "breath hitches/catches"],
  [/\bchin (?:tilts|lifts|raises)\b/i, "chin tilts/lifts"],
  [/\btilts? (?:his|her|their) head\b|\bhead tilts?\b/i, "head tilting"],
  [/\bfingers? (?:curl|tighten|drum|tap)\b/i, "fingers curl/drum"],
  [/\b(?:thin|faint|cold|slow|sharp) smirk\b|\bsmirks?\b/i, "smirking"],
  [/\bvoice (?:drops?|lowers?) (?:an octave|to a whisper|low)\b/i, "voice drops low"],
];

export function detectStructuralSlop(assistantTexts = []) {
  const recent = (Array.isArray(assistantTexts) ? assistantTexts : [])
    .map((t) => String(t ?? "").trim())
    .filter(Boolean)
    .slice(-8);
  if (recent.length < 2) return [];

  const hints = [];
  const joined = recent.join("\n");

  for (const [re, label] of RHETORICAL_PATTERNS) {
    const count = recent.filter((t) => re.test(t)).length;
    if (count >= 2) hints.push(`repeated ${label}`);
  }
  for (const [re, label] of MICRO_GESTURE_PATTERNS) {
    const count = recent.filter((t) => re.test(t)).length;
    if (count >= 2) hints.push(label);
  }

  // Repeated 2-word reply openers in the last 6 replies
  const openerCounts = new Map();
  for (const t of recent.slice(-6)) {
    const cleanStart = t.replace(/^[*_"“‘'\s]+/, "").toLowerCase();
    const m = /^([a-z']+\s+[a-z']+)/.exec(cleanStart);
    if (!m) continue;
    const stem = m[1];
    openerCounts.set(stem, (openerCounts.get(stem) ?? 0) + 1);
  }
  for (const [stem, count] of openerCounts) {
    if (count >= 2 && !/^(he |she |they |the |you |i )$/.test(`${stem} `)) {
      hints.push(`starting replies with "${stem}..."`);
    }
  }

  // Overused short-fragment monotone: 3+ recent replies with zero narration and < 45 words
  if (joined.length > 0 && hints.length > 6) return hints.slice(0, 6);
  return [...new Set(hints)];
}

// How the instructions for each field begin (see syncWorldState in ai.js), for spotting a copy of them.
const FORM_TEXT = ["current year/era", "injuries, fatigue, clothing", "facts established, secrets", "immediate stakes, unresolved", "unresolved promises, debts",
  "1 to 2 terse sentences", "strictly from ", "what they privately want", "1 to 2 pivotal past"];

// Parses a utility-model Dual-Stream State Ledger response (XML preferred, JSON fallback).
// Applies non-destructive ADD / SUPERSEDE operations onto `memory_bank` cleanly.
export function parseStateLedgerResponse(text, previous = defaultSessionMemory(), { atMessageIndex = null, causeOf = null } = {}) {
  const src = sanitizeDashes(String(text ?? "").replace(/```(?:xml|json)?/gi, "").trim());
  const prev = normalizeSessionMemory(previous);
  const msgIdx = Math.max(0, Math.floor(Number(atMessageIndex ?? prev.last_synced_message_index) || 0));

  const readTag = (tag, scope = src) => {
    const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(scope);
    return m ? sanitizeDashes(m[1]).replace(/\s+/g, " ").trim() : null;
  };
  const readAttr = (attrStr, name) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrStr || "");
    return m ? (m[1] ?? m[2] ?? "").trim() : "";
  };

  const applyMemoryOps = (bank, opsXml, eraFallback) => {
    let nextBank = bank.map((item) => ({ ...item }));
    if (!opsXml) return nextBank;
    // An update retires a few memories at most. One that retires half the list has misread the task.
    const active = nextBank.filter((x) => x.superseded_at_msg == null && !x.pinned).length;
    const named = new Set([...opsXml.matchAll(/<supersede\b([^>]*)/gi)].map((m) => readAttr(m[1], "id")).filter((id) => nextBank.some((x) => x.id === id && !x.pinned)));
    const tooMany = named.size > Math.max(4, active * 0.4);

    // 1. Apply <supersede id="m1" /> (mark inactive without destroying history)
    for (const m of opsXml.matchAll(/<supersede\b([^>]*?)(?:\/>|>(?:[\s\S]*?)<\/supersede>)/gi)) {
      const id = readAttr(m[1], "id");
      if (!id || tooMany) continue;
      for (const item of nextBank) {
        // What the person pinned is true until they say otherwise.
        if (item.id === id && item.superseded_at_msg == null && !item.pinned) {
          item.superseded_at_msg = msgIdx;
        }
      }
    }

    // 2. Apply <add kind="fact|event|promise|insight" importance="1-5" entities="a,b" era="...">text</add>
    let seq = 0;
    for (const m of opsXml.matchAll(/<add\b([^>]*)>([\s\S]*?)<\/add>/gi)) {
      const attrs = m[1] || "";
      const body = sanitizeDashes(m[2]).replace(/<[^>]+>/g, " ").replace(/\s*\(?#\d+\)?/g, "").replace(/\s+/g, " ").trim();
      if (!body || body.length < 6 || /^one crisp atomic sentence/i.test(body)) continue;
      const item = normalizeMemoryItem({
        id: `m${msgIdx}_${++seq}`,
        kind: readAttr(attrs, "kind") || "fact",
        importance: Number(readAttr(attrs, "importance")) || 3,
        entities: readAttr(attrs, "entities"),
        era: readAttr(attrs, "era") || eraFallback,
        text: body,
        created_at_msg: msgIdx,
        superseded_at_msg: null,
      }, msgIdx);
      if (!item) continue;
      const key = `${item.kind}:${item.text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
      const dup = nextBank.some((x) => x.superseded_at_msg == null && `${x.kind}:${x.text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}` === key);
      if (!dup) nextBank.push(item);
    }

    // Cap bank size while prioritizing pinned & active high-importance items
    if (nextBank.length > MAX_MEMORY_BANK_ITEMS) {
      const pinned = nextBank.filter((x) => x.pinned);
      const active = nextBank.filter((x) => !x.pinned && x.superseded_at_msg == null)
        .sort((a, b) => b.importance - a.importance || b.created_at_msg - a.created_at_msg);
      const archived = nextBank.filter((x) => !x.pinned && x.superseded_at_msg != null)
        .sort((a, b) => b.superseded_at_msg - a.superseded_at_msg);
      nextBank = [...pinned, ...active, ...archived].slice(0, MAX_MEMORY_BANK_ITEMS);
    }
    return nextBank;
  };

  // "Unchanged" and the instructions copied back both mean: keep what was there. "None" clears a
  // field, except the time and place, which a scene always has.
  const state = (tag, always = false) => {
    const v = readTag(tag);
    if (v === null || /^(?:unchanged|same(?: as (?:before|previous(?:ly)?|above))?|no changes?|as before|\.{2,}|…)\.?$/i.test(v)) return null;
    if (FORM_TEXT.some((t) => v.toLowerCase().startsWith(t))) return null;
    const none = !v || /^(?:none|n\/a|unknown|not (?:specified|mentioned|stated)|nothing)\.?$/i.test(v);
    return none ? (always ? null : "") : v;
  };
  const era = state("era_and_place", true);
  const phys = state("physical_state");
  const know = state("knowledge_and_secrets");
  const fric = state("active_friction");
  const threads = state("open_threads");
  const ticsTag = readTag("banned_tics");
  const arc = state("arc_history", true);

  const stance = state("stance_toward_user", true);
  const agenda = state("private_agenda");
  const anchors = state("emotional_anchors", true);
  // Memories come last, so an answer cut off by its length limit ends inside them: every
  // <add> that is whole still counts.
  const opsXml = readTag("memory_ops") ?? (/<memory_ops\b[^>]*>([\s\S]*)$/i.exec(src)?.[1] ?? null);

  const anyXml = [era, phys, know, fric, threads, ticsTag, arc, stance, agenda, anchors, opsXml].some((v) => v !== null);
  if (anyXml) {
    const nextEra = era !== null ? era : prev.world_state.era_and_place;
    const nextBank = applyMemoryOps(prev.memory_bank, opsXml, nextEra);
    const next = normalizeSessionMemory({
      ...prev,
      arc_history: arc !== null ? arc : prev.arc_history,
      world_state: {
        era_and_place: nextEra,
        physical_state: phys !== null ? phys : prev.world_state.physical_state,
        knowledge_and_secrets: know !== null ? know : prev.world_state.knowledge_and_secrets,
        active_friction: fric !== null ? fric : prev.world_state.active_friction,
        open_threads: threads !== null ? threads : prev.world_state.open_threads,
        banned_tics: ticsTag !== null ? parseBannedTics(ticsTag) : prev.world_state.banned_tics,
      },
      character_mind: {
        stance_toward_user: stance !== null ? stance : prev.character_mind.stance_toward_user,
        private_agenda: agenda !== null ? agenda : prev.character_mind.private_agenda,
        emotional_anchors: anchors !== null ? anchors : prev.character_mind.emotional_anchors,
      },
      memory_bank: nextBank,
    });
    const change = parseChange(src, prev, next, causeOf);
    return change ? { ...next, changes: [...next.changes, change].slice(-MAX_CHANGES) } : next;
  }

  // Fallback: try JSON shape.
  const a = src.indexOf("{");
  const b = src.lastIndexOf("}");
  if (a !== -1 && b > a) {
    try {
      const obj = JSON.parse(src.slice(a, b + 1));
      const ws = obj.world_state && typeof obj.world_state === "object" ? obj.world_state : obj;
      const cm = obj.character_mind && typeof obj.character_mind === "object" ? obj.character_mind : {};
      const nextEra = typeof ws.era_and_place === "string" ? ws.era_and_place : prev.world_state.era_and_place;
      let nextBank = prev.memory_bank.map((x) => ({ ...x }));
      if (Array.isArray(obj.supersede)) {
        const supIds = new Set(obj.supersede.map(String));
        nextBank = nextBank.map((x) => (supIds.has(x.id) && x.superseded_at_msg == null && !x.pinned ? { ...x, superseded_at_msg: msgIdx } : x));
      }
      if (Array.isArray(obj.add)) {
        for (const rawAdd of obj.add) {
          const item = normalizeMemoryItem({ ...rawAdd, era: rawAdd.era || nextEra, created_at_msg: msgIdx }, msgIdx);
          if (item) nextBank.push(item);
        }
      }
      return normalizeSessionMemory({
        ...prev,
        arc_history: typeof obj.arc_history === "string" ? obj.arc_history : prev.arc_history,
        world_state: {
          era_and_place: nextEra,
          physical_state: typeof ws.physical_state === "string" ? ws.physical_state : prev.world_state.physical_state,
          knowledge_and_secrets: typeof ws.knowledge_and_secrets === "string" ? ws.knowledge_and_secrets : prev.world_state.knowledge_and_secrets,
          active_friction: typeof ws.active_friction === "string" ? ws.active_friction : prev.world_state.active_friction,
          open_threads: typeof ws.open_threads === "string" ? ws.open_threads : prev.world_state.open_threads,
          banned_tics: ws.banned_tics !== undefined ? parseBannedTics(ws.banned_tics) : prev.world_state.banned_tics,
        },
        character_mind: {
          stance_toward_user: typeof cm.stance_toward_user === "string" ? cm.stance_toward_user : prev.character_mind.stance_toward_user,
          private_agenda: typeof cm.private_agenda === "string" ? cm.private_agenda : prev.character_mind.private_agenda,
          emotional_anchors: typeof cm.emotional_anchors === "string" ? cm.emotional_anchors : prev.character_mind.emotional_anchors,
        },
        memory_bank: nextBank,
      });
    } catch { /* fall through */ }
  }

  throw new Error("The utility model did not return a valid <world_state> ledger.");
}

// ---------- Transient Scene Director (Depth 0, never persisted) ----------

export function parseDirectorNote(text) {
  const src = sanitizeDashes(String(text ?? "").replace(/```(?:xml|json)?/gi, "").trim());
  if (!src) return null;
  const readTag = (tag) => {
    const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(src);
    return m ? clipClean(m[1], 160) : "";
  };
  let note = {
    goal: readTag("goal"),
    hidden: readTag("hidden"),
    blocking: readTag("blocking"),
    fresh_detail: readTag("fresh_detail"),
  };
  if (note.goal || note.hidden || note.blocking || note.fresh_detail) return note;

  // Try JSON fallback.
  const a = src.indexOf("{");
  const b = src.lastIndexOf("}");
  if (a !== -1 && b > a) {
    try {
      const obj = JSON.parse(src.slice(a, b + 1));
      note = {
        goal: clipClean(obj.goal ?? obj.immediate_goal ?? "", 160),
        hidden: clipClean(obj.hidden ?? obj.hidden_info ?? "", 160),
        blocking: clipClean(obj.blocking ?? obj.physical_blocking ?? "", 160),
        fresh_detail: clipClean(obj.fresh_detail ?? obj.detail ?? "", 160),
      };
      if (note.goal || note.hidden || note.blocking || note.fresh_detail) return note;
    } catch { /* try labelled lines */ }
  }

  // Try plain labelled lines ("Goal: ...", "Hidden: ...", "Blocking: ...", "Fresh detail: ...").
  const line = (re) => clipClean(re.exec(src)?.[1] ?? "", 160);
  note = {
    goal: line(/^\s*(?:1\.\s*)?(?:immediate\s+)?goal\s*[:\-]\s*(.+)$/im),
    hidden: line(/^\s*(?:2\.\s*)?(?:hidden(?:\s+info)?|subtext)\s*[:\-]\s*(.+)$/im),
    blocking: line(/^\s*(?:3\.\s*)?(?:physical\s+)?blocking\s*[:\-]\s*(.+)$/im),
    fresh_detail: line(/^\s*(?:4\.\s*)?fresh(?:\s+detail)?\s*[:\-]\s*(.+)$/im),
  };
  if (note.goal || note.hidden || note.blocking || note.fresh_detail) return note;

  // Fallback for custom Scene Director prompts that return free-form tactical cues.
  const free = clipClean(src.replace(/<\/?director_note\b[^>]*>/gi, ""), 420);
  return free ? { note: free } : null;
}

export function formatDirectorNoteXML(note, names = {}, { applyMacrosFn } = {}) {
  if (!note) return "";
  const parsed = typeof note === "string" ? parseDirectorNote(note) : note;
  if (!parsed) return "";
  const apply = (s) => xmlSafe(applyMacrosFn ? applyMacrosFn(s, names) : s);
  const rows = [
    ["goal", apply(parsed.goal)],
    ["hidden", apply(parsed.hidden)],
    ["blocking", apply(parsed.blocking)],
    ["fresh_detail", apply(parsed.fresh_detail)],
  ].filter(([, v]) => v);
  if (rows.length) {
    return [
      `<director_note>`,
      ...rows.map(([k, v]) => `<${k}>${clipClean(v, 160)}</${k}>`),
      `</director_note>`,
    ].join("\n");
  }
  const free = apply(parsed.note);
  if (!free) return "";
  return `<director_note>\n${clipClean(free, 420)}\n</director_note>`;
}