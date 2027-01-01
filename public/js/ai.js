// One-off model tasks that are not the chat reply itself: memory summaries,
// lore suggestions, drafting a bot, and checking a reply against its
// character. Each sends one request through the active connection and
// returns plain data. None of them streams.
import { modelRoute, getSettings, DEFAULT_DIRECTOR_PROMPT } from "./store.js";
import { chatCompletion } from "./api.js";
import {
  currentText, stripBond, applyMacros, contentLevel, contentRule,
  buildAntiDriftContextSlice, DASH_HYGIENE_RULE, CONTINUE_GROUNDING_RULE, sanitizeDashes,
} from "./prompt.js";
import {
  formatWorldStateXML, formatCharacterMindXML, activeMemories, recallMemoryBank,
  parseStateLedgerResponse, parseDirectorNote, normalizeVoiceAnchor,
} from "./memory.js";
import {
  splitThinking, unwrap, isRefusal, needTag, readScene, readRecap, readTitle, readTranslation, readRewrite, readPlot,
  readChapter, readSummary, readStoryPart, storyGap, readVerdict, readMistakes, onlyMissing, readLineLabels,
} from "./guard.js";

// A reply cut off by the length limit is asked for once more with more room
// (thinking models spend part of it before writing). If it is still cut and
// the task is prose, it ends at the last whole sentence instead of mid-word.
export async function ask(messages, { bot, model = "", maxTokens = 800, temperature = 0.4, signal, prose = false, keepDashes = false } = {}) {
  let res = await askOnce(messages, { bot, model, maxTokens, temperature, signal, keepDashes });
  if (res.finishReason === "length") res = await askOnce(messages, { bot, model, maxTokens: Math.min(8000, Math.ceil(maxTokens * 2.5)), temperature, signal, keepDashes });
  let text = splitThinking(res.content).content.trim();
  if (prose && res.finishReason === "length") text = toLastSentence(text);
  if (!keepDashes) text = sanitizeDashes(text);
  return text;
}

// Asks, and uses the answer only if `read` can make sense of it (see guard.js). A bad answer is
// asked for once more, told what was wrong with it; after that the job fails and changes nothing.
export async function askFor(messages, opts, read) {
  const raw = await ask(messages, opts);
  try { return read(raw); } catch (first) {
    const again = await ask([
      ...messages,
      { role: "assistant", content: clip(raw || "(nothing)", 800) },
      { role: "user", content: `That answer cannot be used: ${first.message} Do the same task again and answer only in the form asked for, with nothing before or after it.` },
    ], { ...opts, temperature: Math.min(0.2, opts.temperature ?? 0.4) });
    try { return read(again); } catch (second) {
      throw new Error(`The model answered in the wrong form twice (${second.message.replace(/\.$/, "")}), so nothing was changed. Another model may do this job better: see the Connection page.`);
    }
  }
}

// Cuts text after its last complete sentence, keeping a closing quote or *.
// Left as it is when that would drop most of it.
export function toLastSentence(text) {
  let end = -1;
  for (const m of text.matchAll(/[.!?…]["”'’*)]*(?=\s|$)/g)) end = m.index + m[0].length;
  return end > text.length / 3 ? text.slice(0, end).trim() : text;
}

async function askOnce(messages, { bot, model = "", maxTokens, temperature, signal, keepDashes = false }) {
  const [{ conn, model: named, own }, settings] = await Promise.all([modelRoute(model), getSettings()]);
  if (!conn) throw new Error("Set up an API connection first, on the Connection page.");
  // Every task follows the same content level and prose hygiene (no em/en-dashes) as the chat.
  const extras = [
    contentRule(contentLevel(settings, bot)),
    !keepDashes && messages[0]?.role === "system" && !String(messages[0].content).includes(DASH_HYGIENE_RULE) ? DASH_HYGIENE_RULE : "",
  ].filter(Boolean);
  if (extras.length && messages[0]?.role === "system") {
    messages = [{ ...messages[0], content: `${messages[0].content}\n\n${extras.join("\n\n")}` }, ...messages.slice(1)];
  }
  const res = await chatCompletion(conn, {
    // A character's own model belongs to the chat's connection, not to another one.
    model: named || (own ? "" : bot?.model) || conn.model || undefined,
    messages, stream: false, max_tokens: maxTokens, temperature,
  }, { signal, purpose: "task" });
  window.dispatchEvent(new CustomEvent("api-status", { detail: true }));
  return res;
}

// Models often wrap JSON in a code fence or add a sentence around it.
export function parseJSON(text) {
  const src = String(text ?? "").replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(src); } catch { /* look for the JSON inside */ }
  for (const [open, close] of [["[", "]"], ["{", "}"]]) {
    const a = src.indexOf(open);
    const b = src.lastIndexOf(close);
    if (a !== -1 && b > a) {
      try { return JSON.parse(src.slice(a, b + 1)); } catch { /* try the other shape */ }
    }
  }
  throw new Error("The model did not answer in the expected format. Try again, or use a stronger model.");
}

// "Name: text" lines, for tasks that read a chat rather than continue it.
export function transcript(messages, nameOf, names) {
  return messages
    .map((m) => {
      if (m.role === "chapter") {
        const text = applyMacros(currentText(m), names).trim();
        return text ? `--- ${text} ---` : "";
      }
      if (m.role === "narrator") {
        const text = applyMacros(stripBond(currentText(m)), names).trim();
        return text ? `Narrator: ${text}` : "";
      }
      return `${nameOf(m)}: ${applyMacros(stripBond(currentText(m)), names).trim()}`;
    })
    .filter((line) => line && !line.endsWith(": "))
    .join("\n\n");
}

const clip = (s, n) => (String(s ?? "").length > n ? `${String(s).slice(0, n)}…` : String(s ?? ""));

// ---------- Memory ----------

export async function summarize({ bot, model = "", names, previous, lines, signal }) {
  const system =
    `You keep the memory for a long roleplay between ${names.user} and ${names.char}. ` +
    "Write a compact summary a writer could use to continue the story without the full chat. Include: key events in order, " +
    "promises and secrets, injuries or changes of state, where everyone is now, and how the relationship has changed. " +
    "Use short bullet points under the headings Events, Facts, Relationship and Now. Past tense for events. No commentary. " +
    "Keep it under 350 words. Keep what still matters from the previous summary and drop what no longer does.";
  const user = `${previous?.trim() ? `Previous summary:\n${previous.trim()}\n\n` : ""}New messages:\n\n${lines}`;
  return askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 900, signal }, (t) => readSummary(t, { names }));
}

// One chapter of a long chat, plus the updated list of lasting facts. The
// facts are rewritten in full each time, so outdated ones can be dropped.
export async function writeChapter({ bot, model = "", names, facts, lines, signal }) {
  const system =
    `You keep the memory for a long roleplay between ${names.user} and ${names.char}. ` +
    "Answer in exactly two sections.\n\n" +
    "CHAPTER: 3 to 6 bullet points summarising only the new messages, under 120 words, past tense. Be concrete: " +
    "who did what, names, places, objects, promises, decisions, and how feelings changed. No commentary.\n\n" +
    "FACTS: the full, updated list of lasting facts a writer must never get wrong, as short bullet points: names and who " +
    "people are, relationships, promises and debts, secrets and who knows them, injuries and conditions, possessions, " +
    "places and rules of the world. Keep every fact from the current list that is still true, fix any that changed, " +
    "drop ones that no longer matter, and add new ones. At most 25 bullets.";
  const user = `Current facts:\n${facts?.trim() || "(none yet)"}\n\nNew messages:\n\n${lines}\n\n` +
    "Reply in this format:\nCHAPTER:\n- ...\nFACTS:\n- ...";
  return askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 1400, signal }, (t) => readChapter(t, { facts }));
}

// ---------- Anti-Drift Memory Engine v2 (Dual-Stream Bi-Temporal) ----------

