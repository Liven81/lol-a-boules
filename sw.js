// LOL CUP 2027 service worker
// Statische bestanden: cache-first (spelregels werken offline).
// Supabase/API-verkeer: altijd netwerk, nooit cachen.
const CACHE = "lol-cup-v100";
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
      // HTML/JS/CSS: eerst netwerk zodat wijzigingen meteen zichtbaar zijn.
      if (/\.(html|js|css)$/.test(url.pathname) || url.pathname.endsWith("/")) {
        return network.then((r) => r || cached).catch(() => cached);
      }
      return cached || network;
    })
  );
});

// Pushmeldingen: wedstrijd gepland/verplaatst, score ingegeven,
// score definitief of betwist. De payload komt van de Supabase
// Edge Function "send-push".
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "LOL CUP 2027";
  const options = {
    body: data.body || "",
    icon: "images/icon-192.png",
    badge: "images/favicon-64.png",
    tag: data.tag || "lol-cup",
    data: { url: data.url || "./#kalender" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "./#kalender", self.location.href).href;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((vensters) => {
      for (const venster of vensters) {
        if (venster.url.startsWith(self.location.origin) && "focus" in venster) {
          venster.navigate(url);
          return venster.focus();
        }
      }
      return clients.openWindow(url);
    })
  );
});
