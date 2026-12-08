// Offline cache. The build fills in PRECACHE and VERSION.
const VERSION = '__VERSION__';
const PRECACHE = ['./', './index.html'] /*__PRECACHE__*/;
const CACHE = 'chord-caddie-' + VERSION;
// The photo reader (about 6 MB) is fetched on first use and kept across app updates.
const OCR_CACHE = 'chord-caddie-reader-v1';
// The song catalog files are kept across app updates and refreshed in the background.
const CATALOG_CACHE = 'chord-caddie-catalog-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('chord-caddie-') && k !== CACHE && k !== OCR_CACHE && k !== CATALOG_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Open instantly from this version's cache (its page always matches its own hashed files).
    // The browser still checks for a new sw.js on each launch; a new version installs quietly
    // and the app offers a reload when it is ready. Fall back to the network only if missing.
    e.respondWith(
      caches.open(CACHE).then((c) => c.match('./index.html', { ignoreSearch: true })).then((hit) => hit || fetch(req)),
    );
    return;
  }
  if (new URL(req.url).pathname.includes('/ocr/')) {
    e.respondWith(
      caches.open(OCR_CACHE).then((c) =>
        c.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok) c.put(req, res.clone());
              return res;
            }),
        ),
      ),
    );
    return;
  }
  if (new URL(req.url).pathname.includes('/catalog/')) {
    // Stale-while-revalidate: answer from the cache at once, then fetch a fresh copy for next time.
    e.respondWith(
      caches.open(CATALOG_CACHE).then((c) =>
        c.match(req).then((hit) => {
          const fresh = fetch(req).then((res) => {
            if (res.ok) c.put(req, res.clone());
            return res;
          });
          if (hit) {
            e.waitUntil(fresh.catch(() => undefined));
            return hit;
          }
          return fresh;
        }),
      ),
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
          return res;
        }),
    ),
  );
});
