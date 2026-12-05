// osailor service worker: installable, and playable offline or with a weak
// signal at sea.
//
// Everything of this origin (the application, its glyphs and, in production,
// the data on the same origin) goes network first, into the cache. With a
// copy in the cache, a network slower than SLOW_MS or down answers from it,
// and the network still refreshes it behind. The wind of past days never
// changes within a publication, so a cached copy is always good enough to
// replay the race. The page itself pulls through here what it needs offline
// (main.js keepOffline): the whole race, not only the days in sight.

const CACHE = "osailor-v1";
const SLOW_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "./manifest.webmanifest"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  const net = caches.open(CACHE).then((cache) =>
    fetch(request).then((response) => {
      if (response.ok) return cache.put(request, response.clone()).then(() => response);
      return response;
    }),
  );
  event.waitUntil(net.catch(() => {}));
  event.respondWith(
    caches.match(request).then((hit) => {
      if (!hit) return net;
      const slow = new Promise((resolve) => setTimeout(() => resolve(hit), SLOW_MS));
      return Promise.race([net.catch(() => hit), slow]);
    }),
  );
});
