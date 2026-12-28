import AuditLog from '../models/AuditLog.js';
import logger from '../lib/logger.js';

/* Log a specific action to audit trail */
export const logAudit = async ({
  userId,
  action,
  entity = '',
  entityId = null,
  ip = '',
  userAgent = '',
  metadata = {},
  status = 'success',
}) => {
  try {
    await AuditLog.create({
      userId,
      action,
      entity,
      entityId,
      ip,
      userAgent,
      metadata,
      status,
    });
  } catch (error) {
    logger.error('[logAudit]', error.message);
  }
};

/* Middleware — auto log specific actions */
export const auditAction = (action, getEntity = () => ({})) => async (req, res, next) => {
  /* Store original json method to intercept response */
  const originalJson = res.json.bind(res);

  res.json = (body) => {
    const status = body?.success ? 'success' : 'failure';
    logAudit({
      userId: req.user?._id || req.body?.email,
      action,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      metadata: {
        ...getEntity(req),
        responseStatus: status,
        requestId: req.requestId,
      },
      status,
    });
    return originalJson(body);
  };

  next();
};

export default { logAudit, auditAction };