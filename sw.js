const CACHE_NAME = "toolnest-v5";
// Bare AI files: ek dafa download, phir cache se. File badlein to ye naam (v1) barhayein.
const MODEL_CACHE = "toolnest-models-v1";
const CORE_ASSETS = [
  "/", "/index.html", "/offline.html", "/assets/home.css", "/assets/home.js",
  "/assets/common.js", "/favicon.svg", "/assets/theme.js"
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(CORE_ASSETS)));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== MODEL_CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
function save(name, request, response) {
  if (response && response.status === 200) {
    const copy = response.clone();
    caches.open(name).then((c) => c.put(request, copy));
  }
  return response;
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/assets/models/") || url.pathname.startsWith("/assets/vendor/")) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((r) => save(MODEL_CACHE, request, r))));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((r) => save(CACHE_NAME, request, r))
      .catch(() => caches.match(request).then((c) => c || caches.match("/offline.html"))));
    return;
  }
  event.respondWith(fetch(request, { cache: "no-cache" }).then((r) => save(CACHE_NAME, request, r))
    .catch(() => caches.match(request)));
});
