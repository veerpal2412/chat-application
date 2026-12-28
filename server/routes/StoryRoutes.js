import express from 'express';
import authUser from '../middleware/auth.js';
import {
  createStory, getStoriesFeed, getUserStories,
  viewStory, deleteStory,
} from '../controllers/storyController.js';

const router = express.Router();

/* ═════════ STATIC ROUTES FIRST ═════════ */
router.get('/feed', authUser, getStoriesFeed);
router.post('/', authUser, createStory);

/* ═════════ DYNAMIC ROUTES ═════════ */
router.get('/user/:userId', authUser, getUserStories);
router.post('/:id/view', authUser, viewStory);
router.delete('/:id', authUser, deleteStory);

export default router;