import Notification from '../models/Notification.js';
import { emitToUser } from '../lib/socketHelpers.js';
import logger from '../lib/logger.js';

class NotificationService {
  async create({ userId, type, title, body = '', data = {} }) {
    try {
      const notification = await Notification.create({
        userId,
        type,
        title,
        body,
        data,
      });

      const obj = notification.toObject();
      emitToUser(userId, 'newNotification', obj);
      return obj;
    } catch (error) {
      logger.error('[notification.create]', error.message);
      return null;
    }
  }

  async createMany(userIds, payload) {
    if (!Array.isArray(userIds) || !userIds.length) return [];
    const results = [];
    for (const userId of userIds) {
      const n = await this.create({ ...payload, userId });
      if (n) results.push(n);
    }
    return results;
  }

  /* ─────── Helpers ─────── */
  async newMessage(receiverId, senderName, messagePreview, senderId) {
    return this.create({
      userId: receiverId,
      type: 'message',
      title: senderName,
      body: messagePreview.slice(0, 100),
      data: { senderId: senderId.toString() },
    });
  }

  async mention(receiverId, senderName, groupName, groupId, messagePreview) {
    return this.create({
      userId: receiverId,
      type: 'mention',
      title: `${senderName} mentioned you in ${groupName}`,
      body: messagePreview.slice(0, 100),
      data: { groupId: groupId.toString() },
    });
  }

  async groupInvite(userId, groupName, groupId, inviterName) {
    return this.create({
      userId,
      type: 'group_invite',
      title: `${inviterName} invited you to ${groupName}`,
      data: { groupId: groupId.toString() },
    });
  }

  async reaction(userId, messagePreview, emoji, senderId) {
    return this.create({
      userId,
      type: 'reaction',
      title: `${emoji} reaction on your message`,
      body: messagePreview.slice(0, 100),
      data: { senderId: senderId.toString() },
    });
  }

  async system(userId, title, body = '') {
    return this.create({
      userId,
      type: 'system',
      title,
      body,
    });
  }

  async missedCall(receiverId, callerName, callType, callId) {
    return this.create({
      userId: receiverId,
      type: 'call',
      title: `Missed ${callType} call from ${callerName}`,
      data: { callId: callId.toString(), callType },
    });
  }
}

export default new NotificationService();