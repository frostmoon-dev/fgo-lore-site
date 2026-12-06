// Pure chat helpers: numbering, dice rolls, draft auto-save, branch trees,
// and printable HTML story export.
import { uid, now } from "../store.js";
import { defaultSessionMemory } from "../memory.js";
import { esc } from "../ui.js";
import { renderMarkdown } from "../markdown.js";

// One-reply nudges offered from the Regenerate menu.
export const NUDGES = [
  { label: "Shorter", note: "Make this reply noticeably shorter than usual, about half the length." },
  { label: "Longer", note: "Make this reply longer and more detailed than usual." },
  { label: "More emotion", note: "Show more of {{char}}'s feelings and inner reactions, through actions and subtext rather than stating them." },
  { label: "More action", note: "Put more physical action and movement into this reply, and move the scene forward." },
  { label: "More dialogue", note: "Make this reply mostly spoken dialogue, with little narration." },
];

// New chats are numbered per bot: Chat 1, Chat 2, … Renamed chats keep
// their names and do not use up a number.
export function nextChatTitle(existing) {
  const used = existing.map((c) => Number(/^Chat (\d+)$/.exec(c.title)?.[1])).filter(Number.isFinite);
  return `Chat ${Math.max(existing.length, ...used, 0) + 1}`;
}

// Clean branch numbering: "Chat 1 (branch)", "Chat 1 (branch 2)", …
export function nextBranchTitle(parentTitle, existing = []) {
  const base = String(parentTitle || "Chat").replace(/ \(branch(?: \d+)?\)$/, "").trim() || "Chat";
  const taken = new Set(existing.map((c) => (c.title ?? "").toLowerCase()));
  const first = `${base} (branch)`;
  if (!taken.has(first.toLowerCase())) return first;
  for (let n = 2; n < 200; n++) {
    const cand = `${base} (branch ${n})`;
    if (!taken.has(cand.toLowerCase())) return cand;
  }
  return `${base} (branch ${Date.now() % 1000})`;
}

// Dice: "/roll 2d6+1 to pick the lock" → { expr, rolls, mod, total, label }.
// Up to 20 dice of up to 1000 sides. Returns null when it is not a roll.
export function parseRoll(text) {
  const m = /^\/roll\s+(\d{0,2})d(\d{1,4})\s*([+-]\s*\d{1,4})?\s*(.*)$/i.exec(text.trim());
  if (!m) return null;
  const n = Number(m[1] || 1);
  const sides = Number(m[2]);
  if (n < 1 || n > 20 || sides < 2 || sides > 1000) return null;
  const mod = m[3] ? Number(m[3].replace(/\s/g, "")) : 0;
  const label = m[4].replace(/^(for|to)\s+/i, "").trim();
  return rollDice(n, sides, mod, label);
}

export function rollDice(n, sides, mod = 0, label = "") {
  const rolls = Array.from({ length: n }, () => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return 1 + (buf[0] % sides);
  });
  const total = rolls.reduce((a, b) => a + b, 0) + mod;
  const expr = `${n}d${sides}${mod ? (mod > 0 ? `+${mod}` : `${mod}`) : ""}`;
  return { expr, rolls, mod, total, sides, n, label };
}

export const rollText = (r) => {
  const parts = r.rolls.length > 1 || r.mod ? ` (${r.rolls.join(" + ")}${r.mod ? ` ${r.mod > 0 ? "+" : "−"} ${Math.abs(r.mod)}` : ""})` : "";
  return `*rolls ${r.expr}${r.label ? ` to ${r.label}` : ""}: **${r.total}**${parts}*`;
};

export function newChat(bot, personaId, existing = [], settings = null) {
  const openings = [bot.greeting, ...(bot.altGreetings ?? [])].filter((g) => g?.trim());
  return {
    id: uid(), botId: bot.id, personaId,
    title: nextChatTitle(existing),
    bondStart: null, // null follows the default in Settings
    castIds: [],     // other bots in a group scene
    memory: null,    // legacy layered memory { text, upTo, updatedAt, auto }
    session_memory: defaultSessionMemory(settings),
    messages: openings.length
      ? [{ id: uid(), role: "assistant", botId: bot.id, swipes: openings, swipeIndex: 0, meta: openings.map(() => ({ greeting: true })), at: now() }]
      : [],
    createdAt: now(), updatedAt: now(),
  };
}

// The scene direction a reply was written with. Older replies saved it only
// inside note, together with any nudge; the nudge's own text is taken out.
export function directionOf(meta) {
  if (!meta) return "";
  if (typeof meta.direction === "string") return meta.direction;
  return NUDGES.reduce((t, n) => t.replace(n.note, ""), meta.note ?? "").trim();
}

// ---------- Per-chat unsent message drafts ----------

const DRAFT_KEY = "mp_chat_drafts";
const MAX_DRAFTS = 40;

