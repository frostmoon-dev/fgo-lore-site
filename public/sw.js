// Makes the installed app open instantly and work without a connection for
// everything except talking to the model. Network first, so an update is
// picked up on the next visit; the cache is only the fallback when offline.
// API calls and other sites are never cached.
const CACHE = "moonpaper-v23";
const SHELL = [
  "/", "/index.html", "/style.css?v=23", "/favicon.png?v=9", "/logo.png?v=9", "/manifest.webmanifest", "/icon-192.png", "/library.json",
  "/assets/icons/sun.webp", "/assets/icons/moon.webp", "/assets/icons/loupe.webp", "/assets/icons/key.webp",
  "/assets/icons/quill.webp", "/assets/icons/lantern.webp", "/assets/icons/compass.webp", "/assets/icons/stage.webp",
  "/assets/textures/bookcloth-dark.webp", "/assets/textures/parchment-light.webp", "/assets/textures/faceted-obsidian.webp", "/assets/textures/faceted-parchment.webp",
  "/js/app.js", "/js/theme-init.js", "/js/store.js", "/js/db.js", "/js/sync.js", "/js/ui.js", "/js/api.js", "/js/prompt.js",
  "/js/markdown.js", "/js/card.js", "/js/ai.js", "/js/chart.js", "/js/memory.js", "/js/install.js", "/js/palette.js", "/js/help.js", "/js/looks.js", "/js/ambience.js", "/js/brutal-3d.js", "/js/fgo-assets.js",
  "/js/chat/utils.js", "/js/chat/scroll.js", "/js/chat/find.js", "/js/chat/cards.js", "/js/chat/stage.js",
  "/js/views/home.js", "/js/views/chat.js", "/js/views/bot-edit.js", "/js/views/personas.js", "/js/views/prompt.js",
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
