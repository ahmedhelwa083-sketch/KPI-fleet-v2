const CACHE_NAME = 'elabd-fleet-v4';
const APP_SHELL = [
  './',
  './index.html',
  './xlsx.full.min.js',
  './manifest.json',
  './1797623699905.png',
  './1797623704550.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(APP_SHELL.map((url) => cache.add(url)));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache live Firebase database or auth traffic
  if (
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('securetoken.googleapis.com')
  ) {
    return;
  }

  // Stale-While-Revalidate for HTML / navigation:
  // Serves cached index.html INSTANTLY on mobile refresh, while updating in the background
  const isHtml =
    req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isHtml) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const fallback = cached || cache.match('./index.html');
          const networkPromise = fetch(req, { cache: 'no-cache' })
            .then((res) => {
              if (res && res.status === 200) {
                cache.put(req, res.clone());
                cache.put('./index.html', res.clone());
              }
              return res;
            })
            .catch(() => null);

          if (cached) {
            event.waitUntil(networkPromise);
            return cached;
          }
          return fallback.then((fb) => {
            if (fb) {
              event.waitUntil(networkPromise);
              return fb;
            }
            return networkPromise.then((res) => res || Response.error());
          });
        })
      )
    );
    return;
  }

  // Cache-first with background refresh for static icons / fonts / SDK scripts
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});