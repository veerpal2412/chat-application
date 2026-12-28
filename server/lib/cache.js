/* Simple in-memory cache with TTL (use Redis for multi-server) */
const store = new Map();
const timers = new Map();

export const cache = {
  get(key) {
    const entry = store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      store.delete(key);
      return null;
    }
    return entry.value;
  },

  set(key, value, ttlMs = 60 * 1000) {
    if (timers.has(key)) clearTimeout(timers.get(key));
    store.set(key, { value, expiresAt: Date.now() + ttlMs });
    const timer = setTimeout(() => {
      store.delete(key);
      timers.delete(key);
    }, ttlMs);
    timers.set(key, timer);
    if (timer.unref) timer.unref();
  },

  del(key) {
    if (timers.has(key)) clearTimeout(timers.get(key));
    timers.delete(key);
    store.delete(key);
  },

  has(key) {
    const entry = store.get(key);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      store.delete(key);
      return false;
    }
    return true;
  },

  clear() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    store.clear();
  },

  get size() {
    return store.size;
  },
};

export default cache;