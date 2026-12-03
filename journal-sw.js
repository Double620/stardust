const scope = new URL(self.registration.scope);
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'GET' && url.origin === scope.origin && url.pathname.startsWith(scope.pathname)
      && (e.request.mode === 'navigate' || /\.(?:m?js|css)$/.test(url.pathname))) {
    e.respondWith(fetch(e.request, {cache: 'no-cache'}));
  }
});
