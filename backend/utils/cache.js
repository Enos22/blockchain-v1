export const cache = new Map();
const MAX_ENTRIES = 500;

export function getCache(key) {
  const entry = cache.get(key);
  if (!entry) return undefined;

  if (Date.now() >= entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }

  return entry.data;
}

//time to live -ttl
export function setCache(key, data, ttlMs = 3000) {
  if (ttlMs <= 0) return;

  // Evict oldest entry if at capacity
  if (cache.size >= MAX_ENTRIES && !cache.has(key)) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }

  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs,
  });
}
