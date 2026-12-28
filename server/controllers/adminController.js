import User from '../models/User.js';
import Message from '../models/Message.js';
import Group from '../models/Group.js';
import Report from '../models/Report.js';
import { ok, fail, notFound, forbidden } from '../lib/response.js';
import { getPageParams } from '../lib/pagination.js';
import { setFlags, getFlags } from '../lib/featureFlags.js';
import { getMetrics } from '../lib/metrics.js';
import logger from '../lib/logger.js';

/* ───────── GET ALL USERS (paginated) ───────── */
export const getAllUsers = async (req, res) => {
  try {
    const { page, limit, skip } = getPageParams(req.query);
    const { search = '' } = req.query;

    const query = {};
    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const [users, total] = await Promise.all([
      User.find(query)
        .select('-password -twoFASecret -backupCodes')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(query),
    ]);

    return ok(res, {
      users,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    logger.error('[getAllUsers]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── GET STATS ───────── */
export const getStats = async (req, res) => {
  try {
    const [
      totalUsers,
      activeUsers,
      totalMessages,
      totalGroups,
      pendingReports,
      todayMessages,
      onlineUsers,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ isDeactivated: false, deletedAt: null }),
      Message.countDocuments(),
      Group.countDocuments({ isActive: true }),
      Report.countDocuments({ status: 'pending' }),
      Message.countDocuments({
        createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      }),
      User.countDocuments({
        lastSeenAt: { $gte: new Date(Date.now() - 2 * 60 * 1000) },
        presence: { $ne: 'invisible' },
      }),
    ]);

    return ok(res, {
      stats: {
        totalUsers,
        activeUsers,
        totalMessages,
        totalGroups,
        pendingReports,
        todayMessages,
        onlineUsers,
        uptime: process.uptime(),
      },
    });
  } catch (error) {
    logger.error('[getStats]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── BAN USER ───────── */
export const banUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason = '' } = req.body;

    const user = await User.findById(id);
    if (!user) return notFound(res, 'User not found');
    if (user.role === 'admin') return forbidden(res, 'Cannot ban admin');

    user.isDeactivated = true;
    user.deactivatedAt = new Date();
    user.activeSessions = [];
    user.presence = 'invisible';
    await user.save();

    logger.info(`[admin] user banned: ${id} by ${req.user._id} — ${reason}`);
    return ok(res, { message: 'User banned' });
  } catch (error) {
    logger.error('[banUser]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── UNBAN USER ───────── */
export const unbanUser = async (req, res) => {
  try {
    const { id } = req.params;

    await User.findByIdAndUpdate(id, {
      isDeactivated: false,
      deactivatedAt: null,
    });

    return ok(res, { message: 'User unbanned' });
  } catch (error) {
    logger.error('[unbanUser]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── PROMOTE TO ADMIN ───────── */
export const promoteUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { role = 'moderator' } = req.body;

    if (!['user', 'moderator', 'admin'].includes(role)) {
      return fail(res, 'Invalid role');
    }

    const user = await User.findByIdAndUpdate(id, { role }, { new: true }).select('-password');
    if (!user) return notFound(res, 'User not found');

    return ok(res, { user });
  } catch (error) {
    logger.error('[promoteUser]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── GET REPORTS ───────── */
export const getReports = async (req, res) => {
  try {
    const { page, limit, skip } = getPageParams(req.query);
    const { status = 'pending' } = req.query;

    const query = status === 'all' ? {} : { status };

    const [reports, total] = await Promise.all([
      Report.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('reporterId', 'fullName email')
        .populate('reportedUserId', 'fullName email')
        .populate('messageId', 'text image')
        .lean(),
      Report.countDocuments(query),
    ]);

    return ok(res, {
      reports,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    logger.error('[getReports]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── UPDATE REPORT ───────── */
export const updateReport = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, actionTaken = '' } = req.body;

    if (!['pending', 'reviewed', 'resolved', 'dismissed'].includes(status)) {
      return fail(res, 'Invalid status');
    }

    const report = await Report.findByIdAndUpdate(
      id,
      {
        status,
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
        actionTaken,
      },
      { new: true }
    );

    if (!report) return notFound(res, 'Report not found');
    return ok(res, { report });
  } catch (error) {
    logger.error('[updateReport]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── FEATURE FLAGS ───────── */
export const getFeatureFlags = async (req, res) => {
  return ok(res, { flags: getFlags() });
};

export const updateFeatureFlags = async (req, res) => {
  try {
    const flags = req.body;
    if (typeof flags !== 'object') return fail(res, 'Invalid flags payload');
    const updated = setFlags(flags);
    return ok(res, { flags: updated });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ───────── METRICS ───────── */
export const getAdminMetrics = async (req, res) => {
  return ok(res, { metrics: getMetrics() });
};

/* ───────── BROADCAST ANNOUNCEMENT ───────── */
export const broadcastAnnouncement = async (req, res) => {
  try {
    const { title, message, priority = 'normal' } = req.body;
    if (!title || !message) return fail(res, 'title and message required');

    // Emit via socket to all users
    const { emitToAll } = await import('../lib/socketHelpers.js');
    emitToAll('announcement', {
      id: Date.now().toString(),
      title,
      message,
      priority,
      createdAt: new Date().toISOString(),
    });

    logger.info(`[admin] announcement broadcast by ${req.user._id}: ${title}`);
    return ok(res, { message: 'Announcement sent' });
  } catch (error) {
    logger.error('[broadcastAnnouncement]', error.message);
    return fail(res, error.message);
  }
};