const CACHE_NAME = "toolnest-v1";

const CORE_ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/assets/home.css",
  "/assets/home.js",
  "/favicon.svg",
  "/pages/about.html",
  "/pages/contact.html",
  "/pages/privacy.html",
  "/pages/terms.html"
];

// Install: core assets cache karein
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

// Activate: purane caches delete karein
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Fetch: network-first strategy (fresh content + offline fallback)
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  // AdSense / analytics / third-party CDN ko cache na karein
  if (
    url.hostname.includes("googlesyndication.com") ||
    url.hostname.includes("doubleclick.net") ||
    url.hostname.includes("google-analytics.com") ||
    url.hostname.includes("cdnjs.cloudflare.com")
  ) {
    return; // browser default network handle karega
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Successful response ka copy cache mein save karein
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, copy);
          });
        }
        return response;
      })
      .catch(() => {
        // Network fail ho to cache se serve karein
        return caches.match(event.request).then((cached) => {
          return cached || caches.match("/offline.html");
        });
      })
  );
});
