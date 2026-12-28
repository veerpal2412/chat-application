import Group from '../models/Group.js';
import User from '../models/User.js';
import Message from '../models/Message.js';
import cloudinary from '../lib/cloudinary.js';
import { emitToUser, emitToUsers } from '../lib/socketHelpers.js';
import { ok, fail, notFound, forbidden } from '../lib/response.js';
import { generateInviteCode } from '../lib/crypto.js';
import { getPaginationParams, buildCursorQuery, paginateList } from '../lib/pagination.js';
import logger from '../lib/logger.js';
import mongoose from 'mongoose';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const MAX_GROUP_MEMBERS = 500;
const MAX_GROUP_NAME = 100;

/* ═══════════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════════ */
const uploadGroupIcon = async (base64) => {
  if (!base64) return null;
  try {
    const r = await cloudinary.uploader.upload(base64, {
      folder: 'chatapp/group-icons',
      resource_type: 'image',
      transformation: [
        { width: 512, height: 512, crop: 'fill', quality: 'auto' },
      ],
    });
    return r.secure_url;
  } catch (err) {
    logger.error('[uploadGroupIcon]', err.message);
    throw new Error('Group icon upload failed');
  }
};

/* ═══════════════════════════════════════════════════════════════════
   1. CREATE GROUP
   ═══════════════════════════════════════════════════════════════════ */
