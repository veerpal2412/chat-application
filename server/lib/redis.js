import Redis from 'ioredis';
import config from './config.js';
import logger from './logger.js';

let redis = null;

export const initRedis = () => {
  if (!config.redisUrl) {
    logger.info('[redis] Not configured — using in-memory cache');
    return null;
  }

  try {
    redis = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => Math.min(times * 200, 2000),
      lazyConnect: true,
    });

    redis.on('connect', () => logger.info('[redis] Connected'));
    redis.on('error', (err) => logger.error('[redis] Error:', err.message));
    redis.on('disconnect', () => logger.warn('[redis] Disconnected'));

    return redis;
  } catch (err) {
    logger.error('[redis] Init failed:', err.message);
    return null;
  }
};

export const getRedis = () => redis;
export const isRedisAvailable = () => redis !== null;

export default redis;