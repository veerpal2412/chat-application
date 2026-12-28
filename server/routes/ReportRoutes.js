import express from 'express';
import authUser from '../middleware/auth.js';
import { requireRole } from '../middleware/roleAuth.js';
import { reportLimiter } from '../middleware/rateLimit.js';
import { validate, schemas } from '../middleware/validate.js';
import {
  submitReport,
  getMyReports,
  getReportById,
  getReportsAgainstMe,
  getReportsAgainstUser,
  withdrawReport,
  getReportStats,
  getReportsByReason,
  escalateReport,
  getReportReasons,
} from '../controllers/reportController.js';

const router = express.Router();

/* ═════════ PUBLIC ROUTES ═════════ */
router.get('/reasons', getReportReasons);

/* ═════════ AUTH REQUIRED ═════════ */
router.post('/', authUser, reportLimiter, validate(schemas.report), submitReport);
router.get('/mine', authUser, getMyReports);
router.get('/against-me', authUser, getReportsAgainstMe);
router.get('/:id', authUser, getReportById);
router.delete('/:id/withdraw', authUser, withdrawReport);

/* ═════════ ADMIN ROUTES ═════════ */
router.get('/admin/stats', authUser, requireRole('admin', 'moderator'), getReportStats);
router.get('/admin/by-reason', authUser, requireRole('admin', 'moderator'), getReportsByReason);
router.get('/admin/against/:userId', authUser, requireRole('admin', 'moderator'), getReportsAgainstUser);
router.post('/admin/:id/escalate', authUser, requireRole('admin', 'moderator'), escalateReport);

export default router;