// Living State Ledger + Egocentric Character Mind + Bi-Temporal Memory Bank Ops:
// Separates objective world facts (<world_state>) from {{char}}'s subjective
// psychological interpretation (<character_mind>) and non-destructive atomic
// memory operations (<memory_ops>: ADD / SUPERSEDE) so long chats never lose
// pivotal earlier events or collapse character psychology.
export async function syncWorldState({ bot, model = "", names, sessionMemory, lines, detectedTics = [], atMessageIndex = null, causeOf = null, maxAdds = 4, part = null, signal }) {
  const prevXml = formatWorldStateXML(sessionMemory, names, { applyMacrosFn: applyMacros });
  const prevMindXml = formatCharacterMindXML(sessionMemory, names, { applyMacrosFn: applyMacros });
  // The newest, and older ones these messages touch: only a memory that is listed can be replaced.
  const bank = activeMemories(sessionMemory), newest = bank.slice(-24);
  const related = new Set(recallMemoryBank(sessionMemory, lines, { limit: 30 }).filter((x) => !newest.includes(x)).slice(0, 16));
  const activeBank = [...bank.filter((x) => related.has(x)), ...newest];
  const bankListing = activeBank.length
    ? activeBank.map((m) => `[${m.id}] (${m.pinned ? "PINNED, " : ""}${m.kind}, imp=${m.importance}${m.era ? `, ${m.era}` : ""}) ${m.text}`).join("\n")
    : "(none yet)";

  const changes = sessionMemory?.changes ?? [];
  const known = changes.filter((c) => !c.rejected).slice(-6);
  const undone = changes.filter((c) => c.rejected).slice(-6);

  const system =
    `You maintain the Dual-Stream Bi-Temporal Memory Engine for a long roleplay between ${names.user} and ${names.char}. ` +
    "Output ONLY the compact XML blocks below using concrete, telegraphic facts: NO prose storytelling, NO commentary, NO markdown fences. " +
    "Reply with ONLY this XML structure:\n" +
    "<world_state>\n" +
    "<era_and_place>Current year/era, exact room/location, time, who is physically present.</era_and_place>\n" +
    "<physical_state>Injuries, fatigue, clothing/appearance changes, items held or damaged.</physical_state>\n" +
    "<knowledge_and_secrets>Facts established, secrets and who knows or hides them.</knowledge_and_secrets>\n" +
    "<active_friction>Immediate stakes, unresolved conflict, tension or unspoken leverage right now.</active_friction>\n" +
    "<open_threads>Unresolved promises, debts, threats, or looming deadlines.</open_threads>\n" +
    "<banned_tics>Up to 8 semicolon-separated overused phrases, rhetorical crutches, or repeated physical gestures seen in recent replies.</banned_tics>\n" +
    "<arc_history>1 to 2 terse sentences of major completed turning points from earlier arcs only.</arc_history>\n" +
    "</world_state>\n" +
    "<character_mind>\n" +
    `<stance_toward_user>Strictly from ${names.char}'s private subjective viewpoint: how they read, trust, suspect, resent, or feel about ${names.user} right now.</stance_toward_user>\n` +
    `<private_agenda>What ${names.char} privately wants next and will not admit aloud.</private_agenda>\n` +
    `<emotional_anchors>1 to 2 pivotal past moments as ${names.char} remembers and feels them.</emotional_anchors>\n` +
    "</character_mind>\n" +
    "<memory_ops>\n" +
    `<!-- Emit 0 to ${maxAdds} <add> tags ONLY for lasting new facts, pivotal events, promises, or character insights worth remembering 100 turns later. -->\n` +
    "<!-- Emit <supersede id=\"...\" /> for any existing active memory ID that is now outdated, resolved, or contradicted. Never delete memories blindly. -->\n" +
    '<add kind="fact|event|promise|insight" importance="1-5" entities="comma,separated,names" era="short era">One crisp atomic sentence.</add>\n' +
    '<supersede id="existing_id" />\n' +
    "</memory_ops>\n" +
    `<change message="12">One sentence: how ${names.char} is different now, and why.</change>\n` +
    `<change> is optional and usually left out. Emit at most one, only when a message caused a LASTING shift in how ${names.char} feels, trusts or behaves, ` +
    "not a passing mood. message is the # number of the one message that caused it. If you cannot name that message, leave <change> out. Never write # numbers anywhere else.\n" +
    "If the latest messages describe a time skip, year change, or move to a new location, IMMEDIATELY overwrite <era_and_place>, <physical_state>, and <active_friction> " +
    "with the new timeline and location, supersede old-location scene facts, move completed earlier-era beats into <arc_history>, and drop off-screen NPCs or props. Never invent events that did not occur. Use he or she for someone only where the messages do; otherwise use the name.\n" +
    `Memories marked PINNED were checked by ${names.user} and are true. Never supersede them. Where a message or the previous state disagrees with one, that message was a mistake: write the state to agree with the pinned memory.` +
    (part ? `\n\nAfter <memory_ops>, also write this part of the story's summary:\n${partForm(part)}` : "");

  const user = [
    prevXml ? `Previous world state:\n${prevXml}` : "Previous world state: (empty)",
    prevMindXml ? `Previous character mind:\n${prevMindXml}` : "Previous character mind: (empty)",
    `Currently active atomic memories (use IDs for <supersede id="..." /> if outdated):\n${bankListing}`,
    detectedTics.length ? `Locally detected repetitive habits & rhetorical crutches to fold into <banned_tics>:\n- ${detectedTics.join("\n- ")}` : "",
    known.length ? `Changes already recorded (do not report again):\n${known.map((c) => `- ${c.text}`).join("\n")}` : "",
    undone.length ? `${names.user} says these are NOT true of ${names.char}. Never report them again, and do not let the character mind reflect them:\n${undone.map((c) => `- ${c.text}`).join("\n")}` : "",
    // Too long to send whole: the newest messages matter most.
    `Recent messages to sync:\n\n${lines.length > 12000 ? `…${lines.slice(-12000)}` : lines}`,
  ].filter(Boolean).join("\n\n");

  return askFor(
    [{ role: "system", content: system }, { role: "user", content: user }],
    // A full answer is about 800 tokens. A limit near that cut it off, and a second, longer request was paid for.
    { bot, model, maxTokens: 1200 + maxAdds * 100 + (part ? 1000 : 0), temperature: 0.2, signal },
    (t) => {
      if (isRefusal(t)) throw new Error("it talked about the request instead of the story.");
      const memory = parseStateLedgerResponse(t, sessionMemory, { atMessageIndex, causeOf });
      if (!part) return memory;
      // The memory counts even when the summary part of the answer does not: that part is then asked for alone.
      let told = null;
      try { told = readStoryPart(t, part); } catch { /* asked for alone */ }
      return { memory, part: told && !storyGap(told, part) ? told : null };
    },
  );
}

// ---------- The whole story, in parts ----------
// Each part says what it is about in one line and lists its points with the number of the
// message they come from, so a made-up point is caught and a skipped stretch can be seen.
const partForm = ({ from, to }) =>
  '<part title="One line, under 20 words: what this part of the story comes down to.">\n' +
  `- #${from} A point, with names: what happened, was said, promised, decided, found out, given or lost, or how someone's feelings turned.\n` +
  "</part>\n" +
  `Write 4 to 12 points, in order, one thing per point, clear about who did it and to whom (who gave what to whom, who told whom). Each starts with the number of the message it comes from, between #${from} and #${to}. ` +
  "Leave out small talk, but never a name that was given to a person, animal, place or thing, what someone told about their past or their work, a lie, a promise, a secret, an injury, a gift, a fight, a first time or a change between them. Keep the exact words, in single quotes, when someone is called something, or makes a vow, a threat, a confession or a whisper. Cover the last messages as fully as the first. Only what the messages say. Use the names, and he or she for someone only where the messages do.";

export async function summarizePart({ bot, model = "", names, lines, from, to, before = "", truths = [], signal }) {
  const system =
    `You write the summary of a long roleplay between ${names.user} and ${names.char}, one part at a time. ` +
    "A writer will rely on it to get the past right, so it must be exact and miss nothing that matters. Past tense, plain words, no commentary. Answer with ONLY this:\n" + partForm({ from, to });
  const user = `${truths.length ? `Checked by ${names.user} and true. Where a message disagrees, that message was a mistake, so write what is true:\n${truths.map((t) => `- ${t}`).join("\n")}\n\n` : ""}${before ? `What came before:\n${before}\n\n` : ""}Messages #${from} to #${to}:\n\n${lines}`;
  const messages = [{ role: "system", content: system }, { role: "user", content: user }];
  const opts = { bot, model, maxTokens: 1200, temperature: 0.2, signal };
  const part = await askFor(messages, opts, (t) => readStoryPart(t, { from, to }));
  const gap = storyGap(part, { from, to });
  if (!gap) return part;
  // Over half of it went by without a point: ask about that stretch once. Nothing there is an answer too.
  const more = await ask([...messages,
    { role: "assistant", content: part.points.map((p) => `- #${p.at} ${p.text}`).join("\n") },
    { role: "user", content: `There is no point between #${gap[0]} and #${gap[1]}. Read those messages again. If something there matters, answer with only those points, in the same form. If not, answer none.` }], opts);
  try {
    const extra = readStoryPart(`<part title="${part.title.replace(/"/g, "'")}">${more.replace(/<\/?part\b[^>]*>/gi, "")}</part>`, { from: gap[0], to: gap[1] });
    return { title: part.title, points: [...part.points, ...extra.points].sort((a, b) => a.at - b.at) };
  } catch { return part; }
}

