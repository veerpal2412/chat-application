import Message from '../models/Message.js';
import User from '../models/User.js';
import { emitToUser } from '../lib/socketHelpers.js';
import notificationService from './notificationService.js';
import storageService from './storageService.js';
import logger from '../lib/logger.js';

class MessageService {
  /* ─────── Check block status ─────── */
  async checkBlock(senderId, receiverId) {
    const [a, b] = await Promise.all([
      User.findById(senderId).select('blockedUsers').lean(),
      User.findById(receiverId).select('blockedUsers').lean(),
    ]);
    const aBlocked = (a?.blockedUsers || []).some((id) => id.equals(receiverId));
    const bBlocked = (b?.blockedUsers || []).some((id) => id.equals(senderId));
    return { aBlocked, bBlocked };
  }

  /* ─────── Send message with all uploads ─────── */
  async sendMessage({ senderId, receiverId, data }) {
    const { text, image, file, fileName, fileSize, audio, duration, video, replyTo, clientId, priority } = data;

    if (!text && !image && !file && !audio && !video) {
      throw new Error('Message is empty');
    }

    /* Block check */
    const { aBlocked, bBlocked } = await this.checkBlock(senderId, receiverId);
    if (aBlocked) throw new Error('You have blocked this user');
    if (bBlocked) throw new Error('You cannot message this user');

    /* Dedup check */
    if (clientId) {
      const existing = await Message.findOne({ senderId, clientId }).lean();
      if (existing) return { message: existing, duplicate: true };
    }

    /* Uploads */
    let uploadedImage = '';
    let uploadedFile = '';
    let uploadedAudio = '';
    let uploadedVideo = '';
    let metadata = {};

    if (image) {
      const r = await storageService.uploadImage(image, 'chatapp/images');
      uploadedImage = r.url;
      metadata.width = r.width;
      metadata.height = r.height;
    }
    if (file) {
      const r = await storageService.uploadFile(file, fileName);
      uploadedFile = r.url;
      metadata.fileName = fileName || 'file';
      metadata.fileSize = fileSize || r.bytes;
    }
    if (audio) {
      const r = await storageService.uploadAudio(audio);
      uploadedAudio = r.url;
      metadata.duration = duration || r.duration || 0;
    }
    if (video) {
      const r = await storageService.uploadVideo(video);
      uploadedVideo = r.url;
      metadata.duration = r.duration;
      metadata.width = r.width;
      metadata.height = r.height;
    }

    /* Create */
    const message = await Message.create({
      senderId,
      receiverId,
      text: text || '',
      image: uploadedImage,
      file: uploadedFile,
      fileName: metadata.fileName || fileName || '',
      fileSize: metadata.fileSize || fileSize || 0,
      audio: uploadedAudio,
      duration: metadata.duration || duration || 0,
      video: uploadedVideo,
      metadata,
      replyTo: replyTo || null,
      clientId: clientId || '',
      priority: priority || 'normal',
      deliveredTo: [senderId],
      readBy: [senderId],
      status: 'sent',
    });

    const populated = await Message.findById(message._id)
      .populate('replyTo', '_id text image senderId type createdAt')
      .lean();

    /* Emit */
    emitToUser(receiverId, 'newMessage', populated);

    /* Notify (if receiver not online) */
    const sender = await User.findById(senderId).select('fullName').lean();
    notificationService
      .newMessage(receiverId, sender?.fullName || 'Someone', text || 'Sent a file', senderId)
      .catch(() => {});

    return { message: populated, duplicate: false };
  }

  /* ─────── Mark conversation as read ─────── */
  async markConversationRead(myId, otherId) {
    const result = await Message.updateMany(
      {
        senderId: otherId,
        receiverId: myId,
        readBy: { $ne: myId },
      },
      {
        $addToSet: { readBy: myId, deliveredTo: myId },
        $set: { status: 'read' },
      }
    );

    emitToUser(otherId, 'messagesRead', { userId: myId.toString() });
    return result.modifiedCount;
  }

  /* ─────── Mark single message read ─────── */
  async markMessageRead(messageId, userId) {
    const message = await Message.findById(messageId);
    if (!message) throw new Error('Message not found');

    message.markRead(userId);
    await message.save();

    emitToUser(message.senderId, 'messageRead', {
      messageId: message._id.toString(),
      userId: userId.toString(),
    });

    return message;
  }

  /* ─────── Get conversation with pagination ─────── */
  async getConversation(myId, otherId, { before, limit = 50 }) {
    const query = {
      $or: [
        { senderId: myId, receiverId: otherId },
        { senderId: otherId, receiverId: myId },
      ],
      deletedFor: { $ne: myId },
    };
    if (before) query.createdAt = { $lt: new Date(before) };

    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .populate('replyTo', '_id text image senderId type createdAt')
      .lean();

    const hasMore = messages.length > limit;
    const trimmed = hasMore ? messages.slice(0, limit) : messages;

    /* Mark as read */
    const toMark = trimmed
      .filter((m) => m.senderId.toString() === otherId.toString())
      .map((m) => m._id);

    if (toMark.length > 0) {
      await Message.updateMany(
        { _id: { $in: toMark }, readBy: { $ne: myId } },
        {
          $addToSet: { readBy: myId, deliveredTo: myId },
          $set: { status: 'read' },
        }
      );
      emitToUser(otherId, 'messagesRead', { userId: myId.toString() });
    }

    return {
      messages: trimmed.reverse(),
      hasMore,
      nextCursor: hasMore && trimmed[0] ? trimmed[0].createdAt : null,
    };
  }

  /* ─────── Delete for everyone ─────── */
  async deleteForEveryone(messageId, userId) {
    const message = await Message.findById(messageId);
    if (!message) throw new Error('Message not found');
    if (message.senderId.toString() !== userId.toString()) {
      throw new Error('You can only delete your own messages');
    }

    message.softDelete(userId);
    await message.save();

    const otherId = message.receiverId;
    const payload = { messageId: message._id.toString(), deleted: true };
    emitToUser(otherId, 'messageDeleted', payload);
    emitToUser(userId, 'messageDeleted', payload);

    return true;
  }

  /* ─────── Clear chat ─────── */
  async clearChat(myId, otherId) {
    const result = await Message.deleteMany({
      $or: [
        { senderId: myId, receiverId: otherId },
        { senderId: otherId, receiverId: myId },
      ],
    });

    emitToUser(otherId, 'messagesCleared', {
      userId: myId.toString(),
      clearedAt: new Date().toISOString(),
    });

    return result.deletedCount;
  }
}

export default new MessageService();