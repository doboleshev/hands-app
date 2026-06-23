const CACHE = "hands-v3";
const ASSETS = ["./", "./index.html", "./style.css?v=3", "./app.js?v=3", "./data.js?v=3", "./manifest.json"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.url.includes("nominatim.openstreetmap.org")) return;
  e.respondWith(
    fetch(e.request).catch(() => caches.match(e.request))
  );
});
