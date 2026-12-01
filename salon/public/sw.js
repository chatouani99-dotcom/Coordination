// Makes the app installable on a phone or tablet and gives a clear screen when the connection drops.
// Nothing with clients or money is stored on the device: every page still comes from the server.
const OFFLINE = "/offline.html";
self.addEventListener("install", (e) => { e.waitUntil(caches.open("vdm-shell-1").then((c) => c.addAll([OFFLINE, "/icon.svg"]))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});
