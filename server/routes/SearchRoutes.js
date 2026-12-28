import express from 'express';
import authUser from '../middleware/auth.js';
import {
  searchUsers, searchMessages, searchGroups, globalSearch,
} from '../controllers/searchController.js';

const router = express.Router();

router.get('/users', authUser, searchUsers);
router.get('/messages', authUser, searchMessages);
router.get('/groups', authUser, searchGroups);
router.get('/global', authUser, globalSearch);

export default router;