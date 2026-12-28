import Message from '../models/Message.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { withRateLimit, RATE_LIMITS } from './rateLimit.js';
import logger from '../lib/logger.js';

/**
 * Message-related socket handlers
 * - newMessage (send + receive)
 * - messageDeleted
 * - messageEdited
 * - messageReaction
 * - messageDelivered
 * - messageRead
 * - messagesRead (bulk)
 * - messagesCleared
 */
export const registerMessageHandlers = (io, socket, userSocketMap) => {
  const userId = socket.userId;

  /* ─────── Helper: emit to specific user ─────── */
  const emitToUser = (targetUserId, event, payload) => {
    const socketId = userSocketMap[targetUserId?.toString?.()];
    if (socketId) {
      io.to(socketId).emit(event, payload);
      return true;
    }
    return false;
  };

  /* ═══════════════════════════════════════════════════════════════
     1. NEW MESSAGE (client → server)
     The controller usually handles this via REST, but also supports
     direct socket send for lower latency
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'message:send',
    withRateLimit(
      'message:send',
      async (sock, data) => {
        const { receiverId, text, clientId } = data || {};
        if (!receiverId || !text?.trim()) return;

        /* Save to DB */
        const message = await Message.create({
          senderId: userId,
          receiverId,
          text: text.trim(),
          clientId: clientId || '',
          deliveredTo: [userId],
          readBy: [userId],
          status: 'sent',
        });

        const populated = await Message.findById(message._id)
          .populate('senderId', 'fullName profilePic')
          .lean();

        /* Emit to receiver */
        emitToUser(receiverId, 'newMessage', populated);

        /* Echo to sender's other devices */
        emitToUser(userId, 'newMessage', populated);

        /* Acknowledge */
        sock.emit('message:sent', {
          clientId,
          messageId: message._id.toString(),
          status: 'sent',
        });

        logger.debug(`[socket:message] ${userId} → ${receiverId}`);
      },
      RATE_LIMITS.message
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     2. MESSAGE DELIVERED (client → server)
     Sent by receiver's client when message actually arrives
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'message:delivered',
    withRateLimit(
      'message:delivered',
      async (sock, { messageId, senderId }) => {
        if (!messageId) return;

        try {
          await Message.updateOne(
            { _id: messageId, deliveredTo: { $ne: userId } },
            {
              $addToSet: { deliveredTo: userId },
              $set: { [`deliveredAt.${userId}`]: new Date() },
            }
          );

          if (senderId) {
            emitToUser(senderId, 'messageDelivered', {
              messageId,
              receiverId: userId,
              deliveredAt: new Date().toISOString(),
            });
          }
        } catch (err) {
          logger.warn(`[socket:delivered] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     3. MESSAGE READ (client → server)
     Sent when user opens a conversation
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'message:read',
    withRateLimit(
      'message:read',
      async (sock, { messageId, senderId }) => {
        if (!messageId) return;

        try {
          await Message.updateOne(
            { _id: messageId, readBy: { $ne: userId } },
            {
              $addToSet: { readBy: userId, deliveredTo: userId },
              $set: {
                status: 'read',
                [`readAt.${userId}`]: new Date(),
              },
            }
          );

          if (senderId) {
            emitToUser(senderId, 'messageRead', {
              messageId,
              userId,
              readAt: new Date().toISOString(),
            });
          }
        } catch (err) {
          logger.warn(`[socket:read] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     4. MESSAGES READ BULK (client → server)
     Mark entire conversation as read
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'messages:read',
    withRateLimit(
      'messages:read',
      async (sock, { otherUserId }) => {
        if (!otherUserId) return;

        try {
          await Message.updateMany(
            {
              senderId: otherUserId,
              receiverId: userId,
              readBy: { $ne: userId },
            },
            {
              $addToSet: { readBy: userId, deliveredTo: userId },
              $set: { status: 'read' },
            }
          );

          emitToUser(otherUserId, 'messagesRead', {
            userId,
            readAt: new Date().toISOString(),
          });
        } catch (err) {
          logger.warn(`[socket:read-bulk] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     5. MESSAGE TYPING (already in typingHandler, but forwarding here)
     ═══════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════
     6. MESSAGE REACTION (client → server direct)
     Controller usually handles this via REST, but socket path for speed
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'message:reaction',
    withRateLimit(
      'message:reaction',
      async (sock, { messageId, emoji, action }) => {
        if (!messageId || !emoji) return;

        try {
          const msg = await Message.findById(messageId);
          if (!msg) return;

          if (action === 'add') {
            await Message.updateOne(
              { _id: messageId, 'reactions.userId': { $ne: userId } },
              {
                $push: { reactions: { userId, emoji, createdAt: new Date() } },
              }
            );
          } else if (action === 'remove') {
            await Message.updateOne(
              { _id: messageId },
              { $pull: { reactions: { userId, emoji } } }
            );
          }

          const updated = await Message.findById(messageId).lean();
          const otherId =
            updated.senderId.toString() === userId
              ? updated.receiverId
              : updated.senderId;

          const payload = {
            messageId,
            userId,
            emoji,
            action,
            reactions: updated.reactions,
          };

          emitToUser(otherId, 'messageReaction', payload);
          emitToUser(userId, 'messageReaction', payload);
        } catch (err) {
          logger.warn(`[socket:reaction] ${err.message}`);
        }
      },
      RATE_LIMITS.reaction
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     7. MESSAGE EDIT (client → server direct)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'message:edit',
    withRateLimit(
      'message:edit',
      async (sock, { messageId, text }) => {
        if (!messageId || !text?.trim()) return;

        try {
          const msg = await Message.findById(messageId);
          if (!msg || msg.senderId.toString() !== userId) return;

          msg.text = text.trim();
          msg.edited = true;
          msg.editedAt = new Date();
          await msg.save();

          const populated = await Message.findById(messageId)
            .populate('replyTo', '_id text image senderId type')
            .lean();

          const otherId =
            msg.senderId.toString() === userId ? msg.receiverId : msg.senderId;

          emitToUser(otherId, 'messageEdited', populated);
          emitToUser(userId, 'messageEdited', populated);
        } catch (err) {
          logger.warn(`[socket:edit] ${err.message}`);
        }
      },
      RATE_LIMITS.message
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     8. MESSAGE DELETE (client → server direct)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'message:delete',
    withRateLimit(
      'message:delete',
      async (sock, { messageId, forEveryone = true }) => {
        if (!messageId) return;

        try {
          const msg = await Message.findById(messageId);
          if (!msg) return;

          const isOwn = msg.senderId.toString() === userId;

          if (forEveryone && isOwn) {
            msg.deleted = true;
            msg.deletedAt = new Date();
            msg.deletedBy = userId;
            msg.text = '';
            msg.image = '';
            await msg.save();

            const otherId = msg.receiverId;
            const payload = { messageId, deleted: true };

            emitToUser(otherId, 'messageDeleted', payload);
            emitToUser(userId, 'messageDeleted', payload);
          } else {
            /* Delete for me only */
            await Message.updateOne(
              { _id: messageId },
              { $addToSet: { deletedFor: userId } }
            );
            sock.emit('messageDeleted', { messageId, forMeOnly: true });
          }
        } catch (err) {
          logger.warn(`[socket:delete] ${err.message}`);
        }
      },
      RATE_LIMITS.message
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     9. CLEAR CHAT (client → server)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'chat:clear',
    withRateLimit(
      'chat:clear',
      async (sock, { otherUserId }) => {
        if (!otherUserId) return;

        try {
          await Message.updateMany(
            {
              $or: [
                { senderId: userId, receiverId: otherUserId },
                { senderId: otherUserId, receiverId: userId },
              ],
            },
            { $addToSet: { deletedFor: userId } }
          );

          emitToUser(otherUserId, 'messagesCleared', {
            userId,
            clearedAt: new Date().toISOString(),
          });
        } catch (err) {
          logger.warn(`[socket:clear] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     10. MESSAGE FORWARD (client → server)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'message:forward',
    withRateLimit(
      'message:forward',
      async (sock, { messageId, userIds }) => {
        if (!messageId || !Array.isArray(userIds) || userIds.length === 0) return;

        try {
          const original = await Message.findById(messageId).lean();
          if (!original || original.deleted) return;

          for (const receiverId of userIds) {
            if (receiverId === userId) continue;

            const forwarded = await Message.create({
              senderId: userId,
              receiverId,
              text: original.text || '',
              image: original.image || '',
              file: original.file || '',
              audio: original.audio || '',
              video: original.video || '',
              forwarded: true,
              forwardedFrom: original._id,
              deliveredTo: [userId],
              readBy: [userId],
              status: 'sent',
            });

            emitToUser(receiverId, 'newMessage', forwarded.toObject());
          }

          await Message.findByIdAndUpdate(messageId, {
            $inc: { forwardCount: 1 },
          });

          sock.emit('message:forwarded', {
            messageId,
            count: userIds.length,
          });
        } catch (err) {
          logger.warn(`[socket:forward] ${err.message}`);
        }
      },
      RATE_LIMITS.message
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     11. MESSAGE STAR / PIN (quick toggle)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'message:star',
    withRateLimit(
      'message:star',
      async (sock, { messageId }) => {
        if (!messageId) return;
        try {
          const msg = await Message.findById(messageId);
          if (!msg) return;
          const action = msg.toggleStar(userId);
          await msg.save();
          sock.emit('message:starred', { messageId, action });
        } catch (err) {
          logger.warn(`[socket:star] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  socket.on(
    'message:pin',
    withRateLimit(
      'message:pin',
      async (sock, { messageId }) => {
        if (!messageId) return;
        try {
          const msg = await Message.findById(messageId);
          if (!msg) return;
          const action = msg.togglePin(userId);
          await msg.save();
          sock.emit('message:pinned', { messageId, action });
        } catch (err) {
          logger.warn(`[socket:pin] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     12. GROUP MESSAGE SEND (client → server)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'group:message:send',
    withRateLimit(
      'group:message:send',
      async (sock, { groupId, text, clientId }) => {
        if (!groupId || !text?.trim()) return;

        try {
          /* Verify membership */
          const Group = (await import('../models/Group.js')).default;
          const group = await Group.findById(groupId).lean();
          if (!group) return;
          if (!group.members.some((m) => m.userId.toString() === userId)) return;

          const message = await Message.create({
            senderId: userId,
            receiverId: null,
            groupId,
            text: text.trim(),
            clientId: clientId || '',
            deliveredTo: [userId],
            readBy: [userId],
            status: 'sent',
          });

          const populated = await Message.findById(message._id)
            .populate('senderId', 'fullName profilePic')
            .lean();

          /* Emit to all members */
          for (const member of group.members) {
            emitToUser(member.userId, 'newMessage', populated);
          }

          sock.emit('message:sent', {
            clientId,
            messageId: message._id.toString(),
            status: 'sent',
          });
        } catch (err) {
          logger.warn(`[socket:group-message] ${err.message}`);
        }
      },
      RATE_LIMITS.message
    )
  );
};