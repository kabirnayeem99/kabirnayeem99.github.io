/**
 * Offline-first service worker. Auto-versioned at build time.
 *
 * Strategy (same-origin GET only):
 * - Pages and data: network-first (fresh first); offline, the cached copy or /offline.html.
 * - /_astro/ (content-hashed): cache-first, they never change under a name.
 * - /assets/ (stylesheets, fonts, drawings, pictures): stale-while-revalidate, answered from
 *   the cache at once and refreshed behind it; each build's new worker precaches afresh.
 *
 * Served at /service-worker.js by src/pages/service-worker.js.ts, which compiles this file
 * and declares CACHE_VERSION ahead of it. Type-checked against the worker globals by the
 * tsconfig.json beside it.
 */
declare const CACHE_VERSION: string;
declare const self: ServiceWorkerGlobalScope;

const PRECACHE_NAME = "person-portfolio-precache-" + CACHE_VERSION;
const RUNTIME_CACHE_NAME = "person-portfolio-runtime-" + CACHE_VERSION;

const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/offline.html",
  "/stats.html",
  "/work.html",
  "/project.html",
  "/blog.html",
  "/reading.html",
  "/ar.html",
  "/ar/stats.html",
  "/ar/work.html",
  "/ar/project.html",
  "/ar/blog.html",
  "/bn.html",
  "/bn/stats.html",
  "/bn/work.html",
  "/bn/project.html",
  "/bn/blog.html",
  "/ur.html",
  "/ur/stats.html",
  "/ur/work.html",
  "/ur/project.html",
  "/ur/blog.html",
  "/assets/css/styles.css",
  "/assets/css/home.css",
  "/assets/css/project.css",
  "/assets/css/reading.css",
  "/assets/css/stats.css",
  "/assets/css/work.css",
  "/assets/css/blog.css",
  "/assets/css/not-found.css",
  // what every page's first screen draws: the one font, cursors, legend and marks
  "/assets/fonts/hand-latin.woff2",
  "/assets/fonts/hand-arabic.woff2",
  "/assets/fonts/hand-bengali.woff2",
  "/assets/icons/cursor/torch.svg",
  "/assets/icons/cursor/hammer.svg",
  "/assets/icons/cursor/text.svg",
  "/assets/icons/skills.svg",
  "/assets/images/legend.svg",
  "/assets/images/hand-rule.svg",
  "/assets/images/flourish.svg",
  "/assets/images/watermark/index.svg",
  "/assets/images/watermark/reading.svg",
  "/assets/images/watermark/work.svg",
  "/assets/images/watermark/project.svg",
  "/assets/images/watermark/blog.svg",
  "/assets/images/watermark/stats.svg",
  "/assets/images/desk/binder-clip.svg",
  "/assets/images/desk/compass.svg",
  "/assets/images/desk/fountain-pen.svg",
  "/assets/images/desk/pencil.svg",
  "/assets/images/desk/reading-glasses.svg",
  "/assets/images/desk/tea-cup.svg",
  "/assets/images/desk/typewriter.svg",
  "/assets/images/glance/book.svg",
  "/assets/images/glance/calendar.svg",
  "/assets/images/glance/clock.svg",
  "/assets/images/glance/commit.svg",
  "/assets/images/glance/cup.svg",
  "/assets/images/glance/hammer.svg",
  "/assets/images/glance/pen.svg",
  "/assets/images/glance/spark.svg",
  "/assets/images/glance/tag.svg",
  "/assets/images/glance/tick.svg",
  "/assets/data/book-notes-en.json",
  "/assets/data/book-notes-bn.json",
  "/assets/data/book-notes-ar.json",
  "/assets/data/book-notes-ur.json",
  "/assets/icons/android-chrome-192x192.png",
  "/assets/icons/android-chrome-512x512.png",
  "/assets/icons/apple-touch-icon.png",
  "/assets/icons/favicon-16x16.png",
  "/assets/icons/favicon-32x32.png",
  "/assets/icons/favicon.ico",
  "/site.webmanifest",
];

// Install: precache shell + all pages so offline navigation works immediately.
async function precacheSite(): Promise<void> {
  const cache = await caches.open(PRECACHE_NAME);
  await cache.addAll(PRECACHE_URLS);
  await self.skipWaiting();
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheSite());
});

// Activate: delete old versioned caches and claim all clients.
async function replaceOldCaches(): Promise<void> {
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key !== PRECACHE_NAME && key !== RUNTIME_CACHE_NAME)
      .map(async (key) => caches.delete(key)),
  );
  await self.clients.claim();
}

self.addEventListener("activate", (event) => {
  event.waitUntil(replaceOldCaches());
});

async function matchOfflineFallback(request: Request): Promise<Response | undefined> {
  const runtime = await caches.open(RUNTIME_CACHE_NAME);
  const runtimeMatch = await runtime.match(request);
  if (runtimeMatch) return runtimeMatch;

  const precache = await caches.open(PRECACHE_NAME);
  const precacheMatch = await precache.match(request);
  if (precacheMatch) return precacheMatch;

  if (request.mode === "navigate") {
    return precache.match("/offline.html");
  }

  return undefined;
}

async function networkFirst(request: Request): Promise<Response> {
  const runtime = await caches.open(RUNTIME_CACHE_NAME);
  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      await runtime.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const fallback = await matchOfflineFallback(request);
    if (fallback) return fallback;
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function cacheFirst(request: Request): Promise<Response> {
  const cached = await caches.match(request);
  return cached ?? networkFirst(request);
}

async function staleWhileRevalidate(request: Request, event: FetchEvent): Promise<Response> {
  const cached = await caches.match(request);
  if (!cached) return networkFirst(request);
  // refresh behind the answer; offline, the cached copy simply stays
  event.waitUntil(networkFirst(request).then(() => undefined));
  return cached;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_astro/")) {
    event.respondWith(cacheFirst(request));
  } else if (url.pathname.startsWith("/assets/") && !url.pathname.startsWith("/assets/data/")) {
    event.respondWith(staleWhileRevalidate(request, event));
  } else {
    event.respondWith(networkFirst(request));
  }
});

export {};
