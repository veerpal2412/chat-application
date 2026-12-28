import express from 'express';
import authUser from '../middleware/auth.js';
import {
  initiateCall, answerCall, rejectCall, endCall,
  getCallHistory, getMissedCalls,
} from '../controllers/callController.js';

const router = express.Router();

/* ═════════ STATIC ROUTES FIRST ═════════ */
router.get('/history', authUser, getCallHistory);
router.get('/missed', authUser, getMissedCalls);
router.post('/initiate', authUser, initiateCall);

/* ═════════ DYNAMIC ROUTES ═════════ */
router.post('/:callId/answer', authUser, answerCall);
router.post('/:callId/reject', authUser, rejectCall);
router.post('/:callId/end', authUser, endCall);

export default router;