import logger from '../lib/logger.js';

/**
 * In-memory rate limiter for socket events
 * Per-user, per-event limits
 */
export class SocketRateLimiter {
  constructor() {
    /** Map<userId:eventName, { count, resetAt }> */
    this.buckets = new Map();
  }

  /**
   * Check if event is allowed
   * @param {string} userId
   * @param {string} event
   * @param {object} limits - { max, windowMs }
   * @returns {boolean} - true if allowed
   */
  isAllowed(userId, event, limits = {}) {
    const { max = 30, windowMs = 60000 } = limits;
    const key = `${userId}:${event}`;
    const now = Date.now();

    let bucket = this.buckets.get(key);

    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 1, resetAt: now + windowMs };
      this.buckets.set(key, bucket);
      return true;
    }

    if (bucket.count >= max) {
      logger.warn(`[socket-ratelimit] ${userId} exceeded ${event} (${max}/${windowMs}ms)`);
      return false;
    }

    bucket.count++;
    return true;
  }

  /**
   * Reset user's limits (on reconnect)
   */
  reset(userId) {
    for (const key of this.buckets.keys()) {
      if (key.startsWith(`${userId}:`)) {
        this.buckets.delete(key);
      }
    }
  }

  /**
   * Cleanup expired buckets (call periodically)
   */
  cleanup() {
    const now = Date.now();
    for (const [key, bucket] of this.buckets.entries()) {
      if (now > bucket.resetAt) {
        this.buckets.delete(key);
      }
    }
  }

  getStats() {
    return {
      totalBuckets: this.buckets.size,
      activeUsers: new Set([...this.buckets.keys()].map((k) => k.split(':')[0])).size,
    };
  }
}

/* Global instance */
export const rateLimiter = new SocketRateLimiter();

/* Cleanup every 5 minutes */
setInterval(() => rateLimiter.cleanup(), 5 * 60 * 1000).unref?.();

/* Predefined limits */
export const RATE_LIMITS = {
  message: { max: 30, windowMs: 60000 },      // 30 msgs/min
  typing: { max: 60, windowMs: 60000 },       // 60 typing/min
  reaction: { max: 60, windowMs: 60000 },     // 60 reactions/min
  call: { max: 10, windowMs: 60000 },         // 10 calls/min
  groupAction: { max: 20, windowMs: 60000 },  // 20 group ops/min
  heartbeat: { max: 10, windowMs: 60000 },    // 10 heartbeats/min
  default: { max: 100, windowMs: 60000 },
};

/**
 * Wrapper to rate-limit socket event handlers
 */
export const withRateLimit = (event, handler, limits = RATE_LIMITS.default) => {
  return async (socket, data, ...args) => {
    const userId = socket.userId || socket.id;
    if (!rateLimiter.isAllowed(userId, event, limits)) {
      return socket.emit('rateLimited', {
        event,
        message: 'Slow down! Too many requests.',
        retryAfter: Math.ceil(limits.windowMs / 1000),
      });
    }
    try {
      await handler(socket, data, ...args);
    } catch (error) {
      logger.error(`[socket-event:${event}]`, error.message);
    }
  };
};