// "Wrong memory": what the person says is off, checked against lines from the story itself.
// Every fact must name the line that proves it (see parseMemoryCheck in chat/evidence.js).
export async function checkMemory({ bot, model = "", names, claim, reply = "", memories = [], evidence, story = "", signal }) {
  const system =
    `You check what ${names.char} remembers against the real story of a roleplay between ${names.user} and ${names.char}. ` +
    `${names.user} says a reply got something wrong. Use ONLY the numbered story lines as proof. A later line outranks an earlier one when the story moved on. ` +
    "Never guess and never use the wrong reply as proof. Answer with ONLY this XML:\n" +
    "<verdict>found or not_found</verdict>\n" +
    '<fact proof="#12,#40">What is true, as one plain sentence with names, that can be understood on its own.</fact>\n' +
    '<memory id="memory_id" verdict="agrees or contradicts" />\n' +
    "<note>One short sentence on what was mixed up.</note>\n" +
    "Give 1 to 3 <fact> tags. proof lists the exact line labels, such as #12 or F12. Then go through the listed memories from first to last and give one <memory> tag for EVERY one that speaks about this point, often more than one: agrees when it says the same as the true fact, contradicts when it cannot be true together with that fact. A memory that repeats the mistake must be in there as contradicts. Judge the memory itself, not the reply. Leave out memories about other things. " +
    "If the lines do not settle it, answer not_found with no <fact> and say in <note> what is missing.";
  const user = [
    `What ${names.user} says is wrong:\n${claim}`,
    reply ? `The reply that got it wrong:\n${clip(reply, 1500)}` : "",
    `What ${names.char} remembers now:\n${memories.length ? memories.map((m) => `[${m.id}] ${m.text}`).join("\n") : "(nothing)"}`,
    story && `Summary of the whole story, in order (to see what came first; it is not proof):\n${clip(story, 9000)}`,
    `Story lines:\n\n${evidence}`,
    memories.length ? "Judge every remembered item on this point, those that repeat the mistake too." : "",
  ].filter(Boolean).join("\n\n");
  return askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 500, temperature: 0.1, signal }, (t) => needTag(t, "verdict"));
}

// One part of a full read: only the labels of the lines that matter come back.
export async function pickStoryLines({ bot, model = "", names, claim, lines, signal }) {
  const system =
    `You search the story of a roleplay between ${names.user} and ${names.char} for lines that show whether something is true. ` +
    "The wording may be quite different, so go by meaning. Answer with ONLY the labels of the lines that matter, at most 8, separated by commas, such as #12, #40. If none do, answer none.";
  return askFor([{ role: "system", content: system }, { role: "user", content: `Looking for:\n${claim}\n\nStory lines:\n\n${lines}` }],
    { bot, model, maxTokens: 120, temperature: 0, signal }, readLineLabels);
}

// Transient Scene Director: lightweight ~120-token pre-pass outputting 4 tactical cues
// injected at Depth 0 for the main reply ONLY and discarded immediately (never persisted).
// Mode-aware: directs physical blocking in Story mode, vocal subtext/rhythm in Chat mode.
export function buildSceneDirectorPrompt({
  names, sessionMemory, voiceAnchor = [], recentLines = "", userMessage = "", texting = false, directorPrompt = "",
}) {
  const stateXml = formatWorldStateXML(sessionMemory, names, { applyMacrosFn: applyMacros });
  const mindXml = formatCharacterMindXML(sessionMemory, names, { applyMacrosFn: applyMacros });
  const banned = sessionMemory?.world_state?.banned_tics ?? [];
  const custom = String(directorPrompt ?? "").trim();
  const isDefault = !custom || custom === DEFAULT_DIRECTOR_PROMPT.trim();
  let system;
  if (isDefault) {
    system = texting
      ? `You are a concise Scene Director preparing ${names.char}'s next reply to ${names.user} in Chat (dialogue-only) mode. ` +
        "Do NOT write dialogue or prose. Output ONLY 4 ultra-brief tactical cues in this exact XML (under 110 words total):\n" +
        "<director_note>\n" +
        "<goal>Character's immediate unspoken objective in this turn (1 short phrase).</goal>\n" +
        "<hidden>What they hold back, conceal, or refuse to admit aloud.</hidden>\n" +
        "<blocking>Vocal pacing, interruption, or conversational pivot (dialogue only, no stage directions).</blocking>\n" +
        "<fresh_detail>One sharp verbal angle or specific callback that strictly avoids any banned tics.</fresh_detail>\n" +
        "</director_note>"
      : applyMacros(DEFAULT_DIRECTOR_PROMPT, names);
  } else {
    system = applyMacros(custom, names);
    if (texting) {
      system += "\n\nMode note: This conversation is currently in Chat (dialogue-only) mode. Keep cues focused on spoken cadence, vocal pacing, or conversational pivots with no physical stage directions.";
    }
  }
  const user = [
    stateXml ? `Current state:\n${stateXml}` : "",
    mindXml ? `Character private mind:\n${mindXml}` : "",
    banned.length ? `Banned tics to strictly avoid: ${banned.join("; ")}` : "",
    voiceAnchor.length ? `Character voice cadence reference:\n${voiceAnchor.map((l) => `- ${applyMacros(l, names)}`).join("\n")}` : "",
    recentLines ? `Recent turns:\n${clip(recentLines, 3200)}` : "",
    userMessage ? `Latest input from ${names.user}:\n${clip(userMessage, 1000)}` : "",
  ].filter(Boolean).join("\n\n");
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

export async function runSceneDirector({
  bot, model = "", names, sessionMemory, voiceAnchor = [], recentLines, userMessage = "", texting = false, directorPrompt = "", signal,
}) {
  const messages = buildSceneDirectorPrompt({
    names, sessionMemory, voiceAnchor, recentLines, userMessage, texting, directorPrompt,
  });
  const raw = await ask(messages, { bot, model, maxTokens: 160, temperature: 0.45, signal });
  const note = parseDirectorNote(raw);
  const custom = String(directorPrompt ?? "").trim();
  return note?.note && (isRefusal(raw) || !custom || custom === DEFAULT_DIRECTOR_PROMPT.trim()) ? null : note;
}

// Optional 1-click AI extraction of 3 peak Voice Anchor lines for the Character Editor.
export async function extractVoiceAnchorAI({ bot, model = "", names, signal }) {
  const system =
    `Extract or distill exactly 3 short, high-signal Voice Anchor lines that lock in ${names.char}'s authentic cadence for long roleplays. ` +
    "Return JSON only: an array of 3 strings:\n" +
    '1. Peak deflection, dismissal, or signature verbal cadence in {{char}}\'s exact voice.\n' +
    '2. A grounded physical beat in *asterisks* showing guarded pride, mannerism, or tension without speeches.\n' +
    '3. A blunt, unpolished line showing how {{char}} speaks under pressure.\n' +
    "Keep each line under 200 characters. Prefer exact lines from the example dialogue when strong; otherwise write faithful lines matching the definition. Keep {{user}} macro if used.";
  const source = [
    bot.examples?.trim() && `Example dialogue:\n${clip(bot.examples, 4000)}`,
    bot.greeting?.trim() && `Opening greeting:\n${clip(bot.greeting, 1200)}`,
    bot.description?.trim() && `Character definition:\n${clip(bot.description, 3000)}`,
    bot.personality?.trim() && `Personality:\n${clip(bot.personality, 800)}`,
  ].filter(Boolean).join("\n\n");
  if (!source) throw new Error("Add a definition or example dialogue first.");
  const list = await askFor(
    [{ role: "system", content: system }, { role: "user", content: source }],
    { bot, model, maxTokens: 360, temperature: 0.35, signal },
    parseJSON,
  );
  if (!Array.isArray(list)) throw new Error("The model did not return 3 voice lines.");
  const clean = normalizeVoiceAnchor(list);
  if (!clean.length) throw new Error("Could not extract any voice lines.");
  return clean;
}

// ---------- Canon sheet ----------
// Boils chosen web search results down into a short sheet of checked facts
// and rules. It is built once, read by the person, and then sent with every
// reply, so it stays short and only states what the sources support.
export const CANON_MAX = 4000;
export async function writeCanonSheet({ bot, model = "", sources, focus = "", signal }) {
  const name = bot.name || "the character";
  const system =
    `You write a canon sheet for ${name}, used to keep a roleplay character accurate. ` +
    "Use only facts the sources support; when sources disagree, prefer the most authoritative and leave out what is unclear. " +
    "Never invent facts. Leave out plot spoilers past the character's introduction unless the focus asks for them. " +
    "Write plain text, 200 to 450 words, with exactly these headings, each on its own line, followed by short lines that start with \"- \":\n" +
    "Core facts\nPersonality\nHow they speak\nRelationships\nNever\n" +
    "Core facts: identity, age or era, role, abilities, appearance markers. How they speak: tone, forms of address, verbal habits, words they would never use. " +
    "Never: hard rules that would break the character (for example a title they always use, or a thing they would never do). " +
    "Use {{user}} for the person they talk to. No intro, no notes, no sources list.";
  const user = [
    `Character: ${name}${bot.series ? ` (${bot.series})` : ""}`,
    focus.trim() && `Focus: ${focus.trim()}`,
    bot.description?.trim() && `Current definition (may be thin or wrong; the sources win when they disagree):\n${clip(bot.description, 2500)}`,
    sourcesText(sources),
  ].filter(Boolean).join("\n\n");
  return askFor([{ role: "system", content: system }, { role: "user", content: user }],
    { bot, model, maxTokens: 1200, temperature: 0.2, signal }, (t) => {
      const sheet = unwrap(t).slice(0, CANON_MAX);
      if (!/core facts/i.test(sheet) || sheet.length < 80) throw new Error("it must use the headings Core facts, Personality, How they speak, Relationships and Never.");
      return sheet;
    });
}

// ---------- Lore suggestions ----------

export async function suggestLore({ bot, model = "", names, lines, existing, signal }) {
  const system =
    "You maintain a lorebook for a roleplay. Read the chat and propose new lore entries for lasting facts that came up: " +
    "places, people, groups, objects, events, rules of the world. Skip small talk and anything already covered by an existing title. " +
    "Answer with JSON only: an array of at most 6 objects with keys " +
    '"title" (short), "category" (one of Place, Person, Group, Object, Event, Rule, Other), ' +
    '"keywords" (2 to 5 lowercase words or names that would appear in text about it), and "content" (2 to 4 factual sentences). ' +
    "Return [] if nothing is worth saving.";
  const user = `Existing lore titles: ${existing.length ? existing.join(", ") : "none"}\n\nChat between ${names.user} and ${names.char}:\n\n${lines}`;
  return askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 1400, signal }, (t) => loreList(parseJSON(t)));
}

