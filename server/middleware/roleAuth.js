import { forbidden } from '../lib/response.js';

export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) return forbidden(res, 'Not authenticated');

  if (!allowedRoles.includes(req.user.role)) {
    return forbidden(
      res,
      `This action requires one of: ${allowedRoles.join(', ')}`
    );
  }
  next();
};

/* Shortcuts */
export const requireAdmin = requireRole('admin');
export const requireModerator = requireRole('admin', 'moderator');
export const requireUser = requireRole('user', 'moderator', 'admin');

/* Owner check — for resources that belong to user */
export const requireOwner = (getOwnerId) => async (req, res, next) => {
  try {
    const ownerId = await getOwnerId(req);
    if (!ownerId) {
      return forbidden(res, 'Resource not found');
    }
    if (
      ownerId.toString() !== req.userId.toString() &&
      req.user.role !== 'admin'
    ) {
      return forbidden(res, 'You do not own this resource');
    }
    next();
  } catch (error) {
    return forbidden(res, 'Authorization check failed');
  }
};

export default { requireRole, requireAdmin, requireModerator, requireOwner };