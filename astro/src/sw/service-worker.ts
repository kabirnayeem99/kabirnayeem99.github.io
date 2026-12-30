/**
 * Offline-first service worker. Auto-versioned at build time.
 *
 * Strategy (same-origin GET only):
 * - Pages and data: network-first, revalidated with the server every time (GitHub Pages lets
 *   browsers keep a page ten minutes; a new build must show on the next visit, not after a
 *   hard refresh); offline, the cached copy or /offline.html.
 * - /_astro/ (content-hashed) and /assets/ with ?v= (content-versioned, src/lib/asset-version.ts):
 *   cache-first, they never change under a name.
 * - Other /assets/ (pictures): stale-while-revalidate, answered from the cache at once and
 *   refreshed behind it.
 *
 * Served at /service-worker.js by src/pages/service-worker.js.ts, which compiles this file
 * and declares CACHE_VERSION and ASSET_VERSIONS ahead of it. Type-checked against the worker globals by the
 * tsconfig.json beside it.
 */
import { PRECACHE_URLS } from "./precache-urls";

declare const CACHE_VERSION: string;
/** Each precached file's content-versioned URL, by its plain one. */
declare const ASSET_VERSIONS: Readonly<Record<string, string>>;
declare const self: ServiceWorkerGlobalScope;

const PRECACHE_NAME = "person-portfolio-precache-" + CACHE_VERSION;
const RUNTIME_CACHE_NAME = "person-portfolio-runtime-" + CACHE_VERSION;

// Install: precache shell + all pages so offline navigation works immediately.
async function precacheSite(): Promise<void> {
  const cache = await caches.open(PRECACHE_NAME);
  // past the HTTP cache: a copy a few minutes old must not become the offline one
  await cache.addAll(PRECACHE_URLS.map((url) => new Request(ASSET_VERSIONS[url] ?? url, { cache: "reload" })));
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
    // revalidated with the server: an unchanged file costs a 304, a changed one comes fresh
    const networkResponse = await fetch(request, { cache: "no-cache" });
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
  // video is asked for in pieces, and a partial answer cannot be cached
  if (request.headers.has("range")) return;
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_astro/") || (url.pathname.startsWith("/assets/") && url.searchParams.has("v"))) {
    event.respondWith(cacheFirst(request));
  } else if (url.pathname.startsWith("/assets/") && !url.pathname.startsWith("/assets/data/")) {
    event.respondWith(staleWhileRevalidate(request, event));
  } else {
    event.respondWith(networkFirst(request));
  }
});

export {};