const LORE_CATEGORIES = ["Place", "Person", "Group", "Object", "Event", "Rule", "Other"];
function loreList(list) {
  if (!Array.isArray(list)) throw new Error("The model did not return a list of entries.");
  return list
    .filter((e) => e && typeof e.title === "string" && typeof e.content === "string" && e.title.trim() && e.content.trim())
    .map((e) => ({
      title: e.title.trim().slice(0, 80),
      category: LORE_CATEGORIES.includes(e.category) ? e.category : "Other",
      keywords: (Array.isArray(e.keywords) ? e.keywords : String(e.keywords ?? "").split(","))
        .map((k) => String(k).trim().toLowerCase()).filter(Boolean).slice(0, 6),
      content: e.content.trim(),
    }));
}

// Web sources as the model reads them: numbered, with the summary written for models.
const sourcesText = (sources) => "Sources:\n" + sources.map((s, i) => `[${i + 1}] ${s.title}${s.site ? ` · ${s.site}` : ""}\n${s.summary || s.snippet}`).join("\n\n");

// ---------- World lorebook from the web ----------
// Lasting facts about a world, from pages the person picked. Entries are
// only sent when their keywords come up, so a big book costs nothing per reply.
export async function writeLoreEntries({ world, sources, focus = "", existing = [], model = "", signal }) {
  const system =
    `You build a lorebook for roleplay stories set in ${world || "this world"}. Using only facts the sources support, ` +
    "write 5 to 15 entries for lasting facts a story might touch: places, groups and factions, notable people, objects, " +
    "terms and rules of the world, and key events. Each entry stands on its own. Leave out the main characters' personal " +
    "details unless the focus asks for them, and leave out spoilers the focus rules out. Never invent facts. " +
    "Answer with JSON only: an array of objects with keys " +
    '"title" (short, the usual name), "category" (one of Place, Person, Group, Object, Event, Rule, Other), ' +
    '"keywords" (2 to 5 lowercase words or names a story would use when it comes up, including other names for it), and ' +
    '"content" (2 to 4 factual sentences, written as facts of the world in present tense, never "according to the wiki"). ' +
    "Skip anything already covered by an existing title.";
  const user = [
    `World: ${world}`,
    focus.trim() && `Focus: ${focus.trim()}`,
    `Existing titles: ${existing.length ? existing.slice(0, 200).join(", ") : "none"}`,
    sourcesText(sources),
  ].filter(Boolean).join("\n\n");
  const list = await askFor([{ role: "system", content: system }, { role: "user", content: user }],
    { model, maxTokens: 3200, temperature: 0.25, signal }, (t) => loreList(parseJSON(t)));
  const have = new Set(existing.map((t) => t.toLowerCase()));
  const out = list.filter((e) => !have.has(e.title.toLowerCase()));
  if (!out.length) throw new Error(list.length ? "Everything it found is already in your lore." : "The model found nothing to save. Try other pages.");
  return out.slice(0, 15);
}

// ---------- Bot drafting ----------

export async function draftBot({ idea, signal }) {
  const system =
    "You write character definitions for a roleplay site. From the idea given, create one original character. " +
    "Answer with JSON only, an object with these string keys: " +
    '"name"; "tagline" (one line, under 120 characters); "tags" (3 to 6 comma-separated lowercase tags); ' +
    '"description" (the core definition: who they are, history, how they think, how they talk, and 4 to 6 behaviour rules, written with {{char}} and {{user}}, 200 to 350 words, plain text with short sections); ' +
    '"personality" (a short trait list); "scenario" (where and how the first scene starts, 1 to 3 sentences, using {{user}}); ' +
    '"greeting" (the opening message in {{char}}\'s voice, 60 to 150 words, actions in *asterisks*); ' +
    '"examples" (two short example exchanges, each starting with <START>, lines prefixed {{user}}: and {{char}}:); ' +
    '"bondKind" (how a relationship with {{user}} would grow: one of affection, romance, rivalry, loyalty, fear). ' +
    "Give the character a specific voice, a contradiction, and a flaw. Avoid generic traits. Do not write for {{user}} beyond the examples.";
  return askFor([{ role: "system", content: system }, { role: "user", content: `Idea: ${idea}` }], { maxTokens: 2200, temperature: 0.8, signal }, (t) => draftFields(parseJSON(t)));
}

function draftFields(draft) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) throw new Error("The model did not return a character.");
  const str = (v) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v.trim() : "");
  return {
    name: str(draft.name), tagline: str(draft.tagline).slice(0, 140), tags: str(draft.tags),
    description: str(draft.description), personality: str(draft.personality), scenario: str(draft.scenario),
    greeting: str(draft.greeting), examples: str(draft.examples),
    bondKind: ["affection", "romance", "rivalry", "loyalty", "fear"].includes(draft.bondKind) ? draft.bondKind : "",
  };
}

// An existing character from a story, written from web pages the person
// picked rather than invented: the same fields as a draft, plus the series
// and three voice lines for the Voice Anchor.
export async function draftCanonBot({ who, sources, focus = "", signal }) {
  const system =
    "You write a roleplay character definition for an existing character from a story, faithful to the sources. " +
    "Use only what the sources support; where they are silent, stay general instead of inventing. " +
    "Leave out spoilers the focus rules out. Answer with JSON only, an object with these keys: " +
    '"name" (their usual full name); "series" (the work they come from, as fans write it); ' +
    '"tagline" (one line, under 120 characters); "tags" (3 to 6 comma-separated lowercase tags); ' +
    '"description" (who they are, their history up to the chosen point, how they think and talk, and 4 to 6 behaviour rules, ' +
    "written with {{char}} and {{user}}, 250 to 400 words, plain text with short sections); " +
    '"personality" (a short trait list); "scenario" (a first scene with {{user}} that fits canon, 1 to 3 sentences; ' +
    "{{user}} is someone new to them unless the focus says otherwise); " +
    '"greeting" (the opening message in {{char}}\'s voice, 60 to 150 words, actions in *asterisks*); ' +
    '"examples" (two short example exchanges, each starting with <START>, lines prefixed {{user}}: and {{char}}:); ' +
    '"voice" (an array of exactly 3 short lines in their exact cadence: a signature line, a *physical beat*, and how they speak under pressure); ' +
    '"bondKind" (one of affection, romance, rivalry, loyalty, fear).';
  const user = [`Character: ${who}`, focus.trim() && `Focus: ${focus.trim()}`, sourcesText(sources)].filter(Boolean).join("\n\n");
  const raw = await askFor([{ role: "system", content: system }, { role: "user", content: user }], { maxTokens: 3200, temperature: 0.35, signal }, parseJSON);
  const out = draftFields(raw);
  if (!out.description) throw new Error("The model did not write a definition. Try again, or pick different pages.");
  return {
    ...out,
    series: typeof raw.series === "string" ? raw.series.trim().slice(0, 80) : "",
    voice: normalizeVoiceAnchor(Array.isArray(raw.voice) ? raw.voice : []),
  };
}

