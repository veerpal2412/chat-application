import mongoose from 'mongoose';
import crypto from 'crypto';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const MESSAGE_TYPES = [
  'text', 'image', 'file', 'audio', 'video',
  'sticker', 'location', 'contact', 'system',
];

const PRIORITIES = ['normal', 'high', 'urgent'];

const SYSTEM_ACTIONS = [
  'user_joined', 'user_left', 'user_added', 'user_removed',
  'group_created', 'group_renamed', 'group_icon_changed',
  'message_pinned', 'message_deleted', 'call_missed', 'call_ended',
];

const MAX_EDIT_HISTORY = 10;
const MAX_TEXT_LENGTH = 5000;
const MAX_TRANSCRIPTION_LENGTH = 5000;

/* ═══════════════════════════════════════════════════════════════════
   SUB-SCHEMAS
   ═══════════════════════════════════════════════════════════════════ */

const reactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    emoji: { type: String, required: true, maxlength: 8 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const attachmentMetaSchema = new mongoose.Schema(
  {
    fileName: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    mimeType: { type: String, default: '' },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
    duration: { type: Number, default: 0 },
    thumbnail: { type: String, default: '' },
    pages: { type: Number, default: 0 },
  },
  { _id: false }
);

const mentionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    offset: { type: Number, required: true },
    length: { type: Number, required: true },
  },
  { _id: false }
);

const linkPreviewSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    image: { type: String, default: '' },
    favicon: { type: String, default: '' },
    siteName: { type: String, default: '' },
    fetchedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const editHistorySchema = new mongoose.Schema(
  {
    text: { type: String, default: '' },
    editedAt: { type: Date, default: Date.now },
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { _id: false }
);

const locationSchema = new mongoose.Schema(
  {
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    address: { type: String, default: '' },
    name: { type: String, default: '' },
  },
  { _id: false }
);

const contactSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    avatar: { type: String, default: '' },
  },
  { _id: false }
);

/* ═══════════════════════════════════════════════════════════════════
   MAIN SCHEMA
   ═══════════════════════════════════════════════════════════════════ */
const messageSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender is required'],
      index: true,
    },
    receiverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      default: null,
      index: true,
    },
    type: {
      type: String,
      enum: MESSAGE_TYPES,
      default: 'text',
      index: true,
    },
    text: {
      type: String,
      default: '',
      maxlength: [MAX_TEXT_LENGTH, `Text must be under ${MAX_TEXT_LENGTH} chars`],
    },
    image: { type: String, default: '' },
    file: { type: String, default: '' },
    fileName: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    audio: { type: String, default: '' },
    duration: { type: Number, default: 0 },
    video: { type: String, default: '' },
    sticker: { type: String, default: '' },
    location: { type: locationSchema, default: null },
    contact: { type: contactSchema, default: null },
    metadata: { type: attachmentMetaSchema, default: () => ({}) },
    transcription: { type: String, default: '', maxlength: MAX_TRANSCRIPTION_LENGTH },
    transcriptionStatus: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'none'],
      default: 'none',
    },
    linkPreviews: { type: [linkPreviewSchema], default: [] },
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
      default: null,
    },
    threadRoot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
      default: null,
      index: true,
    },
    replyCount: { type: Number, default: 0 },
    lastReplyAt: { type: Date, default: null },
    reactions: { type: [reactionSchema], default: [] },
    reactionCounts: {
      type: Map,
      of: Number,
      default: {},
    },
    deliveredTo: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    deliveredAt: { type: Map, of: Date, default: {} },
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    readAt: { type: Map, of: Date, default: {} },
    status: {
      type: String,
      enum: ['sending', 'sent', 'delivered', 'read', 'failed'],
      default: 'sent',
      index: true,
    },
    edited: { type: Boolean, default: false },
    editedAt: { type: Date, default: null },
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    editHistory: { type: [editHistorySchema], default: [] },
    deleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedFor: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    forwarded: { type: Boolean, default: false },
    forwardedFrom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
      default: null,
    },
    forwardCount: { type: Number, default: 0 },
    forwardedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    mentions: { type: [mentionSchema], default: [] },
    tags: { type: [String], default: [], index: true },
    starredBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    pinnedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    pinnedAt: { type: Map, of: Date, default: {} },
    priority: {
      type: String,
      enum: PRIORITIES,
      default: 'normal',
    },
    isSystem: { type: Boolean, default: false },
    systemAction: {
      type: String,
      enum: [...SYSTEM_ACTIONS, ''],
      default: '',
    },
    systemMeta: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    expiresAt: { type: Date, default: null },
    encrypted: { type: Boolean, default: false },
    encryptionMetadata: { type: Map, of: String, default: {} },
    clientId: { type: String, default: '', index: true },
    contentHash: { type: String, default: '', index: true },
    createdAt: { type: Date, default: Date.now, index: true },
    updatedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

