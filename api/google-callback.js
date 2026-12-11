// Google returns here after the user picks an account (see lib/google.js).
// GET /api/google-callback?code=...&state=... -> sets the session cookie and
// sends the user back into the app.
import {
  supaConfig, redirect, originOf, isSecureRequest,
  parseCookies, serializeCookie, encodeCookiePayload, decodeCookiePayload,
  packSession, supaAuthFetch, ensureCreatorProfile,
  SESSION_COOKIE, OAUTH_COOKIE,
} from "../lib/supabase.js";
import { constantTimeEqual } from "../lib/security.js";
import { googleDirectConfig, exchangeGoogleCode } from "../lib/google.js";

function safeNextHash(raw) {
  const s = String(raw ?? "").trim();
  if (!s || !s.startsWith("/") || s.startsWith("//") || /[\r\n]/.test(s)) return "/account";
  return s;
}

async function handle(request) {
  const url = new URL(request.url);
  const origin = originOf(request);
  const secure = isSecureRequest(request);
  const clearOauth = serializeCookie(OAUTH_COOKIE, "", { maxAge: 0, secure });
  const fail = (msg) => redirect(`${origin}/#/account?auth_error=${encodeURIComponent(msg)}`, [clearOauth]);

  if (request.method !== "GET") return fail("Sign-in could not be completed. Please try again.");
  const err = url.searchParams.get("error");
  if (err) return fail(err === "access_denied" ? "Google sign-in was cancelled." : (url.searchParams.get("error_description") || err));

  const cfg = supaConfig();
  const google = googleDirectConfig();
  if (!cfg.configured || !cfg.authSecretReady || !google) {
    return fail("Cloud accounts are not configured on this server.");
  }

  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state") || "";
  const pending = decodeCookiePayload(parseCookies(request)[OAUTH_COOKIE], cfg.secret);
  if (!code || !pending?.direct || !pending.verifier || !pending.nonce || !pending.state
    || !constantTimeEqual(returnedState, pending.state)) {
    return fail("Sign-in session expired or invalid. Please try again.");
  }

  let idToken;
  try {
    idToken = await exchangeGoogleCode(google, { origin, code, verifier: pending.verifier });
  } catch (e) {
    return fail(e?.name === "TimeoutError" ? "Could not reach Google. Try again in a moment." : e.message);
  }

  let res;
  try {
    res = await supaAuthFetch(cfg, "/token?grant_type=id_token", {
      method: "POST",
      body: { provider: "google", id_token: idToken, nonce: pending.nonce },
    });
  } catch {
    return fail("Could not reach the sign-in service. Try again in a moment.");
  }
  if (!res.ok) {
    let msg = "Sign-in could not be completed. Please try again.";
    try {
      const body = await res.json();
      if (body?.error_description || body?.msg) msg = body.error_description || body.msg;
    } catch { /* keep the generic message */ }
    return fail(msg);
  }

  const session = packSession(await res.json());
  const sessionCookie = serializeCookie(
    SESSION_COOKIE,
    encodeCookiePayload(session, cfg.secret),
    { maxAge: 60 * 60 * 24 * 30, secure },
  );
  ensureCreatorProfile(cfg, session).catch(() => {});
  const next = safeNextHash(pending.next);
  const sep = next.includes("?") ? "&" : "?";
  return redirect(`${origin}/#${next}${sep}signed_in=1`, [clearOauth, sessionCookie]);
}

export default { fetch: handle };
