// Deployment & multi-user readiness health endpoint.
// GET /api/health -> returns non-secret configuration diagnostics.
import { supaConfig, json, supaPublicRestFetch } from "../lib/supabase.js";
import { googleDirectConfig } from "../lib/google.js";

async function handle(request) {
  if (request.method !== "GET") return json({ error: "Use GET." }, 405);
  const cfg = supaConfig();
  let communityReady = false;
  if (cfg.configured) {
    try {
      const res = await supaPublicRestFetch(cfg, "/mp_published_bots?select=id&limit=1");
      communityReady = res.ok;
    } catch {
      communityReady = false;
    }
  }
  return json({
    ok: true,
    supabaseConfigured: cfg.configured,
    authSecretSet: cfg.secretStrong,
    authSecretReady: cfg.authSecretReady,
    providers: cfg.providers,
    emailAuth: cfg.allowEmail,
    googleDirect: !!googleDirectConfig(),
    communityReady,
    serverKeyAvailable: !!process.env.API_KEY && (!!process.env.ACCESS_CODE || !process.env.VERCEL),
  });
}

export default { fetch: handle };
