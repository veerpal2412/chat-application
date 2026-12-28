import { verifyToken } from '../lib/jwt.js';
import User from '../models/User.js';
import logger from '../lib/logger.js';

/**
 * Socket.IO authentication middleware
 * Verifies JWT token and loads user data before connection
 */
export const socketAuth = async (socket, next) => {
  try {
    /* ─────── Get token from various sources ─────── */
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.token ||
      socket.handshake.headers?.authorization?.replace('Bearer ', '') ||
      socket.handshake.query?.token;

    if (!token) {
      logger.warn(`[socket-auth] No token from ${socket.id}`);
      return next(new Error('Authentication required'));
    }

    /* ─────── Verify JWT ─────── */
    const decoded = verifyToken(token);
    if (!decoded?.userId) {
      logger.warn(`[socket-auth] Invalid token from ${socket.id}`);
      return next(new Error('Invalid or expired token'));
    }

    /* ─────── Load user ─────── */
    const user = await User.findById(decoded.userId)
      .select('_id fullName email profilePic role presence isDeactivated deletedAt')
      .lean();

    if (!user) {
      return next(new Error('User not found'));
    }
    if (user.isDeactivated || user.deletedAt) {
      return next(new Error('Account is deactivated'));
    }

    /* ─────── Attach to socket ─────── */
    socket.userId = user._id.toString();
    socket.user = user;
    socket.deviceId = socket.handshake.query?.deviceId || 'unknown';
    socket.connectedAt = new Date();

    logger.info(`[socket-auth] Authenticated ${user.fullName} (${socket.id})`);
    next();
  } catch (error) {
    logger.error(`[socket-auth] Error: ${error.message}`);
    next(new Error('Authentication failed'));
  }
};

/**
 * Optional auth — allows anonymous connections (for public rooms)
 * Used for public endpoints like typing preview
 */
export const socketAuthOptional = async (socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.token ||
      socket.handshake.query?.token;

    if (!token) {
      socket.userId = null;
      socket.user = null;
      return next();
    }

    const decoded = verifyToken(token);
    if (!decoded?.userId) {
      socket.userId = null;
      return next();
    }

    const user = await User.findById(decoded.userId)
      .select('_id fullName email profilePic role presence')
      .lean();

    if (user && !user.isDeactivated && !user.deletedAt) {
      socket.userId = user._id.toString();
      socket.user = user;
    }

    next();
  } catch {
    next();
  }
};