// ---------- Pasted definitions ----------
// Text copied from another site's character page. Labelled text ("Scenario:",
// "First message:") is split here without the model; otherwise the model
// sorts it into fields, copying rather than rewriting.

const FIELD_LABELS = [
  ["name", /^(name|character name|char(?:acter)?'?s? name)$/],
  ["tagline", /^(tagline|tag line|short description|summary)$/],
  ["personality", /^(personality|traits|personality summary)$/],
  ["scenario", /^(scenario|setting|world scenario)$/],
  ["greeting", /^(first message|greeting|intro(?:duction)?|opening(?: message)?|initial message|first mes)$/],
  ["examples", /^(example dialogues?|examples?|example messages|dialogue examples|example chats?|mes example)$/],
  ["description", /^(description|definition|character definition|persona|character|about|bio|char persona)$/],
];
const FIELDS = ["name", "tagline", "description", "personality", "scenario", "greeting", "examples"];

export function splitLabelled(text) {
  const out = Object.fromEntries(FIELDS.map((k) => [k, ""]));
  let field = null;
  let found = 0;
  const seen = new Set();
  for (const line of String(text).replace(/\r\n?/g, "\n").split("\n")) {
    // "Scenario:", "## Scenario", "**First message:**", "[Personality]"
    const m = line.match(/^\s*(?:#{1,4}\s*)?(?:\*\*|\[)?\s*([A-Za-z' ]{3,30})\s*(?:\*\*|\])?\s*[:：]?\s*(?:\*\*)?\s*(.*)$/);
    const label = m && (/[:：\]]|\*\*|^\s*#/.test(line) || !m[2]) ? m[1].trim().toLowerCase() : "";
    const hit = label && FIELD_LABELS.find(([, re]) => re.test(label));
    if (hit && !seen.has(hit[0])) {
      field = hit[0]; seen.add(field); found++;
      if (m[2].trim()) out[field] += `${m[2].trim()}\n`;
      continue;
    }
    if (field) out[field] += `${line}\n`;
    else out.description += `${line}\n`;
  }
  for (const k of FIELDS) out[k] = out[k].trim();
  return found >= 2 ? out : null;
}

const squash = (s) => String(s).replace(/\s+/g, " ").trim().toLowerCase();

export async function sortDefinition({ text, signal }) {
  const local = splitLabelled(text);
  if (local) return { ...local, reworded: [], byModel: false };
  const system =
    "You sort a character definition, copied from a roleplay site, into fields. " +
    "Copy the text exactly, word for word: do not summarise, rewrite, translate, fix or add anything. " +
    "Every part of the text goes into exactly one field; anything that fits no other field goes into description. " +
    "Keep {{char}}, {{user}}, <START> and formatting as they are. " +
    "Answer with JSON only, an object with these string keys (empty string when absent): " +
    '"name"; "tagline" (only if the text has a one-line summary); "description" (who the character is); ' +
    '"personality" (only a separate trait list); "scenario" (the situation the chat starts in); ' +
    '"greeting" (the first message, in the character\'s voice); "examples" (example dialogue).';
  const maxTokens = Math.min(16000, Math.ceil(String(text).length / 3) + 600);
  const d = await askFor([{ role: "system", content: system }, { role: "user", content: text }], { maxTokens, temperature: 0, signal, keepDashes: true }, parseJSON);
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("The model did not return the fields.");
  const out = Object.fromEntries(FIELDS.map((k) => [k, typeof d[k] === "string" ? d[k].trim() : ""]));
  // A field is reworded when its start or end is not in the pasted text.
  const src = squash(text);
  const reworded = FIELDS.filter((k) => {
    const v = squash(out[k]);
    return v.length > 20 && !(src.includes(v.slice(0, 40)) && src.includes(v.slice(-40)));
  });
  return { ...out, reworded, byModel: true };
}

// ---------- Character check ----------

export async function checkCharacter({ bot, model = "", names, reply, context, worldStateXml = "", voiceAnchorXml = "", memories = [], story = "", told = "", signal }) {
  const definition = applyMacros([bot.description, bot.personality && `Personality: ${bot.personality}`].filter(Boolean).join("\n\n"), names);
  const canon = bot.canon?.trim() ? applyMacros(bot.canon, names) : "";
  const system =
    `You are an editor checking whether a roleplay reply stays true to ${names.char}. ` +
    "Compare the reply with the character definition, the canon sheet if there is one (checked facts and rules that win over the definition), " +
    "active world state, what has happened in the story, and the recent context. Flag only real breaks: out-of-character behaviour or voice, breaking a canon rule, " +
    `getting something that happened in the story wrong or forgetting it when the scene turns on it, contradicting established facts, speaking or acting for ${names.user}, or mentioning being an AI. Do not flag style preferences. ` +
    "You see a summary and some lines of the story, not all of it: a detail that is missing from them may well have happened, so it is never an issue. Flag a fact only when something you were given says the opposite, and name what says so. " +
    'Answer with JSON only: {"ok": true or false, "issues": [short strings, at most 4], "fix": "one sentence on how to fix it, or empty"}.';
  const user = [
    `Character definition:\n${clip(definition, 6000)}`,
    canon && `Canon sheet:\n${clip(canon, 4000)}`,
    voiceAnchorXml && `Voice Anchor (target cadence):\n${voiceAnchorXml}`,
    story && `The story so far, in order:\n${clip(story, 9000)}`,
    memories.length && `Facts from the story:\n${memories.map((x) => `- ${x.text}`).join("\n")}`,
    told && `Original lines from earlier that it may refer to:\n${told}`,
    worldStateXml && `Current state ledger:\n${worldStateXml}`,
    `Recent context:\n${clip(context, 3000)}`,
    `Reply to check:\n${reply}`,
  ].filter(Boolean).join("\n\n");
  const out = await askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 500, temperature: 0.2, signal }, (t) => readVerdict(parseJSON(t)));
  const issues = (Array.isArray(out?.issues) ? out.issues : []).map((s) => sanitizeDashes(String(s))).filter((s) => s && !onlyMissing(s)).slice(0, 4);
  // Every complaint was about something it had simply not been shown: nothing is wrong.
  return { ok: !issues.length && (out?.ok !== false || !!out?.issues?.length), issues, fix: typeof out?.fix === "string" ? sanitizeDashes(out.fix) : "" };
}

// ---------- Story check, before a reply is shown ----------
// Finds what a reply gets wrong about the past. readMistakes (guard.js) holds each finding to its proof.
export async function checkStory({ bot, model = "", names, reply, asked = "", evidence, known = "", signal }) {
  const card = applyMacros([bot.description, bot.canon].filter((t) => t?.trim()).join("\n\n"), names);
  const system =
    `You check one new reply by ${names.char} in a roleplay with ${names.user} for mistakes about the past. Lines start with their number, such as #12.\n` +
    'A mistake is a statement in the reply about what already happened, was said, was given, or is established, that is:\n' +
    `- "contradicts": something you are shown says otherwise. Check who did it and to whom: saying ${names.char} gave a thing that ${names.user} gave is a mistake.\n` +
    `- "invented": it gives a name for a person, place or thing of their shared past that stands nowhere in what you are shown.\n` +
    `Not a mistake: anything that happens now in the reply, moods, guesses, small details of the scene, ${names.char}'s own memories from before they met, looser words for the same thing, and dodging, forgetting, refusing or hiding something, which ${names.char} may do. ` +
    `${names.char} only knows what ${names.char} saw or was told: not knowing what ${names.user} kept secret, or what was said without ${names.char} there, is never a mistake. ` +
    "You are not shown everything: a detail that is only missing is not a mistake. Most replies have none.\n" +
    (asked ? `First work out from what you are shown what the true answer is to what ${names.user} just said or asked about the past, and write it in "answer" (empty if nothing was asked about the past or it is not shown). ` +
      `If the reply answers something else as if it were the truth, that is a mistake too. Not answering is not. ` : "") +
    'Answer with JSON only: {"answer": "the true answer, or empty", "mistakes": [{"quote": "the wrong words, copied exactly from the reply", "kind": "contradicts" or "invented", "truth": "only the one fact these words get wrong, as it really was: one short sentence with names", "proof": "#12"}]}. ' +
    'proof is the line number or memory id that shows it, or card. No mistakes: an empty list.';
  const user = [card && `The character card:\n${clip(card, 2500)}`, evidence.text, asked && `What ${names.user} just said:\n${clip(asked, 1200)}`, `The reply to check:\n${reply}`].filter(Boolean).join("\n\n");
  return askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 500, temperature: 0, signal },
    (t) => readMistakes(parseJSON(t), { reply, shown: [...evidence.shown, "card"], known: `${known}\n${card}\n${evidence.text}` }));
}

