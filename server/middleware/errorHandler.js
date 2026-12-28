import logger from '../lib/logger.js';
import config from '../lib/config.js';

export const errorHandler = (err, req, res, next) => {
  logger.error(`[${req.method} ${req.path}]`, {
    message: err.message,
    stack: err.stack,
    code: err.code,
    status: err.status || err.statusCode,
  });

  /* Mongoose validation error */
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: errors.join(', '),
      errors: Object.keys(err.errors).reduce((acc, k) => {
        acc[k] = err.errors[k].message;
        return acc;
      }, {}),
    });
  }

  /* Duplicate key */
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0];
    return res.status(409).json({
      success: false,
      message: `${field || 'Field'} already exists`,
    });
  }

  /* JWT errors */
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({ success: false, message: 'Token expired' });
  }

  /* Cast error (invalid ObjectId) */
  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: `Invalid ${err.path}: ${err.value}`,
    });
  }

  /* Multer errors */
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      success: false,
      message: 'File too large',
    });
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({
      success: false,
      message: 'Unexpected file field',
    });
  }

  /* Custom errors */
  if (err.isOperational) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message,
    });
  }

  /* Default */
  const status = err.statusCode || err.status || 500;
  const message = config.isProd ? 'Internal server error' : err.message || 'Server error';

  res.status(status).json({ success: false, message });
};

/* 404 handler */
export const notFound = (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
};

/* Operational error class — throw with new AppError('msg', 400) */
export class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}