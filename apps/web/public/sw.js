// memcard's service worker: an offline page, and the notifications of players
// who turned them on (lib/push.ts sends them). It never caches pages, data or
// images, so nobody sees a stale diary. Page loads go to the network as usual
// (with navigation preload, so starting this worker doesn't delay them); only
// when the network fails does it answer with /offline.
// Registered by components/layout/service-worker.tsx. Bump VERSION to replace
// the stored offline page. To retire the worker, ship a sw.js whose activate
// handler calls self.registration.unregister(); browsers pick it up on their
// next visit.
//
// Navigation preload does a second job: it adds a header to every page load, which tells the site
// that a real browser is asking (`POSING_AS_A_CLICK` in next.config.ts). Without it, signed-out
// visitors would first get the browser check when they open a link in a new tab.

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
        return (await event.preloadResponse) ?? (await fetch(event.request));
      } catch {
        const offline = await caches.match(OFFLINE_URL, { cacheName: CACHE });
        return offline ?? Response.error();
      }
    })(),
  );
});

// A notification arrives, with memcard open or not. Browsers want each of them shown.
self.addEventListener("push", (event) => {
  const { title, body, url, tag, unread } = event.data.json();
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body,
        // Another one about the same takes its place, quietly.
        tag,
        data: { url },
        icon: "/icons/icon-192.png",
        // The small one in Android's status bar, which only keeps its shape.
        badge: "/icons/badge-96.png",
      });
      // The number on the bell of the pages that are open, and on the app's icon.
      for (const page of await self.clients.matchAll({ type: "window" })) {
        page.postMessage({ unread });
      }
      await self.navigator.setAppBadge?.(unread).catch(() => {});
    })(),
  );
});

// Always a new page: the ones they have open may hold something half written.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
