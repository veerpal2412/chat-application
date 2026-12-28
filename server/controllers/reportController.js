import mongoose from 'mongoose';
import Report from '../models/Report.js';
import User from '../models/User.js';
import Message from '../models/Message.js';
import { createNotification } from './notificationController.js';
import { ok, fail, notFound, forbidden } from '../lib/response.js';
import { getPaginationParams } from '../lib/pagination.js';
import logger from '../lib/logger.js';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const VALID_REASONS = [
  'spam',
  'harassment',
  'hate_speech',
  'violence',
  'inappropriate',
  'impersonation',
  'other',
];

const VALID_STATUSES = ['pending', 'reviewed', 'resolved', 'dismissed'];

const MAX_REPORTS_PER_DAY = 20;
const AUTO_FLAG_THRESHOLD = 5;

/* ═══════════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════════ */
const getStartOfDay = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const getReportsToday = async (userId) => {
  return Report.countDocuments({
    reporterId: userId,
    createdAt: { $gte: getStartOfDay() },
  });
};

/* Count how many pending reports a user has against them */
const countPendingReportsAgainstUser = async (userId) => {
  return Report.countDocuments({
    reportedUserId: userId,
    status: 'pending',
  });
};

/* Sanitize report for non-admin viewers */
const stripAdminFields = (report) => {
  const copy = { ...report };
  delete copy.actionTaken;
  delete copy.reviewedBy;
  delete copy.reviewedAt;
  return copy;
};

/* ═══════════════════════════════════════════════════════════════════
   1. SUBMIT REPORT
   ═══════════════════════════════════════════════════════════════════ */
