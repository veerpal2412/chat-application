import Call from '../models/Call.js';
import User from '../models/User.js';
import { emitToUser } from '../lib/socketHelpers.js';
import notificationService from './notificationService.js';
import logger from '../lib/logger.js';

class CallService {
  async initiate({ callerId, receiverId, type = 'voice' }) {
    if (callerId.toString() === receiverId.toString()) {
      throw new Error('Cannot call yourself');
    }
    if (!['voice', 'video'].includes(type)) {
      throw new Error('Invalid call type');
    }

    const [caller, receiver] = await Promise.all([
      User.findById(callerId).select('fullName profilePic blockedUsers').lean(),
      User.findById(receiverId).select('fullName profilePic blockedUsers').lean(),
    ]);

    if (!receiver) throw new Error('Receiver not found');
    if (receiver.blockedUsers.some((id) => id.equals(callerId))) {
      throw new Error('User has blocked you');
    }

    const call = await Call.create({
      callerId,
      receiverId,
      type,
      status: 'ringing',
    });

    emitToUser(receiverId, 'call:incoming', {
      callId: call._id.toString(),
      callerId: callerId.toString(),
      callerName: caller.fullName,
      callerPic: caller.profilePic,
      type,
    });

    return call;
  }

  async answer({ callId, userId }) {
    const call = await Call.findById(callId);
    if (!call) throw new Error('Call not found');
    if (call.receiverId.toString() !== userId.toString()) {
      throw new Error('Not your call');
    }
    if (call.status !== 'ringing') throw new Error('Call already handled');

    call.status = 'ongoing';
    call.answeredAt = new Date();
    await call.save();

    emitToUser(call.callerId, 'call:answered', { callId: call._id.toString() });
    return call;
  }

  async reject({ callId, userId }) {
    const call = await Call.findById(callId);
    if (!call) throw new Error('Call not found');
    if (call.receiverId.toString() !== userId.toString()) {
      throw new Error('Not your call');
    }

    call.status = 'rejected';
    call.endedAt = new Date();
    call.endedBy = userId;
    await call.save();

    emitToUser(call.callerId, 'call:rejected', { callId: call._id.toString() });
    return call;
  }

  async end({ callId, userId }) {
    const call = await Call.findById(callId);
    if (!call) throw new Error('Call not found');

    const isCaller = call.callerId.toString() === userId.toString();
    const isReceiver = call.receiverId.toString() === userId.toString();
    if (!isCaller && !isReceiver) throw new Error('Not your call');

    if (call.answeredAt) {
      call.duration = Math.floor((Date.now() - call.answeredAt) / 1000);
    }
    call.status = 'ended';
    call.endedAt = new Date();
    call.endedBy = userId;
    await call.save();

    const otherId = isCaller ? call.receiverId : call.callerId;
    emitToUser(otherId, 'call:ended', { callId: call._id.toString(), by: userId });

    return call;
  }

  async getHistory(userId, limit = 50) {
    return Call.find({
      $or: [{ callerId: userId }, { receiverId: userId }],
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('callerId', 'fullName profilePic')
      .populate('receiverId', 'fullName profilePic')
      .lean();
  }

  async getMissedCalls(userId) {
    return Call.find({
      receiverId: userId,
      status: { $in: ['missed', 'rejected'] },
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('callerId', 'fullName profilePic')
      .lean();
  }
}

export default new CallService();