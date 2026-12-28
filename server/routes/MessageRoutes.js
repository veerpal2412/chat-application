import express from 'express';
import mongoose from 'mongoose';

import authUser from '../middleware/auth.js';
import { messageLimiter, strictLimiter } from '../middleware/rateLimit.js';
import { validate, schemas } from '../middleware/validate.js';

import {
  getUsersForSidebar,
  getMessages,
  sendMessage,
  markMessageAsSeen,          // ✅ typo fixed
  markConversationAsRead,
  markAllAsRead,
  markAsDelivered,
  editMessage,
  deleteMessage,
  deleteForMe,
  reactToMessage,
  toggleStar,
  togglePin,
  getStarredMessages,
  getPinnedMessages,
  forwardMessage,
  clearChat,
  searchMessages,
  getUnreadCounts,
  sendGroupMessage,
  getGroupMessages,
  exportConversation,
  getMediaGallery,
  getReadReceipts,
  bulkMarkAsRead,
  bulkDeleteMessages,
  getConversationSummary,
  getRecentChats,
  getMessageContext,
  muteConversation,
  unmuteConversation,
  deleteChatForMe,
  // NEW FEATURES
  searchInConversation,
  getMessageEdits,
  bulkStarMessages,
  bulkUnstarMessages,
  clearAllChats,
  getTotalUnreadCount,
} from '../controllers/messageController.js';

const router = express.Router();

/* ═══════════════════════════════════════════════════════════════════
   VALIDATION HELPER
   ═══════════════════════════════════════════════════════════════════ */
const validateId = (paramName = 'id') => (req, res, next) => {
  const value = req.params[paramName];
  if (value && !mongoose.isValidObjectId(value)) {
    return res.status(400).json({
      success: false,
      message: `Invalid ${paramName} format`,
    });
  }
  next();
};

/* ═══════════════════════════════════════════════════════════════════
   1. STATIC ROUTES FIRST
   ═══════════════════════════════════════════════════════════════════ */

// Sidebar / Users
router.get('/users', authUser, getUsersForSidebar);
router.get('/unread-counts', authUser, getUnreadCounts);
router.get('/unread-total', authUser, getTotalUnreadCount);
router.get('/starred', authUser, getStarredMessages);
router.get('/search', authUser, searchMessages);
router.get('/recent', authUser, getRecentChats);

// Bulk Operations
router.put('/mark-all', authUser, markAllAsRead);
router.post('/bulk/mark-read', authUser, messageLimiter, bulkMarkAsRead);
router.post('/bulk/delete', authUser, messageLimiter, bulkDeleteMessages);
router.post('/bulk/star', authUser, messageLimiter, bulkStarMessages);
router.post('/bulk/unstar', authUser, messageLimiter, bulkUnstarMessages);

// Clear All Chats
router.delete('/clear-all', authUser, strictLimiter, clearAllChats);

/* ═══════════════════════════════════════════════════════════════════
   2. PINNED ROUTES
   ═══════════════════════════════════════════════════════════════════ */
router.get('/pinned/:userId', authUser, validateId('userId'), getPinnedMessages);

/* ═══════════════════════════════════════════════════════════════════
   3. CONVERSATION ROUTES
   ═══════════════════════════════════════════════════════════════════ */
router.get('/:id/export', authUser, validateId('id'), exportConversation);
router.get('/:id/media', authUser, validateId('id'), getMediaGallery);
router.get('/:id/summary', authUser, validateId('id'), getConversationSummary);
router.get('/:id/search', authUser, validateId('id'), searchInConversation);
router.get('/:id/edits', authUser, validateId('id'), getMessageEdits);

// Mark / Mute / Clear Conversation
router.put('/mark/:userId', authUser, validateId('userId'), markConversationAsRead);
router.post('/mute/:id', authUser, validateId('id'), muteConversation);
router.post('/unmute/:id', authUser, validateId('id'), unmuteConversation);
router.delete('/clear/:userId', authUser, validateId('userId'), strictLimiter, clearChat);
router.delete('/delete-for-me/:id', authUser, validateId('id'), strictLimiter, deleteChatForMe);

/* ═══════════════════════════════════════════════════════════════════
   4. GROUP ROUTES
   ═══════════════════════════════════════════════════════════════════ */
router.post('/send-group/:id', authUser, validateId('id'), messageLimiter, sendGroupMessage);
router.get('/group/:id/messages', authUser, validateId('id'), getGroupMessages);

/* ═══════════════════════════════════════════════════════════════════
   5. MESSAGE ACTION ROUTES
   ═══════════════════════════════════════════════════════════════════ */

// Send Message
router.post('/send/:id', authUser, validateId('id'), messageLimiter, validate(schemas.sendMessage), sendMessage);

// Context / Receipts
router.get('/context/:id', authUser, validateId('id'), getMessageContext);
router.get('/receipts/:id', authUser, validateId('id'), getReadReceipts);

// Edit Message
router.put('/:id', authUser, validateId('id'), messageLimiter, editMessage);

// Delete Message
router.delete('/:id/for-me', authUser, validateId('id'), deleteForMe);
router.delete('/:id', authUser, validateId('id'), deleteMessage);

// Reactions / Star / Pin
router.post('/:id/react', authUser, validateId('id'), messageLimiter, validate(schemas.react), reactToMessage);
router.post('/:id/star', authUser, validateId('id'), messageLimiter, toggleStar);
router.post('/:id/pin', authUser, validateId('id'), messageLimiter, togglePin);

// Forward Message
router.post('/:id/forward', authUser, validateId('id'), messageLimiter, forwardMessage);

// Delivery / Read
router.put('/:id/delivered', authUser, validateId('id'), markAsDelivered);
router.put('/mark-message/:id', authUser, validateId('id'), markMessageAsSeen);

/* ═══════════════════════════════════════════════════════════════════
   6. GET CONVERSATION MESSAGES (catch-all — MUST be last)
   ═══════════════════════════════════════════════════════════════════ */
router.get('/:id', authUser, validateId('id'), getMessages);

/* ═══════════════════════════════════════════════════════════════════
   EXPORT ROUTER
   ═══════════════════════════════════════════════════════════════════ */
export default router;