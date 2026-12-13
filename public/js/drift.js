// Spots character drift without calling a model. A character's typing and
// writing habits (capitals, full stops, sentence length, emoji, CAPS, reply
// length) are measured in their first replies of the chat and compared with
// their latest ones. Research on long role-play chats finds the opening turns
// the most in character and later turns sliding towards the model's default
// voice or the user's style, so the opening is the yardstick. The result only
// decides when to ask the model for a specific correction (see ai.js
// driftCorrection); it never changes a reply by itself.

const EMOJI = /\p{Extended_Pictographic}/gu;
const wordsOf = (t) => t.match(/[\p{L}\p{N}'’]+/gu) ?? [];
const pct = (x) => `${Math.round(x * 100)}%`;

// Replies needed before style is compared: 3 to learn the voice, 2 to compare.
export const BASELINE_REPLIES = 3;
export const RECENT_REPLIES = 2;

const clean = (t) => String(t ?? "")
  .replace(/<bond:[^>]*>/gi, "")
  .replace(/\r\n?/g, "\n")
  .trim();

/** Average writing habits across a few texts, or null when there is no text. */
export function styleProfile(texts) {
  const list = (texts ?? []).map(clean).filter((t) => /\p{L}/u.test(t));
  if (!list.length) return null;
  let words = 0, lines = 0, endStops = 0, sentences = 0, sentenceWords = 0, lowerStarts = 0;
  let exclaims = 0, ellipses = 0, caps = 0, emoji = 0, actionChars = 0, chars = 0;
  for (const t of list) {
    const ws = wordsOf(t);
    words += ws.length;
    chars += t.length;
    caps += ws.filter((w) => w.length >= 2 && /^[A-Z]+$/.test(w)).length;
    emoji += (t.match(EMOJI) ?? []).length;
    exclaims += (t.match(/!/g) ?? []).length;
    ellipses += (t.match(/\.{3}|…/g) ?? []).length;
    actionChars += (t.match(/\*[^*\n]+\*/g) ?? []).join("").length;
    for (const line of t.split(/\n+/)) {
      const end = line.replace(EMOJI, "").replace(/[\s"”’'*)\]_~]+$/u, "");
      if (!/\p{L}|\p{N}/u.test(end)) continue;
      lines++;
      if (/[.!?…]$/.test(end)) endStops++;
    }
    for (const s of t.split(/(?<=[.!?…])\s+|\n+/)) {
      const body = s.replace(/^[\s"“'‘*(_~-]+/u, "");
      const first = body.match(/\p{L}/u)?.[0];
      if (!first) continue;
      sentences++;
      sentenceWords += wordsOf(body).length;
      if (first !== first.toUpperCase()) lowerStarts++;
    }
  }
  const per = (n, d) => (d ? n / d : 0);
  return {
    samples: list.length,
    replyWords: per(words, list.length),
    sentenceWords: per(sentenceWords, sentences),
    lowerStart: per(lowerStarts, sentences),
    endStops: per(endStops, lines),
    exclaim: per(exclaims, sentences),
    ellipsis: per(ellipses, sentences),
    capsPer100: per(caps * 100, words),
    emojiPer100: per(emoji * 100, words),
    actionShare: per(actionChars, chars),
  };
}

// One rule per habit: how far it must move to count, and how to say it.
const HABITS = [
  { key: "lowerStart", moved: (a, b) => Math.abs(a - b) >= 0.35,
    say: (a, b) => `${b > a ? "starts more sentences in lowercase" : "now starts sentences with capitals"} (${pct(a)} lowercase at the start of the chat, ${pct(b)} now)` },
  { key: "endStops", moved: (a, b) => Math.abs(a - b) >= 0.35,
    say: (a, b) => `${b > a ? "now ends lines with tidy punctuation" : "has stopped ending lines with punctuation"} (${pct(a)} of lines at the start, ${pct(b)} now)` },
  { key: "sentenceWords", moved: (a, b) => Math.abs(a - b) >= 4 && (b >= a * 1.8 || b <= a * 0.55),
    say: (a, b) => `sentences got much ${b > a ? "longer" : "shorter"} (about ${Math.round(a)} words at the start, ${Math.round(b)} now)` },
  { key: "replyWords", moved: (a, b) => Math.abs(a - b) >= 25 && (b >= a * 2.2 || b <= a * 0.45),
    say: (a, b) => `replies got much ${b > a ? "longer" : "shorter"} (about ${Math.round(a)} words at the start, ${Math.round(b)} now)` },
  { key: "emojiPer100", moved: (a, b) => Math.abs(a - b) >= 2,
    say: (a, b) => `uses ${b > a ? "far more" : "far fewer"} emoji than at the start` },
  { key: "capsPer100", moved: (a, b) => Math.abs(a - b) >= 3,
    say: (a, b) => `uses ${b > a ? "far more" : "far fewer"} CAPS for emphasis than at the start` },
  { key: "exclaim", moved: (a, b) => Math.abs(a - b) >= 0.35,
    say: (a, b) => `uses ${b > a ? "far more" : "far fewer"} exclamation marks than at the start` },
  { key: "ellipsis", moved: (a, b) => Math.abs(a - b) >= 0.3,
    say: (a, b) => `trails off with "..." ${b > a ? "far more" : "far less"} than at the start` },
  { key: "actionShare", moved: (a, b) => Math.abs(a - b) >= 0.3,
    say: (a, b) => `${b > a ? "writes far more *actions*" : "writes far fewer *actions*"} than at the start` },
];

// Phrases of a default chat assistant, which a character drifts into.
const ASSISTANT_TELLS = [
  [/\bas an ai\b|\blanguage model\b/i, "mentions being an AI"],
  [/\bis there anything else\b|\bhow (?:can|may) i (?:help|assist)\b|\bi'?m (?:always )?here (?:for you|to help)\b/i, "talks like a helpful assistant"],
  [/\byou'?re (?:absolutely|totally|completely) right\b|\b(?:that'?s|what) a (?:great|good|wonderful) (?:question|point)\b/i, "flatters and agrees like an assistant"],
  [/\b(?:it'?s|that'?s) (?:completely |totally |perfectly )?(?:okay|ok|valid|normal) to feel\b|\byour feelings are valid\b|\bi (?:completely |totally )?understand how you feel\b/i, "sounds like a counsellor"],
];

/**
 * Compares a character's latest replies with their first ones.
 * baseline: the character's first replies; recent: their latest (newest last);
 * userTexts: the user's recent messages, to tell copying apart from drifting.
 * Returns { flagged, reasons }: reasons are plain sentences for the monitor.
 */
export function spotDrift({ baseline = [], recent = [], userTexts = [], name = "The character" } = {}) {
  const reasons = [];
  const latest = clean(recent.at(-1));
  const baseText = baseline.map(clean).join("\n");
  for (const [re, what] of ASSISTANT_TELLS) {
    const hit = latest.match(re);
    if (hit && !re.test(baseText)) reasons.push(`${name} ${what} ("${hit[0]}").`);
  }
  const before = baseline.length >= BASELINE_REPLIES ? styleProfile(baseline) : null;
  const now = recent.length >= RECENT_REPLIES ? styleProfile(recent) : null;
  const shifts = [];
  if (before && now) {
    for (const h of HABITS) if (h.moved(before[h.key], now[h.key])) shifts.push(h);
  }
  // One habit moving is normal variety; two or more is a pattern.
  if (shifts.length >= 2) {
    for (const h of shifts) reasons.push(`${name} ${h.say(before[h.key], now[h.key])}.`);
    const user = styleProfile(userTexts);
    const towardUser = user && shifts.every((h) => Math.abs(now[h.key] - user[h.key]) < Math.abs(before[h.key] - user[h.key]));
    if (towardUser) reasons.push(`${name} seems to be copying the user's writing style.`);
  }
  return { flagged: reasons.length > 0, reasons };
}
