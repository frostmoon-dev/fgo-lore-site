// Forwards a browser request to an OpenAI-compatible API, so any proxy works
// without CORS trouble. The user's key comes with each request and is never
// stored or logged. Used by api/*.js on Vercel and by dev.js locally.

import { getClientIp, checkRateLimit } from "./rate-limit.js";
import { verifySameOrigin, readJsonBody, assertSafeRemoteUrl, constantTimeEqual } from "./security.js";

const ON_VERCEL = !!process.env.VERCEL;
const RELAY_RPM = Math.max(20, Number(process.env.RELAY_RPM) || 120);
const MAX_RELAY_BODY = 4_000_000;
const SKIP_HEADERS = new Set([
  "host", "content-length", "connection", "cookie", "transfer-encoding",
  "authorization", "content-type", "accept-encoding", "origin", "referer",
]);

const json = (data, status = 200, extra = {}) => Response.json(data, {
  status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra },
});

// The site owner's own key (API_KEY in the environment). Without ACCESS_CODE
// it only works on your own computer, so a deployed site can't be used as a
// free key by strangers.
function serverKeyState() {
  const { API_KEY, ACCESS_CODE } = process.env;
  return { available: !!API_KEY && (!!ACCESS_CODE || !ON_VERCEL), needsCode: !!ACCESS_CODE };
}

export function config() {
  const { available, needsCode } = serverKeyState();
  return json({ serverKey: available, needsCode, defaultModel: available ? process.env.DEFAULT_MODEL ?? "" : "" });
}

export async function relay(request, path) {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  const csrfErr = verifySameOrigin(request);
  if (csrfErr) return json({ error: csrfErr }, 403);

  const rl = checkRateLimit(`relay:${getClientIp(request)}`, { limit: RELAY_RPM, windowMs: 60_000 });
  if (!rl.ok) {
    return json(
      { error: "Too many requests in a short window. Wait a moment and try again." },
      429,
      { "Retry-After": String(rl.retryAfter) },
    );
  }
  const parsed = await readJsonBody(request, { maxBytes: MAX_RELAY_BODY });
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const { connection = {}, body } = parsed.data ?? {};

  let base;
  let key;
  let extra = {};
  if (connection.server) {
    const { available, needsCode } = serverKeyState();
    if (!available) return json({ error: "This site has no shared key available." }, 403);
    if (needsCode && !constantTimeEqual(connection.accessCode, process.env.ACCESS_CODE)) {
      return json({ error: "Wrong access code." }, 401);
    }
    base = process.env.API_BASE_URL ?? "https://api.openai.com/v1";
    key = process.env.API_KEY;
    if (body && !body.model) body.model = process.env.DEFAULT_MODEL;
  } else {
    base = String(connection.baseUrl ?? "");
    key = connection.apiKey;
    extra = connection.headers ?? {};
  }

  const check = await assertSafeRemoteUrl(base, { requireHttps: ON_VERCEL, blockPrivate: ON_VERCEL });
  if (check.error) return json({ error: check.error }, 400);

  const headers = { Accept: body?.stream ? "text/event-stream" : "application/json" };
  if (extra && typeof extra === "object") {
    for (const [k, v] of Object.entries(extra).slice(0, 20)) {
      if (typeof v === "string" && !/[\r\n\u0000]/.test(v) && v.length <= 2048 && /^[\w-]+$/.test(k) && !SKIP_HEADERS.has(k.toLowerCase())) {
        headers[k] = v;
      }
    }
  }
  if (key && typeof key === "string" && !/[\r\n\u0000]/.test(key)) headers.Authorization = `Bearer ${key}`;
  if (body) headers["Content-Type"] = "application/json";

  let upstream;
  try {
    upstream = await fetch(`${base.replace(/\/+$/, "")}/${path}`, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual", // a redirect could point somewhere private
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(290_000)].filter(Boolean)),
    });
  } catch (err) {
    const timeout = err.name === "TimeoutError";
    const reason = timeout ? "it took too long to answer" : err.cause?.code ?? err.message;
    // Marked as the relay's own, so the browser does not retry a bad base URL.
    return json({ error: `Could not reach the API (${reason}). Check the base URL.` }, timeout ? 504 : 502, { "X-Relay-Error": "1" });
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    return json({ error: `The API redirected to ${upstream.headers.get("location") ?? "another address"}. Use that URL as the base URL.` }, 502);
  }

  const rawType = (upstream.headers.get("content-type") ?? "").toLowerCase();
  const safeContentType = rawType.startsWith("text/event-stream")
    ? "text/event-stream; charset=utf-8"
    : "application/json; charset=utf-8";

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": safeContentType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
      // How long a busy provider asks to wait before trying again.
      ...(upstream.headers.get("retry-after") ? { "Retry-After": upstream.headers.get("retry-after") } : {}),
    },
  });
}
