import Story from '../models/Story.js';
import User from '../models/User.js';
import { withRateLimit, RATE_LIMITS } from './rateLimit.js';
import logger from '../lib/logger.js';

/**
 * Story real-time events
 * - story:new (when someone posts)
 * - story:viewed (view notification)
 * - story:deleted
 */
export const registerStoryHandlers = (io, socket, userSocketMap) => {
  const userId = socket.userId;
  const user = socket.user;

  const emitToUser = (targetUserId, event, payload) => {
    const socketId = userSocketMap[targetUserId?.toString?.()];
    if (socketId) io.to(socketId).emit(event, payload);
  };

  /* ═══════════════════════════════════════════════════════════════
     1. NEW STORY BROADCAST
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'story:new',
    withRateLimit(
      'story:new',
      async (sock, { storyId }) => {
        if (!storyId) return;

        try {
          const story = await Story.findById(storyId)
            .populate('userId', 'fullName profilePic')
            .lean();

          if (!story || story.userId._id.toString() !== userId) return;

          /* Broadcast to all online users */
          io.emit('story:new', {
            storyId: story._id.toString(),
            userId,
            userFullName: user.fullName,
            userProfilePic: user.profilePic,
            type: story.type,
            createdAt: story.createdAt,
            expiresAt: story.expiresAt,
          });
        } catch (err) {
          logger.warn(`[socket:story-new] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     2. STORY VIEW
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'story:view',
    withRateLimit(
      'story:view',
      async (sock, { storyId }) => {
        if (!storyId) return;

        try {
          const story = await Story.findById(storyId);
          if (!story) return;

          const alreadyViewed = story.viewers?.some(
            (v) => v.userId.toString() === userId
          );

          if (!alreadyViewed) {
            story.viewers.push({ userId, viewedAt: new Date() });
            await story.save();

            /* Notify story owner */
            if (story.userId.toString() !== userId) {
              emitToUser(story.userId, 'story:viewed', {
                storyId,
                viewerId: userId,
                viewerName: user.fullName,
                viewerPic: user.profilePic,
                viewedAt: new Date().toISOString(),
              });
            }
          }
        } catch (err) {
          logger.warn(`[socket:story-view] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     3. STORY DELETE
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'story:delete',
    withRateLimit(
      'story:delete',
      async (sock, { storyId }) => {
        if (!storyId) return;

        try {
          const story = await Story.findById(storyId);
          if (!story) return;
          if (story.userId.toString() !== userId) return;

          await Story.findByIdAndDelete(storyId);

          io.emit('story:deleted', {
            storyId,
            userId,
          });
        } catch (err) {
          logger.warn(`[socket:story-delete] ${err.message}`);
        }
      },
      RATE_LIMITS.default
    )
  );
};