// A second look at each finding with only the lines that prove it, where a slip of the first one shows:
// a truth the line does not say, looser words taken for a mistake, or a secret the character cannot know.
export async function confirmMistakes({ bot, model = "", names, mistakes: found, evidence, signal }) {
  // A made-up name was already looked for in the whole chat (readMistakes).
  const made = found.filter((x) => x.invented), mistakes = found.filter((x) => !x.invented);
  if (!mistakes.length) return made;
  const system =
    `An editor says that a reply by ${names.char} gets the story wrong. Judge each finding on its source lines alone, strictly. For each one say:\n` +
    '"supported": true if the source lines show the main point of what the editor calls true, with the same people doing it to the same people. False if they show someone else doing it.\n' +
    '"conflict": true if the words of the reply cannot be true together with that, or give another answer as the truth. Looser words for the same thing are no conflict.\n' +
    `"knows": false only if the source lines show that ${names.user} hid it from ${names.char}, or that it was whispered, thought, or said to someone else without ${names.char}. Otherwise true.\n` +
    'Answer with JSON only: {"findings": [{"n": 1, "supported": true, "conflict": true, "knows": true}]}.';
  const user = mistakes.map((x, i) => `Finding ${i + 1}\nThe reply says: ${x.quote}\nThe editor says is true: ${x.truth}\nSource lines:\n${evidence.source(x) || "(the character card)"}`).join("\n\n");
  const list = await askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 300, temperature: 0, signal }, (t) => {
    const got = parseJSON(t)?.findings;
    if (!Array.isArray(got)) throw new Error('it must be one JSON object with the list "findings".');
    return got;
  });
  return [...made, ...mistakes.filter((x, i) => {
    const f = list.find((y) => Number(y?.n) === i + 1);
    return f && f.supported === true && f.conflict === true && f.knows === true;
  })];
}

// Changes only the sentences that are wrong, in the character's voice.
export async function fixStory({ bot, model = "", names, reply, mistakes, signal }) {
  const system =
    `You correct one reply by ${names.char} in a roleplay. Rewrite only the sentences that hold a listed mistake, so they agree with what is true, in ${names.char}'s own voice and with the same mood. ` +
    "A mistake may run into the sentence after it: change that too if it no longer makes sense. Copy every other sentence exactly, and never swap who does what in it, with the same formatting (*actions*, quotes, paragraphs). " +
    `Make the smallest change that puts it right: a few words where that is enough, about as long as before, as something ${names.char} would say aloud, never a summary of the facts. Use only what is listed as true. If a name was made up, leave the name out. ${names.char} speaks naturally and never mentions a mistake or a correction. Reply with the full corrected text only.`;
  const user = `Mistakes:\n${mistakes.map((x) => `- Wrong: ${x.quote}\n  True: ${x.truth}`).join("\n")}\n\nThe reply:\n${reply}`;
  return askFor([{ role: "system", content: system }, { role: "user", content: user }],
    { bot, model, maxTokens: Math.min(8000, Math.ceil(reply.length / 3) + 400), temperature: 0.4, signal, prose: true },
    (t) => readRewrite(t, { source: reply, phrases: mistakes.map((x) => x.quote) }));
}

// ---------- Character Core ----------
// Drafts the Character Core (who they are, in a few labelled lines) from the card.
export async function draftCharacterCore({ bot, model = "", names, signal }) {
  const definition = applyMacros([
    bot.description, bot.personality && `Personality: ${bot.personality}`, bot.scenario && `Scenario: ${bot.scenario}`,
    bot.examples && `Example dialogue:\n${bot.examples}`,
  ].filter(Boolean).join("\n\n"), names);
  if (!definition.trim()) throw new Error("Add a description or personality first.");
  const system =
    `From this character definition, write ${names.char}'s core in third person, in 5 short lines, each starting with its label:\n` +
    `Does: what ${names.char} does, shown as habits and reactions (for example "Changes the subject when thanked"), never a list of adjectives.\n` +
    `Wants: what ${names.char} is after.\n` +
    `Won't say, even when pushed: the one thing ${names.char} keeps back, even when the scene pushes for it.\n` +
    `Never: what ${names.char} would never do.\n` +
    `Speech: how ${names.char} talks, with one verbal habit.\n` +
    "Use only what the definition says or clearly shows; invent nothing. If the definition gives nothing for a label, leave that label out. " +
    "Under 100 words in total. Plain text, one line per label, no markdown.";
  const text = await askFor([{ role: "system", content: system }, { role: "user", content: clip(definition, 9000) }],
    { bot, model, maxTokens: 300, temperature: 0.3, signal }, (t) => {
      if ((t.match(/^[-*•\s]*\**(?:Does|Wants|Won.t say|Never|Speech)\b/gim) ?? []).length < 2) throw new Error("it must be lines that start with Does, Wants, Won't say, Never and Speech.");
      return unwrap(t);
    });
  return sanitizeDashes(String(text ?? "")).split(/\n+/).map((l) => l.replace(/^[-*•\s]+/, "").trim()).filter(Boolean).slice(0, 6).join("\n");
}

// ---------- Phrases to avoid ----------
// Rewrites only the sentences that use a listed phrase; everything else stays word for word.
export async function rewriteAvoiding({ bot, model = "", text, phrases, signal }) {
  const system =
    "You are a careful prose editor. Rewrite only the sentences that contain one of the listed phrases, " +
    "so they say the same thing in fresher words without any listed phrase or a close variant. " +
    "Copy every other sentence exactly, word for word, with the same formatting (*actions*, quotes, paragraphs). " +
    "Do not add, remove or reorder anything else. Reply with the full rewritten text only, no notes.";
  const user = `Phrases to remove:\n${phrases.map((p) => `- ${p}`).join("\n")}\n\nText:\n${text}`;
  return askFor([{ role: "system", content: system }, { role: "user", content: user }],
    { bot, model, maxTokens: Math.min(8000, Math.ceil(text.length / 3) + 400), temperature: 0.5, signal, prose: true }, (t) => readRewrite(t, { source: text, phrases }));
}

// ---------- Reply suggestions ----------

export function buildSuggestRepliesPrompt({
  bot, names, persona = "", lines = "", chat = null, personaObj = null,
  settings = null, sessionMemory = null, nameOf = null,
}) {
  const slice = chat || sessionMemory
    ? buildAntiDriftContextSlice(chat ?? { messages: [] }, bot, {
        settings,
        persona: personaObj ?? { name: names?.user || "User", description: persona },
        sessionMemory,
        mode: "suggest",
      })
    : null;
  const antiDrift = !!slice?.antiDrift;
  const resolvedNames = slice?.names ?? names;
  const personaText = (persona || personaObj?.description || "").trim();
  const recentLines = antiDrift && chat
    ? transcript(slice.recentMessages, nameOf ?? slice.nameOf, resolvedNames)
    : lines;
  const banned = slice?.bannedTics ?? [];
  const system = [
    `You help ${resolvedNames.user} decide what to do next in a roleplay with ${resolvedNames.char}. ` +
    `Offer three clearly different options for ${resolvedNames.user}'s next message: for example one bold, one careful, one that changes direction. ` +
    `Each must fit ${resolvedNames.user}'s personality and react strictly to ${resolvedNames.char}'s latest message in the current physical room and timeline. Never write ${resolvedNames.char}'s words. ` +
    'Answer with JSON only: an array of 3 objects with "label" (2 to 5 words, an action, e.g. "Call her bluff") and ' +
    `"text" (the full message in ${resolvedNames.user}'s voice, 1 to 3 sentences, actions in *asterisks*).`,
    antiDrift && banned.length
      ? `Avoid repeating these overused phrases or stale gestures from recent turns: ${banned.join("; ")}.`
      : "",
    DASH_HYGIENE_RULE,
  ].filter(Boolean).join("\n\n");
  const user = [
    personaText && `<persona name="${resolvedNames.user}">\n${personaText}\n</persona>`,
    antiDrift && slice.worldStateXml ? slice.worldStateXml : "",
    `Recent chat:\n\n${recentLines}`,
  ].filter(Boolean).join("\n\n");
  return { messages: [{ role: "system", content: system }, { role: "user", content: user }], slice };
}

