/**
 * Minimal service worker — exists only so Chromium browsers consider the app
 * install-eligible (the `beforeinstallprompt` event requires a registered SW
 * with a fetch handler).
 *
 * Deliberately does NOT cache anything. All requests pass through to the
 * network exactly as if the SW weren't there. This keeps our existing
 * cache-busting + InfinityFree-challenge handling intact and avoids the
 * stale-content bugs we worked through earlier.
 */

self.addEventListener('install', () => {
  // Activate immediately on first install — no waiting on old clients to die.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Take control of any already-open tabs so version checks see the new SW.
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Intentionally empty. Having a fetch listener registered is what install
  // eligibility checks for; not calling event.respondWith() lets the browser
  // handle every request with its normal pipeline (cache headers, cookies,
  // CORS, redirects — all unchanged).
});
