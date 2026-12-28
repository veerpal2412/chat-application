import { forbidden } from '../lib/response.js';
import logger from '../lib/logger.js';

const ALLOWED_IPS = new Set(
  (process.env.ADMIN_ALLOWED_IPS || '127.0.0.1,::1').split(',').filter(Boolean)
);

const normalizeIp = (ip) => {
  if (!ip) return '';
  return ip.replace(/^::ffff:/, ''); // convert IPv6-mapped IPv4
};

/* Require IP to be in whitelist (for admin routes) */
export const adminIpWhitelist = (req, res, next) => {
  const ip = normalizeIp(
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip
  );

  if (ALLOWED_IPS.has('*') || ALLOWED_IPS.has(ip)) {
    return next();
  }

  logger.warn(`[ipWhitelist] Blocked admin access from ${ip}`);
  return forbidden(res, 'Access denied from this IP');
};

/* Simple allow-all in dev */
export const adminIpWhitelistDevFriendly = (req, res, next) => {
  if (process.env.NODE_ENV !== 'production') return next();
  return adminIpWhitelist(req, res, next);
};