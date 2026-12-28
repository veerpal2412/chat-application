import User from '../models/User.js';
import { forbidden } from '../lib/response.js';
import logger from '../lib/logger.js';

/* Check if target user has blocked requester OR vice versa */
export const checkBlocked = async (req, res, next) => {
  try {
    const targetId =
      req.params.id || req.params.userId || req.body.receiverId || req.body.reportedUserId;

    if (!targetId || !req.user) return next();

    const myId = req.user._id;

    const [me, target] = await Promise.all([
      User.findById(myId).select('blockedUsers').lean(),
      User.findById(targetId).select('blockedUsers').lean(),
    ]);

    if (!target) return next();

    const iBlocked = (me?.blockedUsers || []).some((id) =>
      id.equals(targetId)
    );
    const theyBlocked = (target?.blockedUsers || []).some((id) =>
      id.equals(myId)
    );

    if (iBlocked) {
      return forbidden(res, 'You have blocked this user. Unblock to continue.');
    }
    if (theyBlocked) {
      return forbidden(res, 'This user is not available.');
    }

    next();
  } catch (error) {
    logger.error('[checkBlocked]', error.message);
    next(); // fail open — don't block on check error
  }
};

/* Strict block check for messages — returns block info */
export const getBlockStatus = async (userIdA, userIdB) => {
  const [a, b] = await Promise.all([
    User.findById(userIdA).select('blockedUsers').lean(),
    User.findById(userIdB).select('blockedUsers').lean(),
  ]);
  return {
    aBlocked: (a?.blockedUsers || []).some((id) => id.equals(userIdB)),
    bBlocked: (b?.blockedUsers || []).some((id) => id.equals(userIdA)),
  };
};