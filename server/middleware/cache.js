import cache from '../lib/cache.js';

/* Cache GET responses for N seconds */
export const cacheResponse = (ttlSeconds = 60, keyBuilder = null) => (req, res, next) => {
  if (req.method !== 'GET') return next();

  const key =
    keyBuilder?.(req) ||
    `response:${req.originalUrl}:${req.userId || 'guest'}`;

  const cached = cache.get(key);
  if (cached) {
    res.setHeader('x-cache', 'HIT');
    return res.json(cached);
  }

  /* Intercept res.json to cache response */
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode === 200 && body?.success !== false) {
      cache.set(key, body, ttlSeconds * 1000);
    }
    res.setHeader('x-cache', 'MISS');
    return originalJson(body);
  };

  next();
};

/* Invalidate cache pattern */
export const invalidateCache = (pattern) => {
  /* Simple: clear entire cache for pattern-based invalidation */
  const keys = [];
  /* Note: for pattern-based invalidation you'd need Redis SCAN */
  /* For now, use targeted keys */
};