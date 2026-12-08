const version = 'muse-shell-v1.0.1';
const shell = ['/','/style.css','/practice.css','/app.js','/ui.js','/practice.js','/manifest.webmanifest','/icons/muse-180.png','/icons/muse-192.png','/icons/muse-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(shell)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('muse-shell-') && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode !== 'navigate' && !shell.includes(url.pathname)) return;
  event.respondWith((async () => {
    try {
      return await fetch(event.request);
    } catch {
      return (await caches.match(event.request.mode === 'navigate' ? '/' : url.pathname)) || Response.error();
    }
  })());
});
