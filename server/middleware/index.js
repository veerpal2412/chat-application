/* Auth */
export { authUser, optionalAuth, requireEmailVerified } from './auth.js';

/* Role */
export { requireRole, requireAdmin, requireModerator, requireUser, requireOwner } from './roleAuth.js';

/* Rate limit */
export {
  loginLimiter, signupLimiter, messageLimiter, apiLimiter,
  strictLimiter, passwordResetLimiter, otpLimiter, reportLimiter, searchLimiter,
} from './rateLimit.js';

/* Validation */
export { validate, schemas } from './validate.js';

/* Error handling */
export { errorHandler, notFound, AppError } from './errorHandler.js';

/* Upload */
export {
  uploadImage, uploadFile, uploadAudio, uploadVideo,
  uploadMultiple, uploadAvatar, bufferToBase64,
} from './upload.js';

/* Device */
export { requireTrustedDevice, attachDeviceInfo, isTrustedDevice } from './deviceAuth.js';

/* Block check */
export { checkBlocked, getBlockStatus } from './blockCheck.js';

/* Request tracking */
export { requestId } from './requestId.js';
export { requestLogger, skipLogger } from './requestLogger.js';

/* Timeout */
export { timeout } from './timeout.js';

/* Compression */
export { compressResponses } from './compression.js';

/* Maintenance */
export { setMaintenance, getMaintenance, maintenanceCheck, maintenanceStatus } from './maintenance.js';

/* Version */
export { versionCheck } from './versionCheck.js';

/* Feature flags */
export { requireFeature, attachFeatureFlags } from './featureGate.js';

/* Audit */
export { logAudit, auditAction } from './auditLog.js';

/* API key */
export { apiKeyAuth, optionalApiKey } from './apiKeyAuth.js';

/* Cache */
export { cacheResponse } from './cache.js';

/* Sanitize */
export { sanitizeBody, sanitizeMessageText, sanitizeQuery } from './sanitize.js';

/* IP whitelist */
export { adminIpWhitelist, adminIpWhitelistDevFriendly } from './ipWhitelist.js';