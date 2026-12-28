import express from 'express';
import 'dotenv/config';
import cors from 'cors';
import http from 'http';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import { connetDB } from './lib/db.js';
import logger from './lib/logger.js';
import config from './lib/config.js';
import apiRouter from './routes/index.js';
import { initSocket, getIO, userSocketMap } from './sockets/index.js';

/* ═════════ Middleware ═════════ */
import { requestId } from './middleware/requestId.js';
import { skipLogger } from './middleware/requestLogger.js';
import { compressResponses } from './middleware/compression.js';
import { timeout } from './middleware/timeout.js';
import { maintenanceCheck } from './middleware/maintenance.js';
import { versionCheck } from './middleware/versionCheck.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { attachDeviceInfo } from './middleware/deviceAuth.js';

/* ═══════════════════════════════════════════════════════════════════
   APP + SERVER
   ═══════════════════════════════════════════════════════════════════ */
const app = express();
const server = http.createServer(app);

app.set('trust proxy', 1);

/* ═════════ Middleware ═════════ */

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(requestId);

app.use(skipLogger(['/api/status', '/health', '/']));

app.use(compressResponses);

/* CORS */
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  : [config.clientUrl || '*'];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'token',
      'x-device-id',
      'x-app-version',
      'x-request-id',
      'x-csrf-token',
      'x-api-key',
    ],
  })
);

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(cookieParser());
app.use(attachDeviceInfo);
app.use(timeout(30000));

/* Root */
app.get('/', (req, res) => {
  res.json({
    success: true,
    name: 'ChatApp API',
    version: process.env.APP_VERSION || '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

/* Health */
app.get('/health', (req, res) => {
  const mongoose = global.__mongoose;
  const dbConnected = mongoose?.connection?.readyState === 1;
  res.status(dbConnected ? 200 : 503).json({
    success: dbConnected,
    status: dbConnected ? 'healthy' : 'unhealthy',
    checks: {
      database: dbConnected ? 'ok' : 'disconnected',
      memory: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + ' MB',
      uptime: Math.round(process.uptime()) + 's',
    },
    timestamp: new Date().toISOString(),
  });
});

/* Maintenance mode (skip status/health) */
app.use((req, res, next) => {
  if (
    req.path === '/health' ||
    req.path === '/' ||
    req.path.startsWith('/api/status')
  ) {
    return next();
  }
  return maintenanceCheck(req, res, next);
});

/* ═════════ Status routes — public, no auth, no rate-limit ⭐ ADDED ═════════ */

app.get('/api/status', (req, res) => {
  res.json({ ok: true, time: Date.now(), uptime: process.uptime() });
});

app.get('/api/status/maintenance', (req, res) => {
  res.json({ active: false, message: '', until: null });
});

app.get('/api/status/version', (req, res) => {
  res.json({
    latestVersion: process.env.APP_VERSION || '1.0.0',
    forceUpdate: false,
    updateUrl: '',
  });
});

app.get('/api/status/features', (req, res) => {
  res.json({ flags: {} });
});

app.get('/api/status/announcements', (req, res) => {
  res.json({ announcements: [] });
});

/* Version check middleware */
app.use(versionCheck);

/* Global API rate limiter */
app.use('/api', apiLimiter);

/* ═════════ Routes ═════════ */
app.use('/api', apiRouter);

/* ═════════ Error handlers ═════════ */
app.use(notFound);
app.use(errorHandler);

/* ═════════ Socket.IO ═════════ */
const io = initSocket(server);

export { io, userSocketMap };

/* ═══════════════════════════════════════════════════════════════════
   START SERVER
   ═══════════════════════════════════════════════════════════════════ */
const PORT = Number(process.env.PORT) || 8080;

async function start() {
  try {
    await connetDB();
    logger.info('[db] ✓ Connected to MongoDB');
  } catch (err) {
    logger.error('[db] ✗ Connection failed:', err.message);
    process.exit(1);
  }

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      logger.error(
        `[server] ✗ Port ${PORT} already in use. ` +
          `Run: netstat -ano | findstr :${PORT} → taskkill /PID <PID> /F`
      );
    } else if (err.code === 'EACCES') {
      logger.error(`[server] ✗ Permission denied for port ${PORT}`);
    } else {
      logger.error(`[server] ✗ Error:`, err);
    }
    process.exit(1);
  });

  server.listen(PORT, '0.0.0.0', () => {
    logger.info('═══════════════════════════════════════════════');
    logger.info(`  🚀 Server running on http://localhost:${PORT}`);
    logger.info(`  🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
    logger.info(`  📦 Version: ${process.env.APP_VERSION || '1.0.0'}`);
    logger.info(`  🔌 Socket.IO ready`);
    logger.info('═══════════════════════════════════════════════');
  });
}

start();

/* ═══════════════════════════════════════════════════════════════════
   GRACEFUL SHUTDOWN
   ═══════════════════════════════════════════════════════════════════ */
let isShuttingDown = false;

async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`[shutdown] ${signal} received — closing server...`);

  const forceExit = setTimeout(() => {
    logger.error('[shutdown] ✗ Forced exit after 10s timeout');
    process.exit(1);
  }, 10000);
  forceExit.unref?.();

  try {
    await new Promise((resolve) => {
      server.close(() => {
        logger.info('[shutdown] ✓ HTTP server closed');
        resolve();
      });
    });

    const ioInstance = getIO();
    if (ioInstance) {
      ioInstance.close();
      logger.info('[shutdown] ✓ Socket.IO closed');
    }

    const mongoose = (await import('mongoose')).default;
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.close();
      logger.info('[shutdown] ✓ MongoDB closed');
    }

    logger.info('[shutdown] ✓ All connections closed');
    clearTimeout(forceExit);
    process.exit(0);
  } catch (err) {
    logger.error('[shutdown] ✗ Error:', err.message);
    process.exit(1);
  }
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

/* ═══════════════════════════════════════════════════════════════════
   GLOBAL ERROR HANDLERS
   ═══════════════════════════════════════════════════════════════════ */
process.on('unhandledRejection', (reason, promise) => {
  logger.error('[unhandledRejection]', {
    reason: reason?.message || reason,
    stack: reason?.stack,
  });
  if (process.env.NODE_ENV !== 'production') {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  }
});

process.on('uncaughtException', (err) => {
  logger.error('[uncaughtException] FATAL:', {
    message: err.message,
    stack: err.stack,
  });
  gracefulShutdown('uncaughtException');
});

process.on('warning', (warning) => {
  logger.warn('[process.warning]', {
    name: warning.name,
    message: warning.message,
  });
});

export default app;