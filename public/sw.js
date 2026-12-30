const ASSET_CACHE = 'fyr-assets-v1';
const THUMB_CACHE = 'fyr-thumbs-v1';
const API_CACHE = 'fyr-api-v1';
const MAX_THUMBS = 240;

const PUBLIC_API_PREFIXES = ['/api/home', '/api/about', '/api/counts', '/api/albums', '/api/events'];
const NEVER_CACHE_PREFIXES = ['/api/auth', '/api/stats', '/api/shares', '/api/trash', '/api/uploads', '/api/media/original'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.resolve());
});

self.addEventListener('activate', (event) => {
  const allowed = new Set([ASSET_CACHE, THUMB_CACHE, API_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !allowed.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    const excess = keys.slice(0, keys.length - maxEntries);
    await Promise.all(excess.map((k) => cache.delete(k)));
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  if (NEVER_CACHE_PREFIXES.some((p) => path.startsWith(p))) return;

  // Hashed Vite assets: Cache-First (immutable)
  if (path.startsWith('/assets/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') {
          cache.put(req, res.clone());
        }
        return res;
      })
    );
    return;
  }

  // Public thumbnails & portraits (respect Cache-Control: skip private!)
  if (
    path.startsWith('/api/media/thumb/') ||
    path.startsWith('/api/media/crops/') ||
    path.startsWith('/api/media/portraits/')
  ) {
    event.respondWith(
      caches.open(THUMB_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        const cc = (res.headers.get('cache-control') || '').toLowerCase();
        if (res.ok && !cc.includes('private') && !cc.includes('no-store')) {
          cache.put(req, res.clone());
          trimCache(THUMB_CACHE, MAX_THUMBS);
        }
        return res;
      })
    );
    return;
  }

  // Public lightweight JSON endpoints: Network-First with fast cached fallback offline
  if (PUBLIC_API_PREFIXES.some((p) => path === p)) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        try {
          const res = await fetch(req);
          const cc = (res.headers.get('cache-control') || '').toLowerCase();
          if (res.ok && !cc.includes('private') && !cc.includes('no-store')) {
            cache.put(req, res.clone());
          }
          return res;
        } catch {
          const hit = await cache.match(req);
          if (hit) return hit;
          throw new Error('offline');
        }
      })
    );
  }
});
