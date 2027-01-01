// "Wrong memory": finding what really happened. The search runs on this device; the model
// only sees the lines that match. A source is [{ ref, who, text }], where ref is how the
// line is named to the model and the reader: "#12" in this chat, "F12" in an added file.
import { findLines } from "../memory.js";

const MAX_FILE_LINES = 6000;

// Reads an exported chat: MoonPaper's JSON, or any text where a blank line parts the messages.
export function parseChatFile(raw) {
  const src = String(raw ?? "").replace(/^\uFEFF/, "").trim();
  let lines = [];
  if (/^[[{]/.test(src)) {
    let data;
    try { data = JSON.parse(src); } catch { throw new Error("That file is not a chat MoonPaper can read."); }
    const list = Array.isArray(data) ? data : data.messages ?? data.chat ?? data.history;
    if (!Array.isArray(list)) throw new Error("There are no messages in that file.");
    lines = list.map((m) => ({
      who: m?.role === "user" ? data.persona || "You" : m?.role === "narrator" ? "Narrator" : m?.name || data.bot || "Character",
      text: String(m?.swipes?.[m.swipeIndex ?? 0] ?? m?.content ?? m?.text ?? m?.mes ?? ""),
    }));
  } else {
    lines = src.split(/\n\s*\n+/).map((block) => {
      const named = /^(?:\*\*)?([^:*\n]{1,40}):(?:\*\*)?\s*([\s\S]+)$/.exec(block.trim());
      return named ? { who: named[1].trim(), text: named[2] } : { who: "", text: block };
    });
  }
  lines = lines.map((l) => ({ ...l, text: l.text.replace(/<bond:[^>]*>/gi, "").trim() })).filter((l) => l.text).slice(-MAX_FILE_LINES);
  if (!lines.length) throw new Error("There are no messages in that file.");
  return lines.map((l, i) => ({ ref: `F${i + 1}`, ...l }));
}

export const lineText = (l, max = 900) => `${l.ref} ${l.who ? `${l.who}: ` : ""}${l.text.length > max ? `${l.text.slice(0, max)}…` : l.text}`;

// The lines most like what the person said, each with its neighbours, in story order.
// The rejected reply helps a little: it names the thing that was remembered wrongly.
export function gatherEvidence(sources, { claim, reply = "", limit = 12, maxChars = 11000 }) {
  const picked = new Set();
  let size = 0;
  const all = sources.flat();
  const take = (i) => {
    const l = all[i];
    if (!l || picked.has(i)) return;
    const n = lineText(l).length + 2;
    if (size + n > maxChars) return;
    picked.add(i); size += n;
  };
  const where = new Map(all.map((l, i) => [l, i]));
  const hits = [...findLines(all, claim, { limit }), ...findLines(all, reply, { limit: 4 })].map((l) => where.get(l));
  hits.forEach(take);
  for (const i of hits) for (const j of [i - 1, i + 1]) if (all[j]?.ref[0] === all[i].ref[0]) take(j);
  return [...picked].sort((a, b) => a - b).map((i) => all[i]);
}

// What a check of one reply is shown: the lines just before it, older lines that the question or the
// reply touches, memories by id, and the summary. `lines` are the messages before the reply.
export function storyEvidence(lines, { reply, asked = "", memories = [], story = "", recent = 6 }) {
  const near = lines.slice(-recent), old = lines.slice(0, -recent);
  const far = gatherEvidence([old], { claim: asked || reply, reply, maxChars: 7000 });
  const text = [
    story && `Summary of the story, in order:\n${story}`,
    memories.length && `Memories:\n${memories.map((m) => `[${m.id}] ${m.text}`).join("\n")}`,
    far.length && `Earlier lines that may matter:\n${far.map((l) => lineText(l, 600)).join("\n")}`,
    `The lines just before the reply:\n${near.map((l) => lineText(l, 600)).join("\n")}`,
  ].filter(Boolean).join("\n\n");
  const shown = new Set([...text.matchAll(/^\s*(#\d+)\b/gm)].map((m) => m[1]));
  for (const m of memories) shown.add(m.id);
  // The full lines behind a finding, and a few more on the same thing, for a second look.
  const source = ({ proof, truth, quote }) => [...proof.map((p) => {
    const mem = memories.find((m) => m.id === p);
    if (mem) return `[${mem.id}] ${mem.text}`;
    const i = lines.findIndex((l) => l.ref === p);
    return i < 0 ? "" : lines.slice(Math.max(0, i - 1), i + 2).map((l) => lineText(l)).join("\n");
  }), ...findLines(lines, truth, { limit: 4 }).map((l) => lineText(l, 500)), ...findLines(lines, quote, { limit: 2 }).map((l) => lineText(l, 500))]
    .filter((t, i, all) => t && !all.slice(0, i).some((u) => u.includes(t.slice(0, 200)))).join("\n");
  return { text, shown, source };
}

// The model's answer, held to its proof: a line it was not shown cannot be quoted.
export function parseMemoryCheck(raw, { evidence = [], memoryIds = [] } = {}) {
  const src = String(raw ?? "");
  const shown = new Map(evidence.map((l) => [l.ref.toUpperCase(), l]));
  const clean = (t) => String(t ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const verdict = clean(/<verdict>([\s\S]*?)<\/verdict>/i.exec(src)?.[1]).toLowerCase();
  const facts = [...src.matchAll(/<fact\b([^>]*)>([\s\S]*?)<\/fact>/gi)].map((m) => {
    const named = /proof\s*=\s*["']([^"']*)["']/i.exec(m[1])?.[1] ?? "";
    const proof = [...new Set([...named.matchAll(/[#F]\s*\d+/gi)].map((x) => x[0].replace(/\s/g, "").toUpperCase()))].map((r) => shown.get(r)).filter(Boolean);
    return { text: clean(m[2]).slice(0, 220), proof };
  }).filter((f) => f.text.length >= 6 && f.proof.length).slice(0, 3);
  const known = new Set(memoryIds);
  // Each memory on the point is judged by name. One that was called right anywhere stays.
  const judged = [...src.matchAll(/<memory\b([^>]*)>/gi)].map((m) => ({ id: /\bid\s*=\s*["']([^"']+)["']/i.exec(m[1])?.[1].trim(), bad: /verdict\s*=\s*["']\s*contradict/i.test(m[1]) }));
  const right = new Set(judged.filter((x) => !x.bad).map((x) => x.id));
  const named = [...src.matchAll(/<wrong\b[^>]*id\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].trim());
  const wrongIds = [...new Set([...judged.filter((x) => x.bad).map((x) => x.id), ...named])].filter((id) => known.has(id) && !right.has(id));
  return { found: verdict === "found" && facts.length > 0, facts, wrongIds, note: clean(/<note>([\s\S]*?)<\/note>/i.exec(src)?.[1]).slice(0, 240) };
}
