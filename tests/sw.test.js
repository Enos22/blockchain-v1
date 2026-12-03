import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:5000'; 

function createSwEnvironment(customFetch) {
    const listeners = {};
    const storage = new Map();

    const mockCache = {
        addAll: async (urls) => {
            for (const url of urls) {
                storage.set(url, new Response(`cached:${url}`, { status: 200 }));
            }
        },
        put: async (req, res) => {
            const key = typeof req === 'string' ? req : req.url;
            storage.set(key, res);
        },
        match: async (req) => {
            const key = typeof req === 'string' ? req : req.url;
            return storage.get(key);
        }
    };

    const sandbox = {
        console,
        Response,
        Request,
        URL,
        fetch: customFetch || globalThis.fetch,
        caches: {
            open: async () => mockCache,
            match: async (req) => mockCache.match(req),
            keys: async () => ['blockfall-v1-offline'],
            delete: async () => true
        },
        self: {
            location: { origin: BACKEND_URL },
            addEventListener: (event, cb) => {
                listeners[event] = cb;
            },
            skipWaiting: async () => {},
            clients: { claim: async () => {} }
        }
    };

    const swCode = fs.readFileSync('./frontend/public/sw.js', 'utf8'); 
    vm.createContext(sandbox);
    vm.runInContext(swCode, sandbox);

    return { listeners, storage };
}

describe('BlockFall Service Worker Tests', () => {
    it('1. Precaches core assets on install', async () => {
        const { listeners, storage } = createSwEnvironment();
        let installPromise;

        listeners.install({
            waitUntil: (p) => { installPromise = p; }
        });
        await installPromise;

        assert.ok(storage.has('/'), 'Should cache /');
        assert.ok(storage.has('/index.html'), 'Should cache /index.html');
        assert.ok(storage.has('/manifest.json'), 'Should cache /manifest.json');
    });

    it('2. Fetches from live backend and caches /api/leaderboard', async () => {
        const { listeners, storage } = createSwEnvironment();
        let responsePromise;

        const req = new Request(`${BACKEND_URL}/api/leaderboard`);
        listeners.fetch({
            request: req,
            respondWith: (p) => { responsePromise = p; }
        });

        const res = await responsePromise;
        assert.equal(res.status, 200, 'Backend should return 200 OK');
        assert.ok(storage.has(req.url), 'Leaderboard response should be saved in cache');
    });

    it('3. Serves cached leaderboard when backend is offline', async () => {
        // First: simulate online fetch to populate cache
        const onlineFetch = async () => new Response(JSON.stringify([{ user: 'Player1', score: 999 }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
        });

        const { listeners, storage } = createSwEnvironment(onlineFetch);
        const req = new Request(`${BACKEND_URL}/api/leaderboard`);

        let resPromise;
        listeners.fetch({ request: req, respondWith: (p) => { resPromise = p; } });
        await resPromise;

        // Second: simulate offline by making fetch reject
        const offlineEnv = createSwEnvironment(async () => {
            throw new Error('Network unreachable');
        });
        // Copy cached item into offline test
        offlineEnv.storage.set(req.url, storage.get(req.url));

        let offlineResPromise;
        offlineEnv.listeners.fetch({
            request: req,
            respondWith: (p) => { offlineResPromise = p; }
        });

        const offlineRes = await offlineResPromise;
        const data = await offlineRes.json();
        assert.equal(data[0].user, 'Player1', 'Should return cached player data when offline');
    });

    it('4. Returns { offline: true } for uncached API routes when offline', async () => {
        const { listeners } = createSwEnvironment(async () => {
            throw new Error('Network unreachable');
        });

        const req = new Request(`${BACKEND_URL}/api/user-stats`);
        let resPromise;
        listeners.fetch({
            request: req,
            respondWith: (p) => { resPromise = p; }
        });

        const res = await resPromise;
        const data = await res.json();
        assert.deepEqual(data, { offline: true });
    });

    it('5. Ignores third-party scripts like Google AdSense', () => {
        const { listeners } = createSwEnvironment();
        let respondWithCalled = false;

        listeners.fetch({
            request: new Request('https://googlesyndication.com'),
            respondWith: () => { respondWithCalled = true; }
        });

        assert.equal(respondWithCalled, false, 'Should not intercept AdSense requests');
    });
});
