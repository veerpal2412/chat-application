import Call from '../models/Call.js';
import User from '../models/User.js';
import { emitToUser } from '../lib/socketHelpers.js';
import { ok, fail, notFound, forbidden } from '../lib/response.js';
import logger from '../lib/logger.js';

/* ───────── INITIATE CALL ───────── */
export const initiateCall = async (req, res) => {
  try {
    const { receiverId, type = 'voice' } = req.body;
    const callerId = req.user._id;

    if (!receiverId) return fail(res, 'receiverId required');
    if (!['voice', 'video'].includes(type)) {
      return fail(res, 'type must be voice or video');
    }
    if (receiverId === callerId.toString()) {
      return fail(res, 'Cannot call yourself');
    }

    const receiver = await User.findById(receiverId).select('fullName blockedUsers');
    if (!receiver) return notFound(res, 'Receiver not found');

    // Check block
    if (receiver.blockedUsers.some((id) => id.equals(callerId))) {
      return fail(res, 'User has blocked you');
    }

    const call = await Call.create({
      callerId,
      receiverId,
      type,
      status: 'ringing',
    });

    emitToUser(receiverId, 'call:incoming', {
      callId: call._id,
      callerId,
      callerName: req.user.fullName,
      callerPic: req.user.profilePic,
      type,
    });

    return ok(res, { call });
  } catch (error) {
    logger.error('[initiateCall]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── ANSWER CALL ───────── */
export const answerCall = async (req, res) => {
  try {
    const { callId } = req.params;
    const myId = req.user._id;

    const call = await Call.findById(callId);
    if (!call) return notFound(res, 'Call not found');
    if (call.receiverId.toString() !== myId.toString()) {
      return forbidden(res, 'Not your call');
    }
    if (call.status !== 'ringing') {
      return fail(res, 'Call already answered or ended');
    }

    call.status = 'ongoing';
    call.answeredAt = new Date();
    await call.save();

    emitToUser(call.callerId, 'call:answered', { callId: call._id });

    return ok(res, { call });
  } catch (error) {
    logger.error('[answerCall]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── REJECT CALL ───────── */
export const rejectCall = async (req, res) => {
  try {
    const { callId } = req.params;
    const myId = req.user._id;

    const call = await Call.findById(callId);
    if (!call) return notFound(res, 'Call not found');
    if (call.receiverId.toString() !== myId.toString()) {
      return forbidden(res, 'Not your call');
    }

    call.status = 'rejected';
    call.endedAt = new Date();
    call.endedBy = myId;
    await call.save();

    emitToUser(call.callerId, 'call:rejected', { callId: call._id });

    return ok(res, { call });
  } catch (error) {
    logger.error('[rejectCall]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── END CALL ───────── */
export const endCall = async (req, res) => {
  try {
    const { callId } = req.params;
    const myId = req.user._id;

    const call = await Call.findById(callId);
    if (!call) return notFound(res, 'Call not found');

    if (
      call.callerId.toString() !== myId.toString() &&
      call.receiverId.toString() !== myId.toString()
    ) {
      return forbidden(res, 'Not your call');
    }

    if (call.answeredAt) {
      call.duration = Math.floor((Date.now() - call.answeredAt) / 1000);
    }
    call.status = 'ended';
    call.endedAt = new Date();
    call.endedBy = myId;
    await call.save();

    const otherId =
      call.callerId.toString() === myId.toString()
        ? call.receiverId
        : call.callerId;

    emitToUser(otherId, 'call:ended', { callId: call._id, by: myId });

    return ok(res, { call });
  } catch (error) {
    logger.error('[endCall]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── GET CALL HISTORY ───────── */
export const getCallHistory = async (req, res) => {
  try {
    const myId = req.user._id;
    const { limit = 50 } = req.query;

    const calls = await Call.find({
      $or: [{ callerId: myId }, { receiverId: myId }],
    })
      .sort({ createdAt: -1 })
      .limit(Number(limit))
      .populate('callerId', 'fullName profilePic')
      .populate('receiverId', 'fullName profilePic')
      .lean();

    return ok(res, { calls });
  } catch (error) {
    logger.error('[getCallHistory]', error.message);
    return fail(res, error.message);
  }
};

/* ───────── GET MISSED CALLS ───────── */
export const getMissedCalls = async (req, res) => {
  try {
    const myId = req.user._id;

    const calls = await Call.find({
      receiverId: myId,
      status: { $in: ['missed', 'rejected'] },
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('callerId', 'fullName profilePic')
      .lean();

    return ok(res, { calls });
  } catch (error) {
    logger.error('[getMissedCalls]', error.message);
    return fail(res, error.message);
  }
};