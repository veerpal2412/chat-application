import config from '../lib/config.js';
import { fail } from '../lib/response.js';

const compareVersions = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
};

/* Minimum supported client version */
const MIN_CLIENT_VERSION = process.env.MIN_CLIENT_VERSION || '1.0.0';
const FORCE_UPDATE = process.env.FORCE_UPDATE === 'true';

export const versionCheck = (req, res, next) => {
  const clientVersion = req.headers['x-app-version'];

  if (!clientVersion) return next(); // no version header — allow

  const cmp = compareVersions(clientVersion, MIN_CLIENT_VERSION);

  if (cmp < 0) {
    return res.status(426).json({
      success: false,
      message: FORCE_UPDATE
        ? 'Please update the app to continue'
        : 'Your app version is outdated. Please update.',
      updateRequired: FORCE_UPDATE,
      minVersion: MIN_CLIENT_VERSION,
      currentVersion: config.appVersion,
      updateUrl: process.env.UPDATE_URL || '',
    });
  }

  next();
};