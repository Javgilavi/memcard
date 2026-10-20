// memcard's service worker: an offline page, nothing else. It never caches
// pages, data or images, so nobody sees a stale diary. Page loads go to the
// network as usual (with navigation preload, so starting this worker doesn't
// delay them); only when the network fails does it answer with /offline.
// Registered by components/layout/service-worker.tsx. Bump VERSION to replace
// the stored offline page. To retire the worker, ship a sw.js whose activate
// handler calls self.registration.unregister(); browsers pick it up on their
// next visit.

const VERSION = 1;
const CACHE = `memcard-offline-v${VERSION}`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // Fetch first, so a failed install leaves no empty cache behind (and the
      // previous worker keeps running).
      const response = await fetch(OFFLINE_URL, { cache: "reload" });
      if (!response.ok) throw new Error(`${OFFLINE_URL} answered ${response.status}`);
      await (await caches.open(CACHE)).put(OFFLINE_URL, response);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("memcard-offline-") && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  // Only full page loads that just read (GET). Client-side navigations, data
  // and assets are left alone; when one of those fails offline, Next falls
  // back to a full load, which lands here. Form posts are left alone too: the
  // offline page reloads itself, and reloading a post would send it again.
  if (event.request.mode !== "navigate" || event.request.method !== "GET") return;
  event.respondWith(
    (async () => {
      try {
        const response = (await event.preloadResponse) ?? (await fetch(event.request));
        if (response.status === 401 && response.headers.has("WWW-Authenticate")) {
          return await stepAsideForPassword();
        }
        return response;
      } catch {
        const offline = await caches.match(OFFLINE_URL, { cacheName: CACHE });
        return offline ?? Response.error();
      }
    })(),
  );
});

// The optional site password (proxy.ts) answers 401, but browsers only show
// their password prompt for page loads that don't go through a worker. So the
// worker removes itself and reloads; the reload goes straight to the network,
// the prompt appears, and the site registers the worker again once it loads.
async function stepAsideForPassword() {
  await self.registration.unregister();
  return new Response('<!doctype html><meta charset="utf-8"><script>location.reload()</script>', {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
