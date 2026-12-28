import Group from '../models/Group.js';
import Message from '../models/Message.js';
import { withRateLimit, RATE_LIMITS } from './rateLimit.js';
import logger from '../lib/logger.js';

/**
 * Group real-time events
 * - group:created / updated / deleted
 * - group:member:added / removed / left
 * - group:admin:changed
 * - group:invite:regenerated
 */
export const registerGroupHandlers = (io, socket, userSocketMap) => {
  const userId = socket.userId;
  const user = socket.user;

  const emitToUser = (targetUserId, event, payload) => {
    const socketId = userSocketMap[targetUserId?.toString?.()];
    if (socketId) io.to(socketId).emit(event, payload);
  };

  const emitToUsers = (userIds, event, payload) => {
    let count = 0;
    for (const id of userIds) {
      if (emitToUser(id, event, payload)) count++;
    }
    return count;
  };

  /* ═══════════════════════════════════════════════════════════════
     1. GROUP JOIN (via invite code, real-time)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'group:join',
    withRateLimit(
      'group:join',
      async (sock, { inviteCode }) => {
        if (!inviteCode) return;

        try {
          const group = await Group.findOne({ inviteCode, isActive: true });
          if (!group) {
            return sock.emit('group:error', {
              code: 'INVALID_INVITE',
              message: 'Invalid invite code',
            });
          }

          if (group.isMember(userId)) {
            return sock.emit('group:joined', {
              groupId: group._id.toString(),
              alreadyMember: true,
            });
          }

          if (group.members.length >= 500) {
            return sock.emit('group:error', {
              code: 'GROUP_FULL',
              message: 'Group is full',
            });
          }

          group.members.push({
            userId,
            role: 'member',
            joinedAt: new Date(),
            muted: false,
          });
          await group.save();

          const memberIds = group.members.map((m) => m.userId);

          emitToUsers(memberIds, 'group:member:added', {
            groupId: group._id.toString(),
            userId,
            userFullName: user.fullName,
            userProfilePic: user.profilePic,
          });

          sock.emit('group:joined', {
            groupId: group._id.toString(),
          });

          logger.info(`[socket:group-join] ${userId} joined ${group._id}`);
        } catch (err) {
          logger.error(`[socket:group-join] ${err.message}`);
        }
      },
      RATE_LIMITS.groupAction
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     2. GROUP LEAVE (real-time)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'group:leave',
    withRateLimit(
      'group:leave',
      async (sock, { groupId }) => {
        if (!groupId) return;

        try {
          const group = await Group.findById(groupId);
          if (!group) return;
          if (!group.isMember(userId)) return;

          group.members = group.members.filter(
            (m) => m.userId.toString() !== userId
          );
          group.admins = group.admins.filter(
            (a) => a.toString() !== userId
          );

          if (group.admins.length === 0 && group.members.length > 0) {
            group.admins = [group.members[0].userId];
            group.members[0].role = 'admin';
            group.markModified('members');
          }

          if (group.members.length === 0) {
            group.isActive = false;
          }

          await group.save();

          const memberIds = group.members.map((m) => m.userId);

          emitToUsers(memberIds, 'group:member:left', {
            groupId,
            userId,
            userFullName: user.fullName,
          });

          sock.emit('group:left', { groupId });
        } catch (err) {
          logger.error(`[socket:group-leave] ${err.message}`);
        }
      },
      RATE_LIMITS.groupAction
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     3. GROUP MESSAGE READ (broadcast to sender)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'group:message:read',
    withRateLimit(
      'group:message:read',
      async (sock, { groupId, messageIds }) => {
        if (!groupId || !Array.isArray(messageIds)) return;

        try {
          const result = await Message.updateMany(
            {
              _id: { $in: messageIds },
              groupId,
              readBy: { $ne: userId },
            },
            {
              $addToSet: { readBy: userId, deliveredTo: userId },
              $set: { status: 'read' },
            }
          );

          if (result.modifiedCount > 0) {
            const group = await Group.findById(groupId).select('members').lean();
            if (group) {
              const memberIds = group.members
                .map((m) => m.userId.toString())
                .filter((id) => id !== userId);

              emitToUsers(memberIds, 'group:messages:read', {
                groupId,
                userId,
                messageIds,
                readCount: result.modifiedCount,
              });
            }
          }
        } catch (err) {
          logger.error(`[socket:group-read] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     4. GROUP TYPING (broadcast to group members)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'group:typing',
    withRateLimit(
      'group:typing',
      async (sock, { groupId, isTyping }) => {
        if (!groupId) return;

        try {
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
        } catch (err) {
          logger.error(`[socket:group-typing] ${err.message}`);
        }
      },
      RATE_LIMITS.typing
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     5. GROUP INFO UPDATE (name/description changes)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'group:update',
    withRateLimit(
      'group:update',
      async (sock, { groupId, updates }) => {
        if (!groupId || !updates) return;

        try {
          const group = await Group.findById(groupId);
          if (!group) return;
          if (!group.isAdmin(userId)) {
            return sock.emit('group:error', {
              code: 'NOT_ADMIN',
              message: 'Only admins can update group',
            });
          }

          const changed = {};
          if (updates.name !== undefined) {
            group.name = updates.name.trim().slice(0, 100);
            changed.name = group.name;
          }
          if (updates.description !== undefined) {
            group.description = updates.description.trim();
            changed.description = group.description;
          }

          await group.save();

          const memberIds = group.members.map((m) => m.userId);
          emitToUsers(memberIds, 'group:updated', {
            groupId,
            updates: changed,
            updatedBy: userId,
          });
        } catch (err) {
          logger.error(`[socket:group-update] ${err.message}`);
        }
      },
      RATE_LIMITS.groupAction
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     6. GROUP ADMIN CHANGE
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'group:admin:toggle',
    withRateLimit(
      'group:admin:toggle',
      async (sock, { groupId, targetUserId }) => {
        if (!groupId || !targetUserId) return;

        try {
          const group = await Group.findById(groupId);
          if (!group) return;
          if (!group.isAdmin(userId)) return;

          const isCurrentlyAdmin = group.isAdmin(targetUserId);

          if (isCurrentlyAdmin) {
            group.admins = group.admins.filter(
              (a) => a.toString() !== targetUserId
            );
          } else {
            group.admins.push(targetUserId);
          }

          group.members.forEach((m) => {
            if (m.userId.toString() === targetUserId) {
              m.role = isCurrentlyAdmin ? 'member' : 'admin';
            }
          });
          group.markModified('members');

          await group.save();

          const memberIds = group.members.map((m) => m.userId);
          emitToUsers(memberIds, 'group:admin:changed', {
            groupId,
            targetUserId,
            isAdmin: !isCurrentlyAdmin,
            changedBy: userId,
          });
        } catch (err) {
          logger.error(`[socket:group-admin] ${err.message}`);
        }
      },
      RATE_LIMITS.groupAction
    )
  );
};