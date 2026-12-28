import User from '../models/User.js';
import Message from '../models/Message.js';
import Group from '../models/Group.js';
import { ok, fail } from '../lib/response.js';
import { buildSearchQuery, rankResults } from '../lib/searchHelpers.js';
import logger from '../lib/logger.js';

/* ───────── SEARCH USERS ───────── */
export const searchUsers = async (req, res) => {
  try {
    const { q = '', limit = 20 } = req.query;
    const myId = req.user._id;

    if (!q.trim()) return ok(res, { users: [] });

    const query = {
      ...buildSearchQuery(q, ['fullName', 'username', 'email']),
      _id: { $ne: myId },
      isDeactivated: false,
      deletedAt: null,
    };

    const users = await User.find(query)
      .select('fullName username email profilePic bio presence lastSeenAt')
      .limit(Number(limit))
      .lean();

    return ok(res, { users: rankResults(users, q) });
  } catch (error) {
    logger.error('[searchUsers]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── SEARCH MESSAGES ───────── */
export const searchMessages = async (req, res) => {
  try {
    const { q = '', limit = 30 } = req.query;
    const myId = req.user._id;

    if (!q.trim()) return ok(res, { messages: [] });

    const messages = await Message.find({
      $or: [{ senderId: myId }, { receiverId: myId }],
      text: { $regex: q, $options: 'i' },
      deleted: false,
      deletedFor: { $ne: myId },
    })
      .sort({ createdAt: -1 })
      .limit(Number(limit))
      .populate('senderId', 'fullName profilePic')
      .populate('receiverId', 'fullName profilePic')
      .lean();

    return ok(res, { messages });
  } catch (error) {
    logger.error('[searchMessages]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── SEARCH GROUPS ───────── */
export const searchGroups = async (req, res) => {
  try {
    const { q = '', limit = 20 } = req.query;
    const myId = req.user._id;

    if (!q.trim()) return ok(res, { groups: [] });

    const groups = await Group.find({
      'members.userId': myId,
      isActive: true,
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
      ],
    })
      .limit(Number(limit))
      .populate('members.userId', 'fullName profilePic')
      .lean();

    return ok(res, { groups: rankResults(groups, q) });
  } catch (error) {
    logger.error('[searchGroups]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── GLOBAL SEARCH (users + groups + messages) ───────── */
export const globalSearch = async (req, res) => {
  try {
    const { q = '', limit = 10 } = req.query;
    const myId = req.user._id;

    if (!q.trim()) {
      return ok(res, { users: [], groups: [], messages: [] });
    }

    const [users, groups, messages] = await Promise.all([
      User.find({
        ...buildSearchQuery(q, ['fullName', 'username', 'email']),
        _id: { $ne: myId },
        isDeactivated: false,
      })
        .select('fullName username profilePic')
        .limit(Number(limit))
        .lean(),

      Group.find({
        'members.userId': myId,
        isActive: true,
        name: { $regex: q, $options: 'i' },
      })
        .limit(Number(limit))
        .lean(),

      Message.find({
        $or: [{ senderId: myId }, { receiverId: myId }],
        text: { $regex: q, $options: 'i' },
        deleted: false,
        deletedFor: { $ne: myId },
      })
        .sort({ createdAt: -1 })
        .limit(Number(limit))
        .lean(),
    ]);

    return ok(res, { users, groups, messages });
  } catch (error) {
    logger.error('[globalSearch]', error.message);
    return fail(res, error.message);
  }
};