export const submitReport = async (req, res) => {
  try {
    const { reportedUserId, messageId = null, reason, description = '' } = req.body;
    const myId = req.user._id;

    /* ─────── Validate inputs ─────── */
    if (!reportedUserId) return fail(res, 'reportedUserId is required');
    if (!reason) return fail(res, 'reason is required');

    if (!VALID_REASONS.includes(reason)) {
      return fail(res, `Invalid reason. Allowed: ${VALID_REASONS.join(', ')}`);
    }

    if (reportedUserId === myId.toString()) {
      return fail(res, 'Cannot report yourself');
    }

    if (!mongoose.isValidObjectId(reportedUserId)) {
      return fail(res, 'Invalid reportedUserId');
    }

    if (messageId && !mongoose.isValidObjectId(messageId)) {
      return fail(res, 'Invalid messageId');
    }

    if (description && description.length > 1000) {
      return fail(res, 'Description too long (max 1000 characters)');
    }

    /* ─────── Rate limit ─────── */
    const todayCount = await getReportsToday(myId);
    if (todayCount >= MAX_REPORTS_PER_DAY) {
      return fail(
        res,
        `Daily report limit reached (${MAX_REPORTS_PER_DAY}). Try again tomorrow.`
      );
    }

    /* ─────── Check reported user exists ─────── */
    const reportedUser = await User.findById(reportedUserId)
      .select('_id fullName email profilePic')
      .lean();

    if (!reportedUser) return notFound(res, 'Reported user not found');

    /* ─────── Check duplicate ─────── */
    const existingReport = await Report.findOne({
      reporterId: myId,
      reportedUserId,
      messageId,
      status: { $in: ['pending', 'reviewed'] },
    }).lean();

    if (existingReport) {
      return fail(res, 'You already reported this. It is under review.');
    }

    /* ─────── Validate message if provided ─────── */
    let validMessageId = null;
    if (messageId) {
      const message = await Message.findById(messageId)
        .select('_id senderId receiverId deleted')
        .lean();

      if (!message) return fail(res, 'Message not found');
      if (message.deleted) return fail(res, 'Cannot report a deleted message');

      const isSender = message.senderId?.toString() === myId.toString();
      const isReceiver = message.receiverId?.toString() === myId.toString();

      if (!isSender && !isReceiver) {
        return forbidden(res, 'You can only report messages you have access to');
      }

      validMessageId = message._id;
    }

    /* ─────── Create report ─────── */
    const report = await Report.create({
      reporterId: myId,
      reportedUserId,
      messageId: validMessageId,
      reason,
      description: description.trim(),
      status: 'pending',
    });

    logger.info(
      `[report] ${myId} reported ${reportedUserId}: ${reason}` +
      (validMessageId ? ` (msg: ${validMessageId})` : '')
    );

    /* ─────── Notify reporter (confirmation) ─────── */
    createNotification({
      userId: myId,
      type: 'system',
      title: 'Report submitted',
      body: 'Your report is under review. We will notify you once a decision is made.',
      data: { reportId: report._id.toString() },
    }).catch(() => {});

    /* ─────── Auto-flag user with many pending reports ─────── */
    const againstCount = await countPendingReportsAgainstUser(reportedUserId);
    if (againstCount >= AUTO_FLAG_THRESHOLD) {
      logger.warn(
        `[auto-flag] User ${reportedUserId} has ${againstCount} pending reports`
      );
    }

    return ok(res, {
      report: {
        _id: report._id,
        status: report.status,
        reason: report.reason,
        createdAt: report.createdAt,
      },
      message: 'Report submitted. We will review it.',
    });
  } catch (error) {
    logger.error('[submitReport]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   2. GET MY REPORTS
   ═══════════════════════════════════════════════════════════════════ */
export const getMyReports = async (req, res) => {
  try {
    const myId = req.user._id;
    const { status = 'all', limit = 50 } = req.query;

    const query = { reporterId: myId };
    if (status !== 'all' && VALID_STATUSES.includes(status)) {
      query.status = status;
    }

    const [reports, total] = await Promise.all([
      Report.find(query)
        .sort({ createdAt: -1 })
        .limit(Number(limit))
        .populate('reportedUserId', 'fullName profilePic')
        .populate('messageId', 'text image type')
        .lean(),
      Report.countDocuments({ reporterId: myId }),
    ]);

    return ok(res, { reports, total });
  } catch (error) {
    logger.error('[getMyReports]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   3. GET REPORT BY ID
   ═══════════════════════════════════════════════════════════════════ */
export const getReportById = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;
    const myRole = req.user.role;

    if (!mongoose.isValidObjectId(id)) return fail(res, 'Invalid report id');

    const report = await Report.findById(id)
      .populate('reporterId', 'fullName email profilePic')
      .populate('reportedUserId', 'fullName email profilePic')
      .populate('messageId', 'text image type createdAt senderId')
      .populate('reviewedBy', 'fullName')
      .lean();

    if (!report) return notFound(res, 'Report not found');

    const isReporter = report.reporterId._id.toString() === myId.toString();
    const isReported = report.reportedUserId._id.toString() === myId.toString();
    const isAdmin = ['admin', 'moderator'].includes(myRole);

    if (!isReporter && !isReported && !isAdmin) {
      return forbidden(res, 'You cannot view this report');
    }

    const response = isAdmin ? report : stripAdminFields(report);
    return ok(res, { report: response });
  } catch (error) {
    logger.error('[getReportById]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   4. GET REPORTS AGAINST ME
   ═══════════════════════════════════════════════════════════════════ */
export const getReportsAgainstMe = async (req, res) => {
  try {
    const myId = req.user._id;
    const { status = 'all', limit = 50 } = req.query;

    const query = { reportedUserId: myId };
    if (status !== 'all' && VALID_STATUSES.includes(status)) {
      query.status = status;
    }

    /* Run aggregate + list in parallel for accurate stats */
    const [reports, statusAgg] = await Promise.all([
      Report.find(query)
        .sort({ createdAt: -1 })
        .limit(Number(limit))
        .populate('reporterId', 'fullName profilePic')
        .select('-actionTaken -reviewedBy -reviewedAt')
        .lean(),
      Report.aggregate([
        { $match: { reportedUserId: new mongoose.Types.ObjectId(myId) } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const stats = { total: 0, pending: 0, reviewed: 0, resolved: 0, dismissed: 0 };
    statusAgg.forEach(({ _id, count }) => {
      stats[_id] = count;
      stats.total += count;
    });

    return ok(res, { reports, stats });
  } catch (error) {
    logger.error('[getReportsAgainstMe]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   5. GET REPORTS AGAINST USER (admin)
   ═══════════════════════════════════════════════════════════════════ */
export const getReportsAgainstUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const { status = 'all', limit = 100 } = req.query;

    if (!mongoose.isValidObjectId(userId)) return fail(res, 'Invalid userId');

    const query = { reportedUserId: userId };
    if (status !== 'all' && VALID_STATUSES.includes(status)) {
      query.status = status;
    }

    const [reports, total, reasonAgg] = await Promise.all([
      Report.find(query)
        .sort({ createdAt: -1 })
        .limit(Number(limit))
        .populate('reporterId', 'fullName email profilePic')
        .populate('messageId', 'text image type')
        .populate('reviewedBy', 'fullName')
        .lean(),
      Report.countDocuments(query),
      /* Accurate reason stats — from all matching reports, not just page */
      Report.aggregate([
        { $match: query },
        { $group: { _id: '$reason', count: { $sum: 1 } } },
      ]),
    ]);

    const reasonStats = {};
    reasonAgg.forEach(({ _id, count }) => { reasonStats[_id] = count; });

    return ok(res, { reports, total, reasonStats });
  } catch (error) {
    logger.error('[getReportsAgainstUser]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   6. WITHDRAW REPORT
   ═══════════════════════════════════════════════════════════════════ */
export const withdrawReport = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    if (!mongoose.isValidObjectId(id)) return fail(res, 'Invalid report id');

    const report = await Report.findById(id);
    if (!report) return notFound(res, 'Report not found');

    if (report.reporterId.toString() !== myId.toString()) {
      return forbidden(res, 'You can only withdraw your own reports');
    }

    if (report.status !== 'pending') {
      return fail(res, 'Only pending reports can be withdrawn');
    }

    await Report.findByIdAndDelete(id);

    logger.info(`[report] ${myId} withdrew report ${id}`);
    return ok(res, { message: 'Report withdrawn' });
  } catch (error) {
    logger.error('[withdrawReport]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   7. GET REPORT STATS (admin)
   ═══════════════════════════════════════════════════════════════════ */
export const getReportStats = async (req, res) => {
  try {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [byStatus, byReason, total, todayCount, weekCount, topReported] =
      await Promise.all([
        Report.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        Report.aggregate([{ $group: { _id: '$reason', count: { $sum: 1 } } }]),
        Report.countDocuments(),
        Report.countDocuments({ createdAt: { $gte: dayAgo } }),
        Report.countDocuments({ createdAt: { $gte: weekAgo } }),
        Report.aggregate([
          { $match: { status: 'pending' } },
          { $group: { _id: '$reportedUserId', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 10 },
          {
            $lookup: {
              from: 'users',
              localField: '_id',
              foreignField: '_id',
              as: 'user',
            },
          },
          { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              userId: '$_id',
              count: 1,
              fullName: '$user.fullName',
              email: '$user.email',
              profilePic: '$user.profilePic',
            },
          },
        ]),
      ]);

    const statusMap = {};
    byStatus.forEach(({ _id, count }) => { statusMap[_id] = count; });

    const reasonMap = {};
    byReason.forEach(({ _id, count }) => { reasonMap[_id] = count; });

    return ok(res, {
      stats: {
        total,
        todayCount,
        weekCount,
        byStatus: statusMap,
        byReason: reasonMap,
        topReported,
      },
    });
  } catch (error) {
    logger.error('[getReportStats]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   8. GET REPORTS BY REASON (admin)
   ═══════════════════════════════════════════════════════════════════ */
export const getReportsByReason = async (req, res) => {
  try {
    const { reason, status = 'pending' } = req.query;

    if (!reason || !VALID_REASONS.includes(reason)) {
      return fail(res, `Invalid reason. Allowed: ${VALID_REASONS.join(', ')}`);
    }

    const { page, limit, skip } = getPaginationParams(req.query);

    const query = { reason };
    if (status !== 'all' && VALID_STATUSES.includes(status)) {
      query.status = status;
    }

    const [reports, total] = await Promise.all([
      Report.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('reporterId', 'fullName email profilePic')
        .populate('reportedUserId', 'fullName email profilePic')
        .populate('messageId', 'text image')
        .lean(),
      Report.countDocuments(query),
    ]);

    return ok(res, {
      reports,
      total,
      pagination: { page, limit, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    logger.error('[getReportsByReason]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   9. ESCALATE REPORT (admin)
   ═══════════════════════════════════════════════════════════════════ */
export const escalateReport = async (req, res) => {
  try {
    const { id } = req.params;
    const { note = '' } = req.body;
    const adminId = req.user._id;

    if (!mongoose.isValidObjectId(id)) return fail(res, 'Invalid report id');

    const report = await Report.findById(id);
    if (!report) return notFound(res, 'Report not found');

    if (report.status === 'resolved' || report.status === 'dismissed') {
      return fail(res, 'Cannot escalate a closed report');
    }

    report.status = 'reviewed';
    report.reviewedBy = adminId;
    report.reviewedAt = new Date();
    report.actionTaken = `Escalated: ${note || 'Needs senior review'}`;
    await report.save();

    logger.info(`[report] ${id} escalated by ${adminId}`);

    return ok(res, {
      report,
      message: 'Report escalated to senior review',
    });
  } catch (error) {
    logger.error('[escalateReport]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   10. GET REPORT REASONS (public)
   ═══════════════════════════════════════════════════════════════════ */
export const getReportReasons = async (req, res) => {
  try {
    const reasons = [
      { id: 'spam', label: 'Spam or unwanted messages' },
      { id: 'harassment', label: 'Harassment or bullying' },
      { id: 'hate_speech', label: 'Hate speech' },
      { id: 'violence', label: 'Violence or threats' },
      { id: 'inappropriate', label: 'Inappropriate content' },
      { id: 'impersonation', label: 'Impersonation' },
      { id: 'other', label: 'Other' },
    ];

    return ok(res, { reasons });
  } catch (error) {
    logger.error('[getReportReasons]', error.message);
    return fail(res, error.message);
  }
};