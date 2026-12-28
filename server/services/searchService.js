import User from '../models/User.js';
import Message from '../models/Message.js';
import Group from '../models/Group.js';
import { escapeRegex, rankResults } from '../lib/searchHelpers.js';

class SearchService {
  /* ─────── Search users ─────── */
  async searchUsers(query, { excludeUserId, limit = 20 } = {}) {
    if (!query?.trim()) return [];
    const safe = escapeRegex(query.trim());

    const filter = {
      isDeactivated: false,
      deletedAt: null,
      $or: [
        { fullName: { $regex: safe, $options: 'i' } },
        { username: { $regex: safe, $options: 'i' } },
        { email: { $regex: safe, $options: 'i' } },
      ],
    };
    if (excludeUserId) filter._id = { $ne: excludeUserId };

    const users = await User.find(filter)
      .select('fullName username email profilePic bio presence lastSeenAt')
      .limit(limit)
      .lean();

    return rankResults(users, query);
  }

  /* ─────── Search messages ─────── */
  async searchMessages(query, { userId, limit = 30 } = {}) {
    if (!query?.trim()) return [];
    const safe = escapeRegex(query.trim());

    return Message.find({
      $or: [{ senderId: userId }, { receiverId: userId }],
      text: { $regex: safe, $options: 'i' },
      deleted: false,
      deletedFor: { $ne: userId },
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('senderId', 'fullName profilePic')
      .populate('receiverId', 'fullName profilePic')
      .lean();
  }

  /* ─────── Search in a specific conversation ─────── */
  async searchInConversation(query, { userId, otherId, limit = 50 } = {}) {
    if (!query?.trim()) return [];
    const safe = escapeRegex(query.trim());

    return Message.find({
      $or: [
        { senderId: userId, receiverId: otherId },
        { senderId: otherId, receiverId: userId },
      ],
      text: { $regex: safe, $options: 'i' },
      deleted: false,
      deletedFor: { $ne: userId },
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  /* ─────── Search groups ─────── */
  async searchGroups(query, { userId, limit = 20 } = {}) {
    if (!query?.trim()) return [];
    const safe = escapeRegex(query.trim());

    const groups = await Group.find({
      'members.userId': userId,
      isActive: true,
      $or: [
        { name: { $regex: safe, $options: 'i' } },
        { description: { $regex: safe, $options: 'i' } },
      ],
    })
      .limit(limit)
      .populate('members.userId', 'fullName profilePic')
      .lean();

    return rankResults(groups, query);
  }

  /* ─────── Global search ─────── */
  async globalSearch(query, { userId, limit = 10 } = {}) {
    if (!query?.trim()) return { users: [], groups: [], messages: [] };

    const [users, groups, messages] = await Promise.all([
      this.searchUsers(query, { excludeUserId: userId, limit }),
      this.searchGroups(query, { userId, limit }),
      this.searchMessages(query, { userId, limit }),
    ]);

    return { users, groups, messages };
  }
}

export default new SearchService();