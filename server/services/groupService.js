import Group from '../models/Group.js';
import Message from '../models/Message.js';
import User from '../models/User.js';
import { emitToUsers } from '../lib/socketHelpers.js';
import { generateInviteCode } from '../lib/crypto.js';
import notificationService from './notificationService.js';
import logger from '../lib/logger.js';

class GroupService {
  async create({ name, description = '', memberIds = [], isPublic = false, creatorId }) {
    if (!name?.trim()) throw new Error('Group name is required');

    const uniqueIds = [...new Set(memberIds.map(String))].filter(
      (id) => id !== creatorId.toString()
    );

    /* Validate users exist */
    if (uniqueIds.length > 0) {
      const users = await User.find({ _id: { $in: uniqueIds } }).select('_id');
      if (users.length !== uniqueIds.length) {
        throw new Error('Some users not found');
      }
    }

    const group = await Group.create({
      name: name.trim(),
      description: description.trim(),
      createdBy: creatorId,
      admins: [creatorId],
      isPublic,
      inviteCode: generateInviteCode(),
      members: [
        { userId: creatorId, role: 'admin' },
        ...uniqueIds.map((id) => ({ userId: id, role: 'member' })),
      ],
    });

    const populated = await Group.findById(group._id)
      .populate('members.userId', 'fullName profilePic email')
      .populate('createdBy', 'fullName profilePic')
      .lean();

    /* Notify members */
    emitToUsers(uniqueIds, 'groupCreated', populated);
    notificationService
      .createMany(uniqueIds, {
        type: 'group_invite',
        title: `You were added to ${name}`,
        data: { groupId: group._id.toString() },
      })
      .catch(() => {});

    return populated;
  }

  async getUserGroups(userId) {
    return Group.find({
      'members.userId': userId,
      isActive: true,
    })
      .populate('members.userId', 'fullName profilePic')
      .populate('lastMessage.senderId', 'fullName')
      .sort({ updatedAt: -1 })
      .lean();
  }

  async getById(groupId, userId) {
    const group = await Group.findById(groupId)
      .populate('members.userId', 'fullName profilePic email presence lastSeenAt')
      .populate('admins', 'fullName profilePic')
      .populate('createdBy', 'fullName profilePic')
      .lean();

    if (!group) throw new Error('Group not found');
    if (!group.members.some((m) => m.userId._id.toString() === userId.toString())) {
      throw new Error('Not a member of this group');
    }

    return group;
  }

  async update(groupId, userId, updates) {
    const group = await Group.findById(groupId);
    if (!group) throw new Error('Group not found');
    if (!group.isAdmin(userId)) throw new Error('Only admins can update');

    if (updates.name !== undefined) group.name = updates.name.trim();
    if (updates.description !== undefined) group.description = updates.description.trim();
    if (updates.icon !== undefined) group.icon = updates.icon;

    await group.save();

    const populated = await Group.findById(groupId)
      .populate('members.userId', 'fullName profilePic')
      .lean();

    emitToUsers(group.members.map((m) => m.userId), 'groupUpdated', populated);
    return populated;
  }

  async addMembers(groupId, userId, userIds) {
    const group = await Group.findById(groupId);
    if (!group) throw new Error('Group not found');
    if (!group.isAdmin(userId)) throw new Error('Only admins can add members');

    const existingIds = group.members.map((m) => m.userId.toString());
    const newIds = userIds.filter((id) => !existingIds.includes(id.toString()));

    if (newIds.length === 0) throw new Error('All users already in group');

    const users = await User.find({ _id: { $in: newIds } }).select('_id');
    if (users.length !== newIds.length) throw new Error('Some users not found');

    for (const id of newIds) {
      group.members.push({ userId: id, role: 'member' });
    }
    await group.save();

    const populated = await Group.findById(groupId)
      .populate('members.userId', 'fullName profilePic')
      .lean();

    emitToUsers([...existingIds, ...newIds], 'groupUpdated', populated);
    return populated;
  }

  async removeMember(groupId, userId, targetId) {
    const group = await Group.findById(groupId);
    if (!group) throw new Error('Group not found');

    const isSelf = targetId === userId.toString();
    if (!isSelf && !group.isAdmin(userId)) {
      throw new Error('Only admins can remove members');
    }
    if (!group.isMember(targetId)) throw new Error('User not in group');

    group.members = group.members.filter((m) => m.userId.toString() !== targetId.toString());
    group.admins = group.admins.filter((a) => a.toString() !== targetId.toString());

    if (group.admins.length === 0 && group.members.length > 0) {
      group.admins = [group.members[0].userId];
      group.members[0].role = 'admin';
    }

    await group.save();

    emitToUsers(group.members.map((m) => m.userId), 'groupUpdated', await this.getById(groupId, userId));
    return true;
  }

  async leaveGroup(groupId, userId) {
    const group = await Group.findById(groupId);
    if (!group) throw new Error('Group not found');
    if (!group.isMember(userId)) throw new Error('Not in group');

    group.members = group.members.filter((m) => m.userId.toString() !== userId.toString());
    group.admins = group.admins.filter((a) => a.toString() !== userId.toString());

    if (group.admins.length === 0) {
      if (group.members.length > 0) {
        group.admins = [group.members[0].userId];
        group.members[0].role = 'admin';
      } else {
        group.isActive = false;
      }
    }

    await group.save();
    emitToUsers(group.members.map((m) => m.userId), 'memberLeft', { groupId, userId });
    return true;
  }

  async deleteGroup(groupId, userId) {
    const group = await Group.findById(groupId);
    if (!group) throw new Error('Group not found');
    if (!group.isAdmin(userId)) throw new Error('Only admins can delete');

    const memberIds = group.members.map((m) => m.userId);
    await Message.deleteMany({ groupId });
    await Group.findByIdAndDelete(groupId);
    emitToUsers(memberIds, 'groupDeleted', { groupId });
    return true;
  }

  async joinByInvite(code, userId) {
    const group = await Group.findOne({ inviteCode: code, isActive: true });
    if (!group) throw new Error('Invalid invite code');

    if (group.isMember(userId)) {
      return await this.getById(group._id, userId);
    }

    group.members.push({ userId, role: 'member' });
    await group.save();

    emitToUsers(group.members.map((m) => m.userId), 'memberJoined', {
      groupId: group._id,
      userId,
    });

    return await this.getById(group._id, userId);
  }
}

export default new GroupService();