import { withRateLimit, RATE_LIMITS } from './rateLimit.js';
import logger from '../lib/logger.js';

/**
 * Typing indicator handlers
 * - typing:start (user started typing)
 * - typing:stop (user stopped typing)
 * - typing (legacy unified event)
 * - group:typing (for group chats)
 */
export const registerTypingHandlers = (io, socket, userSocketMap) => {
  const userId = socket.userId;
  const user = socket.user;

  /* Auto-stop typing after inactivity */
  const typingTimeouts = new Map();
  const TYPING_TIMEOUT_MS = 5000;

  const emitToUser = (targetUserId, event, payload) => {
    const socketId = userSocketMap[targetUserId?.toString?.()];
    if (socketId) io.to(socketId).emit(event, payload);
  };

  /* ─────── Helper to auto-stop typing ─────── */
  const scheduleTypingStop = (targetKey, emitFn) => {
    if (typingTimeouts.has(targetKey)) {
      clearTimeout(typingTimeouts.get(targetKey));
    }

    const timeout = setTimeout(() => {
      emitFn(false);
      typingTimeouts.delete(targetKey);
    }, TYPING_TIMEOUT_MS);

    typingTimeouts.set(targetKey, timeout);
  };

  /* ═══════════════════════════════════════════════════════════════
     1. TYPING START (1:1 chat)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'typing:start',
    withRateLimit(
      'typing:start',
      (sock, { receiverId }) => {
        if (!receiverId) return;

        emitToUser(receiverId, 'typing', {
          userId,
          fullName: user.fullName,
          profilePic: user.profilePic,
          isTyping: true,
        });

        scheduleTypingStop(`dm:${receiverId}`, (isTyping) => {
          emitToUser(receiverId, 'typing', {
            userId,
            fullName: user.fullName,
            isTyping,
          });
        });
      },
      RATE_LIMITS.typing
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     2. TYPING STOP (1:1 chat)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'typing:stop',
    withRateLimit(
      'typing:stop',
      (sock, { receiverId }) => {
        if (!receiverId) return;

        const key = `dm:${receiverId}`;
        if (typingTimeouts.has(key)) {
          clearTimeout(typingTimeouts.get(key));
          typingTimeouts.delete(key);
        }

        emitToUser(receiverId, 'typing', {
          userId,
          fullName: user.fullName,
          isTyping: false,
        });
      },
      RATE_LIMITS.typing
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     3. LEGACY UNIFIED TYPING EVENT (backward compatible)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'typing',
    withRateLimit(
      'typing',
      (sock, { receiverId, isTyping }) => {
        if (!receiverId) return;

        emitToUser(receiverId, 'typing', {
          userId,
          fullName: user.fullName,
          isTyping: !!isTyping,
        });

        if (isTyping) {
          scheduleTypingStop(`dm:${receiverId}`, (flag) => {
            emitToUser(receiverId, 'typing', {
              userId,
              fullName: user.fullName,
              isTyping: flag,
            });
          });
        }
      },
      RATE_LIMITS.typing
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     4. GROUP TYPING (broadcast to all group members)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'group:typing',
    withRateLimit(
      'group:typing',
      async (sock, { groupId, isTyping }) => {
        if (!groupId) return;

        try {
          /* Import lazily to avoid circular deps */
          const Group = (await import('../models/Group.js')).default;
          const group = await Group.findById(groupId).select('members').lean();
          if (!group) return;

          const isMember = group.members.some((m) => m.userId.toString() === userId);
          if (!isMember) return;

          for (const member of group.members) {
            if (member.userId.toString() === userId) continue;
            emitToUser(member.userId, 'group:typing', {
              groupId,
              userId,
              fullName: user.fullName,
              isTyping: !!isTyping,
            });
          }

          if (isTyping) {
            scheduleTypingStop(`group:${groupId}`, (flag) => {
              for (const member of group.members) {
                if (member.userId.toString() === userId) continue;
                emitToUser(member.userId, 'group:typing', {
                  groupId,
                  userId,
                  fullName: user.fullName,
                  isTyping: flag,
                });
              }
            });
          }
        } catch (err) {
          logger.warn(`[socket:group-typing] ${err.message}`);
        }
      },
      RATE_LIMITS.typing
    )
  );

  /* ─────── Cleanup on disconnect ─────── */
  socket.on('disconnect', () => {
    for (const timeout of typingTimeouts.values()) {
      clearTimeout(timeout);
    }
    typingTimeouts.clear();
  });
};