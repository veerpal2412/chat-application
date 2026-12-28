import logger from '../lib/logger.js';

export const requestLogger = (req, res, next) => {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.http(`${req.method} ${req.originalUrl}`, {
      requestId: req.requestId,
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      userId: req.user?._id?.toString(),
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  });

  next();
};

/* Skip logging for static/health routes */
export const skipLogger = (paths = ['/api/status', '/health', '/favicon.ico']) => {
  return (req, res, next) => {
    if (paths.some((p) => req.path.startsWith(p))) {
      return next();
    }
    return requestLogger(req, res, next);
  };
};