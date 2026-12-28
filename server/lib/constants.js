export const USER_ROLES = ['user', 'moderator', 'admin'];

export const PRESENCE_STATUS = ['available', 'busy', 'away', 'invisible'];

export const MESSAGE_TYPES = [
  'text', 'image', 'file', 'audio', 'video',
  'sticker', 'location', 'contact', 'system',
];

export const MESSAGE_STATUS = ['sending', 'sent', 'delivered', 'read', 'failed'];

export const MESSAGE_PRIORITIES = ['normal', 'high', 'urgent'];

export const REPORT_REASONS = [
  'spam', 'harassment', 'hate_speech', 'violence',
  'inappropriate', 'impersonation', 'other',
];

export const REPORT_STATUS = ['pending', 'reviewed', 'resolved', 'dismissed'];

export const OAUTH_PROVIDERS = ['google', 'github', 'apple'];

export const NOTIFICATION_TYPES = [
  'message', 'group_invite', 'mention', 'reaction',
  'friend_request', 'system', 'call',
];

export const CALL_TYPES = ['voice', 'video'];

export const CALL_STATUS = [
  'ringing', 'ongoing', 'ended', 'missed', 'rejected', 'failed',
];

export const SYSTEM_ACTIONS = [
  'user_joined', 'user_left', 'user_added', 'user_removed',
  'group_created', 'group_renamed', 'group_icon_changed',
  'message_pinned', 'message_deleted', 'call_missed', 'call_ended',
];

export const SOCKET_EVENTS = {
  // Incoming
  NEW_MESSAGE: 'newMessage',
  MESSAGE_DELETED: 'messageDeleted',
  MESSAGE_EDITED: 'messageEdited',
  MESSAGE_REACTION: 'messageReaction',
  MESSAGE_DELIVERED: 'messageDelivered',
  MESSAGE_READ: 'messageRead',
  MESSAGES_READ: 'messagesRead',
  MESSAGES_CLEARED: 'messagesCleared',
  TYPING: 'typing',
  GET_ONLINE_USERS: 'getOnlineUsers',
  FORCE_LOGOUT: 'forceLogout',
  FEATURE_FLAGS: 'featureFlags',
  MAINTENANCE: 'maintenance',
  ANNOUNCEMENT: 'announcement',
  SUSPICIOUS_ACTIVITY: 'suspiciousActivity',

  // Calls
  CALL_INITIATE: 'call:initiate',
  CALL_INCOMING: 'call:incoming',
  CALL_ANSWER: 'call:answer',
  CALL_ANSWERED: 'call:answered',
  CALL_REJECT: 'call:reject',
  CALL_REJECTED: 'call:rejected',
  CALL_ICE: 'call:ice',
  CALL_END: 'call:end',
  CALL_ENDED: 'call:ended',
  CALL_UNAVAILABLE: 'call:unavailable',
};

export const CACHE_KEYS = {
  USER: (id) => `user:${id}`,
  USER_BY_EMAIL: (email) => `user:email:${email}`,
  ONLINE_USERS: 'online:users',
  UNREAD_COUNT: (userId) => `unread:${userId}`,
  RATE_LIMIT: (key) => `ratelimit:${key}`,
  SESSION: (id) => `session:${id}`,
  OTP: (email) => `otp:${email}`,
  MAGIC_LINK: (token) => `magic:${token}`,
  CHALLENGE: (userId, type) => `challenge:${type}:${userId}`,
};

export const DEFAULT_AVATAR = 'https://res.cloudinary.com/demo/image/upload/v1/default-avatar.png';

export const PAGINATION = {
  DEFAULT_PAGE_SIZE: 50,
  MAX_PAGE_SIZE: 200,
  MIN_PAGE_SIZE: 10,
};