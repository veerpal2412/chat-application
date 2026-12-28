import { isEnabled } from '../lib/featureFlags.js';
import { forbidden } from '../lib/response.js';

/* Block route if feature flag is disabled */
export const requireFeature = (flagName) => (req, res, next) => {
  if (!isEnabled(flagName)) {
    return forbidden(res, `Feature "${flagName}" is not enabled`);
  }
  next();
};

/* Attach all flags to request for handlers */
export const attachFeatureFlags = (req, res, next) => {
  const { getFlags } = require('../lib/featureFlags.js');
  req.featureFlags = getFlags();
  next();
};