export const createGroup = async (req, res) => {
  try {
    const { name, description = '', memberIds = [], isPublic = false } = req.body;
    const myId = req.user._id;

    if (!name?.trim()) return fail(res, 'Group name is required');
    if (name.length > MAX_GROUP_NAME) return fail(res, 'Name too long');

    const uniqueMemberIds = [...new Set(memberIds.map(String))].filter(
      (id) => id !== myId.toString()
    );

    if (uniqueMemberIds.length + 1 > MAX_GROUP_MEMBERS) {
      return fail(res, `Group limit is ${MAX_GROUP_MEMBERS} members`);
    }

    const members = await User.find({ _id: { $in: uniqueMemberIds } }).select('_id');
    if (members.length !== uniqueMemberIds.length) {
      return fail(res, 'Some users not found');
    }

    const group = await Group.create({
      name: name.trim(),
      description: description.trim(),
      createdBy: myId,
      admins: [myId],
      isPublic,
      inviteCode: generateInviteCode(),
      members: [
        { userId: myId, role: 'admin' },
        ...uniqueMemberIds.map((id) => ({ userId: id, role: 'member' })),
      ],
    });

    const populated = await Group.findById(group._id)
      .populate('members.userId', 'fullName profilePic email')
      .populate('createdBy', 'fullName profilePic')
      .lean();

    emitToUsers(uniqueMemberIds, 'groupCreated', populated);
    logger.info(`[group] created: ${group._id} by ${myId}`);

    return ok(res, { group: populated });
  } catch (error) {
    logger.error('[createGroup]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   2. GET USER'S GROUPS
   ═══════════════════════════════════════════════════════════════════ */
export const getUserGroups = async (req, res) => {
  try {
    const myId = req.user._id;
    const { includeArchived = false } = req.query;

    const user = await User.findById(myId).select(
      'pinnedGroups mutedGroups archivedGroups'
    ).lean();

    const archivedIds = (user?.archivedGroups || []).map((id) => id.toString());
    const pinnedIds = (user?.pinnedGroups || []).map((id) => id.toString());
    const mutedIds = (user?.mutedGroups || []).map((id) => id.toString());

    const query = { 'members.userId': myId, isActive: true };
    if (includeArchived !== 'true') {
      query._id = { $nin: user?.archivedGroups || [] };
    }

    const groups = await Group.find(query)
      .populate('members.userId', 'fullName profilePic')
      .populate('lastMessage.senderId', 'fullName')
      .sort({ updatedAt: -1 })
      .lean();

    /* Enrich with user-specific flags + sort pinned first */
    const enriched = groups.map((g) => ({
      ...g,
      isPinned: pinnedIds.includes(g._id.toString()),
      isMuted: mutedIds.includes(g._id.toString()),
      isArchived: archivedIds.includes(g._id.toString()),
    }));

    enriched.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });

    return ok(res, { groups: enriched });
  } catch (error) {
    logger.error('[getUserGroups]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   3. GET GROUP BY ID
   ═══════════════════════════════════════════════════════════════════ */
export const getGroupById = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id)
      .populate('members.userId', 'fullName profilePic email presence lastSeenAt')
      .populate('admins', 'fullName profilePic')
      .populate('createdBy', 'fullName profilePic')
      .lean();

    if (!group) return notFound(res, 'Group not found');
    if (!group.members.some((m) => m.userId._id.toString() === myId.toString())) {
      return forbidden(res, 'You are not a member of this group');
    }

    /* Enrich with user-specific flags */
    const user = await User.findById(myId)
      .select('pinnedGroups mutedGroups archivedGroups')
      .lean();

    const gid = id.toString();
    const enriched = {
      ...group,
      isPinned: (user?.pinnedGroups || []).some((x) => x.toString() === gid),
      isMuted: (user?.mutedGroups || []).some((x) => x.toString() === gid),
      isArchived: (user?.archivedGroups || []).some((x) => x.toString() === gid),
    };

    return ok(res, { group: enriched });
  } catch (error) {
    logger.error('[getGroupById]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   4. UPDATE GROUP
   ═══════════════════════════════════════════════════════════════════ */
export const updateGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, isPublic } = req.body;
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (!group.isAdmin(myId)) return forbidden(res, 'Only admins can update group');

    if (name !== undefined) group.name = name.trim().slice(0, MAX_GROUP_NAME);
    if (description !== undefined) group.description = description.trim();
    if (isPublic !== undefined) group.isPublic = Boolean(isPublic);

    await group.save();

    const populated = await Group.findById(id)
      .populate('members.userId', 'fullName profilePic')
      .lean();

    const memberIds = group.members.map((m) => m.userId);
    emitToUsers(memberIds, 'groupUpdated', populated);

    return ok(res, { group: populated });
  } catch (error) {
    logger.error('[updateGroup]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   5. UPDATE GROUP ICON (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const updateGroupIcon = async (req, res) => {
  try {
    const { id } = req.params;
    const { icon } = req.body; // base64 or empty string to remove
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (!group.isAdmin(myId)) return forbidden(res, 'Only admins can change icon');

    if (icon === '') {
      group.icon = '';
    } else if (icon) {
      const url = await uploadGroupIcon(icon);
      group.icon = url;
    }

    await group.save();

    const populated = await Group.findById(id)
      .populate('members.userId', 'fullName profilePic')
      .lean();

    emitToUsers(group.members.map((m) => m.userId), 'groupUpdated', populated);

    return ok(res, { group: populated });
  } catch (error) {
    logger.error('[updateGroupIcon]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   6. ADD MEMBERS
   ═══════════════════════════════════════════════════════════════════ */
export const addMembers = async (req, res) => {
  try {
    const { id } = req.params;
    const { userIds = [] } = req.body;
    const myId = req.user._id;

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return fail(res, 'userIds array required');
    }

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (!group.isAdmin(myId)) return forbidden(res, 'Only admins can add members');

    const existingIds = group.members.map((m) => m.userId.toString());
    const newIds = userIds.filter((uid) => !existingIds.includes(uid.toString()));

    if (newIds.length === 0) return fail(res, 'All users already in group');

    if (group.members.length + newIds.length > MAX_GROUP_MEMBERS) {
      return fail(res, `Group limit is ${MAX_GROUP_MEMBERS} members`);
    }

    const users = await User.find({ _id: { $in: newIds } }).select('_id');
    if (users.length !== newIds.length) {
      return fail(res, 'Some users not found');
    }

    const newMembers = newIds.map((uid) => ({
      userId: uid,
      role: 'member',
      joinedAt: new Date(),
      muted: false,
    }));

    group.members.push(...newMembers);
    await group.save();

    const populated = await Group.findById(id)
      .populate('members.userId', 'fullName profilePic')
      .lean();

    emitToUsers([...existingIds, ...newIds], 'groupUpdated', populated);
    emitToUsers(newIds, 'addedToGroup', {
      groupId: id,
      groupName: group.name,
    });

    return ok(res, { group: populated, added: newIds.length });
  } catch (error) {
    logger.error('[addMembers]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   7. REMOVE MEMBER (FIXED)
   ═══════════════════════════════════════════════════════════════════ */
export const removeMember = async (req, res) => {
  try {
    const { id, userId: targetId } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');

    const isSelf = targetId === myId.toString();
    if (!isSelf && !group.isAdmin(myId)) {
      return forbidden(res, 'Only admins can remove members');
    }

    if (!group.isMember(targetId)) {
      return fail(res, 'User not in group');
    }

    /* Remove member — use array filter then reassign */
    const remainingMembers = group.members.filter(
      (m) => m.userId.toString() !== targetId.toString()
    );
    const remainingAdmins = group.admins.filter(
      (a) => a.toString() !== targetId.toString()
    );

    group.members = remainingMembers;
    group.admins = remainingAdmins;

    /* If no admins left, promote someone */
    if (group.admins.length === 0 && group.members.length > 0) {
      const newAdminId = group.members[0].userId;
      group.admins = [newAdminId];
      group.members[0].role = 'admin';
      group.markModified('members');
    }

    await group.save();

    emitToUser(targetId, 'removedFromGroup', { groupId: id });
    const memberIds = group.members.map((m) => m.userId);
    const populated = await Group.findById(id)
      .populate('members.userId', 'fullName profilePic')
      .lean();
    emitToUsers(memberIds, 'groupUpdated', populated);

    return ok(res, { message: 'Member removed' });
  } catch (error) {
    logger.error('[removeMember]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   8. LEAVE GROUP
   ═══════════════════════════════════════════════════════════════════ */
export const leaveGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (!group.isMember(myId)) return fail(res, 'You are not in this group');

    group.members = group.members.filter((m) => m.userId.toString() !== myId.toString());
    group.admins = group.admins.filter((a) => a.toString() !== myId.toString());

    if (group.admins.length === 0) {
      if (group.members.length > 0) {
        const newAdminId = group.members[0].userId;
        group.admins = [newAdminId];
        group.members[0].role = 'admin';
        group.markModified('members');
      } else {
        group.isActive = false;
      }
    }

    await group.save();

    const memberIds = group.members.map((m) => m.userId);
    emitToUsers(memberIds, 'memberLeft', { groupId: id, userId: myId });

    /* Cleanup user's flags */
    await User.findByIdAndUpdate(myId, {
      $pull: {
        pinnedGroups: id,
        mutedGroups: id,
        archivedGroups: id,
      },
    });

    return ok(res, { message: 'Left group' });
  } catch (error) {
    logger.error('[leaveGroup]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   9. PROMOTE / DEMOTE ADMIN (FIXED)
   ═══════════════════════════════════════════════════════════════════ */
export const toggleAdmin = async (req, res) => {
  try {
    const { id, userId: targetId } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (!group.isAdmin(myId)) return forbidden(res, 'Only admins can change roles');
    if (!group.isMember(targetId)) return fail(res, 'User not in group');

    const isCurrentlyAdmin = group.isAdmin(targetId);

    if (isCurrentlyAdmin) {
      group.admins = group.admins.filter((a) => a.toString() !== targetId.toString());
    } else {
      group.admins.push(targetId);
    }

    /* Update member role — avoid toObject() issue */
    const newRole = isCurrentlyAdmin ? 'member' : 'admin';
    group.members.forEach((m) => {
      if (m.userId.toString() === targetId.toString()) {
        m.role = newRole;
      }
    });
    group.markModified('members');

    await group.save();

    const populated = await Group.findById(id)
      .populate('members.userId', 'fullName profilePic')
      .lean();
    emitToUsers(group.members.map((m) => m.userId), 'groupUpdated', populated);

    return ok(res, {
      message: isCurrentlyAdmin ? 'Admin removed' : 'Promoted to admin',
      isAdmin: !isCurrentlyAdmin,
    });
  } catch (error) {
    logger.error('[toggleAdmin]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   10. TRANSFER OWNERSHIP (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const transferOwnership = async (req, res) => {
  try {
    const { id } = req.params;
    const { newOwnerId } = req.body;
    const myId = req.user._id;

    if (!newOwnerId) return fail(res, 'newOwnerId required');

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (group.createdBy.toString() !== myId.toString()) {
      return forbidden(res, 'Only group creator can transfer ownership');
    }
    if (!group.isMember(newOwnerId)) {
      return fail(res, 'New owner must be a member of the group');
    }

    group.createdBy = newOwnerId;

    /* Ensure new owner is admin */
    if (!group.isAdmin(newOwnerId)) {
      group.admins.push(newOwnerId);
    }

    /* Update role */
    group.members.forEach((m) => {
      if (m.userId.toString() === newOwnerId.toString()) {
        m.role = 'admin';
      }
    });
    group.markModified('members');

    await group.save();

    const populated = await Group.findById(id)
      .populate('members.userId', 'fullName profilePic')
      .populate('createdBy', 'fullName profilePic')
      .lean();

    emitToUsers(group.members.map((m) => m.userId), 'groupUpdated', populated);

    return ok(res, { group: populated, message: 'Ownership transferred' });
  } catch (error) {
    logger.error('[transferOwnership]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   11. DELETE GROUP
   ═══════════════════════════════════════════════════════════════════ */
export const deleteGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (!group.isAdmin(myId)) return forbidden(res, 'Only admins can delete group');

    const memberIds = group.members.map((m) => m.userId);

    await Message.deleteMany({ groupId: id });
    await Group.findByIdAndDelete(id);

    emitToUsers(memberIds, 'groupDeleted', { groupId: id });

    /* Cleanup user flags */
    await User.updateMany(
      { _id: { $in: memberIds } },
      {
        $pull: {
          pinnedGroups: id,
          mutedGroups: id,
          archivedGroups: id,
        },
      }
    );

    return ok(res, { message: 'Group deleted' });
  } catch (error) {
    logger.error('[deleteGroup]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   12. JOIN BY INVITE
   ═══════════════════════════════════════════════════════════════════ */
export const joinByInvite = async (req, res) => {
  try {
    const { code } = req.params;
    const myId = req.user._id;

    const group = await Group.findOne({ inviteCode: code, isActive: true });
    if (!group) return notFound(res, 'Invalid invite code');

    if (group.isMember(myId)) {
      return ok(res, { group, alreadyMember: true });
    }

    if (group.members.length >= MAX_GROUP_MEMBERS) {
      return fail(res, 'Group is full');
    }

    group.members.push({ userId: myId, role: 'member', joinedAt: new Date(), muted: false });
    await group.save();

    const populated = await Group.findById(group._id)
      .populate('members.userId', 'fullName profilePic')
      .lean();

    emitToUsers(group.members.map((m) => m.userId), 'memberJoined', {
      groupId: group._id,
      userId: myId,
    });

    return ok(res, { group: populated });
  } catch (error) {
    logger.error('[joinByInvite]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   13. REGENERATE INVITE CODE (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const regenerateInviteCode = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (!group.isAdmin(myId)) return forbidden(res, 'Only admins can regenerate code');

    group.inviteCode = generateInviteCode();
    await group.save();

    return ok(res, {
      inviteCode: group.inviteCode,
      message: 'New invite code generated. Old links are now invalid.',
    });
  } catch (error) {
    logger.error('[regenerateInviteCode]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   14. SEND GROUP MESSAGE (NEW — CRITICAL)
   ═══════════════════════════════════════════════════════════════════ */
export const sendGroupMessage = async (req, res) => {
  try {
    const groupId = req.params.id;
    const senderId = req.user._id;
    const {
      text, image, file, fileName, fileSize, audio, duration,
      video, replyTo, clientId, priority, mentions,
    } = req.body;

    if (!text && !image && !file && !audio && !video) {
      return fail(res, 'Message is empty');
    }

    const group = await Group.findById(groupId).lean();
    if (!group) return fail(res, 'Group not found');
    if (!group.members.some((m) => m.userId.toString() === senderId.toString())) {
      return fail(res, 'Not a member of this group');
    }

    /* Dedup */
    if (clientId) {
      const existing = await Message.findOne({ senderId, groupId, clientId }).lean();
      if (existing) {
        const sanitized = sanitizeGroupMessage(existing, senderId);
        return ok(res, { message: sanitized, duplicate: true });
      }
    }

    /* Upload media */
    let uploadedImage = '';
    let uploadedFile = '';
    let uploadedAudio = '';
    let uploadedVideo = '';
    let metadata = {};

    try {
      if (image) {
        const r = await cloudinary.uploader.upload(image, {
          folder: 'chatapp/images', resource_type: 'image',
        });
        uploadedImage = r.secure_url;
        metadata.width = r.width;
        metadata.height = r.height;
      }
      if (file) {
        const r = await cloudinary.uploader.upload(file, {
          folder: 'chatapp/files',
          resource_type: 'raw',
          public_id: `${Date.now()}_${(fileName || 'file').replace(/\.[^.]+$/, '')}`,
        });
        uploadedFile = r.secure_url;
        metadata.fileName = fileName || 'file';
        metadata.fileSize = fileSize || 0;
      }
      if (audio) {
        const r = await cloudinary.uploader.upload(audio, {
          folder: 'chatapp/audio', resource_type: 'video',
        });
        uploadedAudio = r.secure_url;
        metadata.duration = duration || r.duration || 0;
      }
      if (video) {
        const r = await cloudinary.uploader.upload(video, {
          folder: 'chatapp/videos', resource_type: 'video',
        });
        uploadedVideo = r.secure_url;
        metadata.duration = r.duration;
      }
    } catch (err) {
      return fail(res, err.message);
    }

    let replyToDoc = null;
    if (replyTo && mongoose.isValidObjectId(replyTo)) {
      replyToDoc = await Message.findById(replyTo).lean();
    }

    const newMessage = await Message.create({
      senderId,
      receiverId: null,
      groupId,
      text: text || '',
      image: uploadedImage,
      file: uploadedFile,
      fileName: metadata.fileName || fileName || '',
      fileSize: metadata.fileSize || fileSize || 0,
      audio: uploadedAudio,
      duration: metadata.duration || duration || 0,
      video: uploadedVideo,
      metadata,
      replyTo: replyToDoc?._id || null,
      clientId: clientId || '',
      priority: priority || 'normal',
      mentions: mentions || [],
      deliveredTo: [senderId],
      readBy: [senderId],
      status: 'sent',
    });

    const populated = await Message.findById(newMessage._id)
      .populate('replyTo', '_id text image senderId type createdAt')
      .populate('senderId', 'fullName profilePic')
      .lean();

    /* Emit to all members */
    for (const member of group.members) {
      if (member.userId.toString() !== senderId.toString()) {
        emitToUser(member.userId, 'newMessage', sanitizeGroupMessage(populated, member.userId));
      }
    }
    if (clientId) {
      emitToUser(senderId, 'newMessage', sanitizeGroupMessage(populated, senderId));
    }

    /* Update group.lastMessage */
    await Group.findByIdAndUpdate(groupId, {
      lastMessage: {
        text: text || (uploadedImage ? '📷 Image' : '📎 File'),
        senderId,
        createdAt: new Date(),
      },
    });

    return ok(res, { message: sanitizeGroupMessage(populated, senderId) });
  } catch (error) {
    logger.error('[sendGroupMessage]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   15. GET GROUP MESSAGES (FIXED)
   ═══════════════════════════════════════════════════════════════════ */
export const getGroupMessages = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;
    const { limit, before, after } = getPaginationParams(req.query);

    const group = await Group.findById(id);
    if (!group) return notFound(res, 'Group not found');
    if (!group.isMember(myId)) return forbidden(res, 'Not a member');

    const cursorQuery = buildCursorQuery({ before, after });
    const messages = await Message.find({
      groupId: id,
      deleted: false,
      deletedFor: { $ne: myId },
      ...cursorQuery,
    })
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .populate('senderId', 'fullName profilePic')
      .populate('replyTo', '_id text image senderId type')
      .lean();

    const { items, hasMore, nextCursor } = paginateList(messages, limit);

    /* Mark as delivered/read — fixed senderId check */
    const messageIds = items
      .filter((m) => {
        const sid = m.senderId?._id?.toString?.() || m.senderId?.toString?.();
        return sid !== myId.toString();
      })
      .map((m) => m._id);

    if (messageIds.length > 0) {
      await Message.updateMany(
        { _id: { $in: messageIds }, readBy: { $ne: myId } },
        {
          $addToSet: { readBy: myId, deliveredTo: myId },
          $set: { status: 'read' },
        }
      );
    }

    return ok(res, {
      messages: items.reverse().map((m) => sanitizeGroupMessage(m, myId)),
      hasMore,
      nextCursor,
    });
  } catch (error) {
    logger.error('[getGroupMessages]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   16. GET GROUP MEMBERS (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const getGroupMembers = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id)
      .populate('members.userId', 'fullName username profilePic presence lastSeenAt email')
      .populate('admins', '_id')
      .lean();

    if (!group) return notFound(res, 'Group not found');
    if (!group.members.some((m) => m.userId._id.toString() === myId.toString())) {
      return forbidden(res, 'Not a member');
    }

    const adminIds = (group.admins || []).map((a) => a.toString());

    const members = group.members.map((m) => ({
      userId: m.userId._id,
      fullName: m.userId.fullName,
      username: m.userId.username,
      profilePic: m.userId.profilePic,
      email: m.userId.email,
      presence: m.userId.presence,
      lastSeenAt: m.userId.lastSeenAt,
      role: m.role,
      isAdmin: adminIds.includes(m.userId._id.toString()),
      joinedAt: m.joinedAt,
      muted: m.muted || false,
      isCreator: m.userId._id.toString() === group.createdBy.toString(),
    }));

    return ok(res, { members, total: members.length });
  } catch (error) {
    logger.error('[getGroupMembers]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   17. SEARCH GROUPS (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const searchGroups = async (req, res) => {
  try {
    const myId = req.user._id;
    const { q = '', limit = 20 } = req.query;

    if (!q.trim()) return ok(res, { groups: [] });

    const safe = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const groups = await Group.find({
      'members.userId': myId,
      isActive: true,
      $or: [
        { name: { $regex: safe, $options: 'i' } },
        { description: { $regex: safe, $options: 'i' } },
      ],
    })
      .populate('members.userId', 'fullName profilePic')
      .limit(Number(limit))
      .lean();

    return ok(res, { groups });
  } catch (error) {
    logger.error('[searchGroups]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   18. GET GROUP MEDIA (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const getGroupMedia = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;
    const { limit = 100 } = req.query;

    const group = await Group.findById(id).lean();
    if (!group) return notFound(res, 'Group not found');
    if (!group.members.some((m) => m.userId.toString() === myId.toString())) {
      return forbidden(res, 'Not a member');
    }

    const messages = await Message.find({
      groupId: id,
      deleted: false,
      deletedFor: { $ne: myId },
      $or: [
        { image: { $ne: '' } },
        { video: { $ne: '' } },
        { file: { $ne: '' } },
        { audio: { $ne: '' } },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(Number(limit))
      .populate('senderId', 'fullName profilePic')
      .lean();

    const media = messages.map((m) => ({
      id: m._id,
      type: m.image ? 'image' : m.video ? 'video' : m.audio ? 'audio' : 'file',
      url: m.image || m.video || m.audio || m.file,
      fileName: m.fileName,
      duration: m.duration,
      createdAt: m.createdAt,
      senderId: m.senderId,
    }));

    return ok(res, { media, total: media.length });
  } catch (error) {
    logger.error('[getGroupMedia]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   19. MUTE / UNMUTE GROUP (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const muteGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id).select('members').lean();
    if (!group) return notFound(res, 'Group not found');
    if (!group.members.some((m) => m.userId.toString() === myId.toString())) {
      return forbidden(res, 'Not a member');
    }

    await User.findByIdAndUpdate(myId, {
      $addToSet: { mutedGroups: id },
    });

    return ok(res, { muted: true });
  } catch (error) {
    logger.error('[muteGroup]', error.message);
    return fail(res, error.message);
  }
};

export const unmuteGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    await User.findByIdAndUpdate(myId, {
      $pull: { mutedGroups: id },
    });

    return ok(res, { muted: false });
  } catch (error) {
    logger.error('[unmuteGroup]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   20. PIN / UNPIN GROUP (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const pinGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id).select('members').lean();
    if (!group) return notFound(res, 'Group not found');
    if (!group.members.some((m) => m.userId.toString() === myId.toString())) {
      return forbidden(res, 'Not a member');
    }

    await User.findByIdAndUpdate(myId, {
      $addToSet: { pinnedGroups: id },
    });

    return ok(res, { pinned: true });
  } catch (error) {
    logger.error('[pinGroup]', error.message);
    return fail(res, error.message);
  }
};

export const unpinGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    await User.findByIdAndUpdate(myId, {
      $pull: { pinnedGroups: id },
    });

    return ok(res, { pinned: false });
  } catch (error) {
    logger.error('[unpinGroup]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   21. ARCHIVE / UNARCHIVE GROUP (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const archiveGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id).select('members').lean();
    if (!group) return notFound(res, 'Group not found');
    if (!group.members.some((m) => m.userId.toString() === myId.toString())) {
      return forbidden(res, 'Not a member');
    }

    await User.findByIdAndUpdate(myId, {
      $addToSet: { archivedGroups: id },
    });

    return ok(res, { archived: true });
  } catch (error) {
    logger.error('[archiveGroup]', error.message);
    return fail(res, error.message);
  }
};

export const unarchiveGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    await User.findByIdAndUpdate(myId, {
      $pull: { archivedGroups: id },
    });

    return ok(res, { archived: false });
  } catch (error) {
    logger.error('[unarchiveGroup]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   22. GET GROUP STATS (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const getGroupStats = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id).lean();
    if (!group) return notFound(res, 'Group not found');
    if (!group.members.some((m) => m.userId.toString() === myId.toString())) {
      return forbidden(res, 'Not a member');
    }

    const [agg, adminsCount, onlineCount] = await Promise.all([
      Message.aggregate([
        { $match: { groupId: new mongoose.Types.ObjectId(id), deleted: false } },
        {
          $group: {
            _id: null,
            totalMessages: { $sum: 1 },
            imageCount: { $sum: { $cond: [{ $ne: ['$image', ''] }, 1, 0] } },
            fileCount: { $sum: { $cond: [{ $ne: ['$file', ''] }, 1, 0] } },
            firstMessageAt: { $min: '$createdAt' },
            lastMessageAt: { $max: '$createdAt' },
          },
        },
      ]),
      group.admins?.length || 0,
      User.countDocuments({
        _id: { $in: group.members.map((m) => m.userId) },
        lastSeenAt: { $gte: new Date(Date.now() - 2 * 60 * 1000) },
        presence: { $ne: 'invisible' },
      }),
    ]);

    const stats = agg[0] || {
      totalMessages: 0,
      imageCount: 0,
      fileCount: 0,
      firstMessageAt: null,
      lastMessageAt: null,
    };

    let daysActive = 0;
    if (stats.firstMessageAt) {
      daysActive = Math.max(
        1,
        Math.floor((Date.now() - new Date(stats.firstMessageAt).getTime()) / (1000 * 60 * 60 * 24))
      );
    }

    return ok(res, {
      stats: {
        ...stats,
        memberCount: group.members.length,
        adminCount: adminsCount,
        onlineCount,
        daysActive,
        createdAt: group.createdAt,
      },
    });
  } catch (error) {
    logger.error('[getGroupStats]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   23. GET COMMON GROUPS (NEW)
   ═══════════════════════════════════════════════════════════════════ */
export const getCommonGroups = async (req, res) => {
  try {
    const { userId: otherId } = req.params;
    const myId = req.user._id;

    const groups = await Group.find({
      isActive: true,
      'members.userId': { $all: [myId, otherId] },
    })
      .select('name icon description members')
      .populate('members.userId', 'fullName profilePic')
      .lean();

    const enriched = groups.map((g) => ({
      ...g,
      memberCount: g.members.length,
    }));

    return ok(res, {
      groups: enriched,
      total: enriched.length,
    });
  } catch (error) {
    logger.error('[getCommonGroups]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   HELPER — sanitize group message for a viewer
   ═══════════════════════════════════════════════════════════════════ */
const sanitizeGroupMessage = (msg, viewerId) => {
  if (!msg) return null;
  const uid = viewerId?.toString();
  const deletedForMe = uid && (msg.deletedFor || []).some((id) => id.toString() === uid);
  if (deletedForMe) return null;

  return {
    ...msg,
    starred: uid ? (msg.starredBy || []).some((id) => id.toString() === uid) : false,
    pinned: uid ? (msg.pinnedBy || []).some((id) => id.toString() === uid) : false,
    starredBy: undefined,
    pinnedBy: undefined,
    deletedFor: undefined,
  };
};