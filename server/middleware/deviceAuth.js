import User from '../models/User.js';
import { getDeviceInfo } from '../lib/utils.js';
import { forbidden } from '../lib/response.js';
import logger from '../lib/logger.js';

/* Check if current device is trusted */
export const requireTrustedDevice = async (req, res, next) => {
  try {
    if (!req.user) return forbidden(res, 'Not authenticated');

    const deviceInfo = getDeviceInfo(req);
    const trusted = req.user.trustedDevices?.some(
      (d) => d.id === deviceInfo.deviceId
    );

    if (!trusted) {
      return forbidden(res, 'Device not trusted. Verify from a trusted device.');
    }

    req.deviceInfo = deviceInfo;
    next();
  } catch (error) {
    logger.error('[requireTrustedDevice]', error.message);
    return forbidden(res, 'Device check failed');
  }
};

/* Attach device info to request (no block) */
export const attachDeviceInfo = (req, res, next) => {
  req.deviceInfo = getDeviceInfo(req);
  next();
};

/* Check device trust for 2FA bypass */
export const isTrustedDevice = (req) => {
  if (!req.user) return false;
  const deviceInfo = getDeviceInfo(req);
  return req.user.trustedDevices?.some((d) => d.id === deviceInfo.deviceId);
};