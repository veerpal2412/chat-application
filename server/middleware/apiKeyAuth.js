import { unauthorized, forbidden } from '../lib/response.js';
import logger from '../lib/logger.js';

const API_KEYS = new Set(
  (process.env.API_KEYS || '').split(',').filter(Boolean)
);

/* Requires x-api-key header */
export const apiKeyAuth = (req, res, next) => {
  const apiKey = req.headers['x-api-key'];

  if (!apiKey) {
    return unauthorized(res, 'API key required');
  }

  if (!API_KEYS.has(apiKey)) {
    logger.warn('[apiKeyAuth] Invalid API key attempt', {
      ip: req.ip,
      path: req.path,
    });
    return forbidden(res, 'Invalid API key');
  }

  req.isApiKey = true;
  next();
};

/* Optional — attach API flag if key present, but don't require */
export const optionalApiKey = (req, res, next) => {
  const apiKey = req.headers['x-api-key'];
  if (apiKey && API_KEYS.has(apiKey)) {
    req.isApiKey = true;
  }
  next();
};