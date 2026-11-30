export const cache = new Map();

export function getCache(key) {
  const entry = cache.get(key);
  if (!entry) return undefined;

  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }

  return entry.data;
}
//ttl -time to live
export function setCache(key, data, ttlMs = 3000) {
  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs,
  });
}
