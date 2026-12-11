// Google sign-in that returns to this site instead of to Supabase.
//
// With the plain Supabase flow Google sends the user back to
// <project>.supabase.co, so Google's account picker says "continue to
// <project>.supabase.co". When GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are
// set (the same client Supabase's Google provider uses), we run the Google
// step ourselves with /api/google-callback as the return address, then hand
// Google's ID token to Supabase (grant_type=id_token). Google then names this
// site, and Supabase still owns the account and session.
import crypto from "node:crypto";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_CALLBACK_PATH = "/api/google-callback";

// Preview deployments live on other addresses that Google doesn't know, so
// they keep the Supabase flow.
export function googleDirectConfig() {
  const clientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;
  if (process.env.VERCEL_ENV === "preview") return null;
  return { clientId, clientSecret };
}

// Google gets the SHA-256 of the nonce; Supabase gets the nonce itself and
// checks that it hashes to the value inside the ID token.
export function createNonce() {
  const nonce = crypto.randomBytes(16).toString("base64url");
  const hashed = crypto.createHash("sha256").update(nonce).digest("hex");
  return { nonce, hashed };
}

export function googleAuthUrl(google, { origin, state, challenge, hashedNonce }) {
  const u = new URL(GOOGLE_AUTH_URL);
  u.searchParams.set("client_id", google.clientId);
  u.searchParams.set("redirect_uri", `${origin}${GOOGLE_CALLBACK_PATH}`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", state);
  u.searchParams.set("nonce", hashedNonce);
  u.searchParams.set("code_challenge", challenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("prompt", "select_account");
  return u.toString();
}

// Swaps Google's one-time code for an ID token.
export async function exchangeGoogleCode(google, { origin, code, verifier }) {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      client_id: google.clientId,
      client_secret: google.clientSecret,
      code,
      code_verifier: verifier,
      grant_type: "authorization_code",
      redirect_uri: `${origin}${GOOGLE_CALLBACK_PATH}`,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.id_token) {
    throw new Error(body.error_description || body.error || "Google did not confirm the sign-in.");
  }
  return body.id_token;
}
