
import express from 'express';
import userRoutes from './UserRoutes.js';
import messageRoutes from './MessageRoutes.js';
import groupRoutes from './GroupRoutes.js';
import notificationRoutes from './NotificationRoutes.js';
import callRoutes from './CallRoutes.js';
import storyRoutes from './StoryRoutes.js';
import searchRoutes from './SearchRoutes.js';
import reportRoutes from './ReportRoutes.js';
import adminRoutes from './AdminRoutes.js';
import { maintenanceStatus } from '../middleware/maintenance.js';

const router = express.Router();

/* ═════════ Health & Status ═════════ */

router.get('/status', (req, res) =>
  res.json({
    success: true,
    message: 'Server running',
    version: process.env.APP_VERSION || '1.0.0',
    timestamp: new Date().toISOString(),
  })
);

// Maintenance status API
router.get('/status/maintenance', maintenanceStatus);

// Version check API
router.get('/status/version', (req, res) => {
  res.json({
    success: true,
    latestVersion: process.env.APP_VERSION || '1.0.0',
    forceUpdate: false,
    updateUrl: process.env.UPDATE_URL || '',
  });
});

router.get('/status/features', (req, res) =>
  res.json({
    success: true,
    flags: {
      groupChat: process.env.FEATURE_GROUP_CHAT === 'true',
      voiceCalls: process.env.FEATURE_VOICE_CALLS === 'true',
      videoCalls: process.env.FEATURE_VIDEO_CALLS === 'true',
      stories: process.env.FEATURE_STORIES === 'true',
      reactions: process.env.FEATURE_REACTIONS === 'true',
      passkeys: process.env.FEATURE_PASSKEYS === 'true',
      magicLink: process.env.FEATURE_MAGIC_LINK === 'true',
      twoFactor: process.env.FEATURE_TWO_FACTOR === 'true',
    },
  })
);
/* ═════════ API Routes ═════════ */

router.use('/auth', userRoutes);
router.use('/messages', messageRoutes);
router.use('/groups', groupRoutes);
router.use('/notifications', notificationRoutes);
router.use('/calls', callRoutes);
router.use('/stories', storyRoutes);
router.use('/search', searchRoutes);
router.use('/reports', reportRoutes);
router.use('/admin', adminRoutes);

export default router;
