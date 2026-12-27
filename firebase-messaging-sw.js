importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyCNyR5xsjy6A8X3-pqmwT1zOQZwzEvfulY",
  authDomain: "kulathinkara-cafeteria.firebaseapp.com",
  projectId: "kulathinkara-cafeteria",
  storageBucket: "kulathinkara-cafeteria.firebasestorage.app",
  messagingSenderId: "537978489674",
  appId: "1:537978489674:web:c319e3bca827817ecc8fb3"
});

const messaging = firebase.messaging();
const CACHE_NAME = "kulathinkara-shell-v2";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png"
];

function isSafeUrl(url) {
  if (typeof url !== "string" || !url.trim()) return false;
  if (url.startsWith("./") || url.startsWith("/")) return true;
  try {
    const parsed = new URL(url, self.location.origin);
    return parsed.protocol === "https:";
  } catch (_) {
    return false;
  }
}

function resolveTargetUrl(rawUrl) {
  if (!isSafeUrl(rawUrl)) return new URL("./?view=admin", self.location.origin).href;
  return new URL(rawUrl, self.location.origin).href;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML/manifest so live menu & config stay fresh, with cache fallback.
  if (req.mode === "navigate" || url.pathname.endsWith(".webmanifest")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match("./index.html")))
    );
    return;
  }

  // Stale-while-revalidate for same-origin static assets.
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});

if (messaging && typeof messaging.onBackgroundMessage === "function") {
  messaging.onBackgroundMessage((payload) => {
    const data = payload?.data || {};
    // If payload has a top-level notification, FCM may already display it in some environments.
    if (payload?.notification && data.forceShow !== "1") return;

    const title = data.title || payload?.notification?.title || "New Order — Kulathinkara Cafeteria";
    const body = data.body || payload?.notification?.body || "Tap to view Live Orders.";

    return self.registration.showNotification(title, {
      body,
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      tag: data.docId || "kc-new-order",
      renotify: true,
      data
    });
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const candidate = resolveTargetUrl(
    event.action === "open_map" && isSafeUrl(data.mapsUrl)
      ? data.mapsUrl
      : data.url
  );

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          try {
            if ("navigate" in client && client.url !== candidate) {
              await client.navigate(candidate);
            }
            return await client.focus();
          } catch (_) {
            // Fall through to openWindow
          }
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(candidate);
      }
    })
  );
});
