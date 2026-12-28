import { verifyToken } from '../lib/jwt.js';
import User from '../models/User.js';
import { unauthorized } from '../lib/response.js';
import logger from '../lib/logger.js';

const extractToken = (req) => {
  const h = req.headers;
  return (
    h.token ||
    h.authorization?.replace(/^Bearer\s+/i, '') || // ✅ case-insensitive
    req.cookies?.token
  );
};

const PUBLIC_SELECT = '-password -twoFASecret -backupCodes';

export const authUser = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) return unauthorized(res, 'No token provided');

    const decoded = verifyToken(token);
    if (!decoded?.userId) return unauthorized(res, 'Invalid or expired token');

    const user = await User.findById(decoded.userId).select(PUBLIC_SELECT);
    if (!user) return unauthorized(res, 'User not found');
    if (user.isDeactivated) return unauthorized(res, 'Account deactivated');
    if (user.deletedAt) return unauthorized(res, 'Account deleted');

    req.user = user;
    req.userId = user._id;
    next();
  } catch (error) {
    logger.error('[authUser]', error.message);
    return unauthorized(res, 'Authentication failed');
  }
};

export const optionalAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) return next();

    const decoded = verifyToken(token);
    if (!decoded?.userId) return next();

    const user = await User.findById(decoded.userId).select(PUBLIC_SELECT);
    if (user && !user.isDeactivated && !user.deletedAt) {
      req.user = user;
      req.userId = user._id;
    }
    next();
  } catch {
    next();
  }
};

export const requireEmailVerified = (req, res, next) => {
  if (!req.user) return unauthorized(res, 'Not authenticated');
  if (!req.user.emailVerified) {
    return res.status(403).json({
      success: false,
      message: 'Please verify your email first',
    });
  }
  next();
};

export default authUser;