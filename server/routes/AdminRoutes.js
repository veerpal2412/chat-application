import express from 'express';
import authUser from '../middleware/auth.js';
import { requireRole } from '../middleware/roleAuth.js';
import {
  getAllUsers, getStats, banUser, unbanUser, promoteUser,
  getReports, updateReport, getFeatureFlags, updateFeatureFlags,
  getAdminMetrics, broadcastAnnouncement,
} from '../controllers/adminController.js';

const router = express.Router();

/* ═════════ All admin routes require auth + role ═════════ */
router.use(authUser, requireRole('admin', 'moderator'));

/* ═════════ Users ═════════ */
router.get('/users', getAllUsers);
router.post('/users/:id/ban', requireRole('admin'), banUser);
router.post('/users/:id/unban', requireRole('admin'), unbanUser);
router.put('/users/:id/role', requireRole('admin'), promoteUser);

/* ═════════ Stats ═════════ */
router.get('/stats', getStats);

/* ═════════ Reports ═════════ */
router.get('/reports', getReports);
router.put('/reports/:id', updateReport);

/* ═════════ Feature flags ═════════ */
router.get('/feature-flags', getFeatureFlags);
router.put('/feature-flags', requireRole('admin'), updateFeatureFlags);

/* ═════════ Metrics ═════════ */
router.get('/metrics', requireRole('admin'), getAdminMetrics);

/* ═════════ Announcements ═════════ */
router.post('/announcements', requireRole('admin'), broadcastAnnouncement);

export default router;