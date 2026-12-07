/* Cache the public app shell for offline use. API requests go to the server. */
const CACHE = 'lhc-v10-dashboard-mobile';
const SHELL = [
  '/', '/profile', '/regions', '/document-draft', '/tools', '/dashboard', '/cases', '/billing', '/hash',
  '/download', '/judgments', '/alerts', '/static/lhc-core.js?v=20261120-tracking', '/manifest.json',
  '/static/global.js?v=20261206-inr', '/static/global.css?v=20261206-global', '/static/profile.js?v=20261206-global', '/static/document-draft.js?v=20261206-global', '/static/billing.js?v=20261206-global', '/static/site.css?v=20261206-global', '/static/site.js?v=20261206-global', '/static/site-icons.svg', '/static/site-icons.svg?v=20261206-global', '/static/analytics.js?v=20261206-global',
  '/static/directory.css?v=20261206-global', '/static/directory.js?v=20261206-global', '/static/evidence.css',
  '/static/workspace.css?v=20261206-global', '/static/workspace.js?v=20261206-global', '/static/ui-icons.css',
  '/favicon.svg', '/static/icon-192.png', '/static/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith('lhc-v') && key !== CACHE)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const cacheKey = url.pathname === '/tools' ? '/tools' : url.pathname + url.search;
  if (!SHELL.includes(cacheKey)) return;

  event.respondWith(caches.open(CACHE).then(async cache => {
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(cacheKey, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
      throw error;
    }
  }));
});
