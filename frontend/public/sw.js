const CACHE = 'blockfall-v1-offline';
const CORE = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', e => {
    e.waitUntil(
        caches.open(CACHE)
            .then(c => c.addAll(CORE))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', e => {
    e.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys.map(k => (k !== CACHE ? caches.delete(k) : null))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET') return;

    const url = e.request.url;

    if (url.includes('/api')) {
        e.respondWith(
            fetch(e.request)
                .then(res => {
                    if (url.includes('/leaderboard') && res.ok) {
                        const clone = res.clone();
                        caches.open(CACHE).then(c => c.put(e.request, clone));
                    }
                    return res;
                })
                .catch(async () => {
                    const cached = await caches.match(e.request);
                    if (cached) return cached;
                    return new Response(JSON.stringify({ offline: true }), {
                        headers: { 'Content-Type': 'application/json' }
                    });
                })
        );
        return;
    }

    // 2. Skip caching external scripts (like Google AdSense)
    if (!url.startsWith(self.location.origin)) {
        return;
    }

    e.respondWith(
        caches.match(e.request).then(hit => {
            if (hit) return hit;

            return fetch(e.request)
                .then(res => {
                    if (res && res.status === 200) {
                        const clone = res.clone();
                        caches.open(CACHE).then(c => c.put(e.request, clone));
                    }
                    return res;
                })
                .catch(() => caches.match('/index.html'));
        })
    );
});
