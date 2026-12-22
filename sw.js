// LOL CUP 2027 service worker
// Statische bestanden: cache-first (spelregels werken offline).
// Supabase/API-verkeer: altijd netwerk, nooit cachen.
const CACHE = "lol-cup-v1";
const CORE = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./site.webmanifest",
  "./images/logo.png",
  "./images/icon-192.png",
  "./images/icon-512.png",
  "./images/apple-touch-icon.png",
  "./images/favicon-64.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Alleen eigen domein cachen; Supabase en CDN altijd live ophalen.
  if (url.origin !== self.location.origin || event.request.method !== "GET") {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      // Stale-while-revalidate: direct tonen, op de achtergrond verversen.
      return cached || network;
    })
  );
});
