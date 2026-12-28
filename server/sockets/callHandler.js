import Call from '../models/Call.js';
import User from '../models/User.js';
import { withRateLimit, RATE_LIMITS } from './rateLimit.js';
import logger from '../lib/logger.js';

/**
 * WebRTC call signaling handlers
 * - call:initiate → call:incoming (receiver)
 * - call:answer → call:answered (caller)
 * - call:reject → call:rejected (caller)
 * - call:ice → call:ice (peer)
 * - call:end → call:ended (peer)
 * - call:timeout (auto-cancel after 60s)
 */
export const registerCallHandlers = (io, socket, userSocketMap) => {
  const userId = socket.userId;
  const user = socket.user;

  /* Track active call timeouts */
  const callTimeouts = new Map();
  const CALL_TIMEOUT_MS = 60000; // 60s to answer

  const emitToUser = (targetUserId, event, payload) => {
    const socketId = userSocketMap[targetUserId?.toString?.()];
    if (socketId) {
      io.to(socketId).emit(event, payload);
      return true;
    }
    return false;
  };

  /* ═══════════════════════════════════════════════════════════════
     1. INITIATE CALL
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'call:initiate',
    withRateLimit(
      'call:initiate',
      async (sock, { receiverId, type = 'voice', offer }) => {
        if (!receiverId || !offer) return;
        if (receiverId === userId) return;

        try {
          /* Check block */
          const [me, receiver] = await Promise.all([
            User.findById(userId).select('blockedUsers').lean(),
            User.findById(receiverId).select('blockedUsers fullName profilePic').lean(),
          ]);

          if (!receiver) {
            return sock.emit('call:error', {
              code: 'USER_NOT_FOUND',
              message: 'User not found',
            });
          }

          if ((me?.blockedUsers || []).some((id) => id.equals(receiverId))) {
            return sock.emit('call:error', {
              code: 'BLOCKED',
              message: 'You have blocked this user',
            });
          }

          if ((receiver.blockedUsers || []).some((id) => id.equals(userId))) {
            return sock.emit('call:error', {
              code: 'BLOCKED_BY_USER',
              message: 'User has blocked you',
            });
          }

          /* Check if receiver is online */
          const receiverSocketId = userSocketMap[receiverId];
          if (!receiverSocketId) {
            return sock.emit('call:unavailable', {
              receiverId,
              reason: 'offline',
            });
          }

          /* Create call record */
          const call = await Call.create({
            callerId: userId,
            receiverId,
            type,
            status: 'ringing',
          });

          /* Send incoming call notification */
          emitToUser(receiverId, 'call:incoming', {
            callId: call._id.toString(),
            callerId: userId,
            callerName: user.fullName,
            callerPic: user.profilePic,
            type,
            offer,
            timestamp: new Date().toISOString(),
          });

          /* Confirm to caller */
          sock.emit('call:ringing', {
            callId: call._id.toString(),
            receiverId,
            receiverName: receiver.fullName,
          });

          /* Auto-timeout if not answered */
          const timeout = setTimeout(async () => {
            callTimeouts.delete(call._id.toString());

            try {
              const currentCall = await Call.findById(call._id);
              if (currentCall && currentCall.status === 'ringing') {
                currentCall.status = 'missed';
                currentCall.endedAt = new Date();
                await currentCall.save();

                emitToUser(userId, 'call:timeout', {
                  callId: call._id.toString(),
                  reason: 'No answer',
                });
                emitToUser(receiverId, 'call:cancelled', {
                  callId: call._id.toString(),
                });
              }
            } catch (err) {
              logger.warn(`[call:timeout] ${err.message}`);
            }
          }, CALL_TIMEOUT_MS);

          callTimeouts.set(call._id.toString(), timeout);
        } catch (err) {
          logger.error(`[socket:call-initiate] ${err.message}`);
          sock.emit('call:error', {
            code: 'INTERNAL_ERROR',
            message: 'Could not initiate call',
          });
        }
      },
      RATE_LIMITS.call
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     2. ANSWER CALL
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'call:answer',
    withRateLimit(
      'call:answer',
      async (sock, { callId, callerId, answer }) => {
        if (!callId || !answer) return;

        try {
          const call = await Call.findById(callId);
          if (!call) return;
          if (call.receiverId.toString() !== userId) return;
          if (call.status !== 'ringing') return;

          call.status = 'ongoing';
          call.answeredAt = new Date();
          await call.save();

          /* Clear timeout */
          const timeout = callTimeouts.get(callId);
          if (timeout) {
            clearTimeout(timeout);
            callTimeouts.delete(callId);
          }

          emitToUser(callerId, 'call:answered', {
            callId,
            answer,
            answeredAt: new Date().toISOString(),
          });
        } catch (err) {
          logger.error(`[socket:call-answer] ${err.message}`);
        }
      },
      RATE_LIMITS.call
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     3. REJECT CALL
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'call:reject',
    withRateLimit(
      'call:reject',
      async (sock, { callId, callerId, reason = 'declined' }) => {
        if (!callId) return;

        try {
          const call = await Call.findById(callId);
          if (!call) return;
          if (call.receiverId.toString() !== userId) return;

          call.status = 'rejected';
          call.endedAt = new Date();
          call.endedBy = userId;
          await call.save();

          const timeout = callTimeouts.get(callId);
          if (timeout) {
            clearTimeout(timeout);
            callTimeouts.delete(callId);
          }

          emitToUser(callerId, 'call:rejected', {
            callId,
            by: userId,
            reason,
          });
        } catch (err) {
          logger.error(`[socket:call-reject] ${err.message}`);
        }
      },
      RATE_LIMITS.call
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     4. ICE CANDIDATE EXCHANGE
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'call:ice',
    withRateLimit(
      'call:ice',
      (sock, { to, candidate }) => {
        if (!to || !candidate) return;

        emitToUser(to, 'call:ice', {
          candidate,
          from: userId,
        });
      },
      RATE_LIMITS.call
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     5. END CALL
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'call:end',
    withRateLimit(
      'call:end',
      async (sock, { callId, to }) => {
        if (!callId) return;

        try {
          const call = await Call.findById(callId);
          if (!call) return;

          const isCaller = call.callerId.toString() === userId;
          const isReceiver = call.receiverId.toString() === userId;
          if (!isCaller && !isReceiver) return;

          if (call.answeredAt) {
            call.duration = Math.floor(
              (Date.now() - call.answeredAt.getTime()) / 1000
            );
          }
          call.status = 'ended';
          call.endedAt = new Date();
          call.endedBy = userId;
          await call.save();

          const otherId = isCaller ? call.receiverId : call.callerId;

          emitToUser(otherId, 'call:ended', {
            callId,
            by: userId,
            duration: call.duration,
          });

          const timeout = callTimeouts.get(callId);
          if (timeout) {
            clearTimeout(timeout);
            callTimeouts.delete(callId);
          }
        } catch (err) {
          logger.error(`[socket:call-end] ${err.message}`);
        }
      },
      RATE_LIMITS.call
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     6. RENEGOTIATE (for renegotiating after connection issues)
     ═══════════════════════════════════════════════════════════════ */
  socket.on(
    'call:renegotiate',
    withRateLimit(
      'call:renegotiate',
      (sock, { to, offer }) => {
        if (!to || !offer) return;

        emitToUser(to, 'call:renegotiate', {
          offer,
          from: userId,
        });
      },
      RATE_LIMITS.call
    )
  );

  /* ═══════════════════════════════════════════════════════════════
     7. ON DISCONNECT — End active calls
     ═══════════════════════════════════════════════════════════════ */
  socket.on('disconnect', async () => {
    /* Clear all timeouts */
    for (const timeout of callTimeouts.values()) {
      clearTimeout(timeout);
    }
    callTimeouts.clear();

    /* Find active calls and mark as ended */
    try {
      const activeCalls = await Call.find({
        $or: [{ callerId: userId }, { receiverId: userId }],
        status: { $in: ['ringing', 'ongoing'] },
      });

      for (const call of activeCalls) {
        call.status = call.answeredAt ? 'ended' : 'missed';
        call.endedAt = new Date();
        call.endedBy = userId;
        await call.save();

        const otherId =
          call.callerId.toString() === userId
            ? call.receiverId
            : call.callerId;

        emitToUser(otherId, 'call:ended', {
          callId: call._id.toString(),
          by: userId,
          reason: 'disconnected',
        });
      }
    } catch (err) {
      logger.warn(`[call:cleanup] ${err.message}`);
    }
  });
};