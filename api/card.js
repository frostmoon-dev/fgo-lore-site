// POST /api/card {creator, slug} -> the character card PNG for that Chub page.
// Browsers can't always fetch from Chub directly (CORS), so this asks for
// the one card and passes it on. It only ever talks to Chub's card store,
// and it builds the address itself from two plain names, so it cannot be
// pointed at any other site.

import { getClientIp, checkRateLimit } from "../lib/rate-limit.js";
import { verifySameOrigin, readJsonBody, assertSafeRemoteUrl } from "../lib/security.js";

const CARDS = process.env.CHUB_CARDS_BASE ?? "https://avatars.charhub.io/avatars";
const MAX_BYTES = 20 * 1024 * 1024;
const NAME = /^[\w.-]{1,120}$/;

const json = (data, status) => Response.json(data, {
  status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});

async function handle(request) {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  const csrfErr = verifySameOrigin(request);
  if (csrfErr) return json({ error: csrfErr }, 403);

  const rl = checkRateLimit(`card:${getClientIp(request)}`, { limit: 30, windowMs: 60_000 });
  if (!rl.ok) return json({ error: "Too many card imports in a short window. Wait a moment." }, 429);

  const parsed = await readJsonBody(request, { maxBytes: 8_192 });
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const { creator, slug } = parsed.data ?? {};
  if (!NAME.test(creator ?? "") || !NAME.test(slug ?? "") || [creator, slug].some((s) => /^\.+$/.test(s))) {
    return json({ error: "That is not a Chub character link." }, 400);
  }

  let targetUrl = `${CARDS}/${encodeURIComponent(creator)}/${encodeURIComponent(slug)}/chara_card_v2.png`;
  let res;
  try {
    // Manually follow at most 2 HTTPS redirects, validating each destination host against SSRF.
    for (let hop = 0; hop < 3; hop += 1) {
      if (!process.env.CHUB_CARDS_BASE) {
        const safe = await assertSafeRemoteUrl(targetUrl, { requireHttps: true, blockPrivate: true });
        if (safe.error) return json({ error: "Chub redirected to an unsafe address, so the card was not imported." }, 502);
      }
      res = await fetch(targetUrl, {
        headers: { Accept: "image/png" },
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc || hop === 2) return json({ error: "Chub returned too many redirects." }, 502);
        targetUrl = new URL(loc, targetUrl).toString();
        continue;
      }
      break;
    }
  } catch {
    return json({ error: "Could not reach Chub. Try again, or download the card and import the file." }, 502);
  }
  if (res.status === 404) return json({ error: "Chub has no card at that link. Check the link, or the bot may be private or removed." }, 404);
  if (!res.ok) return json({ error: `Chub answered with an error (${res.status}). Download the card from the page and import the file instead.` }, 502);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return json({ error: "That card is too large to import." }, 413);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) return json({ error: "That card is too large to import." }, 413);
  if (!(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)) {
    return json({ error: "Chub did not send a card picture. Download the card from the page and import the file instead." }, 502);
  }
  return new Response(bytes, {
    status: 200,
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export default { fetch: handle };
