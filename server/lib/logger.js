import winston from 'winston';
import config from './config.js';

const { combine, timestamp, printf, colorize, errors, json } = winston.format;

const devFormat = printf(({ level, message, timestamp, stack, ...meta }) => {
  const metaStr = Object.keys(meta).length ? JSON.stringify(meta) : '';
  return `${timestamp} [${level}]: ${stack || message} ${metaStr}`;
});

const transports = [];

// Console in dev
if (!config.isProd) {
  transports.push(
    new winston.transports.Console({
      format: combine(
        colorize(),
        timestamp({ format: 'HH:mm:ss' }),
        errors({ stack: true }),
        devFormat
      ),
    })
  );
}

// File transports in production (or all)
transports.push(
  new winston.transports.File({
    filename: 'logs/error.log',
    level: 'error',
    format: combine(timestamp(), errors({ stack: true }), json()),
    maxsize: 5 * 1024 * 1024, // 5MB
    maxFiles: 5,
  }),
  new winston.transports.File({
    filename: 'logs/combined.log',
    format: combine(timestamp(), errors({ stack: true }), json()),
    maxsize: 10 * 1024 * 1024,
    maxFiles: 10,
  })
);

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || (config.isProd ? 'info' : 'debug'),
  defaultMeta: { service: 'chatapp' },
  transports,
  exitOnError: false,
});

// Stream for morgan
logger.stream = {
  write: (message) => logger.http(message.trim()),
};

export default logger;