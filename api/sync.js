// Cloud sync endpoint for MoonPaper (Supabase PostgREST + RLS).
// - GET    /api/sync?since=<ms>  -> returns records changed since <ms> for auth.uid()
// - POST   /api/sync             -> upserts a batch of records for auth.uid()
// - DELETE /api/sync             -> removes all synced cloud records for auth.uid()
import {
  ALLOWED_STORES, json, getSession, supaRestFetch,
  protectRecordForStorage, unprotectRecordFromStorage,
} from "../lib/supabase.js";
import { checkRateLimit } from "../lib/rate-limit.js";
import { verifySameOrigin, readJsonBody } from "../lib/security.js";

const MAX_BATCH = 200;
const MAX_SYNC_BYTES = 4_200_000;

async function handle(request) {
  const csrfErr = verifySameOrigin(request);
  if (csrfErr) return json({ error: csrfErr }, 403);

  const { session, cookies, cfg } = await getSession(request);
  if (!cfg.configured) return json({ error: "Cloud sync is not configured on this server." }, 503);
  if (!session) return json({ error: "Sign in to sync your data." }, 401, cookies);

  const rl = checkRateLimit(`sync:${session.user.id}`, { limit: 90, windowMs: 60_000 });
  if (!rl.ok) return json({ error: "Sync rate limit reached. Wait a moment." }, 429, cookies);

  if (request.method === "GET") {
    const url = new URL(request.url);
    const since = Math.max(0, Number(url.searchParams.get("since") ?? 0) || 0);
    const query = `/mp_records?select=store,record_id,data,updated_at,deleted_at&updated_at=gt.${since}&order=updated_at.asc&limit=2000`;
    let res;
    try {
      res = await supaRestFetch(cfg, session.at, query);
    } catch {
      return json({ error: "Could not reach the database." }, 502, cookies);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return json({ error: text || `Database read failed (${res.status}).` }, res.status === 401 ? 401 : 502, cookies);
    }
    const rows = await res.json();
    const records = (Array.isArray(rows) ? rows : []).map((r) => ({
      store: r.store,
      record_id: r.record_id,
      data: r.deleted_at ? null : unprotectRecordFromStorage(r.store, r.record_id, r.data, cfg.secret),
      updated_at: Number(r.updated_at) || 0,
      deleted_at: r.deleted_at ? Number(r.deleted_at) : null,
    }));
    return json({ records, serverTime: Date.now() }, 200, cookies);
  }

  if (request.method === "POST") {
    const parsed = await readJsonBody(request, { maxBytes: MAX_SYNC_BYTES });
    if (parsed.error) return json({ error: parsed.error }, parsed.status, cookies);
    const body = parsed.data;
    const items = Array.isArray(body?.records) ? body.records : [];
    if (!items.length) return json({ ok: true, count: 0, serverTime: Date.now() }, 200, cookies);
    if (items.length > MAX_BATCH) return json({ error: `Send at most ${MAX_BATCH} records per batch.` }, 413, cookies);

    const rows = [];
    for (const item of items) {
      if (!item || !ALLOWED_STORES.has(item.store) || typeof item.record_id !== "string" || !item.record_id || item.record_id.length > 160) {
        return json({ error: "Invalid record in sync batch." }, 400, cookies);
      }
      const deletedAt = item.deleted_at ? Number(item.deleted_at) : null;
      const updatedAt = Math.max(1, Number(item.updated_at) || Date.now());
      rows.push({
        user_id: session.user.id,
        store: item.store,
        record_id: item.record_id,
        data: deletedAt ? null : protectRecordForStorage(item.store, item.record_id, item.data ?? null, cfg.secret),
        updated_at: updatedAt,
        deleted_at: deletedAt,
      });
    }

    let res;
    try {
      res = await supaRestFetch(cfg, session.at, "/mp_records?on_conflict=user_id,store,record_id", {
        method: "POST",
        body: rows,
        prefer: "resolution=merge-duplicates,return=minimal",
      });
    } catch {
      return json({ error: "Could not reach the database." }, 502, cookies);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return json({ error: text || `Database write failed (${res.status}).` }, res.status === 401 ? 401 : 502, cookies);
    }
    return json({ ok: true, count: rows.length, serverTime: Date.now() }, 200, cookies);
  }

  if (request.method === "DELETE") {
    let res;
    try {
      res = await supaRestFetch(cfg, session.at, `/mp_records?user_id=eq.${encodeURIComponent(session.user.id)}`, {
        method: "DELETE",
        prefer: "return=minimal",
      });
    } catch {
      return json({ error: "Could not reach the database." }, 502, cookies);
    }
    if (!res.ok) {
      return json({ error: `Could not delete cloud data (${res.status}).` }, res.status === 401 ? 401 : 502, cookies);
    }
    return json({ ok: true }, 200, cookies);
  }

  return json({ error: "Use GET, POST or DELETE." }, 405, cookies);
}

export default { fetch: handle };
