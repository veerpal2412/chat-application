import express from 'express';
import authUser from '../middleware/auth.js';
import {
  getNotifications, markAsRead, markAllAsRead,
  deleteNotification, clearAll,
} from '../controllers/notificationController.js';

const router = express.Router();

router.get('/', authUser, getNotifications);
router.put('/mark-all', authUser, markAllAsRead);
router.put('/:id/read', authUser, markAsRead);
router.delete('/:id', authUser, deleteNotification);
router.delete('/', authUser, clearAll);

export default router;