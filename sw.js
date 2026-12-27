const CACHE_NAME = "toolnest-v4"; // version bump karein

// Sirf core assets precache karein — saare tool pages nahi
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/assets/home.css",
  "/assets/home.js",
  "/favicon.svg",
  "/assets/theme.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  // AdSense / third-party scripts ko cache na karein
  if (
    url.hostname.includes("googlesyndication.com") ||
    url.hostname.includes("doubleclick.net") ||
    url.hostname.includes("cdnjs.cloudflare.com")
  ) return;

  // HTML pages: Network-First (fresh content, cache fallback)
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request).then((c) => c || caches.match("/offline.html")))
    );
    return;
  }

  // Static assets: network-first, taake naye fixes foran milen
  event.respondWith(
    fetch(event.request, { cache: "no-cache" }).then((response) => {
      if (response && response.status === 200) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request))
  );
});
