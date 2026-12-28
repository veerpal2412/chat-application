import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import config from './config.js';

/* ─── JWT (re-export from jwt.js for backward compat) ─── */
export { generateToken, verifyToken } from './jwt.js';

/* ─── Error message extraction ─── */
export const getErrorMessage = (error, fallback = 'Something went wrong') =>
  error?.response?.data?.message ||
  error?.response?.data?.error ||
  error?.message ||
  fallback;

/* ─── OTP ─── */
export const generateOtp = (length = 6) => {
  const min = 10 ** (length - 1);
  const max = 10 ** length - 1;
  return crypto.randomInt(min, max + 1).toString();
};

/* ─── Reset token ─── */
export const generateResetToken = () => crypto.randomBytes(32).toString('hex');

/* ─── Device info from request ─── */
export const getDeviceInfo = (req) => {
  const ua = req.headers['user-agent'] || '';
  const ip =
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.ip ||
    req.connection?.remoteAddress ||
    '';

  let os = 'Unknown';
  if (/Windows/.test(ua)) os = 'Windows';
  else if (/Mac/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad/.test(ua)) os = 'iOS';

  let browser = 'Unknown';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/Chrome\//.test(ua) && !/Edg/.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua) && !/Chrome/.test(ua)) browser = 'Safari';

  let deviceType = 'Desktop';
  if (/Mobi|Android|iPhone/.test(ua)) deviceType = 'Mobile';
  else if (/iPad|Tablet/.test(ua)) deviceType = 'Tablet';

  return {
    os,
    browser,
    deviceType,
    ip,
    userAgent: ua,
    deviceId: req.headers['x-device-id'] || req.body?.deviceId || '',
  };
};

/* ─── Sleep ─── */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ─── Retry with backoff ─── */
export const retry = async (fn, attempts = 3, delayMs = 1000) => {
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === attempts - 1) throw err;
      await sleep(delayMs * (i + 1));
    }
  }
};

/* ─── Environment helpers ─── */
export const isProduction = () => config.isProd;
export const isDevelopment = () => config.isDev;

/* ─── Safe JSON parse ─── */
export const safeJsonParse = (str, fallback = null) => {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
};

/* ─── Pick fields from object ─── */
export const pick = (obj, keys) => {
  const out = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out;
};

/* ─── Omit fields from object ─── */
export const omit = (obj, keys) => {
  const out = { ...obj };
  for (const k of keys) delete out[k];
  return out;
};

/* ─── Format bytes ─── */
export const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
};

/* ─── Truncate text ─── */
export const truncate = (str, len = 100) => {
  if (!str) return '';
  return str.length > len ? str.slice(0, len) + '…' : str;
};