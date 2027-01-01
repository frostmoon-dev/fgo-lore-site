// What a model sends back is not what was asked for often enough that no answer is used as it
// comes. Each job behind the chat has a reader here: it returns the part that can be used, or
// throws a BadAnswer saying what was wrong. ai.js then asks once more with that reason, and
// after a second miss the job stops and nothing that was saved is touched.

export class BadAnswer extends Error {}
const bad = (reason) => { throw new BadAnswer(reason); };

// Some hosts put the model's reasoning inside the answer. Returns { content, thinking }.
export function splitThinking(text) {
  const src = String(text ?? "");
  const open = /^\s*<(think|thinking|reasoning)>/i.exec(src);
  if (!open) {
    // The opening tag is sometimes swallowed by the chat template.
    const end = /<\/(?:think|thinking)>\s*/i.exec(src);
    return end && !/<(?:think|thinking)>/i.test(src) ? { content: src.slice(end.index + end[0].length), thinking: src.slice(0, end.index).trim() } : { content: src, thinking: "" };
  }
  const end = new RegExp(`</${open[1]}>\\s*`, "i").exec(src);
  return end
    ? { content: src.slice(end.index + end[0].length), thinking: src.slice(open[0].length, end.index).trim() }
    : { content: "", thinking: src.slice(open[0].length).trim() };
}

