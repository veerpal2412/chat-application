import mongoose from 'mongoose';
import Message from '../models/Message.js';
import User from '../models/User.js';
import logger from '../lib/logger.js';
import { ok, fail } from '../lib/response.js';
import { uploadToCloudinary } from '../lib/cloudinary.js';
// import { sanitizeForViewer } from '../lib/sanitize.js';
import { sanitizeForViewer } from '../lib/sanitizers.js';
import { getIO, userSocketMap } from '../sockets/index.js';

const PAGE_SIZE = 50;

/* ═══════════════════════════════════════════════════════════════════
   SOCKET HELPER
   ═══════════════════════════════════════════════════════════════════ */
const emitToUser = (userId, event, payload) => {
  const io = getIO();
  const socketId = userSocketMap[userId?.toString?.()];
  if (io && socketId) io.to(socketId).emit(event, payload);
};

/* ═══════════════════════════════════════════════════════════════════
   1. GET USERS FOR SIDEBAR
   ═══════════════════════════════════════════════════════════════════ */
export const getUsersForSidebar = async (req, res) => {
  try {
    const myId = req.user._id;
    const users = await User.find({ _id: { $ne: myId } })
      .select('fullName username profilePic presence lastSeenAt')
      .lean();
    ok(res, { users });
  } catch (error) {
    logger.error('[getUsersForSidebar]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   2. GET MESSAGES (direct conversation)
   ═══════════════════════════════════════════════════════════════════ */
export const getMessages = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;
    const { before, limit = PAGE_SIZE } = req.query;

    const limitNum = Math.min(Number(limit) || PAGE_SIZE, 200);
    const query = {
      $or: [
        { senderId: myId, receiverId: otherId },
        { senderId: otherId, receiverId: myId },
      ],
      deleted: false,
      deletedFor: { $ne: myId },
    };
    if (before) query.createdAt = { $lt: new Date(before) };

    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .limit(limitNum + 1)
      .populate('replyTo', '_id text image senderId type createdAt')
      .populate('senderId', 'fullName profilePic')
      .lean();

    const hasMore = messages.length > limitNum;
    const trimmed = hasMore ? messages.slice(0, limitNum) : messages;

    const incomingIds = trimmed
      .filter((m) => m.senderId?._id?.toString?.() === otherId)
      .map((m) => m._id);

    if (incomingIds.length > 0) {
      await Message.updateMany(
        { _id: { $in: incomingIds }, readBy: { $ne: myId } },
        { $addToSet: { readBy: myId, deliveredTo: myId }, $set: { status: 'read' } }
      );
    }

    const ordered = trimmed.reverse();
    const sanitized = ordered.map((m) => sanitizeForViewer(m, myId)).filter(Boolean);

    ok(res, {
      messages: sanitized,
      hasMore,
      nextCursor: hasMore && ordered[0] ? ordered[0].createdAt : null,
    });
  } catch (error) {
    logger.error('[getMessages]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   3. SEND MESSAGE (direct)
   ═══════════════════════════════════════════════════════════════════ */
export const sendMessage = async (req, res) => {
  try {
    const receiverId = req.params.id;
    const senderId = req.user._id;
    const {
      text, image, file, fileName, fileSize, audio, duration,
      video, replyTo, clientId, priority,
    } = req.body;

    if (!text && !image && !file && !audio && !video) {
      return fail(res, 'Message is empty');
    }

    if (clientId) {
      const existing = await Message.findOne({ senderId, receiverId, clientId }).lean();
      if (existing) {
        return ok(res, { message: sanitizeForViewer(existing, senderId), duplicate: true });
      }
    }

    let uploadedImage = '', uploadedFile = '', uploadedAudio = '', uploadedVideo = '';
    const metadata = {};

    try {
      if (image) {
        const r = await uploadToCloudinary(image, { resourceType: 'image', folder: 'chatapp/images' });
        uploadedImage = r.secure_url;
        metadata.width = r.width; metadata.height = r.height;
      }
      if (file) {
        const r = await uploadToCloudinary(file, {
          resourceType: 'raw',
          folder: 'chatapp/files',
          extra: { public_id: `${Date.now()}_${(fileName || 'file').replace(/\.[^.]+$/, '')}` },
        });
        uploadedFile = r.secure_url;
        metadata.fileName = fileName || 'file';
        metadata.fileSize = fileSize || 0;
      }
      if (audio) {
        const r = await uploadToCloudinary(audio, { resourceType: 'video', folder: 'chatapp/audio' });
        uploadedAudio = r.secure_url;
        metadata.duration = duration || r.duration || 0;
      }
      if (video) {
        const r = await uploadToCloudinary(video, { resourceType: 'video', folder: 'chatapp/videos' });
        uploadedVideo = r.secure_url;
        metadata.duration = r.duration;
      }
    } catch (err) {
      return fail(res, err.message);
    }

    let replyToDoc = null;
    if (replyTo && mongoose.isValidObjectId(replyTo)) {
      replyToDoc = await Message.findById(replyTo).lean();
    }

    const newMessage = await Message.create({
      senderId, receiverId,
      text: text || '',
      image: uploadedImage, file: uploadedFile,
      fileName: metadata.fileName || fileName || '',
      fileSize: metadata.fileSize || fileSize || 0,
      audio: uploadedAudio, duration: metadata.duration || duration || 0,
      video: uploadedVideo, metadata,
      replyTo: replyToDoc?._id || null,
      clientId: clientId || '',
      priority: priority || 'normal',
      deliveredTo: [senderId], readBy: [senderId], status: 'sent',
    });

    const populated = await Message.findById(newMessage._id)
      .populate('replyTo', '_id text image senderId type createdAt')
      .populate('senderId', 'fullName profilePic')
      .lean();

    emitToUser(receiverId, 'newMessage', sanitizeForViewer(populated, receiverId));
    if (clientId) emitToUser(senderId, 'newMessage', sanitizeForViewer(populated, senderId));

    ok(res, { message: sanitizeForViewer(populated, senderId) });
  } catch (error) {
  console.log('\n========== SEND MESSAGE ERROR ==========');
  console.log('Error:', error);
  console.log('Message:', error?.message);
  console.log('Name:', error?.name);
  console.log('Code:', error?.code);
  console.log('Stack:', error?.stack);
  console.log('Request body:', req.body);
  console.log('Request params:', req.params);
  console.log('Sender ID:', req.user?._id);
  console.log('=========================================\n');

  logger.error('[sendMessage] ERROR', {
    message: error?.message || String(error),
    name: error?.name,
    code: error?.code,
    stack: error?.stack,
  });

  return fail(res, error?.message || 'Send message failed');
}
};
/* ═══════════════════════════════════════════════════════════════════
   4. MARK MESSAGE AS SEEN
   ═══════════════════════════════════════════════════════════════════ */
export const markMessageAsSeen = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const msg = await Message.findById(id).lean();
    if (!msg) return fail(res, 'Message not found');
    if (msg.receiverId?.toString?.() !== myId.toString()) {
      return fail(res, 'Not your message to mark');
    }

    await Message.findByIdAndUpdate(id, {
      $addToSet: { readBy: myId, deliveredTo: myId },
      $set: { status: 'read' },
    });

    emitToUser(msg.senderId, 'messageSeen', { messageId: id, by: myId, seenAt: new Date() });
    ok(res, { seen: true });
  } catch (error) {
    logger.error('[markMessageAsSeen]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   5. MARK CONVERSATION AS READ
   ═══════════════════════════════════════════════════════════════════ */
export const markConversationAsRead = async (req, res) => {
  try {
    const { userId: otherId } = req.params;
    const myId = req.user._id;

    const result = await Message.updateMany(
      { senderId: otherId, receiverId: myId, readBy: { $ne: myId }, deleted: false },
      { $addToSet: { readBy: myId, deliveredTo: myId }, $set: { status: 'read' } }
    );

    emitToUser(otherId, 'conversationRead', { by: myId, at: new Date() });
    ok(res, { modifiedCount: result.modifiedCount });
  } catch (error) {
    logger.error('[markConversationAsRead]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   6. MARK ALL AS READ
   ═══════════════════════════════════════════════════════════════════ */
export const markAllAsRead = async (req, res) => {
  try {
    const myId = req.user._id;
    const result = await Message.updateMany(
      { receiverId: myId, readBy: { $ne: myId }, deleted: false },
      { $addToSet: { readBy: myId, deliveredTo: myId }, $set: { status: 'read' } }
    );
    ok(res, { modifiedCount: result.modifiedCount });
  } catch (error) {
    logger.error('[markAllAsRead]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   7. MARK AS DELIVERED
   ═══════════════════════════════════════════════════════════════════ */
export const markAsDelivered = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const msg = await Message.findById(id).lean();
    if (!msg) return fail(res, 'Message not found');
    if (msg.receiverId?.toString?.() !== myId.toString()) {
      return fail(res, 'Not your message');
    }

    await Message.findByIdAndUpdate(id, {
      $addToSet: { deliveredTo: myId },
      $set: { status: 'delivered' },
    });
    emitToUser(msg.senderId, 'messageDelivered', { messageId: id, by: myId, at: new Date() });
    ok(res, { delivered: true });
  } catch (error) {
    logger.error('[markAsDelivered]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   8. EDIT MESSAGE
   ═══════════════════════════════════════════════════════════════════ */
export const editMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;
    const { text } = req.body;

    if (!text?.trim()) return fail(res, 'Text is required');

    const msg = await Message.findById(id);
    if (!msg) return fail(res, 'Message not found');
    if (msg.senderId.toString() !== myId.toString()) return fail(res, 'Not your message');
    if (msg.deleted) return fail(res, 'Cannot edit deleted message');
    if (msg.type !== 'text') return fail(res, 'Only text messages can be edited');

    msg.editHistory = msg.editHistory || [];
    msg.editHistory.push({ text: msg.text, editedAt: new Date(), editedBy: myId });
    msg.text = text.trim();
    msg.edited = true;
    msg.editedAt = new Date();
    await msg.save();

    const populated = await Message.findById(newMessage._id)
  .populate('replyTo', '_id text image senderId type createdAt')
  .populate('senderId', 'fullName profilePic');

    const otherId = msg.receiverId?.toString?.();
    if (otherId) emitToUser(otherId, 'messageEdited', sanitizeForViewer(populated, otherId));
    emitToUser(myId, 'messageEdited', sanitizeForViewer(populated, myId));

    ok(res, { message: sanitizeForViewer(populated, myId) });
  } catch (error) {
    logger.error('[editMessage]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   9. DELETE MESSAGE (for everyone)
   ═══════════════════════════════════════════════════════════════════ */
export const deleteMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const msg = await Message.findById(id);
    if (!msg) return fail(res, 'Message not found');
    if (msg.senderId.toString() !== myId.toString()) return fail(res, 'Not your message');

    msg.deleted = true;
    msg.deletedAt = new Date();
    msg.deletedBy = myId;
    msg.text = ''; msg.image = ''; msg.file = ''; msg.audio = ''; msg.video = '';
    await msg.save();

    const otherId = msg.receiverId?.toString?.();
    if (otherId) emitToUser(otherId, 'messageDeleted', { messageId: id, by: myId });
    emitToUser(myId, 'messageDeleted', { messageId: id, by: myId });

    ok(res, { deleted: true });
  } catch (error) {
    logger.error('[deleteMessage]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   10. DELETE FOR ME
   ═══════════════════════════════════════════════════════════════════ */
export const deleteForMe = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    await Message.findByIdAndUpdate(id, { $addToSet: { deletedFor: myId } });
    ok(res, { deleted: true });
  } catch (error) {
    logger.error('[deleteForMe]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   11. REACT TO MESSAGE
   ═══════════════════════════════════════════════════════════════════ */
export const reactToMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;
    const { emoji } = req.body;

    if (!emoji) return fail(res, 'Emoji required');

    const msg = await Message.findById(id);
    if (!msg) return fail(res, 'Message not found');

    msg.reactions = msg.reactions || [];
    const existingIdx = msg.reactions.findIndex((r) => r.userId.toString() === myId.toString());

    if (existingIdx >= 0) {
      if (msg.reactions[existingIdx].emoji === emoji) {
        msg.reactions.splice(existingIdx, 1);
      } else {
        msg.reactions[existingIdx].emoji = emoji;
      }
    } else {
      msg.reactions.push({ userId: myId, emoji });
    }

    await msg.save();

    const populated = await Message.findById(id)
      .populate('senderId', 'fullName profilePic')
      .lean();

    const target = msg.receiverId?.toString?.() === myId.toString() ? msg.senderId : msg.receiverId;
    if (target) emitToUser(target, 'messageReaction', sanitizeForViewer(populated, target));

    ok(res, { message: sanitizeForViewer(populated, myId) });
  } catch (error) {
    logger.error('[reactToMessage]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   12. TOGGLE STAR / PIN
   ═══════════════════════════════════════════════════════════════════ */
export const toggleStar = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const msg = await Message.findById(id).lean();
    if (!msg) return fail(res, 'Message not found');

    const starred = (msg.starredBy || []).some((u) => u.toString() === myId.toString());
    const update = starred
      ? { $pull: { starredBy: myId } }
      : { $addToSet: { starredBy: myId } };

    await Message.findByIdAndUpdate(id, update);
    ok(res, { starred: !starred });
  } catch (error) {
    logger.error('[toggleStar]', error.message);
    fail(res, error.message);
  }
};

export const togglePin = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const msg = await Message.findById(id).lean();
    if (!msg) return fail(res, 'Message not found');

    const pinned = (msg.pinnedBy || []).some((u) => u.toString() === myId.toString());
    const update = pinned
      ? { $pull: { pinnedBy: myId } }
      : { $addToSet: { pinnedBy: myId } };

    await Message.findByIdAndUpdate(id, update);
    ok(res, { pinned: !pinned });
  } catch (error) {
    logger.error('[togglePin]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   13. GET STARRED / PINNED
   ═══════════════════════════════════════════════════════════════════ */
export const getStarredMessages = async (req, res) => {
  try {
    const myId = req.user._id;
    const { limit = 100 } = req.query;

    const messages = await Message.find({
      starredBy: myId, deleted: false, deletedFor: { $ne: myId },
    })
      .sort({ createdAt: -1 }).limit(Number(limit))
      .populate('senderId', 'fullName profilePic')
      .lean();

    ok(res, {
      messages: messages.map((m) => sanitizeForViewer(m, myId)).filter(Boolean),
    });
  } catch (error) {
    logger.error('[getStarredMessages]', error.message);
    fail(res, error.message);
  }
};

export const getPinnedMessages = async (req, res) => {
  try {
    const { userId: otherId } = req.params;
    const myId = req.user._id;

    const messages = await Message.find({
      $or: [
        { senderId: myId, receiverId: otherId },
        { senderId: otherId, receiverId: myId },
      ],
      pinnedBy: myId, deleted: false, deletedFor: { $ne: myId },
    })
      .sort({ createdAt: -1 })
      .populate('senderId', 'fullName profilePic')
      .lean();

    ok(res, {
      messages: messages.map((m) => sanitizeForViewer(m, myId)).filter(Boolean),
    });
  } catch (error) {
    logger.error('[getPinnedMessages]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   14. FORWARD MESSAGE
   ═══════════════════════════════════════════════════════════════════ */
export const forwardMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;
    const { toUserIds = [] } = req.body;

    if (!Array.isArray(toUserIds) || toUserIds.length === 0) {
      return fail(res, 'toUserIds array required');
    }

    const orig = await Message.findById(id).lean();
    if (!orig) return fail(res, 'Message not found');

    const created = await Promise.all(
      toUserIds.map((rid) =>
        Message.create({
          senderId: myId, receiverId: rid,
          text: orig.text || '',
          image: orig.image || '',
          file: orig.file || '',
          fileName: orig.fileName || '',
          fileSize: orig.fileSize || 0,
          audio: orig.audio || '',
          duration: orig.duration || 0,
          video: orig.video || '',
          forwardedFrom: orig.senderId,
          deliveredTo: [myId], readBy: [myId], status: 'sent',
        })
      )
    );

    for (const msg of created) {
      const pop = await Message.findById(msg._id)
        .populate('senderId', 'fullName profilePic').lean();
      emitToUser(msg.receiverId, 'newMessage', sanitizeForViewer(pop, msg.receiverId));
    }

    ok(res, { forwarded: created.length });
  } catch (error) {
    logger.error('[forwardMessage]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   15. CLEAR CHAT (per-conversation, for me)
   ═══════════════════════════════════════════════════════════════════ */
export const clearChat = async (req, res) => {
  try {
    const { userId: otherId } = req.params;
    const myId = req.user._id;

    const result = await Message.updateMany(
      {
        $or: [
          { senderId: myId, receiverId: otherId },
          { senderId: otherId, receiverId: myId },
        ],
        deletedFor: { $ne: myId },
      },
      { $addToSet: { deletedFor: myId } }
    );

    ok(res, { hiddenCount: result.modifiedCount });
  } catch (error) {
    logger.error('[clearChat]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   16. GLOBAL SEARCH
   ═══════════════════════════════════════════════════════════════════ */
export const searchMessages = async (req, res) => {
  try {
    const myId = req.user._id;
    const { q, limit = 50 } = req.query;

    if (!q?.trim()) return ok(res, { results: [], count: 0 });

    const safeQ = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const messages = await Message.find({
      $or: [{ senderId: myId }, { receiverId: myId }],
      text: { $regex: safeQ, $options: 'i' },
      deleted: false,
      deletedFor: { $ne: myId },
    })
      .sort({ createdAt: -1 }).limit(Number(limit))
      .populate('senderId', 'fullName profilePic')
      .lean();

    ok(res, {
      results: messages.map((m) => sanitizeForViewer(m, myId)).filter(Boolean),
      count: messages.length,
      query: q,
    });
  } catch (error) {
    logger.error('[searchMessages]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   17. GET UNREAD COUNTS (per conversation)
   ═══════════════════════════════════════════════════════════════════ */
export const getUnreadCounts = async (req, res) => {
  try {
    const myId = req.user._id;

    const counts = await Message.aggregate([
      {
        $match: {
          receiverId: new mongoose.Types.ObjectId(myId),
          readBy: { $ne: new mongoose.Types.ObjectId(myId) },
          deleted: false,
        },
      },
      { $group: { _id: '$senderId', count: { $sum: 1 } } },
    ]);

    const map = {};
    for (const c of counts) map[c._id.toString()] = c.count;

    ok(res, { counts: map });
  } catch (error) {
    logger.error('[getUnreadCounts]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   18. SEND GROUP MESSAGE
   ═══════════════════════════════════════════════════════════════════ */
export const sendGroupMessage = async (req, res) => {
  try {
    const groupId = req.params.id;
    const senderId = req.user._id;
    const {
      text, image, file, fileName, fileSize, audio, duration,
      video, replyTo, clientId, priority, mentions,
    } = req.body;

    if (!text && !image && !file && !audio && !video) {
      return fail(res, 'Message is empty');
    }

    const Group = (await import('../models/Group.js')).default;
    const group = await Group.findById(groupId).lean();
    if (!group) return fail(res, 'Group not found');
    if (!group.members.some((m) => m.userId.toString() === senderId.toString())) {
      return fail(res, 'Not a member of this group');
    }

    if (clientId) {
      const existing = await Message.findOne({ senderId, groupId, clientId }).lean();
      if (existing) {
        return ok(res, { message: sanitizeForViewer(existing, senderId), duplicate: true });
      }
    }

    let uploadedImage = '', uploadedFile = '', uploadedAudio = '', uploadedVideo = '';
    const metadata = {};

    try {
      if (image) {
        const r = await uploadToCloudinary(image, { resourceType: 'image', folder: 'chatapp/images' });
        uploadedImage = r.secure_url;
        metadata.width = r.width; metadata.height = r.height;
      }
      if (file) {
        const r = await uploadToCloudinary(file, {
          resourceType: 'raw', folder: 'chatapp/files',
          extra: { public_id: `${Date.now()}_${(fileName || 'file').replace(/\.[^.]+$/, '')}` },
        });
        uploadedFile = r.secure_url;
        metadata.fileName = fileName || 'file';
        metadata.fileSize = fileSize || 0;
      }
      if (audio) {
        const r = await uploadToCloudinary(audio, { resourceType: 'video', folder: 'chatapp/audio' });
        uploadedAudio = r.secure_url;
        metadata.duration = duration || r.duration || 0;
      }
      if (video) {
        const r = await uploadToCloudinary(video, { resourceType: 'video', folder: 'chatapp/videos' });
        uploadedVideo = r.secure_url;
        metadata.duration = r.duration;
      }
    } catch (err) {
      return fail(res, err.message);
    }

    let replyToDoc = null;
    if (replyTo && mongoose.isValidObjectId(replyTo)) {
      replyToDoc = await Message.findById(replyTo).lean();
    }

    const newMessage = await Message.create({
      senderId, receiverId: null, groupId,
      text: text || '',
      image: uploadedImage, file: uploadedFile,
      fileName: metadata.fileName || fileName || '',
      fileSize: metadata.fileSize || fileSize || 0,
      audio: uploadedAudio, duration: metadata.duration || duration || 0,
      video: uploadedVideo, metadata,
      replyTo: replyToDoc?._id || null,
      clientId: clientId || '',
      priority: priority || 'normal',
      mentions: mentions || [],
      deliveredTo: [senderId], readBy: [senderId], status: 'sent',
    });

    const populated = await Message.findById(newMessage._id)
      .populate('replyTo', '_id text image senderId type createdAt')
      .populate('senderId', 'fullName profilePic')
      .lean();

    for (const member of group.members) {
      if (member.userId.toString() !== senderId.toString()) {
        emitToUser(member.userId, 'newMessage', sanitizeForViewer(populated, member.userId));
      }
    }
    if (clientId) emitToUser(senderId, 'newMessage', sanitizeForViewer(populated, senderId));

    await Group.findByIdAndUpdate(groupId, {
      lastMessage: {
        text: text || (uploadedImage ? '📷 Image' : '📎 File'),
        senderId, createdAt: new Date(),
      },
    });

    ok(res, { message: sanitizeForViewer(populated, senderId) });
  } catch (error) {
    logger.error('[sendGroupMessage]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   19. GET GROUP MESSAGES
   ═══════════════════════════════════════════════════════════════════ */
export const getGroupMessages = async (req, res) => {
  try {
    const { id: groupId } = req.params;
    const myId = req.user._id;
    const { before, limit = PAGE_SIZE } = req.query;

    const Group = (await import('../models/Group.js')).default;
    const group = await Group.findById(groupId).lean();
    if (!group) return fail(res, 'Group not found');
    if (!group.members.some((m) => m.userId.toString() === myId.toString())) {
      return fail(res, 'Not a member');
    }

    const limitNum = Math.min(Number(limit) || PAGE_SIZE, 200);
    const query = { groupId, deleted: false, deletedFor: { $ne: myId } };
    if (before) query.createdAt = { $lt: new Date(before) };

    const messages = await Message.find(query)
      .sort({ createdAt: -1 }).limit(limitNum + 1)
      .populate('replyTo', '_id text image senderId type createdAt')
      .populate('senderId', 'fullName profilePic')
      .lean();

    const hasMore = messages.length > limitNum;
    const trimmed = hasMore ? messages.slice(0, limitNum) : messages;

    const messageIds = trimmed
      .filter((m) => {
        const sid = m.senderId?._id?.toString?.() || m.senderId?.toString?.();
        return sid !== myId.toString();
      })
      .map((m) => m._id);

    if (messageIds.length > 0) {
      await Message.updateMany(
        { _id: { $in: messageIds }, readBy: { $ne: myId } },
        { $addToSet: { readBy: myId, deliveredTo: myId }, $set: { status: 'read' } }
      );
    }

    const ordered = trimmed.reverse();
    const sanitized = ordered.map((m) => sanitizeForViewer(m, myId)).filter(Boolean);

    ok(res, {
      messages: sanitized,
      hasMore,
      nextCursor: hasMore && ordered[0] ? ordered[0].createdAt : null,
    });
  } catch (error) {
    logger.error('[getGroupMessages]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   20. EXPORT CONVERSATION
   ═══════════════════════════════════════════════════════════════════ */
export const exportConversation = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;

    const [otherUser, messages] = await Promise.all([
      User.findById(otherId).select('fullName username email').lean(),
      Message.find({
        $or: [
          { senderId: myId, receiverId: otherId },
          { senderId: otherId, receiverId: myId },
        ],
        deleted: false, deletedFor: { $ne: myId },
      }).sort({ createdAt: 1 }).lean(),
    ]);

    if (!otherUser) return fail(res, 'User not found');

    const exported = {
      exportedAt: new Date().toISOString(),
      exportedBy: myId.toString(),
      with: {
        id: otherUser._id.toString(),
        fullName: otherUser.fullName,
        username: otherUser.username,
        email: otherUser.email,
      },
      totalMessages: messages.length,
      messages: messages.map((m) => ({
        id: m._id.toString(),
        from: m.senderId.toString() === myId.toString() ? 'me' : 'them',
        type: m.type,
        text: m.text || '',
        hasImage: Boolean(m.image), hasFile: Boolean(m.file),
        fileName: m.fileName,
        hasAudio: Boolean(m.audio), hasVideo: Boolean(m.video),
        reactions: (m.reactions || []).map((r) => r.emoji),
        edited: Boolean(m.edited),
        createdAt: m.createdAt,
      })),
    };

    ok(res, { export: exported });
  } catch (error) {
    logger.error('[exportConversation]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   21. MEDIA GALLERY
   ═══════════════════════════════════════════════════════════════════ */
export const getMediaGallery = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;
    const { type, limit = 100 } = req.query;

    const baseQuery = {
      $or: [
        { senderId: myId, receiverId: otherId },
        { senderId: otherId, receiverId: myId },
      ],
      deleted: false, deletedFor: { $ne: myId },
    };

    if (type === 'image') baseQuery.image = { $ne: '' };
    else if (type === 'video') baseQuery.video = { $ne: '' };
    else if (type === 'audio') baseQuery.audio = { $ne: '' };
    else if (type === 'file') baseQuery.file = { $ne: '' };
    else {
      baseQuery.$or = baseQuery.$or.concat([
        { image: { $ne: '' } }, { video: { $ne: '' } },
        { audio: { $ne: '' } }, { file: { $ne: '' } },
      ]);
    }

    const messages = await Message.find(baseQuery)
      .sort({ createdAt: -1 }).limit(Number(limit)).lean();

    const media = messages.map((m) => ({
      id: m._id.toString(),
      type: m.image ? 'image' : m.video ? 'video' : m.audio ? 'audio' : 'file',
      url: m.image || m.video || m.audio || m.file,
      fileName: m.fileName, duration: m.duration,
      createdAt: m.createdAt, senderId: m.senderId,
    }));

    ok(res, { media, total: media.length });
  } catch (error) {
    logger.error('[getMediaGallery]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   22. READ RECEIPTS
   ═══════════════════════════════════════════════════════════════════ */
export const getReadReceipts = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const message = await Message.findById(id).lean();
    if (!message) return fail(res, 'Message not found');
    if (message.senderId.toString() !== myId.toString()) {
      return fail(res, 'Not your message');
    }

    const [deliveredBy, readBy] = await Promise.all([
      User.find({ _id: { $in: message.deliveredTo || [] } }).select('fullName profilePic').lean(),
      User.find({ _id: { $in: message.readBy || [] } }).select('fullName profilePic').lean(),
    ]);

    ok(res, {
      messageId: id,
      status: message.status,
      deliveredTo: deliveredBy.map((u) => ({
        userId: u._id, fullName: u.fullName, profilePic: u.profilePic,
        at: message.deliveredAt?.get?.(u._id.toString()) || null,
      })),
      readBy: readBy.map((u) => ({
        userId: u._id, fullName: u.fullName, profilePic: u.profilePic,
        at: message.readAt?.get?.(u._id.toString()) || null,
      })),
    });
  } catch (error) {
    logger.error('[getReadReceipts]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   23. BULK MARK AS READ
   ═══════════════════════════════════════════════════════════════════ */
export const bulkMarkAsRead = async (req, res) => {
  try {
    const { messageIds } = req.body;
    const myId = req.user._id;

    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return fail(res, 'messageIds array required');
    }

    const validIds = messageIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) return fail(res, 'No valid IDs');

    const result = await Message.updateMany(
      { _id: { $in: validIds }, receiverId: myId, readBy: { $ne: myId } },
      { $addToSet: { readBy: myId, deliveredTo: myId }, $set: { status: 'read' } }
    );

    ok(res, { modifiedCount: result.modifiedCount });
  } catch (error) {
    logger.error('[bulkMarkAsRead]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   24. BULK DELETE
   ═══════════════════════════════════════════════════════════════════ */
export const bulkDeleteMessages = async (req, res) => {
  try {
    const { messageIds } = req.body;
    const myId = req.user._id;

    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return fail(res, 'messageIds array required');
    }

    const validIds = messageIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) return fail(res, 'No valid IDs');

    const result = await Message.updateMany(
      { _id: { $in: validIds }, senderId: myId },
      {
        $set: {
          deleted: true, deletedAt: new Date(), deletedBy: myId,
          text: '', image: '', file: '', audio: '', video: '',
        },
      }
    );

    ok(res, { deletedCount: result.modifiedCount });
  } catch (error) {
    logger.error('[bulkDeleteMessages]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   25. CONVERSATION SUMMARY
   ═══════════════════════════════════════════════════════════════════ */
export const getConversationSummary = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;

    const [agg, unreadCount, lastMessage] = await Promise.all([
      Message.aggregate([
        {
          $match: {
            $or: [
              { senderId: new mongoose.Types.ObjectId(myId), receiverId: new mongoose.Types.ObjectId(otherId) },
              { senderId: new mongoose.Types.ObjectId(otherId), receiverId: new mongoose.Types.ObjectId(myId) },
            ],
            deleted: false,
          },
        },
        {
          $group: {
            _id: null,
            totalMessages: { $sum: 1 },
            imageCount: { $sum: { $cond: [{ $ne: ['$image', ''] }, 1, 0] } },
            fileCount: { $sum: { $cond: [{ $ne: ['$file', ''] }, 1, 0] } },
            audioCount: { $sum: { $cond: [{ $ne: ['$audio', ''] }, 1, 0] } },
            videoCount: { $sum: { $cond: [{ $ne: ['$video', ''] }, 1, 0] } },
            firstMessageAt: { $min: '$createdAt' },
            lastMessageAt: { $max: '$createdAt' },
          },
        },
      ]),
      Message.countDocuments({ senderId: otherId, receiverId: myId, readBy: { $ne: myId }, deleted: false }),
      Message.findOne({
        $or: [
          { senderId: myId, receiverId: otherId },
          { senderId: otherId, receiverId: myId },
        ],
        deleted: false,
      }).sort({ createdAt: -1 }).lean(),
    ]);

    const stats = agg[0] || {
      totalMessages: 0, imageCount: 0, fileCount: 0, audioCount: 0, videoCount: 0,
      firstMessageAt: null, lastMessageAt: null,
    };

    let daysChatting = 0;
    if (stats.firstMessageAt) {
      daysChatting = Math.max(1, Math.floor(
        (Date.now() - new Date(stats.firstMessageAt).getTime()) / (1000 * 60 * 60 * 24)
      ));
    }

    ok(res, {
      summary: {
        ...stats, unreadCount, daysChatting,
        lastMessage: lastMessage ? {
          text: lastMessage.text || '', senderId: lastMessage.senderId,
          createdAt: lastMessage.createdAt,
        } : null,
      },
    });
  } catch (error) {
    logger.error('[getConversationSummary]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   26. RECENT CHATS
   ═══════════════════════════════════════════════════════════════════ */
export const getRecentChats = async (req, res) => {
  try {
    const myId = req.user._id;
    const { limit = 10 } = req.query;

    const recent = await Message.aggregate([
      {
        $match: {
          $or: [
            { senderId: new mongoose.Types.ObjectId(myId) },
            { receiverId: new mongoose.Types.ObjectId(myId) },
          ],
          deleted: false,
        },
      },
      {
        $addFields: {
          otherId: {
            $cond: [
              { $eq: ['$senderId', new mongoose.Types.ObjectId(myId)] },
              '$receiverId', '$senderId',
            ],
          },
        },
      },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$otherId', lastMessage: { $first: '$$ROOT' }, messageCount: { $sum: 1 } } },
      { $sort: { 'lastMessage.createdAt': -1 } },
      { $limit: Number(limit) },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          userId: '$_id', lastMessage: 1, messageCount: 1,
          fullName: '$user.fullName', profilePic: '$user.profilePic',
          presence: '$user.presence', lastSeenAt: '$user.lastSeenAt',
        },
      },
    ]);

    ok(res, { recent });
  } catch (error) {
    logger.error('[getRecentChats]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   27. MESSAGE CONTEXT
   ═══════════════════════════════════════════════════════════════════ */
export const getMessageContext = async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const myId = req.user._id;
    const { before = 20, after = 20 } = req.query;

    const target = await Message.findById(messageId).lean();
    if (!target) return fail(res, 'Message not found');

    const isGroup = Boolean(target.groupId);
    const matchQuery = isGroup
      ? { groupId: target.groupId, deleted: false }
      : {
          $or: [
            { senderId: target.senderId, receiverId: target.receiverId },
            { senderId: target.receiverId, receiverId: target.senderId },
          ],
          deleted: false,
        };

    const beforeMessages = await Message.find({ ...matchQuery, createdAt: { $lt: target.createdAt } })
      .sort({ createdAt: -1 }).limit(Number(before)).lean();

    const afterMessages = await Message.find({ ...matchQuery, createdAt: { $gt: target.createdAt } })
      .sort({ createdAt: 1 }).limit(Number(after)).lean();

    const ordered = [...beforeMessages.reverse(), target, ...afterMessages]
      .map((m) => sanitizeForViewer(m, myId)).filter(Boolean);

    ok(res, { messages: ordered, targetId: messageId });
  } catch (error) {
    logger.error('[getMessageContext]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   28-29. MUTE / UNMUTE
   ═══════════════════════════════════════════════════════════════════ */
export const muteConversation = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;
    await User.findByIdAndUpdate(myId, { $addToSet: { mutedUsers: otherId } });
    ok(res, { muted: true });
  } catch (error) {
    logger.error('[muteConversation]', error.message);
    fail(res, error.message);
  }
};

export const unmuteConversation = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;
    await User.findByIdAndUpdate(myId, { $pull: { mutedUsers: otherId } });
    ok(res, { muted: false });
  } catch (error) {
    logger.error('[unmuteConversation]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   30. DELETE CHAT FOR ME
   ═══════════════════════════════════════════════════════════════════ */
export const deleteChatForMe = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;

    const result = await Message.updateMany(
      {
        $or: [
          { senderId: myId, receiverId: otherId },
          { senderId: otherId, receiverId: myId },
        ],
        deletedFor: { $ne: myId },
      },
      { $addToSet: { deletedFor: myId } }
    );

    ok(res, { hiddenCount: result.modifiedCount });
  } catch (error) {
    logger.error('[deleteChatForMe]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   31. SEARCH IN CONVERSATION
   ═══════════════════════════════════════════════════════════════════ */
export const searchInConversation = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;
    const { q, limit = 50 } = req.query;

    if (!q?.trim()) return ok(res, { results: [], count: 0 });

    const safeQ = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const messages = await Message.find({
      $or: [
        { senderId: myId, receiverId: otherId },
        { senderId: otherId, receiverId: myId },
      ],
      text: { $regex: safeQ, $options: 'i' },
      deleted: false, deletedFor: { $ne: myId },
    }).sort({ createdAt: -1 }).limit(Number(limit)).lean();

    const results = messages.map((m) => ({
      _id: m._id, senderId: m.senderId, text: m.text, createdAt: m.createdAt,
      snippet: m.text?.length > 100 ? m.text.slice(0, 100) + '…' : m.text,
    }));

    ok(res, { results, count: results.length, query: q });
  } catch (error) {
    logger.error('[searchInConversation]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   32. MESSAGE EDIT HISTORY
   ═══════════════════════════════════════════════════════════════════ */
export const getMessageEdits = async (req, res) => {
  try {
    const { id: otherId } = req.params;
    const myId = req.user._id;
    const { limit = 50 } = req.query;

    const messages = await Message.find({
      $or: [
        { senderId: myId, receiverId: otherId },
        { senderId: otherId, receiverId: myId },
      ],
      edited: true, deleted: false, deletedFor: { $ne: myId },
    }).sort({ editedAt: -1 }).limit(Number(limit)).lean();

    const edits = messages.map((m) => ({
      messageId: m._id,
      currentText: m.text,
      editedAt: m.editedAt,
      editCount: (m.editHistory || []).length,
      history: (m.editHistory || []).map((h) => ({
        text: h.text, editedAt: h.editedAt, editedBy: h.editedBy,
      })),
    }));

    ok(res, { edits, count: edits.length });
  } catch (error) {
    logger.error('[getMessageEdits]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   33-34. BULK STAR / UNSTAR
   ═══════════════════════════════════════════════════════════════════ */
export const bulkStarMessages = async (req, res) => {
  try {
    const { messageIds } = req.body;
    const myId = req.user._id;

    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return fail(res, 'messageIds array required');
    }

    const validIds = messageIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) return fail(res, 'No valid IDs');

    const result = await Message.updateMany(
      { _id: { $in: validIds }, starredBy: { $ne: myId } },
      { $addToSet: { starredBy: myId } }
    );

    ok(res, { starredCount: result.modifiedCount });
  } catch (error) {
    logger.error('[bulkStarMessages]', error.message);
    fail(res, error.message);
  }
};

export const bulkUnstarMessages = async (req, res) => {
  try {
    const { messageIds } = req.body;
    const myId = req.user._id;

    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return fail(res, 'messageIds array required');
    }

    const validIds = messageIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) return fail(res, 'No valid IDs');

    const result = await Message.updateMany(
      { _id: { $in: validIds }, starredBy: myId },
      { $pull: { starredBy: myId } }
    );

    ok(res, { unstarredCount: result.modifiedCount });
  } catch (error) {
    logger.error('[bulkUnstarMessages]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   35. CLEAR ALL CHATS
   ═══════════════════════════════════════════════════════════════════ */
export const clearAllChats = async (req, res) => {
  try {
    const myId = req.user._id;

    const result = await Message.updateMany(
      {
        $or: [{ senderId: myId }, { receiverId: myId }],
        deletedFor: { $ne: myId },
      },
      { $addToSet: { deletedFor: myId } }
    );

    ok(res, {
      hiddenCount: result.modifiedCount,
      message: 'All chats cleared for you',
    });
  } catch (error) {
    logger.error('[clearAllChats]', error.message);
    fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   36. TOTAL UNREAD COUNT
   ═══════════════════════════════════════════════════════════════════ */
export const getTotalUnreadCount = async (req, res) => {
  try {
    const myId = req.user._id;

    const count = await Message.countDocuments({
      receiverId: myId,
      readBy: { $ne: myId },
      deleted: false,
      deletedFor: { $ne: myId },
    });

    ok(res, { total: count });
  } catch (error) {
    logger.error('[getTotalUnreadCount]', error.message);
    fail(res, error.message);
  }
};