/* ═══════════════════════════════════════════════════════════════════
   INDEXES
   ═══════════════════════════════════════════════════════════════════ */
messageSchema.index({ senderId: 1, receiverId: 1, createdAt: -1 });
messageSchema.index({ receiverId: 1, senderId: 1, createdAt: -1 });
messageSchema.index({ groupId: 1, createdAt: -1 });
messageSchema.index({ receiverId: 1, readBy: 1 });
messageSchema.index({ groupId: 1, readBy: 1 });
messageSchema.index({ status: 1, createdAt: -1 });
messageSchema.index({ threadRoot: 1, createdAt: -1 });
messageSchema.index({ replyTo: 1 });
messageSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, partialFilterExpression: { expiresAt: { $type: 'date' } } }
);
messageSchema.index({ starredBy: 1 });
messageSchema.index({ pinnedBy: 1 });
messageSchema.index({ text: 'text' }, { weights: { text: 10 } });
messageSchema.index({ senderId: 1, clientId: 1 }, { sparse: true });
messageSchema.index({ deleted: 1, deletedAt: 1 });

/* ═══════════════════════════════════════════════════════════════════
   VIRTUALS
   ═══════════════════════════════════════════════════════════════════ */
messageSchema.virtual('isGroup').get(function () {
  return Boolean(this.groupId);
});

messageSchema.virtual('isExpired').get(function () {
  if (!this.expiresAt) return false;
  return new Date(this.expiresAt) < new Date();
});

messageSchema.virtual('totalReactions').get(function () {
  return (this.reactions || []).length;
});

messageSchema.virtual('hasMedia').get(function () {
  return Boolean(this.image || this.file || this.audio || this.video || this.sticker);
});

/* ═══════════════════════════════════════════════════════════════════
   PRE-SAVE MIDDLEWARE — async WITHOUT next (Mongoose 7+ safe)
   ═══════════════════════════════════════════════════════════════════ */

/* 1. Content hash for dedup */
messageSchema.pre('save', async function () {
  if (this.isNew || this.isModified('text') || this.isModified('image')) {
    const content = [
      this.senderId?.toString() || '',
      this.receiverId?.toString() || '',
      this.groupId?.toString() || '',
      this.text || '',
      this.image ? 'img' : '',
      this.file ? 'file' : '',
      this.audio ? 'audio' : '',
    ].join('|');

    this.contentHash = crypto
      .createHash('sha256')
      .update(content)
      .digest('hex')
      .slice(0, 32);
  }
});

/* 2. Auto-set type based on content */
messageSchema.pre('save', async function () {
  if (this.isNew) {
    if (this.isSystem) this.type = 'system';
    else if (this.audio) this.type = 'audio';
    else if (this.video) this.type = 'video';
    else if (this.image) this.type = 'image';
    else if (this.file) this.type = 'file';
    else if (this.sticker) this.type = 'sticker';
    else if (this.location) this.type = 'location';
    else if (this.contact) this.type = 'contact';
    else this.type = 'text';
  }
});

/* 3. Maintain reactionCounts from reactions array */
messageSchema.pre('save', async function () {
  if (this.isModified('reactions')) {
    const counts = new Map();
    for (const r of this.reactions || []) {
      counts.set(r.emoji, (counts.get(r.emoji) || 0) + 1);
    }
    this.reactionCounts = counts;
  }
});

/* 4. Cap edit history */
messageSchema.pre('save', async function () {
  if (this.isModified('editHistory') && this.editHistory.length > MAX_EDIT_HISTORY) {
    this.editHistory = this.editHistory.slice(-MAX_EDIT_HISTORY);
  }
});

/* 5. Auto-update status — FIXED: sender's readBy doesn't count */
messageSchema.pre('save', async function () {
  if (this.deleted) {
    this.status = 'sent';
    return;
  }

  const senderId = this.senderId?.toString?.();

  const receiverRead = (this.readBy || []).some(
    (id) => id.toString() !== senderId
  );
  const receiverDelivered = (this.deliveredTo || []).some(
    (id) => id.toString() !== senderId
  );

  if (receiverRead) {
    this.status = 'read';
  } else if (receiverDelivered) {
    this.status = 'delivered';
  } else {
    this.status = 'sent';
  }
});

