import Notification from '../models/Notification.js';
import { withRateLimit, RATE_LIMITS } from './rateLimit.js';
import logger from '../lib/logger.js';

/**
 * Notification socket handlers
 * - Push notifications in real-time
 * - Notification reads/clears
 */
export const registerNotificationHandlers = (io, socket, userSocketMap) => {
  const userId = socket.userId;

  /* ═══════════════════════════════════════════════════════════════
     1. MARK NOTIFICATION AS READ
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'notification:read',
    withRateLimit(
      'notification:read',
      async (sock, { notificationId }) => {
        if (!notificationId) return;

        try {
          await Notification.updateOne(
            { _id: notificationId, userId },
            { isRead: true, readAt: new Date() }
          );
          sock.emit('notification:read:ack', { notificationId });
        } catch (err) {
          logger.warn(`[socket:notif-read] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     2. MARK ALL AS READ
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'notifications:read-all',
    withRateLimit(
      'notifications:read-all',
      async (sock) => {
        try {
          await Notification.updateMany(
            { userId, isRead: false },
            { isRead: true, readAt: new Date() }
          );
          sock.emit('notifications:read-all:ack');
        } catch (err) {
          logger.warn(`[socket:notif-read-all] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     3. GET UNREAD COUNT
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'notifications:unread-count',
    withRateLimit(
      'notifications:unread-count',
      async (sock) => {
        try {
          const count = await Notification.countDocuments({
            userId,
            isRead: false,
          });
          sock.emit('notifications:unread-count:result', { count });
        } catch (err) {
          logger.warn(`[socket:notif-count] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     4. DELETE NOTIFICATION
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'notification:delete',
    withRateLimit(
      'notification:delete',
      async (sock, { notificationId }) => {
        if (!notificationId) return;
        try {
          await Notification.deleteOne({ _id: notificationId, userId });
          sock.emit('notification:deleted', { notificationId });
        } catch (err) {
          logger.warn(`[socket:notif-delete] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     5. CLEAR ALL
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'notifications:clear-all',
    withRateLimit(
      'notifications:clear-all',
      async (sock) => {
        try {
          await Notification.deleteMany({ userId });
          sock.emit('notifications:cleared');
        } catch (err) {
          logger.warn(`[socket:notif-clear] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     6. PUSH TEST (for debugging)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'notification:test',
    withRateLimit(
      'notification:test',
      async (sock, { title = 'Test', body = 'Test notification' }) => {
        try {
          const notif = await Notification.create({
            userId,
            type: 'system',
            title,
            body,
          });
          sock.emit('newNotification', notif.toObject());
        } catch (err) {
          logger.warn(`[socket:notif-test] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );
};