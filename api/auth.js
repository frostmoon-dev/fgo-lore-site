// Auth endpoint for MoonPaper (Supabase PKCE OAuth + Email/Password BFF).
// - GET  /api/auth?action=session                -> { configured, providers, emailAuth, keyEncryption, user }
// - GET  /api/auth?action=login&provider=google  -> redirects to Google (lib/google.js) or Supabase OAuth
// - GET  /api/auth?action=callback&code=...      -> exchanges PKCE code, sets HttpOnly session cookie
// - POST /api/auth?action=email_signup           -> creates account with email + password (+ optional name)
// - POST /api/auth?action=email_signin           -> signs in with email + password, sets HttpOnly cookie
// - POST /api/auth?action=logout                 -> revokes session and clears cookie
import {
  supaConfig, json, redirect, originOf, isSecureRequest,
  parseCookies, serializeCookie, encodeCookiePayload, decodeCookiePayload,
  createPkce, packSession, supaAuthFetch, getSession, ensureCreatorProfile,
  SESSION_COOKIE, OAUTH_COOKIE,
} from "../lib/supabase.js";
import { getClientIp, checkRateLimit } from "../lib/rate-limit.js";
import { verifySameOrigin, readJsonBody, constantTimeEqual } from "../lib/security.js";
import { googleDirectConfig, createNonce, googleAuthUrl } from "../lib/google.js";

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

  const csrfErr = verifySameOrigin(request);
  if (csrfErr) return json({ error: csrfErr }, 403);

  if (action === "session") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    if (!cfg.configured) {
      return json({ configured: false, providers: cfg.providers, emailAuth: cfg.allowEmail, keyEncryption: cfg.secretStrong, user: null });
    }
    const { session, cookies } = await getSession(request);
    return json(
      { configured: true, providers: cfg.providers, emailAuth: cfg.allowEmail, keyEncryption: cfg.secretStrong, user: session?.user ?? null },
      200,
      cookies,
    );
  }

  if (action === "email_signup" || action === "email_signin") {
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    if (!cfg.configured) return json({ error: "Cloud accounts are not configured on this server yet." }, 503);
    if (!cfg.authSecretReady) return json({ error: "Server AUTH_SECRET (32+ chars) must be set before signing in." }, 503);
    if (!cfg.allowEmail) return json({ error: "Email sign-in is disabled on this server." }, 403);

    const rl = checkRateLimit(`auth:${action}:${getClientIp(request)}`, { limit: 12, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Too many sign-in attempts. Please wait a minute and try again." }, 429);

    const parsed = await readJsonBody(request, { maxBytes: 16_384 });
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const body = parsed.data;
    const email = String(body?.email ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");
    const displayName = String(body?.displayName ?? "").trim().slice(0, 60);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "Enter a valid email address." }, 400);
    }
    if (password.length < 8 || password.length > 128) {
      return json({ error: "Password must be 8 to 128 characters." }, 400);
    }

    let res;
    try {
      res = action === "email_signup"
        ? await supaAuthFetch(cfg, "/signup", {
            method: "POST",
            body: {
              email,
              password,
              data: displayName ? { full_name: displayName } : undefined,
            },
          })
        : await supaAuthFetch(cfg, "/token?grant_type=password", {
            method: "POST",
            body: { email, password },
          });
    } catch {
      return json({ error: "Could not reach the sign-in service. Try again in a moment." }, 502);
    }

    const authJson = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = authJson?.error_description || authJson?.msg || authJson?.message || "Authentication failed.";
      return json({ error: msg }, res.status === 429 ? 429 : 400);
    }

    // If Supabase requires email confirmation on sign-up, access_token won't be present yet.
    if (!authJson?.access_token) {
      return json({
        ok: true,
        needsEmailConfirm: true,
        message: "Account created! Check your email inbox to confirm your address, then sign in.",
      });
    }

    const session = packSession(authJson);
    const sessionCookie = serializeCookie(
      SESSION_COOKIE,
      encodeCookiePayload(session, cfg.secret),
      { maxAge: 60 * 60 * 24 * 30, secure },
    );
    ensureCreatorProfile(cfg, session).catch(() => {});
    return json({ ok: true, user: session.user }, 200, [sessionCookie]);
  }

  if (action === "login") {
    if (request.method !== "GET") return json({ error: "Use GET." }, 405);
    if (!cfg.configured) {
      return redirect(`${originOf(request)}/#/account?auth_error=${encodeURIComponent("Cloud accounts are not configured on this server yet.")}`);
    }
    if (!cfg.authSecretReady) {
      return redirect(`${originOf(request)}/#/account?auth_error=${encodeURIComponent("Server AUTH_SECRET (32+ chars) must be set before signing in.")}`);
    }
    const provider = (url.searchParams.get("provider") || "google").toLowerCase();
    if (!cfg.providers.includes(provider)) {
      return redirect(`${originOf(request)}/#/account?auth_error=${encodeURIComponent("That sign-in provider is not enabled.")}`);
    }
    const next = safeNextHash(url.searchParams.get("next") || "/account");
    const { verifier, challenge, state } = createPkce();

    // Google straight back to this site, so its account picker names us.
    const google = provider === "google" ? googleDirectConfig() : null;
    if (google) {
      const { nonce, hashed } = createNonce();
      const directCookie = serializeCookie(
        OAUTH_COOKIE,
        encodeCookiePayload({ verifier, state, next, provider, nonce, direct: true }, cfg.secret),
        { maxAge: 60 * 10, secure },
      );
      return redirect(googleAuthUrl(google, { origin: originOf(request), state, challenge, hashedNonce: hashed }), [directCookie]);
    }

    const callbackUrl = `${originOf(request)}/api/auth?action=callback&state=${encodeURIComponent(state)}`;
    const authUrl = new URL(`${cfg.url}/auth/v1/authorize`);
    authUrl.searchParams.set("provider", provider);
    authUrl.searchParams.set("redirect_to", callbackUrl);
    authUrl.searchParams.set("code_challenge", challenge);
    authUrl.searchParams.set("code_challenge_method", "s256");
    if (provider === "google") authUrl.searchParams.set("prompt", "select_account");

    const oauthCookie = serializeCookie(
      OAUTH_COOKIE,
      encodeCookiePayload({ verifier, state, next, provider }, cfg.secret),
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
    if (!cfg.configured || !cfg.authSecretReady) {
      return redirect(`${origin}/#/account?auth_error=${encodeURIComponent("Cloud accounts are not configured on this server.")}`, [clearOauth]);
    }
    const code = url.searchParams.get("code");
    const returnedState = url.searchParams.get("state") || "";
    const cookies = parseCookies(request);
    const pending = decodeCookiePayload(cookies[OAUTH_COOKIE], cfg.secret);
    if (!code || !pending?.verifier || !pending?.state || !constantTimeEqual(returnedState, pending.state)) {
      return redirect(`${origin}/#/account?auth_error=${encodeURIComponent("Sign-in session expired or invalid. Please try again.")}`, [clearOauth]);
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
    ensureCreatorProfile(cfg, session).catch(() => {});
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
