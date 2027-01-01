// Makes the installed app open instantly and work without a connection for
// everything except talking to the model. Network first, so an update is
// picked up on the next visit; the cache is only the fallback when offline.
// API calls and other sites are never cached.
// The sheets of the full looks are here; their pictures are cached as they are used.
const CACHE = "moonpaper-v136";
const SHELL = [
  "/", "/index.html", "/style.css?v=107", "/ahs.css?v=7", "/looks/worlds.css?v=3", "/looks/greenhouse/look.css?v=2", "/looks/nightpost/look.css?v=2", "/looks/jirai/look.css?v=6", "/looks/mori/look.css?v=5", "/favicon.png?v=9", "/logo.png?v=9", "/manifest.webmanifest", "/icon-192.png", "/library.json",
  "/js/app.js", "/js/theme-init.js", "/js/store.js", "/js/db.js", "/js/sync.js", "/js/community.js", "/js/ui.js", "/js/api.js", "/js/prompt.js",
  "/js/markdown.js", "/js/card.js", "/js/ai.js", "/js/guard.js", "/js/setup.js", "/js/chart.js", "/js/memory.js", "/js/install.js", "/js/palette.js", "/js/help.js", "/js/looks.js", "/js/contrast.js", "/js/lorebook-io.js", "/js/ambience.js", "/js/motion.js", "/js/canon.js", "/js/sources.js",
  "/js/chat/utils.js", "/js/chat/scroll.js", "/js/chat/find.js", "/js/chat/cards.js", "/js/chat/evidence.js", "/js/chat/clipboard.js", "/js/chat/stage.js",
  "/js/views/home.js", "/js/views/explore.js", "/js/views/character-public.js", "/js/views/creator.js", "/js/views/studio.js",
  "/js/views/chat.js", "/js/views/bot-edit.js", "/js/views/personas.js", "/js/views/prompt.js",
  "/js/views/lore.js", "/js/views/scrapbook.js", "/js/views/connection.js", "/js/views/settings.js", "/js/views/search.js", "/js/views/account.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((url) => c.add(url).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    } catch {
      const hit = await caches.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      if (e.request.mode === "navigate") return (await caches.match("/")) ?? Response.error();
      return Response.error();
    }
  })());
});
