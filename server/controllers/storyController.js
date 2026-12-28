import Story from '../models/Story.js';
import User from '../models/User.js';
import { ok, fail, notFound, forbidden } from '../lib/response.js';
import logger from '../lib/logger.js';

/* ───────── CREATE STORY ───────── */
export const createStory = async (req, res) => {
  try {
    const { type = 'text', content, caption = '', backgroundColor = '#000000' } = req.body;
    const myId = req.user._id;

    if (!content) return fail(res, 'Content is required');
    if (!['image', 'video', 'text'].includes(type)) {
      return fail(res, 'type must be image, video, or text');
    }

    const story = await Story.create({
      userId: myId,
      type,
      content,
      caption: caption.trim(),
      backgroundColor,
    });

    return ok(res, { story });
  } catch (error) {
    logger.error('[createStory]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── GET FEED (stories of all users) ───────── */
export const getStoriesFeed = async (req, res) => {
  try {
    const myId = req.user._id;

    // Get users I've chatted with (optional — could be all users)
    const users = await User.find({
      _id: { $ne: myId },
      isDeactivated: false,
      deletedAt: null,
    })
      .select('_id fullName profilePic')
      .limit(50)
      .lean();

    const userIds = users.map((u) => u._id);
    userIds.push(myId);

    const stories = await Story.find({
      userId: { $in: userIds },
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .populate('userId', 'fullName profilePic')
      .lean();

    // Group by user
    const grouped = {};
    for (const story of stories) {
      const uid = story.userId._id.toString();
      if (!grouped[uid]) {
        grouped[uid] = {
          user: story.userId,
          stories: [],
          hasUnviewed: false,
        };
      }
      grouped[uid].stories.push(story);

      const hasViewed = story.viewers?.some(
        (v) => v.userId.toString() === myId.toString()
      );
      if (!hasViewed) grouped[uid].hasUnviewed = true;
    }

    return ok(res, { stories: Object.values(grouped) });
  } catch (error) {
    logger.error('[getStoriesFeed]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── GET USER'S STORIES ───────── */
export const getUserStories = async (req, res) => {
  try {
    const { userId } = req.params;

    const stories = await Story.find({
      userId,
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .populate('userId', 'fullName profilePic')
      .lean();

    return ok(res, { stories });
  } catch (error) {
    logger.error('[getUserStories]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── MARK VIEWED ───────── */
export const viewStory = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const story = await Story.findById(id);
    if (!story) return notFound(res, 'Story not found');

    const alreadyViewed = story.viewers?.some(
      (v) => v.userId.toString() === myId.toString()
    );

    if (!alreadyViewed) {
      story.viewers.push({ userId: myId });
      await story.save();
    }

    return ok(res, { message: 'Viewed' });
  } catch (error) {
    logger.error('[viewStory]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── DELETE STORY ───────── */
export const deleteStory = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const story = await Story.findById(id);
    if (!story) return notFound(res, 'Story not found');
    if (story.userId.toString() !== myId.toString()) {
      return forbidden(res, 'Not your story');
    }

    await Story.findByIdAndDelete(id);
    return ok(res, { message: 'Story deleted' });
  } catch (error) {
    logger.error('[deleteStory]', error.message);
    return fail(res, error.message);
  }
};