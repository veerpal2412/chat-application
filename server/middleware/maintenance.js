import { ok, fail } from '../lib/response.js';
import cache from '../lib/cache.js';

const MAINTENANCE_KEY = 'maintenance';

export const setMaintenance = (active, message = '', until = null) => {
  cache.set(MAINTENANCE_KEY, { active, message, until }, 60 * 60 * 1000);
};

export const getMaintenance = () => {
  return cache.get(MAINTENANCE_KEY) || { active: false, message: '', until: null };
};

/* Blocks all requests during maintenance (except admins) */
export const maintenanceCheck = (req, res, next) => {
  const state = getMaintenance();

  if (!state.active) return next();

  /* Admins always pass */
  if (req.user?.role === 'admin') return next();

  /* Health check endpoint passes */
  if (req.path === '/api/status' || req.path === '/health') return next();

  const message =
    state.message || 'We are performing maintenance. Please try again shortly.';

  return res.status(503).json({
    success: false,
    message,
    maintenance: true,
    until: state.until,
  });
};

/* Public endpoint to check maintenance status */
export const maintenanceStatus = (req, res) => {
  return ok(res, { maintenance: getMaintenance() });
};