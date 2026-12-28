
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import config from '../lib/config.js';

const makeLimiter = (windowMs, max, message, keyByUser = true) =>
  rateLimit({
    windowMs,
    max,
    message: { success: false, message },
    standardHeaders: true,
    legacyHeaders: false,

    keyGenerator: (req) =>
      keyByUser && req.user?._id
        ? `user:${req.user._id.toString()}`
        : `ip:${ipKeyGenerator(req.ip)}`,

    skip: (req) => req.user?.role === 'admin',
  });

/* Specific limiters */
export const loginLimiter = makeLimiter(
  config.rateLimit.login.windowMs,
  config.rateLimit.login.max,
  'Too many login attempts. Try again in 15 minutes.',
  false
);

export const signupLimiter = makeLimiter(
  config.rateLimit.signup.windowMs,
  config.rateLimit.signup.max,
  'Too many signup attempts. Try again later.',
  false
);

export const messageLimiter = makeLimiter(
  config.rateLimit.message.windowMs,
  config.rateLimit.message.max,
  'Too many messages. Slow down.'
);

export const apiLimiter = makeLimiter(
  config.rateLimit.api.windowMs,
  config.rateLimit.api.max,
  'Too many requests. Slow down.'
);

export const strictLimiter = makeLimiter(
  60 * 60 * 1000,
  10,
  'Too many attempts. Try again later.',
  false
);

export const passwordResetLimiter = makeLimiter(
  60 * 60 * 1000,
  3,
  'Too many password reset attempts.',
  false
);

export const otpLimiter = makeLimiter(
  60 * 60 * 1000,
  5,
  'Too many OTP requests.',
  false
);

export const reportLimiter = makeLimiter(
  60 * 60 * 1000,
  10,
  'Too many reports. Try again later.'
);

export const searchLimiter = makeLimiter(
  60 * 1000,
  30,
  'Too many search requests.'
);

export default {
  loginLimiter,
  signupLimiter,
  messageLimiter,
  apiLimiter
};
