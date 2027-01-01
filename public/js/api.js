// Talks to any OpenAI-compatible API. Three modes:
//  relay  - the browser posts to /api/chat and the site's server forwards it
//           (works with any proxy, no CORS problems, key is never stored there)
//  direct - the browser calls the proxy itself (needs CORS; required for localhost)
//  server - uses the key set in the site's environment variables

export function normalizeBaseUrl(url) {
  return String(url ?? "").trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "")
    .replace(/\/+$/, "");
}

// Extra fields sent in every chat request body, as a JSON object: for
// provider options like OpenRouter's {"provider": {...}}. The site's own
// fields (model, messages, temperature…) always win over these.
export function parseExtraBody(text) {
  const src = String(text ?? "").trim();
  if (!src) return {};
  const v = JSON.parse(src);
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Use a JSON object, like {\"provider\": {\"order\": [\"moonshotai\"]}}.");
  return v;
}

export function parseHeaders(text) {
  const out = {};
  const src = String(text ?? "").trim();
  if (!src) return out;
  if (src.startsWith("{")) {
    const obj = JSON.parse(src);
    for (const [k, v] of Object.entries(obj)) out[k] = String(v);
    return out;
  }
  for (const line of src.split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

let configPromise;
export function serverConfig() {
  configPromise ??= fetch("/api/config")
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return configPromise;
}

function friendly(status, detail) {
  let msg = detail;
  try {
    const j = JSON.parse(detail);
    msg = j.error?.message ?? (typeof j.error === "string" ? j.error : null) ?? j.message ?? detail;
  } catch { /* not JSON */ }
  msg = String(msg || "").slice(0, 400);
  const hint = {
    400: "The API rejected the request. The model name may be wrong, or a setting is not supported by this provider.",
    401: "The API key was rejected. Check it on the Connection page.",
    402: "The provider says the account has no credit left.",
    403: "Access denied. The key may not have access to this model.",
    404: "Not found. Check the base URL and model name on the Connection page.",
    429: "Rate limited. Wait a moment and try again.",
    500: "The provider had an error on its side.",
    502: "The provider had an error on its side.",
    503: "The model is busy or briefly down.",
    504: "The provider took too long to answer.",
    529: "The provider is overloaded.",
  }[status];
  return hint ? `${hint}${msg ? ` (${status}: ${msg})` : ""}` : `The API returned ${status}${msg ? `: ${msg}` : ""}`;
}

function request(conn, path, body, signal) {
  if (!conn) throw new Error("No connection set up yet. Add one on the Connection page.");
  if (conn.mode === "direct") {
    const base = normalizeBaseUrl(conn.baseUrl);
    if (!base) throw new Error("This connection has no base URL.");
    const headers = { ...parseHeaders(conn.headers) };
    if (conn.apiKey) headers.Authorization = `Bearer ${conn.apiKey}`;
    if (body) headers["Content-Type"] = "application/json";
    return fetch(`${base}/${path}`, {
      method: body ? "POST" : "GET", headers, signal,
      body: body ? JSON.stringify(body) : undefined,
    }).catch((err) => {
      if (err.name === "AbortError") throw err;
      throw new Error("Could not reach the API from the browser. It may block cross-site requests (CORS). Try Relay mode.");
    });
  }
  const connection = conn.mode === "server"
    ? { server: true, accessCode: conn.accessCode ?? "" }
    : { baseUrl: normalizeBaseUrl(conn.baseUrl), apiKey: conn.apiKey, headers: parseHeaders(conn.headers) };
  const route = { models: "models", "tools/search": "search" }[path] ?? "chat";
  return fetch(`/api/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ connection, body }),
    signal,
  }).catch((err) => {
    if (err.name === "AbortError") throw err;
    throw new Error("Could not reach this site's relay. Are you offline?");
  });
}

// ---------- Web search (DeepSeek) ----------
// DeepSeek's search endpoint (POST /v1/tools/search) takes the same key as its
// chat API. It is used only to build a character's canon sheet, never per reply.
export function searchConnection(list, active) {
  const ok = (c) => c && c.mode !== "server" && providerOf(c) === "deepseek" && c.apiKey;
  return ok(active) ? active : list.find(ok) ?? null;
}

export async function webSearch(conn, { query, count = 8, signal } = {}) {
  const q = String(query ?? "").replace(/\s+/g, " ").trim().slice(0, 128);
  if (!q) throw new Error("Type what to search for.");
  const r = await request(conn, "tools/search", { query: q, count: Math.max(1, Math.min(20, count)) }, signal);
  if (!r.ok) throw new Error(friendly(r.status, await r.text()));
  const data = await r.json();
  // Wiki pages come back with Markdown marks ("## Summary", "[]"); drop them for display.
  const text = (v, n) => String(v ?? "").replace(/(^|\s)#{1,6}\s+/g, "$1").replace(/\[\]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
  return (Array.isArray(data?.results) ? data.results : [])
    .filter((x) => /^https?:\/\//i.test(String(x?.url ?? "")))
    .map((x) => ({
      title: text(x.title, 200) || x.url, url: String(x.url).slice(0, 500),
      site: text(x.site_name, 80), date: text(x.date, 40),
      snippet: text(x.snippet, 300), summary: text(x.summary, 1200),
      score: Number.isFinite(x.rerank_score) ? x.rerank_score : null,
      authority: Number.isFinite(x.authority) ? x.authority : null,
    }));
}

export async function listModels(conn) {
  const r = await request(conn, "models");
  if (!r.ok) throw new Error(friendly(r.status, await r.text()));
  const data = await r.json();
  const list = Array.isArray(data) ? data : data.data ?? data.models ?? [];
  return list.map((m) => (typeof m === "string" ? m : m.id ?? m.name)).filter(Boolean).sort();
}

// Sends a chat request. Calls onDelta as text streams in. Resolves with the
// full reply; rejects with AbortError when stopped.
import { recordUsage, getSettings } from "./store.js";
import { cachedTokens, reasoningTokens } from "./memory.js";
import { splitThinking } from "./guard.js";

// Every finished request is counted. Providers that do not report token
// counts get an estimate (about four characters per token), marked as such.
function count(payload, result) {
  const u = result.usage;
  const est = (s) => Math.ceil(String(s ?? "").length / 4);
  recordUsage({
    model: payload.model,
    prompt: Number(u?.prompt_tokens) || est(payload.messages?.map((m) => m.content).join("\n")),
    completion: Number(u?.completion_tokens) || est(`${result.content}${result.reasoning ?? ""}`),
    estimated: !(u?.prompt_tokens && u?.completion_tokens),
    cached: Number(cachedTokens(u)) || 0,
    reasoning: Number(reasoningTokens(u)) || 0,
  });
}

// ---------- Busy models ----------
// Free and shared models often answer "overloaded", "try again" or 429/503.
// Those are retried a few times, waiting longer each time (or as long as the
// provider asks). Only before any text has arrived, so nothing is repeated.
const BUSY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 529]);
const BUSY_TEXT = /overload|capacity|busy|temporar|unavailable|try again|rate.?limit|too many requests|timed? ?out|high demand/i;

function busyError(message, wait) {
  const err = new Error(message);
  err.busy = true;
  err.wait = wait;
  return err;
}

// Retry-After is seconds or an HTTP date.
function retryAfter(r) {
  const v = r.headers.get("retry-after");
  if (!v) return undefined;
  const ms = /^\d+(\.\d+)?$/.test(v) ? Number(v) * 1000 : Date.parse(v) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(new DOMException("Stopped", "AbortError"));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(new DOMException("Stopped", "AbortError")); }, { once: true });
});

// ---------- Prompt caching ----------
// Most providers reuse a repeated prompt front on their own. Claude only
// caches up to a block marked with cache_control (OpenRouter passes the mark
// on), so chat requests to a Claude model mark two places: the end of the
// system message, and the newest chat message. The next turn then pays a
// tenth of the price for everything up to there.
export const wantsCacheMarks = (conn, model) => conn?.cacheMarks !== false && /claude|anthropic/i.test(String(model ?? ""));
const unmarkable = new Set(); // connections that rejected the marks this session

export function withCacheMarks(messages) {
  const mark = (m) => ({ ...m, content: [{ type: "text", text: String(m.content ?? ""), cache_control: { type: "ephemeral" } }] });
  const last = messages.findLastIndex((m, i) => i > 0 && m.role !== "system");
  return messages.map((m, i) => ((i === 0 && m.role === "system") || i === last ? mark(m) : m));
}

// ---------- Thinking ----------
// Some models reason before they answer, and bill that reasoning as output.
// DeepSeek's current models do it by default, at high effort, on every
// request, and ignore temperature while they do. A connection therefore says
// how much thinking a chat reply and a background task (summary, scene
// tracker, translation…) may use. "default" sends nothing.
export const THINK_LEVELS = [["default", "Provider default"], ["off", "Off"], ["low", "Low"], ["high", "High"], ["max", "Max"]];
const HEADROOM = { low: 1024, high: 4096, max: 8192 }; // room for the reasoning, on top of the reply length
const unthinkable = new Set(); // connections that rejected the fields this session

export function providerOf(conn) {
  let host = "";
  try { host = new URL(normalizeBaseUrl(conn?.baseUrl)).hostname; } catch { /* server mode or no URL */ }
  if (/(^|\.)deepseek\.com$/i.test(host)) return "deepseek";
  if (/(^|\.)openrouter\.ai$/i.test(host)) return "openrouter";
  if (/(^|\.)pawan\.krd$/i.test(host)) return "pawan";
  return "other";
}
export const isDeepSeek = (conn, model) => providerOf(conn) === "deepseek" || /deepseek/i.test(String(model ?? conn?.model ?? ""));

// ---------- Where instructions go ----------
// buildPrompt sends some instructions as extra system messages inside the
// chat: the post-history instructions, scene, lore and bond after the last
// message, and the Anti-Drift blocks a few messages from the end. DeepSeek's
// chat template gathers every system message into one block at the very top,
// so all of that lands before the chat, far from the reply, and the top of
// the prompt changes every turn, so DeepSeek's prompt cache cannot reuse it.
// For such models every system message after the first is sent as a note
// inside the chat instead, and messages of the same role in a row are joined
// (some DeepSeek models refuse two user messages in a row).
export const PLACEMENTS = [["auto", "Automatic"], ["chat", "Inside the chat (DeepSeek, Pawan)"], ["system", "As system messages"]];

export function foldsInstructions(conn, model) {
  if (conn?.placement === "system") return false;
  if (conn?.placement === "chat") return true;
  return isDeepSeek(conn, model) || providerOf(conn) === "pawan";
}

export function foldSystemMessages(messages) {
  const out = [];
  messages.forEach((m, i) => {
    const msg = i > 0 && m.role === "system"
      ? { role: "user", content: `<system_note>\n${String(m.content ?? "").trim()}\n</system_note>` }
      : m;
    const last = out.at(-1);
    if (i > 0 && last && last.role === msg.role && last.role !== "system" && typeof last.content === "string" && typeof msg.content === "string") {
      out[out.length - 1] = { ...last, content: `${last.content}\n\n${msg.content}` };
    } else out.push(msg);
  });
  return out;
}

// purpose: "reply" (a chat reply or Write my reply) or "task" (everything else).
// DeepSeek does not think unless the connection says so; other providers
// are left alone unless a level is chosen.
export function thinkLevel(conn, model, purpose) {
  const set = purpose === "reply" ? conn?.thinkReply : conn?.thinkTasks;
  if (set && THINK_LEVELS.some(([k]) => k === set)) return set;
  return isDeepSeek(conn, model) ? "off" : "default";
}

// The request fields for a level, in the provider's own words.
export function thinkingFields(conn, level, model) {
  if (!level || level === "default") return {};
  if (providerOf(conn) === "openrouter") return { reasoning: { effort: level === "off" ? "none" : level } };
  if (isDeepSeek(conn, model)) {
    return level === "off" ? { thinking: { type: "disabled" } } : { thinking: { type: "enabled" }, reasoning_effort: level };
  }
  return { reasoning_effort: level === "off" ? "none" : level };
}

// retries: how many more tries after the first; defaults to the setting.
// onRetry({ attempt, max, delay, message }) runs before each wait.
// cache: mark the prompt for caching when the model needs it (chat replies).
// purpose: "reply" or "task"; decides how much the model may think.
export async function chatCompletion(conn, body, { signal, onDelta = () => {}, onRetry = () => {}, retries, cache = false, purpose = "task" } = {}) {
  const max = retries ?? (await getSettings()).retry?.tries ?? 3;
  for (let attempt = 0; ; attempt++) {
    let started = false;
    try {
      return await completeOnce(conn, body, { signal, cache, purpose, onDelta: (r) => { started ||= !!(r.content || r.reasoning); onDelta(r); } });
    } catch (err) {
      if (err.name === "AbortError" || !err.busy || started || attempt >= max) {
        if (err.busy && attempt > 0) err.message = `${err.message} Tried ${attempt + 1} times; try again in a minute, or pick another model.`;
        throw err;
      }
      const delay = Math.min(20000, err.wait ?? 1500 * 2 ** attempt) + Math.round(Math.random() * 400);
      onRetry({ attempt: attempt + 1, max, delay, message: err.message });
      await sleep(delay, signal);
    }
  }
}

// OpenAI's own API rejects sampling settings and max_tokens on its reasoning
// models (o-series, GPT-5 except the chat variants): send only what they accept.
function forOpenAIReasoning(conn, body) {
  let host = "";
  try { host = new URL(normalizeBaseUrl(conn?.baseUrl)).hostname; } catch { return body; }
  if (host !== "api.openai.com" || !/^(o[1-9]|gpt-5)(?!.*chat)/i.test(String(body.model ?? ""))) return body;
  const { temperature, top_p, frequency_penalty, presence_penalty, top_k, repetition_penalty, max_tokens, ...rest } = body;
  return max_tokens ? { ...rest, max_completion_tokens: max_tokens } : rest;
}

async function completeOnce(conn, body, { signal, onDelta, cache, purpose }) {
  let extra = {};
  try { extra = parseExtraBody(conn.extraBody); } catch { /* shown on the Connection page */ }
  const payload = { ...extra, ...body };
  if (conn.model) payload.model ??= conn.model;
  if (!payload.model && conn.mode !== "server") throw new Error("No model chosen. Pick one on the Connection page.");

  // Thinking: skipped when the connection's own extra fields already set it.
  const ownThinking = ["thinking", "reasoning", "reasoning_effort"].some((k) => k in extra);
  const level = ownThinking || unthinkable.has(conn.id) ? "default" : thinkLevel(conn, payload.model, purpose);
  const think = thinkingFields(conn, level, payload.model);
  const thinking = Object.keys(think).length > 0;
  // Reasoning shares the length limit on most providers; give it room of its
  // own so it cannot use up the reply and force a second, paid request.
  const room = HEADROOM[level] && Number(payload.max_tokens) ? { max_tokens: Number(payload.max_tokens) + HEADROOM[level] } : {};
  if (Array.isArray(payload.messages) && foldsInstructions(conn, payload.model)) payload.messages = foldSystemMessages(payload.messages);
  const marked = cache && wantsCacheMarks(conn, payload.model) && !unmarkable.has(conn.id);
  const build = ({ marks = marked, withThinking = thinking } = {}) => forOpenAIReasoning(conn, {
    ...payload, ...(withThinking ? { ...think, ...room } : {}),
    ...(marks ? { messages: withCacheMarks(payload.messages) } : {}),
  });
  let r = await request(conn, "chat/completions", build(), signal);
  // A proxy that does not understand the marks or the thinking fields: send
  // it plain, and from now on if that works.
  if ((marked || thinking) && r.status === 400) {
    const plain = await request(conn, "chat/completions", build({ marks: false, withThinking: false }), signal);
    if (plain.ok) {
      if (marked) unmarkable.add(conn.id);
      if (thinking) unthinkable.add(conn.id);
    }
    r = plain;
  }
  if (!r.ok) {
    const text = friendly(r.status, await r.text());
    // The site's relay marks its own errors; a wrong base URL is not busy.
    const relayProblem = r.headers.get("x-relay-error") === "1" && r.status !== 504;
    const clientError = [401, 402, 403, 404].includes(r.status); // wrong key, no credit, wrong model: waiting will not help
    if (!relayProblem && !clientError && (BUSY_STATUS.has(r.status) || BUSY_TEXT.test(text))) throw busyError(text, retryAfter(r));
    throw new Error(text);
  }

  const type = r.headers.get("content-type") ?? "";
  if (!payload.stream || !type.includes("text/event-stream")) {
    const data = await r.json();
    const msg = data.choices?.[0]?.message ?? {};
    const result = {
      content: msg.content ?? data.choices?.[0]?.text ?? "",
      reasoning: msg.reasoning_content ?? msg.reasoning ?? "",
      usage: data.usage,
      finishReason: data.choices?.[0]?.finish_reason,
    };
    if (!result.content && data.error) {
      const text = data.error.message ?? String(data.error);
      throw BUSY_TEXT.test(text) ? busyError(text) : new Error(text);
    }
    partThinking(result, result.content);
    onDelta(result);
    count(payload, result);
    return result;
  }

  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  const result = { content: "", reasoning: "", usage: null, finishReason: null };
  let buffer = "", written = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      let json;
      try { json = JSON.parse(data); } catch { continue; }
      if (json.error) {
        const text = json.error.message ?? String(json.error);
        throw BUSY_TEXT.test(text) ? busyError(text) : new Error(text);
      }
      const choice = json.choices?.[0];
      const delta = choice?.delta ?? {};
      written += delta.content ?? "";
      result.content = written;
      result.reasoning += delta.reasoning_content ?? delta.reasoning ?? "";
      if (/^\s*</.test(written)) result.content = splitThinking(written).content;
      if (choice?.finish_reason) result.finishReason = choice.finish_reason;
      if (json.usage) result.usage = json.usage;
      onDelta(result);
    }
  }
  partThinking(result, written);
  count(payload, result);
  return result;
}
// Some hosts put the model's thinking inside the answer: it goes beside it, never into the story.
function partThinking(result, written) {
  const { content, thinking } = splitThinking(written);
  result.content = content;
  if (thinking) result.reasoning = [result.reasoning, thinking].filter(Boolean).join("\n");
}
