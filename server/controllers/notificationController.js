import Notification from '../models/Notification.js';
import { emitToUser } from '../lib/socketHelpers.js';
import { ok, fail, notFound } from '../lib/response.js';
import { getPaginationParams } from '../lib/pagination.js';
import logger from '../lib/logger.js';

/* ───────── GET USER NOTIFICATIONS ───────── */
export const getNotifications = async (req, res) => {
  try {
    const myId = req.user._id;
    const { limit = 50, unreadOnly = false } = req.query;

    const query = { userId: myId };
    if (unreadOnly === 'true') query.isRead = false;

    const notifications = await Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(Number(limit))
      .lean();

    const unreadCount = await Notification.countDocuments({
      userId: myId,
      isRead: false,
    });

    return ok(res, { notifications, unreadCount });
  } catch (error) {
    logger.error('[getNotifications]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── MARK AS READ ───────── */
export const markAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const notification = await Notification.findOneAndUpdate(
      { _id: id, userId: myId },
      { isRead: true, readAt: new Date() },
      { new: true }
    );

    if (!notification) return notFound(res, 'Notification not found');

    return ok(res, { notification });
  } catch (error) {
    logger.error('[markAsRead]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── MARK ALL AS READ ───────── */
export const markAllAsRead = async (req, res) => {
  try {
    const myId = req.user._id;

    const result = await Notification.updateMany(
      { userId: myId, isRead: false },
      { isRead: true, readAt: new Date() }
    );

    return ok(res, { modifiedCount: result.modifiedCount });
  } catch (error) {
    logger.error('[markAllAsRead]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── DELETE NOTIFICATION ───────── */
export const deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const result = await Notification.deleteOne({ _id: id, userId: myId });
    if (result.deletedCount === 0) return notFound(res, 'Notification not found');

    return ok(res, { message: 'Deleted' });
  } catch (error) {
    logger.error('[deleteNotification]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── CLEAR ALL ───────── */
export const clearAll = async (req, res) => {
  try {
    const myId = req.user._id;
    const result = await Notification.deleteMany({ userId: myId });
    return ok(res, { deletedCount: result.deletedCount });
  } catch (error) {
    logger.error('[clearAll]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── HELPER: createNotification ───────── */
export const createNotification = async ({
  userId,
  type,
  title,
  body = '',
  data = {},
}) => {
  try {
    const notification = await Notification.create({
      userId,
      type,
      title,
      body,
      data,
    });

    // Emit to user via socket
    emitToUser(userId, 'newNotification', notification.toObject());

    return notification;
  } catch (error) {
    logger.error('[createNotification]', error.message);
    return null;
  }
};