function readAllDrafts() {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function loadDraft(chatId) {
  if (!chatId) return "";
  const entry = readAllDrafts()[chatId];
  return typeof entry?.text === "string" ? entry.text : "";
}

export function saveDraft(chatId, text) {
  if (!chatId) return;
  try {
    const all = readAllDrafts();
    const trimmed = String(text ?? "");
    if (!trimmed.trim()) {
      delete all[chatId];
    } else {
      all[chatId] = { text: trimmed.slice(0, 20000), at: Date.now() };
      const keys = Object.keys(all);
      if (keys.length > MAX_DRAFTS) {
        keys.sort((a, b) => (all[a]?.at ?? 0) - (all[b]?.at ?? 0));
        for (const old of keys.slice(0, keys.length - MAX_DRAFTS)) delete all[old];
      }
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
  } catch { /* private mode / quota */ }
}

export function clearDraft(chatId) {
  saveDraft(chatId, "");
}

// ---------- Branch tree helpers ----------

// Orders chats so child branches sit directly under their parent chat,
// indented by depth (capped at 3) while keeping newest-first ordering at each level.
export function orderChatsWithBranches(list) {
  const byId = new Map(list.map((c) => [c.id, c]));
  const children = new Map();
  const roots = [];
  for (const c of list) {
    const pid = c.branchOf?.chatId;
    if (pid && pid !== c.id && byId.has(pid)) {
      if (!children.has(pid)) children.set(pid, []);
      children.get(pid).push(c);
    } else {
      roots.push(c);
    }
  }
  const out = [];
  const seen = new Set();
  const walk = (c, depth) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    const kids = children.get(c.id) ?? [];
    out.push({ chat: c, depth: Math.min(depth, 3), childCount: kids.length });
    for (const k of kids) walk(k, depth + 1);
  };
  for (const r of roots) walk(r, 0);
  // Safety fallback for any cyclic references.
  for (const c of list) walk(c, 0);
  return out;
}

// Direct child branches forked from a given message inside a chat.
export function branchesAtMessage(list, chatId, messageId) {
  if (!chatId || !messageId) return [];
  return list.filter((c) => c.branchOf?.chatId === chatId && c.branchOf?.messageId === messageId);
}

// ---------- Printable editorial HTML story export ----------

export function buildStoryHTML({ title, botName, userName, messages, nameOf, textOf }) {
  const body = messages.map((m) => {
    if (m.role === "chapter") {
      return `<section class="chapter">
        <div class="rule"><span></span><i>· · ·</i><span></span></div>
        <h2>${esc(m.title || "Chapter")}</h2>
        ${m.subtitle ? `<p class="sub">${esc(m.subtitle)}</p>` : ""}
      </section>`;
    }
    if (m.role === "narrator") {
      return `<aside class="narrator">${renderMarkdown(textOf(m))}</aside>`;
    }
    return `<article class="turn ${m.role === "user" ? "is-user" : "is-bot"}">
      <div class="who">${esc(nameOf(m))}</div>
      <div class="prose">${renderMarkdown(textOf(m))}</div>
    </article>`;
  }).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — MoonPaper</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 48px 20px 80px; background: #f6f5ef; color: #1c1817;
    font: 18px/1.78 Georgia, "Times New Roman", serif;
  }
  main { max-width: 680px; margin: 0 auto; background: #faf8f2; padding: 48px 52px; border: 1px solid #d6cab6; }
  header { text-align: center; padding-bottom: 28px; margin-bottom: 36px; border-bottom: 1px solid #d6cab6; }
  h1 { margin: 0 0 8px; font-weight: 400; font-size: 34px; line-height: 1.2; color: #452829; }
  .meta { margin: 0; font: 13px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; color: #5a5b50; }
  .turn { margin: 0 0 26px; }
  .who { font: 600 13px/1.4 system-ui, -apple-system, sans-serif; letter-spacing: .04em; text-transform: uppercase; color: #74383b; margin-bottom: 4px; }
  .turn.is-user .who { color: #5a5b50; }
  .prose p { margin: 0 0 12px; }
  .prose p:last-child { margin-bottom: 0; }
  .prose em { color: #484940; }
  .narrator { margin: 28px 0; padding: 14px 18px; border-left: 3px solid #74383b; background: #f3efe6; font-style: italic; color: #484940; }
  .chapter { text-align: center; margin: 40px 0 32px; }
  .chapter h2 { margin: 10px 0 4px; font-weight: 400; font-size: 24px; }
  .chapter .sub { margin: 0; font-style: italic; color: #5a5b50; font-size: 15px; }
  .rule { display: flex; align-items: center; gap: 12px; color: #74383b; }
  .rule span { flex: 1; height: 1px; background: #d6cab6; }
  .rule i { font-style: normal; }
  @media (max-width: 640px) { body { padding: 0; background: #faf8f2; } main { padding: 28px 20px; border: 0; } }
  @media print { body { padding: 0; background: #fff; } main { border: 0; padding: 0; max-width: none; } }
</style>
</head>
<body>
<main>
  <header>
    <h1>${esc(title)}</h1>
    <p class="meta">${esc(botName)} &amp; ${esc(userName)} · Exported from MoonPaper</p>
  </header>
  ${body}
</main>
</body>
</html>`;
}