/* 6. Validation: must have either receiverId or groupId */
messageSchema.pre('save', async function () {
  if (!this.receiverId && !this.groupId) {
    throw new Error('Message must have either receiverId or groupId');
  }
});

/* ═══════════════════════════════════════════════════════════════════
   INSTANCE METHODS
   ═══════════════════════════════════════════════════════════════════ */

messageSchema.methods.toggleReaction = function (userId, emoji) {
  const uid = userId.toString();
  const existingIndex = this.reactions.findIndex(
    (r) => r.userId.toString() === uid
  );

  if (existingIndex !== -1) {
    const existing = this.reactions[existingIndex];
    if (existing.emoji === emoji) {
      this.reactions.splice(existingIndex, 1);
      return 'removed';
    }
    this.reactions[existingIndex].emoji = emoji;
    this.reactions[existingIndex].createdAt = new Date();
    return 'replaced';
  }

  this.reactions.push({ userId, emoji, createdAt: new Date() });
  return 'added';
};

messageSchema.methods.markDelivered = function (userId) {
  const uid = userId.toString();
  if (!this.deliveredTo.some((id) => id.toString() === uid)) {
    this.deliveredTo.push(userId);
  }
  if (!this.deliveredAt.has(uid)) {
    this.deliveredAt.set(uid, new Date());
  }
};

messageSchema.methods.markRead = function (userId) {
  const uid = userId.toString();
  this.markDelivered(userId);
  if (!this.readBy.some((id) => id.toString() === uid)) {
    this.readBy.push(userId);
  }
  if (!this.readAt.has(uid)) {
    this.readAt.set(uid, new Date());
  }
};

messageSchema.methods.softDelete = function (userId) {
  this.deleted = true;
  this.deletedAt = new Date();
  this.deletedBy = userId;
  this.text = '';
  this.image = '';
  this.file = '';
  this.audio = '';
  this.video = '';
  this.sticker = '';
  this.reactions = [];
};

messageSchema.methods.deleteForUser = function (userId) {
  const uid = userId.toString();
  if (!this.deletedFor.some((id) => id.toString() === uid)) {
    this.deletedFor.push(userId);
  }
};

messageSchema.methods.edit = function (newText, editorId) {
  this.editHistory.push({
    text: this.text,
    editedAt: this.editedAt || this.createdAt,
    editedBy: this.editedBy || this.senderId,
  });
  this.text = newText;
  this.edited = true;
  this.editedAt = new Date();
  this.editedBy = editorId;
};

messageSchema.methods.toggleStar = function (userId) {
  const uid = userId.toString();
  const idx = this.starredBy.findIndex((id) => id.toString() === uid);
  if (idx !== -1) {
    this.starredBy.splice(idx, 1);
    return 'removed';
  }
  this.starredBy.push(userId);
  return 'added';
};

messageSchema.methods.togglePin = function (userId) {
  const uid = userId.toString();
  const idx = this.pinnedBy.findIndex((id) => id.toString() === uid);
  if (idx !== -1) {
    this.pinnedBy.splice(idx, 1);
    this.pinnedAt.delete(uid);
    return 'removed';
  }
  this.pinnedBy.push(userId);
  this.pinnedAt.set(uid, new Date());
  return 'added';
};

messageSchema.methods.toClientJSON = function (viewerId) {
  const uid = viewerId?.toString();
  const isDeletedForMe = uid && this.deletedFor.some((id) => id.toString() === uid);
  const isDeletedForAll = this.deleted;

  if (isDeletedForMe) return null;

  const base = {
    _id: this._id,
    senderId: this.senderId,
    receiverId: this.receiverId,
    groupId: this.groupId,
    type: this.type,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
    status: this.status,
    deliveredTo: this.deliveredTo,
    readBy: this.readBy,
    replyTo: this.replyTo,
    threadRoot: this.threadRoot,
    replyCount: this.replyCount,
    mentions: this.mentions,
    isSystem: this.isSystem,
    forwarded: this.forwarded,
    forwardedFrom: this.forwardedFrom,
    priority: this.priority,
    starred: uid ? this.starredBy.some((id) => id.toString() === uid) : false,
    pinned: uid ? this.pinnedBy.some((id) => id.toString() === uid) : false,
    reactions: this.reactions,
    reactionCounts: this.reactionCounts,
    editHistory: this.editHistory.length > 0 ? this.editHistory : undefined,
    expiresAt: this.expiresAt,
    clientId: this.clientId,
  };

  if (isDeletedForAll) {
    return { ...base, deleted: true, text: '', image: '' };
  }

  return {
    ...base,
    text: this.text,
    image: this.image,
    file: this.file,
    fileName: this.fileName,
    fileSize: this.fileSize,
    audio: this.audio,
    duration: this.duration,
    video: this.video,
    sticker: this.sticker,
    location: this.location,
    contact: this.contact,
    metadata: this.metadata,
    transcription: this.transcription,
    linkPreviews: this.linkPreviews,
    edited: this.edited,
    editedAt: this.editedAt,
  };
};

