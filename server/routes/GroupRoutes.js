import express from 'express';
import authUser from '../middleware/auth.js';
import { validate, schemas } from '../middleware/validate.js';
import {
  createGroup, getUserGroups, getGroupById, updateGroup,
  updateGroupIcon, addMembers, removeMember, leaveGroup, toggleAdmin,
  transferOwnership, deleteGroup, joinByInvite, regenerateInviteCode,
  sendGroupMessage, getGroupMessages, getGroupMembers, searchGroups,
  getGroupMedia, muteGroup, unmuteGroup, pinGroup, unpinGroup,
  archiveGroup, unarchiveGroup, getGroupStats, getCommonGroups,
} from '../controllers/groupController.js';

const router = express.Router();

/* ═════════ STATIC ROUTES FIRST ═════════ */
router.post('/create', authUser, validate(schemas.createGroup), createGroup);
router.get('/list', authUser, getUserGroups);
router.get('/search', authUser, searchGroups);
router.post('/join/:code', authUser, joinByInvite);
router.get('/common/:userId', authUser, getCommonGroups);

/* ═════════ DYNAMIC ROUTES ═════════ */
router.get('/:id', authUser, getGroupById);
router.put('/:id', authUser, updateGroup);
router.put('/:id/icon', authUser, updateGroupIcon);
router.delete('/:id', authUser, deleteGroup);

/* Members */
router.get('/:id/members', authUser, getGroupMembers);
router.post('/:id/members', authUser, addMembers);
router.delete('/:id/members/:userId', authUser, removeMember);
router.delete('/:id/leave', authUser, leaveGroup);
router.post('/:id/toggle-admin/:userId', authUser, toggleAdmin);
router.post('/:id/transfer-ownership', authUser, transferOwnership);

/* Invite */
router.post('/:id/regenerate-invite', authUser, regenerateInviteCode);

/* Messages */
router.post('/:id/send', authUser, sendGroupMessage);
router.get('/:id/messages', authUser, getGroupMessages);

/* Media */
router.get('/:id/media', authUser, getGroupMedia);

/* Per-user flags */
router.post('/:id/mute', authUser, muteGroup);
router.post('/:id/unmute', authUser, unmuteGroup);
router.post('/:id/pin', authUser, pinGroup);
router.post('/:id/unpin', authUser, unpinGroup);
router.post('/:id/archive', authUser, archiveGroup);
router.post('/:id/unarchive', authUser, unarchiveGroup);

/* Stats */
router.get('/:id/stats', authUser, getGroupStats);

export default router;