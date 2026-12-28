import User from '../models/User.js';
import { withRateLimit, RATE_LIMITS } from './rateLimit.js';
import logger from '../lib/logger.js';

/**
 * Presence handlers
 * - Auto-mark online on connect
 * - Heartbeat to update lastSeenAt
 * - Auto-mark away on disconnect
 * - Manual presence change (available/busy/away/invisible)
 */
export const registerPresenceHandlers = (io, socket, userSocketMap) => {
  const userId = socket.userId;
  const HEARTBEAT_INTERVAL = 60 * 1000; // 60s

  /* ═══════════════════════════════════════════════════════════════
     1. MARK ONLINE ON CONNECT
     ═══════════════════════════════════════════════════════════════ */
  const markOnline = async () => {
    try {
      await User.findByIdAndUpdate(userId, {
        presence: 'available',
        lastSeenAt: new Date(),
        lastActiveDeviceId: socket.deviceId,
      });
    } catch (err) {
      logger.warn(`[presence:online] ${err.message}`);
    }
  };

  markOnline();

  /* ═══════════════════════════════════════════════════════════════
     2. HEARTBEAT — Update lastSeenAt every 60s
     ═══════════════════════════════════════════════════════════════ */
  const heartbeat = setInterval(() => {
    User.findByIdAndUpdate(userId, { lastSeenAt: new Date() }).catch(() => {});
  }, HEARTBEAT_INTERVAL);

  /* ═══════════════════════════════════════════════════════════════
     3. CLIENT HEARTBEAT (optional — client can ping server)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'presence:heartbeat',
    withRateLimit(
      'presence:heartbeat',
      async (sock) => {
        try {
          await User.findByIdAndUpdate(userId, { lastSeenAt: new Date() });
          sock.emit('presence:heartbeat:ack', { timestamp: Date.now() });
        } catch (err) {
          logger.warn(`[presence:heartbeat] ${err.message}`);
        }
      },
      RATE_LIMITS.heartbeat
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     4. MANUAL PRESENCE CHANGE
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'presence:set',
    withRateLimit(
      'presence:set',
      async (sock, { presence }) => {
        const valid = ['available', 'busy', 'away', 'invisible'];
        if (!valid.includes(presence)) return;

        try {
          await User.findByIdAndUpdate(userId, { presence });
          sock.emit('presence:updated', { presence });

          /* Broadcast to all if invisible/available */
          io.emit('getOnlineUsers', Object.keys(userSocketMap));
        } catch (err) {
          logger.warn(`[presence:set] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     5. PRESENCE QUERY (client asks for user's presence)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'presence:get',
    withRateLimit(
      'presence:get',
      async (sock, { userIds }) => {
        if (!Array.isArray(userIds) || userIds.length === 0) return;

        try {
          const users = await User.find({ _id: { $in: userIds } })
            .select('_id presence lastSeenAt')
            .lean();

          const presenceMap = {};
          for (const u of users) {
            presenceMap[u._id.toString()] = {
              presence: u.presence,
              lastSeenAt: u.lastSeenAt,
              isOnline:
                Boolean(userSocketMap[u._id.toString()]) &&
                u.presence !== 'invisible',
            };
          }

          sock.emit('presence:result', { presenceMap });
        } catch (err) {
          logger.warn(`[presence:get] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     6. ON DISCONNECT — Mark away
     ═══════════════════════════════════════════════════════════════ */
  socket.on('disconnect', async () => {
    clearInterval(heartbeat);

    try {
      await User.findByIdAndUpdate(userId, {
        presence: 'away',
        lastSeenAt: new Date(),
      });
    } catch (err) {
      logger.warn(`[presence:disconnect] ${err.message}`);
    }
  });

  /* ═══════════════════════════════════════════════════════════════
     7. BROADCAST PRESENCE ON TAB VISIBILITY CHANGE
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'presence:visibility',
    withRateLimit(
      'presence:visibility',
      async (sock, { visible }) => {
        try {
          const presence = visible ? 'available' : 'away';
          await User.findByIdAndUpdate(userId, {
            presence,
            lastSeenAt: new Date(),
          });
        } catch (err) {
          logger.warn(`[presence:visibility] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );
};