/* ═══════════════════════════════════════════════════════════════════
   STATIC METHODS
   ═══════════════════════════════════════════════════════════════════ */

messageSchema.statics.getConversation = function (userIdA, userIdB, opts = {}) {
  const { before, limit = 50 } = opts;
  const query = {
    $or: [
      { senderId: userIdA, receiverId: userIdB },
      { senderId: userIdB, receiverId: userIdA },
    ],
    deleted: false,
    deletedFor: { $ne: userIdA },
  };
  if (before) query.createdAt = { $lt: new Date(before) };

  return this.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('replyTo', 'text senderId image type');
};

messageSchema.statics.getGroupMessages = function (groupId, opts = {}) {
  const { before, limit = 50, userId } = opts;
  const query = { groupId, deleted: false };
  if (userId) query.deletedFor = { $ne: userId };
  if (before) query.createdAt = { $lt: new Date(before) };

  return this.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('replyTo', 'text senderId image type');
};

messageSchema.statics.getUnreadCount = function (userId) {
  return this.countDocuments({
    receiverId: userId,
    readBy: { $ne: userId },
    deleted: false,
    deletedFor: { $ne: userId },
  });
};

messageSchema.statics.getUnreadBySender = function (userId) {
  return this.aggregate([
    {
      $match: {
        receiverId: new mongoose.Types.ObjectId(userId),
        readBy: { $ne: new mongoose.Types.ObjectId(userId) },
        deleted: false,
      },
    },
    { $group: { _id: '$senderId', count: { $sum: 1 } } },
  ]);
};

messageSchema.statics.searchMessages = function (userId, query, limit = 30) {
  return this.find({
    $text: { $search: query },
    $or: [{ senderId: userId }, { receiverId: userId }],
    deleted: false,
  })
    .limit(limit)
    .sort({ createdAt: -1 });
};

messageSchema.statics.bulkMarkRead = function (messageIds, userId) {
  return this.updateMany(
    { _id: { $in: messageIds }, readBy: { $ne: userId } },
    {
      $addToSet: { readBy: userId },
      $set: { [`readAt.${userId}`]: new Date(), status: 'read' },
    }
  );
};

messageSchema.statics.bulkMarkDelivered = function (messageIds, userId) {
  return this.updateMany(
    { _id: { $in: messageIds }, deliveredTo: { $ne: userId } },
    {
      $addToSet: { deliveredTo: userId },
      $set: { [`deliveredAt.${userId}`]: new Date() },
    }
  );
};

messageSchema.statics.deleteChat = function (userIdA, userIdB) {
  return this.updateMany(
    {
      $or: [
        { senderId: userIdA, receiverId: userIdB },
        { senderId: userIdB, receiverId: userIdA },
      ],
    },
    { $set: { deleted: true, deletedAt: new Date(), text: '', image: '' } }
  );
};

messageSchema.statics.getStarred = function (userId, limit = 50) {
  return this.find({ starredBy: userId, deleted: false })
    .sort({ createdAt: -1 })
    .limit(limit);
};

messageSchema.statics.getPinned = function (userId, otherId) {
  return this.find({
    pinnedBy: userId,
    deleted: false,
    $or: [
      { senderId: userId, receiverId: otherId },
      { senderId: otherId, receiverId: userId },
    ],
  }).sort({ createdAt: -1 });
};

/* ═══════════════════════════════════════════════════════════════════
   MODEL
   ═══════════════════════════════════════════════════════════════════ */
const Message = mongoose.model('Message', messageSchema);

export default Message;