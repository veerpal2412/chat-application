import { Server } from 'socket.io';
import { socketAuth } from './auth.js';
import { registerMessageHandlers } from './messageHandler.js';
import { registerTypingHandlers } from './typingHandler.js';
import { registerPresenceHandlers } from './presenceHandler.js';
import { registerCallHandlers } from './callHandler.js';
import { registerGroupHandlers } from './groupHandler.js';
import { registerNotificationHandlers } from './notificationHandler.js';
import { registerStoryHandlers } from './storyHandler.js';
import { rateLimiter } from './rateLimit.js';
import User from '../models/User.js';
import logger from '../lib/logger.js';

/* ═══════════════════════════════════════════════════════════════════
   GLOBAL STATE
   ═══════════════════════════════════════════════════════════════════ */

/** @type {Server|null} */
let io = null;

/** Map<userId, socketId> — single socket per user */
export const userSocketMap = {};

/** Map<userId, Set<socketId>> — multiple sockets per user (multi-tab) */
const userSockets = new Map();

/* ═══════════════════════════════════════════════════════════════════
   INIT SOCKET.IO
   ═══════════════════════════════════════════════════════════════════ */
export const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: process.env.ALLOWED_ORIGINS?.split(',') || process.env.CLIENT_URL || '*',
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
    maxHttpBufferSize: 1e7, // 10 MB
    transports: ['websocket', 'polling'],
  });

  /* ─────── Auth middleware ─────── */
  io.use(socketAuth);

  /* ─────── Connection handler ─────── */
  io.on('connection', (socket) => {
    const userId = socket.userId;
    const user = socket.user;

    logger.info(`[socket] ✓ Connected: ${user.fullName} (${socket.id})`);

    /* ─────── Track connection ─────── */
    userSocketMap[userId] = socket.id;

    if (!userSockets.has(userId)) {
      userSockets.set(userId, new Set());
    }
    userSockets.get(userId).add(socket.id);

    /* ─────── Broadcast online users ─────── */
    io.emit('getOnlineUsers', Object.keys(userSocketMap));

    /* ─────── Register all handlers ─────── */
    registerMessageHandlers(io, socket, userSocketMap);
    registerTypingHandlers(io, socket, userSocketMap);
    registerPresenceHandlers(io, socket, userSocketMap);
    registerCallHandlers(io, socket, userSocketMap);
    registerGroupHandlers(io, socket, userSocketMap);
    registerNotificationHandlers(io, socket, userSocketMap);
    registerStoryHandlers(io, socket, userSocketMap);

    /* ─────── Utility events ─────── */
    socket.on('ping', (cb) => {
      if (typeof cb === 'function') cb({ pong: Date.now() });
    });

    socket.on('getOnlineUsers', () => {
      socket.emit('getOnlineUsers', Object.keys(userSocketMap));
    });

    socket.on('echo', (data) => {
      socket.emit('echo', { ...data, timestamp: Date.now() });
    });

    /* ─────── Disconnect handler ─────── */
    socket.on('disconnect', async (reason) => {
      logger.info(`[socket] ✗ Disconnected: ${user.fullName} (${reason})`);

      /* Remove from tracking */
      if (userSockets.has(userId)) {
        const sockets = userSockets.get(userId);
        sockets.delete(socket.id);

        if (sockets.size === 0) {
          /* User has no more tabs — mark offline */
          userSockets.delete(userId);

          if (userSocketMap[userId] === socket.id) {
            delete userSocketMap[userId];
          }

          /* Update presence in DB */
          try {
            await User.findByIdAndUpdate(userId, {
              presence: 'away',
              lastSeenAt: new Date(),
            });
          } catch (err) {
            logger.warn(`[socket:presence] ${err.message}`);
          }
        } else {
          /* Other tabs still open — update primary socket */
          userSocketMap[userId] = Array.from(sockets)[0];
        }
      }

      /* Broadcast updated online list */
      io.emit('getOnlineUsers', Object.keys(userSocketMap));
    });

    /* ─────── Error handler ─────── */
    socket.on('error', (err) => {
      logger.error(`[socket] Error for ${user.fullName}: ${err.message}`);
    });
  });

  /* ─────── Periodic cleanup ─────── */
  setInterval(() => {
    rateLimiter.cleanup();
  }, 5 * 60 * 1000).unref?.();

  logger.info('[socket] ✓ Socket.IO initialized');
  return io;
};

/* ═══════════════════════════════════════════════════════════════════
   HELPER FUNCTIONS (for use in controllers)
   ═══════════════════════════════════════════════════════════════════ */

export const getIO = () => io;

/**
 * Emit event to a specific user (all their tabs)
 */
export const emitToUser = (userId, event, payload) => {
  if (!io) return false;
  const sockets = userSockets.get(userId?.toString?.());
  if (!sockets || sockets.size === 0) return false;

  for (const socketId of sockets) {
    io.to(socketId).emit(event, payload);
  }
  return true;
};

/**
 * Emit to multiple users
 */
export const emitToUsers = (userIds, event, payload) => {
  if (!io || !Array.isArray(userIds)) return 0;
  let count = 0;
  for (const userId of userIds) {
    if (emitToUser(userId, event, payload)) count++;
  }
  return count;
};

/**
 * Emit to all connected users
 */
export const emitToAll = (event, payload) => {
  if (!io) return;
  io.emit(event, payload);
};

/**
 * Emit to a room
 */
export const emitToRoom = (room, event, payload) => {
  if (!io) return;
  io.to(room).emit(event, payload);
};

/**
 * Get online users
 */
export const getOnlineUsers = () => Object.keys(userSocketMap);

/**
 * Check if user is online
 */
export const isUserOnline = (userId) => Boolean(userSocketMap[userId?.toString?.()]);

/**
 * Get user's socket count (tabs)
 */
export const getUserSocketCount = (userId) => {
  const sockets = userSockets.get(userId?.toString?.());
  return sockets?.size || 0;
};

/**
 * Force disconnect a user (kick them)
 */
export const forceDisconnectUser = (userId, reason = 'forceLogout') => {
  if (!io) return false;
  const sockets = userSockets.get(userId?.toString?.());
  if (!sockets) return false;

  for (const socketId of sockets) {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit('forceLogout', { reason });
      socket.disconnect(true);
    }
  }
  return true;
};

/**
 * Get total socket count
 */
export const getTotalConnections = () => {
  if (!io) return 0;
  return io.sockets.sockets.size;
};

/**
 * Get stats for admin
 */
export const getSocketStats = () => {
  return {
    totalConnections: getTotalConnections(),
    uniqueUsers: Object.keys(userSocketMap).length,
    multiTabUsers: Array.from(userSockets.entries())
      .filter(([, set]) => set.size > 1).length,
    rateLimiter: rateLimiter.getStats(),
  };
};