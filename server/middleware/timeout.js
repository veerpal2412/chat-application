import logger from '../lib/logger.js';

export const timeout = (ms = 30000) => (req, res, next) => {
  const timer = setTimeout(() => {
    if (!res.headersSent) {
      logger.warn(`[timeout] ${req.method} ${req.originalUrl} exceeded ${ms}ms`, {
        requestId: req.requestId,
      });
      res.status(408).json({
        success: false,
        message: 'Request timeout',
      });
    }
  }, ms);

  res.on('finish', () => clearTimeout(timer));
  res.on('close', () => clearTimeout(timer));

  next();
};