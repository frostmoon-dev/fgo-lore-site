// Auth endpoint for MoonPaper (Supabase PKCE OAuth BFF).
// - GET  /api/auth?action=session          -> { configured, providers, keyEncryption, user }
// - GET  /api/auth?action=login&provider=google -> redirects to Supabase Google OAuth
// - GET  /api/auth?action=callback&code=... -> exchanges PKCE code, sets HttpOnly session cookie
// - POST /api/auth?action=logout           -> revokes session and clears cookie
import {
  supaConfig, json, redirect, originOf, isSecureRequest,
  parseCookies, serializeCookie, encodeCookiePayload, decodeCookiePayload,
  createPkce, packSession, supaAuthFetch, getSession,
  SESSION_COOKIE, OAUTH_COOKIE,
} from "../lib/supabase.js";

function safeNextHash(raw) {
  const s = String(raw ?? "").trim();
  if (!s || !s.startsWith("/") || s.startsWith("//") || /[\r\n]/.test(s)) return "/account";
  return s;
}

async function handle(request) {
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "session";
  const cfg = supaConfig();
  const secure = isSecureRequest(request);

  if (action === "session") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    if (!cfg.configured) {
      return json({ configured: false, providers: cfg.providers, keyEncryption: !!cfg.secret, user: null });
    }
    const { session, cookies } = await getSession(request);
    return json(
      { configured: true, providers: cfg.providers, keyEncryption: !!cfg.secret, user: session?.user ?? null },
      200,
      cookies,
    );
  }

  if (action === "login") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    if (!cfg.configured) {
      return redirect(`${originOf(request)}/#/account?auth_error=${encodeURIComponent("Cloud accounts are not configured on this server yet.")}`);
    }
    const provider = (url.searchParams.get("provider") || "google").toLowerCase();
    if (!cfg.providers.includes(provider)) {
      return redirect(`${originOf(request)}/#/account?auth_error=${encodeURIComponent("That sign-in provider is not enabled.")}`);
    }
    const next = safeNextHash(url.searchParams.get("next") || "/account");
    const { verifier, challenge } = createPkce();
    const callbackUrl = `${originOf(request)}/api/auth?action=callback`;
    const authUrl = new URL(`${cfg.url}/auth/v1/authorize`);
    authUrl.searchParams.set("provider", provider);
    authUrl.searchParams.set("redirect_to", callbackUrl);
    authUrl.searchParams.set("code_challenge", challenge);
    authUrl.searchParams.set("code_challenge_method", "s256");
    if (provider === "google") authUrl.searchParams.set("prompt", "select_account");

    const oauthCookie = serializeCookie(
      OAUTH_COOKIE,
      encodeCookiePayload({ verifier, next, provider }, cfg.secret),
      { maxAge: 60 * 10, secure },
    );
    return redirect(authUrl.toString(), [oauthCookie]);
  }

  if (action === "callback") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    const origin = originOf(request);
    const clearOauth = serializeCookie(OAUTH_COOKIE, "", { maxAge: 0, secure });

    const errDesc = url.searchParams.get("error_description") || url.searchParams.get("error");
    if (errDesc) {
      return redirect(`${origin}/#/account?auth_error=${encodeURIComponent(errDesc)}`, [clearOauth]);
    }
    if (!cfg.configured) {
      return redirect(`${origin}/#/account?auth_error=${encodeURIComponent("Cloud accounts are not configured on this server.")}`, [clearOauth]);
    }
    const code = url.searchParams.get("code");
    const cookies = parseCookies(request);
    const pending = decodeCookiePayload(cookies[OAUTH_COOKIE], cfg.secret);
    if (!code || !pending?.verifier) {
      return redirect(`${origin}/#/account?auth_error=${encodeURIComponent("Sign-in session expired. Please try again.")}`, [clearOauth]);
    }

    let res;
    try {
      res = await supaAuthFetch(cfg, "/token?grant_type=pkce", {
        method: "POST",
        body: { auth_code: code, code_verifier: pending.verifier },
      });
    } catch {
      return redirect(`${origin}/#/account?auth_error=${encodeURIComponent("Could not reach the sign-in service. Try again in a moment.")}`, [clearOauth]);
    }

    if (!res.ok) {
      let msg = "Sign-in could not be completed. Please try again.";
      try {
        const body = await res.json();
        if (body?.error_description || body?.msg) msg = body.error_description || body.msg;
      } catch { /* ignore */ }
      return redirect(`${origin}/#/account?auth_error=${encodeURIComponent(msg)}`, [clearOauth]);
    }

    const authJson = await res.json();
    const session = packSession(authJson);
    const sessionCookie = serializeCookie(
      SESSION_COOKIE,
      encodeCookiePayload(session, cfg.secret),
      { maxAge: 60 * 60 * 24 * 30, secure },
    );
    const next = safeNextHash(pending.next);
    const sep = next.includes("?") ? "&" : "?";
    return redirect(`${origin}/#${next}${sep}signed_in=1`, [clearOauth, sessionCookie]);
  }

  if (action === "logout") {
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    const { session } = await getSession(request);
    if (cfg.configured && session?.at) {
      try {
        await supaAuthFetch(cfg, "/logout", { method: "POST", accessToken: session.at });
      } catch { /* clear local cookie regardless */ }
    }
    const clearSession = serializeCookie(SESSION_COOKIE, "", { maxAge: 0, secure });
    const clearOauth = serializeCookie(OAUTH_COOKIE, "", { maxAge: 0, secure });
    return json({ ok: true }, 200, [clearSession, clearOauth]);
  }

  return json({ error: "Unknown auth action." }, 400);
}

export default { fetch: handle };
