import User from '../models/User.js';
import { userSocketMap } from '../server.js';
import logger from '../lib/logger.js';

class PresenceService {
  /* ─────── Online users set ─────── */
  getOnlineUserIds() {
    return Object.keys(userSocketMap || {});
  }

  isOnline(userId) {
    return Boolean(userSocketMap?.[userId?.toString?.()]);
  }

  /* ─────── Update presence in DB ─────── */
  async markOnline(userId) {
    try {
      await User.findByIdAndUpdate(userId, {
        presence: 'available',
        lastSeenAt: new Date(),
      });
    } catch (err) {
      logger.warn('[presence.markOnline]', err.message);
    }
  }

  async markAway(userId) {
    try {
      await User.findByIdAndUpdate(userId, {
        presence: 'away',
        lastSeenAt: new Date(),
      });
    } catch (err) {
      logger.warn('[presence.markAway]', err.message);
    }
  }

  async markInvisible(userId) {
    try {
      await User.findByIdAndUpdate(userId, {
        presence: 'invisible',
        lastSeenAt: new Date(),
      });
    } catch (err) {
      logger.warn('[presence.markInvisible]', err.message);
    }
  }

  /* ─────── Heartbeat — update lastSeenAt ─────── */
  async heartbeat(userId) {
    try {
      await User.findByIdAndUpdate(userId, { lastSeenAt: new Date() });
    } catch (err) {
      logger.warn('[presence.heartbeat]', err.message);
    }
  }

  /* ─────── Get user presence ─────── */
  async getUserPresence(userId) {
    const user = await User.findById(userId)
      .select('presence lastSeenAt')
      .lean();
    if (!user) return null;

    return {
      presence: user.presence,
      lastSeenAt: user.lastSeenAt,
      isOnline: this.isOnline(userId) && user.presence !== 'invisible',
    };
  }

  /* ─────── Get online count ─────── */
  getOnlineCount() {
    return Object.keys(userSocketMap || {}).length;
  }

  /* ─────── Get users online within last N minutes ─────── */
  async getRecentlyOnline(minutes = 5) {
    const cutoff = new Date(Date.now() - minutes * 60 * 1000);
    return User.find({
      lastSeenAt: { $gte: cutoff },
      presence: { $ne: 'invisible' },
    })
      .select('fullName profilePic presence lastSeenAt')
      .lean();
  }

  /* ─────── Bulk presence lookup ─────── */
  async getBulkPresence(userIds) {
    const users = await User.find({ _id: { $in: userIds } })
      .select('_id presence lastSeenAt')
      .lean();

    const map = {};
    for (const u of users) {
      map[u._id.toString()] = {
        presence: u.presence,
        lastSeenAt: u.lastSeenAt,
        isOnline: this.isOnline(u._id) && u.presence !== 'invisible',
      };
    }
    return map;
  }
}

export default new PresenceService();