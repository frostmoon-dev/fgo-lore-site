// Local server: serves public/ and runs the same api/*.js handlers Vercel
// uses. Start with `npm start`. (Named dev.js, not server.js, because Vercel
// treats a root server.js as the whole app.)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

const PORT = Number(process.env.PORT ?? 3000);
const ROOT = path.resolve("public");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json",
};
const api = {
  "/api/chat": () => import("./api/chat.js"),
  "/api/models": () => import("./api/models.js"),
  "/api/search": () => import("./api/search.js"),
  "/api/config": () => import("./api/config.js"),
  "/api/card": () => import("./api/card.js"),
  "/api/auth": () => import("./api/auth.js"),
  "/api/google-callback": () => import("./api/google-callback.js"),
  "/api/sync": () => import("./api/sync.js"),
  "/api/community": () => import("./api/community.js"),
  "/api/creators": () => import("./api/creators.js"),
  "/api/health": () => import("./api/health.js"),
};

async function handleApi(req, res, load) {
  const { default: handler } = await load();
  const controller = new AbortController();
  res.on("close", () => controller.abort()); // stop the upstream call if the tab goes away
  const host = req.headers.host || `localhost:${PORT}`;
  const fwdHeaders = { "content-type": req.headers["content-type"] ?? "application/json", host };
  for (const h of ["cookie", "origin", "referer", "sec-fetch-site", "content-length", "x-forwarded-proto", "x-forwarded-host", "x-forwarded-for"]) {
    if (req.headers[h]) fwdHeaders[h] = req.headers[h];
  }
  const request = new Request(`http://${host}${req.url}`, {
    method: req.method,
    headers: fwdHeaders,
    body: ["GET", "HEAD"].includes(req.method) ? undefined : Readable.toWeb(req),
    duplex: "half",
    signal: controller.signal,
  });
  const response = await handler.fetch(request);
  const outHeaders = {};
  for (const [k, v] of response.headers) {
    if (k.toLowerCase() !== "set-cookie") outHeaders[k] = v;
  }
  const cookies = response.headers.getSetCookie?.() ?? [];
  if (cookies.length) outHeaders["set-cookie"] = cookies;
  res.writeHead(response.status, outHeaders);
  if (!response.body) return res.end();
  Readable.fromWeb(response.body).on("error", () => res.end()).pipe(res);
}

function serveStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain" });
    return res.end("Bad request");
  }
  let file = path.resolve(ROOT, "." + pathname);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    return res.end("Forbidden");
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
  res.writeHead(200, {
    "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  fs.createReadStream(file).pipe(res);
}

http.createServer(async (req, res) => {
  const load = api[req.url.split("?")[0]];
  try {
    if (load) await handleApi(req, res, load);
    else serveStatic(req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
}).listen(PORT, "127.0.0.1", () => {
  // 127.0.0.1 = only your own computer can open the site.
  console.log(`MoonPaper running at http://localhost:${PORT}`);
});