// Code fences around the whole answer, and a "Sure, here is the title:" line before it.
export function unwrap(text) {
  return String(text ?? "").trim()
    .replace(/^```[\w-]*\s*\n?/, "").replace(/\n?```\s*$/, "")
    .replace(/^(?:sure|certainly|of course|okay|ok|here(?:'s| is| are))\b[^\n]{0,90}:\s*\n+/i, "")
    .trim();
}

// A refusal talks about itself and the request. A character's "I can't" does not.
export function isRefusal(text) {
  const s = String(text ?? "").trim();
  return s.length < 700
    && /^(?:i['’]?m (?:sorry|unable|not able)|sorry[,.]|i (?:can(?:no|['’])t|cannot|won['’]t|must decline)|as an ai\b|unfortunately, i)/i.test(s)
    && /\b(?:assist|help (?:you )?with (?:that|this)|language model|an ai\b|guidelines|polic(?:y|ies)|request|comply|this (?:content|type of)|explicit content)\b/i.test(s);
}

// The same for a chat reply, where "I cannot grant that request" may be the character: only words
// that belong to a model talking about itself count, and only with no scene around them.
export function isReplyRefusal(text) {
  const s = String(text ?? "").trim();
  return s.length < 700 && !/["“*]/.test(s)
    && /\b(?:as an ai\b|i(?:['’]m| am) an ai\b|language model|content polic(?:y|ies)|(?:safety|content|usage) guidelines|this (?:roleplay|role-play|type of content|kind of content)|(?:sexual|explicit) content)/i.test(s)
    && /\b(?:can(?:no|['’])t|cannot|unable|not able|won['’]t|sorry|decline)\b/i.test(s);
}

// Text written as a script ("Morgan: ...") is the story carried on, not an answer about it.
const scriptLines = (text, names) => String(text).split("\n").filter((l) => names.filter(Boolean).some((n) => l.trim().startsWith(`${n}:`))).length;

function prose(text, { what, min = 1, max = Infinity, names = [], refused = isRefusal }) {
  const s = unwrap(text);
  if (!s) bad(`the ${what} was empty`);
  if (refused(s)) bad(`it talked about the request instead of writing the ${what}`);
  if (s.length < min) bad(`the ${what} was too short`);
  if (s.length > max) bad(`the ${what} was far too long`);
  if (names.length && scriptLines(s, names) >= 2) bad(`it continued the story instead of writing the ${what}`);
  return s;
}

// ---------- One reader per job ----------

// The scene: only its own lines, in order. A line that is missing keeps what it said before.
export function readScene(text, { labels, previous = "" }) {
  const pick = (src) => {
    const out = new Map();
    for (const line of String(src).split("\n")) {
      const m = /^[\s>*#-]*(?:\*\*)?([^:*]{2,40}):(?:\*\*)?\s*(.*)$/.exec(line);
      const label = m && labels.find((l) => l.toLowerCase() === m[1].trim().toLowerCase());
      const value = m?.[2].replace(/\*\*/g, "").trim();
      if (label && value && !out.has(label)) out.set(label, value.slice(0, 220));
    }
    return out;
  };
  const s = unwrap(text);
  if (isRefusal(s)) bad("it talked about the request instead of the scene");
  const now = pick(s);
  if (now.size < Math.min(3, labels.length)) bad(`it must have one line for each of: ${labels.join(", ")}`);
  const before = pick(previous);
  const known = (v) => v && !/^(?:unknown|n\/a|none given|not (?:specified|mentioned|stated))\.?$/i.test(v);
  return labels.map((l) => {
    const v = known(now.get(l)) ? now.get(l) : before.get(l) ?? now.get(l);
    return v ? `${l}: ${v}` : "";
  }).filter(Boolean).join("\n");
}

export const readRecap = (text, { names }) => prose(text, { what: "recap", min: 40, max: 2000, names: [names.char, names.user] }).replace(/^#+\s.*\n+/, "");

export function readTitle(text) {
  const s = unwrap(text).split("\n")[0].replace(/^(?:chapter )?title:\s*/i, "").replace(/^["'“”#*\s]+|["'“”*.\s]+$/g, "");
  if (!s) bad("there was no title");
  if (isRefusal(text) || s.split(/\s+/).length > 12) bad("it must be a title of 2 to 6 words and nothing else");
  return s.slice(0, 60);
}

// A translation is about as long as what it translates.
export function readTranslation(text, { source }) {
  const s = prose(text, { what: "translation", refused: isReplyRefusal });
  const from = String(source).trim().length;
  if (from > 60 && (s.length < from * .25 || s.length > from * 4)) bad("it must be the translation of the whole text and nothing else");
  return s;
}

// A rewrite that only changes some sentences stays near the length of the original.
export function readRewrite(text, { source, phrases = [] }) {
  const s = prose(text, { what: "rewritten text", refused: isReplyRefusal });
  const from = String(source).trim().length;
  if (from > 120 && (s.length < from * .6 || s.length > from * 1.6)) bad("it must be the full text again, with only the listed phrases changed");
  const count = (t) => phrases.reduce((n, p) => n + (t.toLowerCase().split(String(p).toLowerCase()).length - 1), 0);
  if (phrases.length && count(s) >= Math.max(1, count(String(source)))) bad(`these phrases are still in it: ${phrases.join("; ")}`);
  return s;
}

export function readPlot(text, { names }) {
  const s = prose(text, { what: "suggestion", min: 12, max: 700, names: [names.char, names.user] }).replace(/<[^>]+>/g, "").replace(/^["“]|["”]$/g, "").trim();
  if (!s) bad("there was no suggestion");
  return s;
}

const bullets = (text) => String(text).split("\n").filter((l) => /^\s*[-*•]\s+\S/.test(l)).length;

// The written chapter and the full list of facts. A list that suddenly lost most of what it
// held was a slip: the old one stays.
export function readChapter(text, { facts = "" }) {
  const s = unwrap(text);
  if (isRefusal(s)) bad("it talked about the request instead of writing the chapter");
  const chapter = /CHAPTER:?\**\s*([\s\S]*?)(?:\n[\s#*]*FACTS:?|$)/i.exec(s)?.[1]?.trim() ?? "";
  const next = /FACTS:?\**\s*([\s\S]*)$/i.exec(s)?.[1]?.trim() ?? "";
  if (chapter.length < 8 || !/FACTS/i.test(s)) bad('it must have the two sections "CHAPTER:" and "FACTS:"');
  const had = bullets(facts);
  return { chapter, facts: had >= 6 && bullets(next) < had * .4 ? facts : next };
}

export const readSummary = (text, { names }) => prose(text, { what: "summary", min: 40, max: 8000, names: [names.char, names.user] });

// One part of the whole-story summary: a line that says what the part is about, and points
// that each name the message they come from. That is how a made-up point is caught.
export function readStoryPart(text, { from, to }) {
  const src = unwrap(text);
  if (isRefusal(src)) bad("it talked about the request instead of the story");
  const body = /<part\b([^>]*)>([\s\S]*?)(?:<\/part>|$)/i.exec(src);
  const head = (/title\s*=\s*"([^"]*)"/i.exec(body?.[1] ?? "")?.[1] ?? /^\s*(?:TITLE|ABOUT):\s*(.+)$/im.exec(src)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const points = (body?.[2] ?? src).split("\n").map((l) => {
    const m = /^[\s\-*•]*#?\s*#(\d+)\b[:.)\s-]*(.+)$/.exec(l);
    const at = Number(m?.[1]);
    return m && at >= from && at <= to ? { at, text: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 300) } : null;
  }).filter((p) => p && p.text.length >= 8).slice(0, 14);
  if (!head) bad('the <part> tag needs a title, such as <part title="Morgan gives the ring away">');
  if (points.length < 2 && to - from >= 6) bad(`it needs 3 to 8 lines that each start with the number of a message from #${from} to #${to}, such as "- #${from} ..."`);
  if (!points.length) bad("there were no points");
  return { title: head.slice(0, 160), points: points.sort((a, b) => a.at - b.at) };
}
// The longest stretch of a part with no point in it, when it is over half of the part.
export function storyGap({ points }, { from, to }) {
  const marks = [from, ...points.map((p) => p.at), to];
  let gap = null;
  for (let i = 1; i < marks.length; i++) if (!gap || marks[i] - marks[i - 1] > gap[1] - gap[0]) gap = [marks[i - 1], marks[i]];
  return to - from >= 12 && gap[1] - gap[0] > (to - from) * .5 ? gap : null;
}

export function readVerdict(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj) || typeof obj.ok !== "boolean") bad('it must be one JSON object with "ok", "issues" and "fix"');
  return obj;
}

// Mistakes about the past that a story check reports. Each one counts only if its words are in the
// reply, and it names something the checker was shown (shown: "#12", a memory id, "card"). A thing
// called invented counts only if it holds a name that stands nowhere in the chat or the card (known).
const plain = (t) => String(t ?? "").toLowerCase().replace(/[*_"“”‘’'`]/g, "").replace(/[\s.,!?…;:]+/g, " ").trim();
export function readMistakes(obj, { reply, shown, known = "" }) {
  const list = Array.isArray(obj) ? obj : obj?.mistakes;
  if (!Array.isArray(list)) bad('it must be one JSON object with the list "mistakes"');
  const text = plain(reply), have = new Set([...shown].map((x) => String(x).toLowerCase())), all = plain(known);
  return list.filter((x) => x && typeof x.quote === "string").map((x) => ({
    quote: x.quote.trim(), truth: String(x.truth ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
    proof: (String(x.proof ?? "").match(/#\s*\d+|[\w-]+/g) ?? []).map((p) => p.replace(/\s/g, "")).filter((p) => have.has(p.toLowerCase())),
    invented: /invent/i.test(x.kind ?? ""),
  })).filter((x) => {
    const q = plain(x.quote);
    if (q.length < 3 || !text.includes(q) || !x.truth) return false;
    if (!x.invented) return x.proof.length > 0;
    const names = [...x.quote.matchAll(/(?<![.!?…]["”']?\s)(?<!^["“'*]*)\b[A-Z][a-z]{2,}\b/g)].map((m) => plain(m[0]));
    return names.some((n) => !new RegExp(`\\b${n}\\b`).test(all));
  }).slice(0, 3);
}

// "No teacup appears anywhere in the story" says what the checker was not shown, not what is wrong.
export const onlyMissing = (issue) => /\b(?:no|not|never|nothing|isn['’]t|wasn['’]t|doesn['’]t|nowhere)\b[^.;]{0,70}\b(?:appears?|mentioned|listed|stated|established|recorded|shown|in the (?:story|summary|context|facts|ledger)|anywhere)\b/i.test(issue)
  && !/\b(?:contradict|opposite|but (?:the|it|he|she|they)\b[^.;]* (?:is|was|were|are)\b|actually)/i.test(issue);

export function readLineLabels(text) {
  const s = unwrap(text);
  const labels = [...s.matchAll(/[#F]\s*\d+/gi)].map((m) => m[0].replace(/\s/g, "").toUpperCase());
  if (!labels.length && !/\bnone\b/i.test(s)) bad('it must be line labels such as "#12, #40", or the word none');
  return labels.slice(0, 8);
}

export function needTag(text, tag) {
  if (!new RegExp(`<${tag}\\b`, "i").test(String(text))) bad(`it must use the XML tags exactly, starting with <${tag}>`);
  return String(text);
}

// ---------- The chat reply ----------
// Blocks of the prompt that a model copies into its reply, its own name in front of it, and
// lines it went on to write for the person, as a paragraph of their own.
export function tidyReply(text, { char = "", user = "", group = false } = {}) {
  let s = String(text ?? "");
  s = s.replace(/<(world_state|character_mind|recalled_memories|always_true|character_changes|character_core|voice_anchor|director_note|system_note|memory_ops|story_so_far)\b[^>]*>[\s\S]*?(?:<\/\1>|$)/gi, "");
  const label = (n) => new RegExp(`^\\s*(?:\\*\\*)?${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\*\\*)?:(?:\\*\\*)?\\s+`, "i");
  if (char && !group) s = s.replace(label(char), "");
  if (user) {
    const lines = s.split("\n");
    const i = lines.findIndex((l, k) => k > 0 && !lines[k - 1].trim() && label(user).test(l));
    if (i > 0 && lines.slice(0, i).join("").trim()) s = lines.slice(0, i).join("\n");
  }
  return s.trim();
}
