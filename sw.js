// Sacristan used to live at this address, with a service worker here. It lives at sacristan/ now, with its own.
// This one only retires the old one: it clears what the old one kept and steps aside, so this page comes fresh.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => { e.waitUntil(caches.delete("sacristan-v1").then(() => self.registration.unregister())); });
