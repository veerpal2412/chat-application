
import express from 'express';
import authUser from '../middleware/auth.js';
import {
  loginLimiter,
  signupLimiter,
  strictLimiter,
} from '../middleware/rateLimit.js';
import { validate, schemas } from '../middleware/validate.js';

import {
  signup,
  login,
  checkAuth,
  updateProfile,
  logout,
  logoutAll,
  refreshToken,
  changePassword,
  forgotPassword,
  resetPassword,
  sendVerificationOtp,
  verifyEmailOtp,
  setup2FA,
  verify2FA,
  disable2FA,
  loginVerify2FA,
  generateBackupCodes,
  verifyBackupCode,
  fetchSessions,
  revokeSession,
  deactivateAccount,
  deleteAccount,
  sendMagicLink,
  verifyMagicLink,
  passkeyRegisterBegin,
  passkeyRegisterComplete,
  passkeyLoginBegin,
  passkeyLoginComplete,
  fetchPasskeys,
  deletePasskey,
  blockUser,
  unblockUser,
  getBlockedUsers,
  reportUser,
  getLoginHistory,

  // Google / GitHub OAuth
  googleRedirect,
  googleCallback,
  githubRedirect,
  githubCallback,
} from '../controllers/userController.js';

const router = express.Router();

/* ═════════ PUBLIC (NO AUTH) ═════════ */

router.post('/signup', signupLimiter, validate(schemas.signup), signup);
router.post('/login', loginLimiter, validate(schemas.login), login);

router.post('/forgot-password', strictLimiter, forgotPassword);
router.post('/reset-password', resetPassword);

router.post('/send-otp', strictLimiter, sendVerificationOtp);
router.post('/verify-otp', verifyEmailOtp);

router.post('/magic-link', strictLimiter, sendMagicLink);
router.post('/magic-link/verify', verifyMagicLink);

router.post('/verify-backup-code', verifyBackupCode);

router.post('/passkey/login/begin', passkeyLoginBegin);
router.post('/passkey/login/complete', passkeyLoginComplete);

/* ═════════ OAUTH (GOOGLE / GITHUB) ═════════ */

router.get('/google', googleRedirect);
router.get('/google/callback', googleCallback);

router.get('/github', githubRedirect);
router.get('/github/callback', githubCallback);

/* ═════════ AUTH REQUIRED ═════════ */

router.get('/check', authUser, checkAuth);
router.put('/update-profile', authUser, updateProfile);

router.post('/logout', authUser, logout);
router.post('/logout-all', authUser, logoutAll);
router.post('/refresh', authUser, refreshToken);

router.put('/change-password', authUser, changePassword);

/* ═════════ 2FA ═════════ */

router.post('/2fa/setup', authUser, setup2FA);
router.post('/2fa/verify', authUser, verify2FA);
router.post('/2fa/disable', authUser, disable2FA);
router.post('/2fa/login-verify', authUser, loginVerify2FA);
router.post('/2fa/backup-codes', authUser, generateBackupCodes);

/* ═════════ SESSIONS ═════════ */

router.get('/sessions', authUser, fetchSessions);
router.delete('/sessions/:sessionId', authUser, revokeSession);

/* ═════════ ACCOUNT ═════════ */

router.post('/deactivate', authUser, deactivateAccount);
router.delete('/delete-account', authUser, deleteAccount);

/* ═════════ PASSKEYS ═════════ */

router.post('/passkey/register/begin', authUser, passkeyRegisterBegin);
router.post('/passkey/register/complete', authUser, passkeyRegisterComplete);
router.get('/passkeys', authUser, fetchPasskeys);
router.delete('/passkeys/:passkeyId', authUser, deletePasskey);

/* ═════════ BLOCK / REPORT ═════════ */

router.post('/block', authUser, blockUser);
router.post('/unblock', authUser, unblockUser);
router.get('/blocked', authUser, getBlockedUsers);
router.post('/report', authUser, reportUser);

/* ═════════ LOGIN HISTORY ═════════ */

router.get('/login-history', authUser, getLoginHistory);

export default router;
