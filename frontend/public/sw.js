// Cache only immutable static assets. Never cache HTML, RSC payloads or auth-dependent
// responses, otherwise /admin would be served from cache after login or logout.
/*const CACHE = "helcuz-static-v2";
const PRECACHE = [
    "/manifest.json",
    "/icon.svg",
    "/icon-192.svg",
    "/icon-512.svg"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches
            .open(CACHE)
            .then(cache => cache.addAll(PRECACHE))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches
            .keys()
            .then(keys =>
                Promise.all(
                    keys
                        .filter(key => key !== CACHE)
                        .map(key => caches.delete(key))
                )
            )
            .then(() => self.clients.claim())
    );
});

const cacheable = url =>
    url.pathname.startsWith("/_next/static/") ||
    /\.(png|jpg|jpeg|svg|gif|webp|avif|ico|woff2?|ttf)$/.test(url.pathname);

self.addEventListener("fetch", event => {
    const { request } = event;
    if (request.method !== "GET") return;

    const url = new URL(request.url);
    // Same-origin only, and never touch navigations (they carry the session cookie and
    // must always hit the network so Next.js can read it fresh).
    if (url.origin !== self.location.origin) return;
    if (request.mode === "navigate") return;
    if (url.pathname.startsWith("/api/")) return;
    if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc"))
        return;
    if (!cacheable(url)) return;

    event.respondWith(
        caches.match(request).then(cached => {
            if (cached) return cached;
            return fetch(request).then(response => {
                if (response.ok) {
                    const clone = response.clone();
                    caches.open(CACHE).then(cache => cache.put(request, clone));
                }
                return response;
            });
        })
    );
});*/
