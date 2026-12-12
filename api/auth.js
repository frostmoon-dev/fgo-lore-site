// Auth endpoint for MoonPaper (Supabase PKCE OAuth + Email/Password BFF).
// - GET  /api/auth?action=session                -> { configured, providers, emailAuth, keyEncryption, user }
// - GET  /api/auth?action=login&provider=google  -> redirects to Google (lib/google.js) or Supabase OAuth
// - GET  /api/auth?action=callback&code=...      -> exchanges PKCE code, sets HttpOnly session cookie
// - POST /api/auth?action=email_signup           -> creates account with email + password (+ optional name)
// - POST /api/auth?action=email_signin           -> signs in with email + password, sets HttpOnly cookie
// - POST /api/auth?action=email_reset            -> emails a password reset link (same answer whether or not the account exists)
// - POST /api/auth?action=email_resend           -> sends the sign-up confirmation email again
// - POST /api/auth?action=adopt_session          -> turns the tokens from an email link (confirm / reset) into the session cookie
// - POST /api/auth?action=password_update        -> sets a new password for the signed-in user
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

// Supabase's wording, turned into plain advice. `code` lets the page offer the
// right next step (resend the confirmation, or reset the password).
function friendlyAuthError(raw) {
  const msg = String(raw?.error_description || raw?.msg || raw?.message || raw?.error || "");
  const code = String(raw?.error_code || raw?.code || "");
  if (/invalid login credentials|invalid_credentials/i.test(msg + code)) {
    return { error: "That email and password don't match an account. Check them, or reset your password.", code: "invalid_credentials" };
  }
  if (/email not confirmed|email_not_confirmed/i.test(msg + code)) {
    return { error: "Confirm your email first: open the link we sent you. Didn't get it? Send it again.", code: "email_not_confirmed" };
  }
  if (/already registered|user_already_exists|already been registered/i.test(msg + code)) {
    return { error: "There's already an account with this email. Sign in instead, or reset your password.", code: "user_exists" };
  }
  if (/weak|pwned|leaked|weak_password/i.test(msg + code)) {
    return { error: "Choose a stronger password: this one is too common or has appeared in a data leak.", code: "weak_password" };
  }
  if (/rate limit|too many|over_email_send_rate_limit|over_request_rate_limit/i.test(msg + code)) {
    return { error: "Too many tries for now. Wait a minute, then try again.", code: "rate_limited" };
  }
  if (/same_password|should be different/i.test(msg + code)) {
    return { error: "Pick a password that's different from your old one.", code: "same_password" };
  }
  return { error: msg || "Something went wrong. Please try again.", code };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
    if (!email || !EMAIL_RE.test(email)) {
      return json({ error: "Enter a valid email address." }, 400);
    }
    if (password.length < 8 || password.length > 128) {
      return json({ error: "Password must be 8 to 128 characters." }, 400);
    }

    let res;
    try {
      res = action === "email_signup"
        // The confirmation link comes back to the address the person signed
        // up on (see takeAuthReturn in sync.js); Supabase only honours it if
        // it is in the project's Redirect URLs, otherwise it uses the Site URL.
        ? await supaAuthFetch(cfg, `/signup?redirect_to=${encodeURIComponent(`${originOf(request)}/`)}`, {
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
      return json(friendlyAuthError(authJson), res.status === 429 ? 429 : 400);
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

  // ---- Password reset, confirmation resend, and email-link sessions ----
  if (["email_reset", "email_resend", "adopt_session", "password_update"].includes(action)) {
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);
    if (!cfg.configured) return json({ error: "Cloud accounts are not configured on this server yet." }, 503);
    if (!cfg.authSecretReady) return json({ error: "Server AUTH_SECRET (32+ chars) must be set before signing in." }, 503);
    const rl = checkRateLimit(`auth:${action}:${getClientIp(request)}`, { limit: action === "adopt_session" ? 12 : 6, windowMs: 60_000 });
    if (!rl.ok) return json({ error: "Too many tries for now. Wait a minute, then try again.", code: "rate_limited" }, 429);
    const parsed = await readJsonBody(request, { maxBytes: 16_384 });
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const body = parsed.data ?? {};
    const origin = originOf(request);

    if (action === "email_reset" || action === "email_resend") {
      if (!cfg.allowEmail) return json({ error: "Email sign-in is disabled on this server." }, 403);
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!email || !EMAIL_RE.test(email)) return json({ error: "Enter a valid email address.", code: "bad_email" }, 400);
      // The link in the email comes back to the site's front page; the app
      // picks the tokens out of the address (see takeAuthReturn in sync.js).
      const back = encodeURIComponent(`${origin}/`);
      let res;
      try {
        res = action === "email_reset"
          ? await supaAuthFetch(cfg, `/recover?redirect_to=${back}`, { method: "POST", body: { email } })
          : await supaAuthFetch(cfg, `/resend?redirect_to=${back}`, { method: "POST", body: { type: "signup", email } });
      } catch {
        return json({ error: "Could not reach the sign-in service. Try again in a moment." }, 502);
      }
      if (res.status === 429) return json(friendlyAuthError(await res.json().catch(() => ({ code: "over_email_send_rate_limit" }))), 429);
      // Same answer either way, so this can't be used to find out who has an account.
      return json({
        ok: true,
        message: action === "email_reset"
          ? `If there's an account for ${email}, a reset link is on its way. It works once and expires in an hour.`
          : `If ${email} is waiting for confirmation, we've sent the link again.`,
      });
    }

    if (action === "adopt_session") {
      const at = String(body.access_token ?? "");
      const rt = String(body.refresh_token ?? "");
      if (!at || !rt || at.length > 8192 || rt.length > 512) return json({ error: "That link is incomplete. Request a new one." }, 400);
      let res;
      try {
        res = await supaAuthFetch(cfg, "/user", { accessToken: at });
      } catch {
        return json({ error: "Could not reach the sign-in service. Try again in a moment." }, 502);
      }
      if (!res.ok) return json({ error: "That link has expired or was already used. Request a new one." }, 401);
      const user = await res.json();
      const expiresIn = Math.max(60, Math.min(Number(body.expires_in) || 3600, 86_400));
      const session = packSession({ access_token: at, refresh_token: rt, expires_in: expiresIn, user });
      const sessionCookie = serializeCookie(SESSION_COOKIE, encodeCookiePayload(session, cfg.secret), { maxAge: 60 * 60 * 24 * 30, secure });
      ensureCreatorProfile(cfg, session).catch(() => {});
      return json({ ok: true, user: session.user }, 200, [sessionCookie]);
    }

    // password_update
    const { session, cookies } = await getSession(request);
    if (!session?.at) return json({ error: "Your reset link has expired. Request a new one." }, 401, cookies);
    const password = String(body.password ?? "");
    if (password.length < 8 || password.length > 128) {
      return json({ error: "Password must be 8 to 128 characters.", code: "bad_password" }, 400, cookies);
    }
    let res;
    try {
      res = await supaAuthFetch(cfg, "/user", { method: "PUT", accessToken: session.at, body: { password } });
    } catch {
      return json({ error: "Could not reach the sign-in service. Try again in a moment." }, 502, cookies);
    }
    if (!res.ok) return json(friendlyAuthError(await res.json().catch(() => ({}))), res.status === 429 ? 429 : 400, cookies);
    return json({ ok: true }, 200, cookies);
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
