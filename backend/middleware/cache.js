const cache = new Map();
const MAX_CACHE_SIZE = 500;

export function cacheFor(sec) {
  return (req, res, next) => {
   
    if (req.method !== 'GET') return next();

    const key = req.originalUrl;
    const hit = cache.get(key);

    if (hit) {
      if (Date.now() - hit.t < sec * 1000) {
        return res.json(hit.data);
      }
      cache.delete(key); 
    }

    const orig = res.json.bind(res);
    res.json = (data) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        if (cache.size >= MAX_CACHE_SIZE) {
          const oldestKey = cache.keys().next().value;
          cache.delete(oldestKey);
        }
        cache.set(key, { data, t: Date.now() });
      }
      return orig(data);
    };

    next();
  };
}
