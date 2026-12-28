import { io, userSocketMap } from '../server.js';
import logger from './logger.js';

export const emitToUser = (userId, event, payload) => {
  if (!userId || !io) return false;
  const socketId = userSocketMap[userId.toString()];
  if (!socketId) return false;
  io.to(socketId).emit(event, payload);
  return true;
};

export const emitToUsers = (userIds, event, payload) => {
  if (!Array.isArray(userIds) || !io) return 0;
  let count = 0;
  for (const uid of userIds) {
    if (emitToUser(uid, event, payload)) count++;
  }
  return count;
};

export const emitToAll = (event, payload) => {
  if (!io) return;
  io.emit(event, payload);
};

export const emitToRoom = (room, event, payload) => {
  if (!io) return;
  io.to(room).emit(event, payload);
};

export const getOnlineUsers = () => Object.keys(userSocketMap || {});

export const isUserOnline = (userId) => {
  return Boolean(userSocketMap?.[userId?.toString?.()]);
};

export const emitNewMessage = (receiverId, message) => {
  return emitToUser(receiverId, 'newMessage', message);
};

export const emitMessageDeleted = (userId, messageId) => {
  return emitToUser(userId, 'messageDeleted', { messageId });
};

export const emitMessageEdited = (userId, message) => {
  return emitToUser(userId, 'messageEdited', message);
};

export const emitMessageReaction = (userId, payload) => {
  return emitToUser(userId, 'messageReaction', payload);
};

export const emitTyping = (receiverId, userId, isTyping) => {
  return emitToUser(receiverId, 'typing', { userId, isTyping });
};