export async function suggestReplies({
  bot, model = "", names, persona = "", lines = "", chat = null, personaObj = null,
  settings = null, sessionMemory = null, nameOf = null, signal,
}) {
  const { messages } = buildSuggestRepliesPrompt({ bot, names, persona, lines, chat, personaObj, settings, sessionMemory, nameOf });
  const list = await askFor(messages, { bot, model, maxTokens: 800, temperature: 0.9, signal }, (t) => {
    const got = parseJSON(t);
    if (!Array.isArray(got) || !got.some((o) => typeof o?.text === "string" && o.text.trim())) throw new Error('it must be a JSON array of 3 objects with "label" and "text".');
    return got;
  });
  return list
    .filter((o) => o && typeof o.text === "string" && o.text.trim())
    .slice(0, 3)
    .map((o) => ({
      label: clip(sanitizeDashes(String(o.label || o.text).trim()), 40),
      text: sanitizeDashes(o.text.trim()),
    }));
}

// ---------- Translation ----------

export async function translate({ text, to, bot, model = "", signal }) {
  const system =
    `Translate the user's text into ${to}. Keep the meaning, tone and formatting exactly: *asterisk actions*, "quotes", ` +
    "names, line breaks and markdown. Do not add notes, explanations or quotation marks around the result. Output only the translation.";
  return askFor([{ role: "system", content: system }, { role: "user", content: text }], { bot, model, maxTokens: Math.max(1600, Math.ceil(text.length / 2)), temperature: 0.2, signal }, (t) => readTranslation(t, { source: text }));
}

// ---------- Scene tracker ----------

const SCENE_LABELS = ["Location", "Time", "Present", "Mood", "Appearance", "Holding"];
// extra: more lines this bot tracks, such as Sanity or Inventory.
export async function updateScene({ bot, model = "", names, previous, lines, worldStateXml = "", extra = [], signal }) {
  const wanted = [...SCENE_LABELS, ...extra];
  const labels = wanted.map((l) => `"${l}:"`).join(", ");
  const system =
    `You track the current state of a roleplay scene between ${names.user} and ${names.char}. ` +
    "From the active state and the latest messages, write the state as it is now. Use exactly these lines, " +
    `each starting with its label: ${labels}. ` +
    "Keep each line short. Carry details forward unless the messages change them. Write unknown if nothing is known. No other text.";
  const user = [
    worldStateXml && `Active state ledger:\n${worldStateXml}`,
    previous?.trim() && `Previous state:\n${previous.trim()}`,
    `Latest messages:\n\n${lines}`,
  ].filter(Boolean).join("\n\n");
  return askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 400 + extra.length * 40, temperature: 0.2, signal }, (t) => readScene(t, { labels: wanted, previous: previous ?? "" }));
}

// ---------- Recap ----------

export async function recap({ bot, model = "", names, memory = "", worldStateXml = "", lines, signal }) {
  const system =
    `Write a short "previously on" recap of a roleplay between ${names.user} and ${names.char}, to help ${names.user} pick the story back up. ` +
    `Two to four sentences of plain prose, past tense, ending with where things stand right now. Refer to ${names.user} as "you". No headings, no lists.`;
  const stateBlock = [memory?.trim() && `Summary of earlier events:\n${clip(memory.trim(), 9000)}`, worldStateXml?.trim() && `Active state ledger:\n${worldStateXml.trim()}`].filter(Boolean).join("\n\n");
  const user = [
    stateBlock,
    `Most recent messages, for reference only (do not continue them):\n<chat>\n${lines}\n</chat>`,
    `Now write the recap: two to four sentences, past tense, addressing ${names.user} as "you". Do not continue the scene.`,
  ].filter(Boolean).join("\n\n");
  return askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 500, temperature: 0.5, signal, prose: true }, (t) => readRecap(t, { names }));
}

// ---------- Story ----------

export async function storyFrom({ bot, model = "", names, lines, pov, signal }) {
  const voice = pov === "char"
    ? `first person, from ${names.char}'s point of view, past tense`
    : "third person, past tense";
  const system =
    `Rewrite this roleplay chat as a piece of fiction in ${voice}. Keep every event, choice and important line of dialogue, in order. ` +
    "Turn actions and dialogue into flowing prose with paragraphs; trim repetition and out-of-story chatter. Do not add new plot events. " +
    "Start with a short title on its own line, prefixed with #. Use markdown paragraphs only.";
  return ask([{ role: "system", content: system }, { role: "user", content: clip(lines, 24000) }], { bot, model, maxTokens: 3200, temperature: 0.7, signal });
}

// ---------- Chat names ----------

export async function nameChat({ bot, model = "", names, lines, worldStateXml = "", signal }) {
  const system =
    `Suggest a title for this roleplay chat between ${names.user} and ${names.char}, like a chapter title: ` +
    "2 to 6 words, specific to what happened, no quotes, no trailing punctuation. Answer with the title only.";
  const user = [
    worldStateXml && `Current state ledger:\n${worldStateXml}`,
    clip(lines, 8000),
  ].filter(Boolean).join("\n\n");
  return sanitizeDashes(await askFor([{ role: "system", content: system }, { role: "user", content: user }], { bot, model, maxTokens: 40, temperature: 0.8, signal }, readTitle));
}

// ---------- Journal ----------

// Some models read the chat and simply continue the scene. So the chat is
// fenced off as reference, the request comes after it (models follow what
// they read last), and the reply is checked: a diary entry says "I" and
// "my" outside quoted speech. One retry with a sharper reminder, then none.
export function looksLikeDiary(text) {
  const narration = String(text).replace(/["“][^"”]*["”]/g, " ");
  const firstPerson = (narration.match(/\b(I|I'm|I've|I'd|I'll|me|my|myself|mine)\b/g) || []).length;
  return firstPerson >= 3;
}

export function buildJournalPrompt({
  bot, names, previous = "", lines = "", worldStateXml = "", voiceAnchorXml = "", characterMindXml = "",
}) {
  // Without knowing who the character is, models lose track of whose diary
  // it is and write as the user. So: the definition, voice anchor, and plain roles.
  const who = applyMacros([bot?.personality, bot?.description].filter((t) => t?.trim()).join("\n\n"), names).slice(0, 1800);
  const system = [
    `You are ${names.char}, writing a private, unsentimental note in your own journal after time spent with ${names.user}.`,
    who ? `Who you are, so the entry matches your real voice, flaws, and temperament:\n<character>\n${who}\n</character>` : "",
    voiceAnchorXml || "",
    characterMindXml || "",
    `In the journal, "I" is always ${names.char}. ${names.user} is the other person: refer to ${names.user} by name, never as "I". ` +
      `In the chat, lines starting "${names.char}:" are what you said and did; lines starting "${names.user}:" are what ${names.user} said and did.`,
    `Tone and voice guardrails: Write in an unsentimental, grounded, concrete register strictly true to ${names.char}'s actual flaws, pride, appetite, resentment, calculation, and self-interest. ` +
      `Do NOT romanticize, soften, redeem, or turn ${names.char} tender or confessional. ` +
      `Never use therapy-speak, self-help phrasing, or melodramatic yearning (no "walls", "vulnerability", "healing", "safe space", "unspoken bond", "something shifted in my chest", or poetic softening). ` +
      `If ${names.char} is guarded, cruel, vain, manipulative, annoyed, or indifferent, keep the entry guarded, cruel, vain, manipulative, annoyed, or indifferent: record concrete events, leverage, irritation, or self-serving motives rather than soft introspection.`,
    "80 to 160 words. First person only. No date line, no heading, no sign-off. Stay consistent with your earlier entries.",
    DASH_HYGIENE_RULE,
  ].filter(Boolean).join("\n\n");
  const ask1 = `Now write today's journal entry as ${names.char} ("I" = ${names.char}, not ${names.user}), 80 to 160 words. ` +
    "Stay unsentimental, concrete, and true to your real flaws and motives. Do not romanticize, do not use therapy-speak, " +
    "do not use em-dashes or en-dashes, do not continue the scene, do not write dialogue or actions, and do not narrate in the third person.";
  const user = (reminder) => [
    previous?.trim() && `Your last journal entry:\n${previous.trim()}`,
    worldStateXml && `Current state ledger:\n${worldStateXml}`,
    `The chat since then, for reference only (do not continue it):\n<chat>\n${lines}\n</chat>`,
    reminder,
  ].filter(Boolean).join("\n\n");
  return { system, ask1, user };
}

export async function journalEntry({ bot, model = "", names, previous, lines, worldStateXml = "", voiceAnchorXml = "", characterMindXml = "", signal }) {
  const { system, ask1, user } = buildJournalPrompt({ bot, names, previous, lines, worldStateXml, voiceAnchorXml, characterMindXml });
  const opts = { bot, model, maxTokens: 400, temperature: 0.75, signal, prose: true };
  let text = sanitizeDashes(await ask([{ role: "system", content: system }, { role: "user", content: user(ask1) }], opts));
  if (looksLikeDiary(text)) return text;
  text = sanitizeDashes(await ask([{ role: "system", content: system }, { role: "user", content: user(`${ask1} Start with "I". This is ${names.char}'s private note, not a story.`) }], { ...opts, temperature: 0.55 }));
  if (looksLikeDiary(text)) return text;
  throw new Error("This model kept continuing the story instead of writing a journal entry. Try another model, or turn journals off in Settings.");
}

// ---------- Surprise ("Move the plot") ----------

// Ideas for where the story goes next. "plot" grows the next step out of
// what is already in the story; "light" and "tension" are moods asked for
// on purpose. avoid lists ideas just turned down, so a re-roll is different.
const STORY_MOVES = {
  plot:
    "Suggest the next development that moves the story forward. Grow it from what is already there: an unresolved thread, " +
    "something a character wants or is hiding, a promise, a plan, a place they could go, someone who could show up for a reason. " +
    "Good moves: a decision is forced, an opportunity opens, a secret or truth comes out, a plan is set in motion, plans change, " +
    "the relationship shifts a step, a quiet consequence of something earlier arrives, time skips to the next meaningful moment. " +
    "Do not reach for accidents, injuries, deaths, disasters, attacks or bad news by default; use danger or misfortune only when the story is already heading there.",
  light:
    "Suggest a lighter moment that still moves the story: humour, warmth, an unexpected kindness, a small shared joy, " +
    "a playful complication or a moment of comfort that changes how the characters see each other. Nothing tragic or dangerous.",
  tension:
    "Suggest a development that raises the tension: a confrontation, a hard choice, a deadline, a rival, a lie close to coming out, " +
    "or a cost to something earlier. Keep it grounded in what is already in the story; no random disasters.",
  // Only offered when the chat's content level allows it (mature or explicit).
  heat: {
    mature:
      "Suggest a development that moves the story toward romance and physical intimacy: a charged moment, closeness that lingers, " +
      "a confession, a near-kiss or a kiss, a reason for the two to be alone. Grow it from the attraction and tension already in the story. " +
      "Keep any sexual content implied, not explicit.",
    explicit:
      "Suggest a development that moves the story toward sex: rising sexual tension, a charged moment, a reason for the two to be alone, " +
      "touch that escalates, or a scene that turns sexual. Grow it from the attraction, history and dynamic already in the story, " +
      "true to how these characters are. It may be explicit.",
  },
};

export const PLOT_GROUNDING_RULE =
  "Base the next plot beat strictly on the immediate physical room, year, and emotional state in the last 4 messages and <world_state>. " +
  "Never pull characters, locations, or plot threads from earlier timelines or default card scenarios unless already active in the current scene.";

export function buildSurprisePrompt({
  bot, names, lines = "", scene = "", facts = "", note = "", avoid = [], kind = "plot", level = "off",
  chat = null, persona = null, settings = null, loreEntries = [], sessionMemory = null, nameOf = null, directorPrompt = "",
}) {
  if (kind === "heat" && level === "off") throw new Error("Mature content is off for this chat. Turn it on in Settings → Mature content.");
  const rawSm = sessionMemory ?? chat?.session_memory ?? null;
  const antiDriftOn = !!rawSm?.anti_drift_enabled;
  const eraMissing = antiDriftOn && !(rawSm?.world_state?.era_and_place?.trim());
  const slice = antiDriftOn
    ? buildAntiDriftContextSlice(chat ?? { messages: [] }, bot, {
        settings,
        persona: persona ?? { name: names?.user || "User" },
        loreEntries,
        sessionMemory: rawSm,
        // If era_and_place is empty, use strictly the last 3 messages as the sole source of truth for time & place;
        // otherwise use the last 4 messages (within the 4-6 range) + <world_state> + 4-message matched lore only.
        windowSize: eraMissing ? 3 : 4,
        loreScanDepth: eraMissing ? 3 : 4,
        mode: "plot",
      })
    : null;

  const resolvedNames = slice?.names ?? names;
  const move = kind === "heat"
    ? `${STORY_MOVES.heat[level] ?? STORY_MOVES.heat.mature} Both characters are adults. It sets up the moment; ${resolvedNames.user} stays free to respond however they choose.`
    : STORY_MOVES[kind] ?? STORY_MOVES.plot;
  const customDirector = String(directorPrompt ?? "").trim();
  const useCustomDirector = customDirector && customDirector !== DEFAULT_DIRECTOR_PROMPT.trim();

  const system = [
    `You help steer a roleplay between ${resolvedNames.user} and ${resolvedNames.char}. ${move} ` +
    "It must fit the characters, the setting and the current scene, and leave room for both characters to react. " +
    `Do not decide what ${resolvedNames.user} does, says or feels. Answer with one or two short sentences describing what happens, written as an instruction, ` +
    'for example "Time skips to the next morning, when the letter he has been avoiding arrives." No preamble.',
    useCustomDirector
      ? `Follow these Scene Director priorities and tone (while still replying with one or two plain sentences and no XML tags):\n${applyMacros(customDirector, resolvedNames)}`
      : "",
    antiDriftOn ? PLOT_GROUNDING_RULE : "",
    antiDriftOn ? CONTINUE_GROUNDING_RULE : "",
    eraMissing ? "Because <era_and_place> is empty, treat the last 3 messages below as the sole source of truth for the current time, year, and physical location." : "",
    antiDriftOn && slice.bannedTics.length ? `Avoid reusing these stale tics or gestures: ${slice.bannedTics.join("; ")}.` : "",
    DASH_HYGIENE_RULE,
  ].filter(Boolean).join("\n\n");

  let user;
  if (antiDriftOn) {
    const recentLines = chat
      ? transcript(slice.recentMessages, nameOf ?? slice.nameOf, resolvedNames)
      : lines;
    // Only lorebook entries keyword-matched against the last 4 (or 3) messages; omit legacy summaries, facts, scene tracker, and default card scenario.
    const matchedLoreText = slice.triggeredLore.length
      ? "Relevant lore matched to the immediate scene:\n" + slice.triggeredLore.map((e) => `- ${e.title}: ${applyMacros(e.content, resolvedNames).trim()}`).join("\n")
      : "";
    user = [
      note.trim() && `The author's note for this story (respect it, especially its pacing):\n${note.trim()}`,
      slice.worldStateXml || "",
      matchedLoreText,
      avoid.length && `Already suggested and turned down; suggest something clearly different:\n${avoid.map((a) => `- ${a}`).join("\n")}`,
      `Immediate recent messages (last ${eraMissing ? 3 : 4} turns):\n\n${recentLines}`,
    ].filter(Boolean).join("\n\n");
  } else {
    user = [
      note.trim() && `The author's note for this story (respect it, especially its pacing):\n${note.trim()}`,
      facts.trim() && `Key facts so far:\n${facts.trim()}`,
      scene?.trim() && `The scene right now:\n${scene.trim()}`,
      avoid.length && `Already suggested and turned down; suggest something clearly different:\n${avoid.map((a) => `- ${a}`).join("\n")}`,
      `Recent chat:\n\n${lines}`,
    ].filter(Boolean).join("\n\n");
  }

  return { messages: [{ role: "system", content: system }, { role: "user", content: user }], slice, eraMissing };
}

export async function surpriseEvent({
  bot, model = "", names, lines = "", scene = "", facts = "", note = "", avoid = [], kind = "plot", level = "off",
  chat = null, persona = null, settings = null, loreEntries = [], sessionMemory = null, nameOf = null, directorPrompt = "", signal,
}) {
  const { messages } = buildSurprisePrompt({
    bot, names, lines, scene, facts, note, avoid, kind, level,
    chat, persona, settings, loreEntries, sessionMemory, nameOf, directorPrompt,
  });
  return sanitizeDashes(await askFor(messages, { bot, model, maxTokens: 200, temperature: 0.95, signal }, (t) => readPlot(t, { names })));
}
