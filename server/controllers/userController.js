import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import User from '../models/User.js';
import cloudinary from '../lib/cloudinary.js';
import logger from '../lib/logger.js';
import {
  generateToken,
  generateRefreshToken,
  verifyRefreshToken,
} from '../lib/jwt.js';
import {
  generateOtp,
  generateResetToken,
  getDeviceInfo,
} from '../lib/utils.js';
import {
  sendOtpEmail,
  sendPasswordResetEmail,
  sendMagicLinkEmail,
} from '../lib/email.js';
import {
  generateSecret,
  generateQrCode,
  verifyTotp,
  generateBackupCodes as generateBackupCodesUtil,
} from '../lib/totp.js';
import {
  getPasskeyRegistrationOptions,
  verifyPasskeyRegistration,
  getPasskeyAuthenticationOptions,
  verifyPasskeyAuthentication,
  storeChallenge,
  consumeChallenge,
} from '../lib/passkey.js';

/* ═══════════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════════ */
const ok = (res, data = {}) => res.json({ success: true, ...data });
const fail = (res, message, status = 200) =>
  res.status(status).json({ success: false, message });

const PUBLIC_FIELDS =
  '-password -twoFASecret -backupCodes -activeSessions -loginHistory -passwordResetToken -passwordResetExpires -emailVerifyToken -emailVerifyExpires';

const stripSensitive = (user) => {
  if (!user) return null;
  const obj = user.toObject ? user.toObject() : user;
  delete obj.password;
  delete obj.twoFASecret;
  delete obj.backupCodes;
  delete obj.activeSessions;
  delete obj.loginHistory;
  delete obj.passwordResetToken;
  delete obj.passwordResetExpires;
  delete obj.emailVerifyToken;
  delete obj.emailVerifyExpires;
  return obj;
};

const addLoginHistory = async (userId, entry) => {
  if (!userId) return;
  try {
    await User.findByIdAndUpdate(userId, {
      $push: {
        loginHistory: {
          $each: [entry],
          $position: 0,
          $slice: 20,
        },
      },
    });
  } catch (err) {
    logger.warn('[loginHistory] failed:', err.message);
  }
};

const createSession = async (userId, req) => {
  const device = getDeviceInfo(req);
  const sessionId = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await User.findByIdAndUpdate(userId, {
    $push: {
      activeSessions: {
        $each: [
          {
            id: sessionId,
            deviceId: device.deviceId,
            os: device.os,
            browser: device.browser,
            deviceType: device.deviceType,
            ip: device.ip,
            userAgent: device.userAgent,
            lastActive: new Date(),
            createdAt: new Date(),
            expiresAt,
          },
        ],
        $slice: -10,
      },
    },
    $set: {
      lastLoginAt: new Date(),
      lastLoginIp: device.ip,
    },
    $inc: { loginCount: 1 },
  });

  return { sessionId, expiresAt };
};

/* ═══════════════════════════════════════════════════════════════════
   1. SIGNUP — FIXED: no bcrypt.hash in controller, hook handles it
   ═══════════════════════════════════════════════════════════════════ */
export const signup = async (req, res) => {
  try {
    const { email, fullName, password, bio, username } = req.body;

    if (!email || !fullName || !password) {
      return fail(res, 'Email, fullName and password are required');
    }
    if (password.length < 6) {
      return fail(res, 'Password must be at least 6 characters');
    }

    const normalizedEmail = email.toLowerCase().trim();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) return fail(res, 'Account with this email already exists');

    if (username) {
      const u = username.toLowerCase().trim();
      if (!/^[a-z0-9_.]{3,30}$/.test(u)) {
        return fail(
          res,
          'Username must be 3-30 chars: lowercase, numbers, . or _'
        );
      }
      const existingU = await User.findOne({ username: u });
      if (existingU) return fail(res, 'Username already taken');
    }

    /* ⭐ FIXED: no bcrypt.hash here — User pre-save hook hashes it */

    const newUser = await User.create({
      fullName: fullName.trim(),
      email: normalizedEmail,
      password, // ✅ plaintext — hook hashes
      bio: bio || '',
      username: username ? username.toLowerCase().trim() : undefined,
      emailVerified: false,
      lastSeenAt: new Date(),
    });

    const { sessionId } = await createSession(newUser._id, req);

    await addLoginHistory(newUser._id, {
      status: 'success',
      mode: 'signup',
      email: normalizedEmail,
      ...getDeviceInfo(req),
      timestamp: new Date(),
    });

    const token = generateToken(newUser._id);

    /* Send verification OTP async */
    const otp = generateOtp(6);
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
    await User.findByIdAndUpdate(newUser._id, {
      emailVerifyToken: otpHash,
      emailVerifyExpires: new Date(Date.now() + 10 * 60 * 1000),
    });
    sendOtpEmail(normalizedEmail, otp).catch(() => {});

    return ok(res, {
      userData: stripSensitive(newUser),
      token,
      sessionId,
      message: 'Account created. Check your email for verification code.',
    });
  } catch (error) {
    logger.error('[signup]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   2. LOGIN
   ═══════════════════════════════════════════════════════════════════ */
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return fail(res, 'Email and password are required');
    }

    const normalizedEmail = email.toLowerCase().trim();
    const userData = await User.findOne({ email: normalizedEmail }).select(
      '+password'
    );

    if (!userData) {
      await addLoginHistory(null, {
        status: 'failed',
        mode: 'login',
        email: normalizedEmail,
        error: 'User not found',
        ...getDeviceInfo(req),
        timestamp: new Date(),
      });
      return fail(res, 'Invalid email or password');
    }

    if (userData.isDeactivated) {
      return fail(res, 'Account is deactivated. Login to reactivate.');
    }

    const isMatch = await bcrypt.compare(password, userData.password);
    if (!isMatch) {
      await addLoginHistory(userData._id, {
        status: 'failed',
        mode: 'login',
        email: normalizedEmail,
        error: 'Wrong password',
        ...getDeviceInfo(req),
        timestamp: new Date(),
      });
      return fail(res, 'Invalid email or password');
    }

    if (userData.twoFAEnabled) {
      const tempToken = generateToken(userData._id, '5m');
      return ok(res, {
        requires2FA: true,
        tempToken,
        message: 'Enter 2FA code to complete login',
      });
    }

    const { sessionId } = await createSession(userData._id, req);
    const token = generateToken(userData._id);

    await User.findByIdAndUpdate(userData._id, {
      lastSeenAt: new Date(),
      presence: 'available',
    });

    await addLoginHistory(userData._id, {
      status: 'success',
      mode: 'login',
      email: normalizedEmail,
      ...getDeviceInfo(req),
      timestamp: new Date(),
    });

    const safeUser = stripSensitive(userData);

    return ok(res, {
      userData: safeUser,
      token,
      sessionId,
      message: 'Logged in successfully',
    });
  } catch (error) {
    logger.error('[login]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   3. CHECK AUTH
   ═══════════════════════════════════════════════════════════════════ */
export const checkAuth = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select(PUBLIC_FIELDS);
    if (!user) return fail(res, 'User not found');

    await User.findByIdAndUpdate(user._id, { lastSeenAt: new Date() });
    return ok(res, { user });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   4. UPDATE PROFILE
   ═══════════════════════════════════════════════════════════════════ */
export const updateProfile = async (req, res) => {
  try {
    const userId = req.user._id;
    const {
      profilePic,
      bio,
      fullName,
      username,
      phone,
      location,
      website,
      statusMessage,
      statusEmoji,
      preferences,
      language,
      timezone,
      notifSound,
      notifDesktop,
      notifEmail,
      loginAlerts,
      recoveryEmail,
    } = req.body;

    const updateData = {};

    if (fullName !== undefined) updateData.fullName = fullName.trim();
    if (bio !== undefined) updateData.bio = bio.trim();
    if (phone !== undefined) updateData.phone = phone.trim();
    if (location !== undefined) updateData.location = location.trim();
    if (website !== undefined) updateData.website = website.trim();
    if (statusMessage !== undefined)
      updateData.statusMessage = statusMessage.trim();
    if (statusEmoji !== undefined) updateData.statusEmoji = statusEmoji;
    if (loginAlerts !== undefined)
      updateData.loginAlerts = Boolean(loginAlerts);
    if (recoveryEmail !== undefined)
      updateData.recoveryEmail = recoveryEmail.trim().toLowerCase();

    if (username !== undefined && username !== '') {
      const u = username.toLowerCase().trim();
      if (!/^[a-z0-9_.]{3,30}$/.test(u)) {
        return fail(
          res,
          'Username must be 3-30 chars: lowercase, numbers, . or _'
        );
      }
      const existing = await User.findOne({
        username: u,
        _id: { $ne: userId },
      });
      if (existing) return fail(res, 'Username already taken');
      updateData.username = u;
    }

    if (
      preferences ||
      language !== undefined ||
      timezone !== undefined ||
      notifSound !== undefined ||
      notifDesktop !== undefined ||
      notifEmail !== undefined
    ) {
      updateData.preferences = {
        ...(preferences || {}),
        ...(language !== undefined && { language }),
        ...(timezone !== undefined && { timezone }),
        notifications: {
          ...(preferences?.notifications || {}),
          ...(notifSound !== undefined && { sound: notifSound }),
          ...(notifDesktop !== undefined && { desktop: notifDesktop }),
          ...(notifEmail !== undefined && { email: notifEmail }),
        },
      };
    }

    if (profilePic === '') {
      updateData.profilePic = '';
    } else if (profilePic) {
      try {
        const upload = await cloudinary.uploader.upload(profilePic, {
          folder: 'chatapp/avatars',
          transformation: [{ width: 512, height: 512, crop: 'fill' }],
        });
        updateData.profilePic = upload.secure_url;
      } catch (err) {
        return fail(res, 'Profile picture upload failed');
      }
    }

    const updatedUser = await User.findByIdAndUpdate(userId, updateData, {
      new: true,
      runValidators: true,
    }).select(PUBLIC_FIELDS);

    return ok(res, { user: updatedUser });
  } catch (error) {
    logger.error('[updateProfile]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   5. LOGOUT
   ═══════════════════════════════════════════════════════════════════ */
export const logout = async (req, res) => {
  try {
    const userId = req.user._id;
    const { deviceId } = req.body;

    if (deviceId) {
      await User.findByIdAndUpdate(userId, {
        $pull: { activeSessions: { deviceId } },
      });
    }

    await User.findByIdAndUpdate(userId, {
      lastSeenAt: new Date(),
      presence: 'invisible',
    });

    return ok(res, { message: 'Logged out' });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   6. LOGOUT ALL
   ═══════════════════════════════════════════════════════════════════ */
export const logoutAll = async (req, res) => {
  try {
    const userId = req.user._id;
    await User.findByIdAndUpdate(userId, {
      $set: {
        activeSessions: [],
        lastSeenAt: new Date(),
        presence: 'invisible',
      },
    });
    return ok(res, { message: 'Logged out from all devices' });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   7. REFRESH TOKEN
   ═══════════════════════════════════════════════════════════════════ */
export const refreshToken = async (req, res) => {
  try {
    const userId = req.user._id;
    const newToken = generateToken(userId);
    return ok(res, { token: newToken });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   8. CHANGE PASSWORD
   ═══════════════════════════════════════════════════════════════════ */
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const userId = req.user._id;

    if (!currentPassword || !newPassword) {
      return fail(res, 'currentPassword and newPassword are required');
    }
    if (newPassword.length < 6) {
      return fail(res, 'New password must be at least 6 characters');
    }

    const user = await User.findById(userId).select('+password');
    if (!user) return fail(res, 'User not found');

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return fail(res, 'Current password is incorrect');

    if (currentPassword === newPassword) {
      return fail(res, 'New password must be different from current');
    }

    /* ✅ Plaintext set — pre-save hook hashes it */
    user.password = newPassword;
    user.passwordChangedAt = new Date();
    await user.save();

    return ok(res, { message: 'Password changed successfully' });
  } catch (error) {
    logger.error('[changePassword]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   9. FORGOT PASSWORD
   ═══════════════════════════════════════════════════════════════════ */
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return fail(res, 'Email is required');

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return ok(res, { message: 'If email exists, reset link sent' });
    }

    const resetToken = generateResetToken();
    const hashedToken = crypto
      .createHash('sha256')
      .update(resetToken)
      .digest('hex');

    user.passwordResetToken = hashedToken;
    user.passwordResetExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    const resetUrl = `${
      process.env.CLIENT_URL || 'http://localhost:5173'
    }/reset-password/${resetToken}`;
    await sendPasswordResetEmail(user.email, resetUrl);

    return ok(res, { message: 'If email exists, reset link sent' });
  } catch (error) {
    logger.error('[forgotPassword]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   10. RESET PASSWORD
   ═══════════════════════════════════════════════════════════════════ */
export const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return fail(res, 'Token and new password are required');
    }
    if (newPassword.length < 6) {
      return fail(res, 'Password must be at least 6 characters');
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      passwordResetToken: hashedToken,
      passwordResetExpires: { $gt: new Date() },
    }).select('+passwordResetToken +passwordResetExpires');

    if (!user) return fail(res, 'Invalid or expired reset token');

    /* ✅ Plaintext set — pre-save hook hashes it */
    user.password = newPassword;
    user.passwordResetToken = '';
    user.passwordResetExpires = null;
    user.passwordChangedAt = new Date();
    await user.save();

    return ok(res, { message: 'Password reset successfully' });
  } catch (error) {
    logger.error('[resetPassword]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   11. SEND EMAIL OTP
   ═══════════════════════════════════════════════════════════════════ */
export const sendVerificationOtp = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return fail(res, 'Email is required');

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) return fail(res, 'User not found');

    const otp = generateOtp(6);
    const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

    user.emailVerifyToken = hashedOtp;
    user.emailVerifyExpires = new Date(Date.now() + 10 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    await sendOtpEmail(user.email, otp);
    return ok(res, { message: 'Verification code sent' });
  } catch (error) {
    logger.error('[sendVerificationOtp]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   12. VERIFY EMAIL OTP
   ═══════════════════════════════════════════════════════════════════ */
export const verifyEmailOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) return fail(res, 'Email and OTP required');

    const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

    const user = await User.findOne({
      email: email.toLowerCase().trim(),
      emailVerifyToken: hashedOtp,
      emailVerifyExpires: { $gt: new Date() },
    }).select('+emailVerifyToken +emailVerifyExpires');

    if (!user) return fail(res, 'Invalid or expired code');

    user.emailVerified = true;
    user.emailVerifyToken = '';
    user.emailVerifyExpires = null;
    await user.save({ validateBeforeSave: false });

    return ok(res, { message: 'Email verified', user: stripSensitive(user) });
  } catch (error) {
    logger.error('[verifyEmailOtp]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   13. SETUP 2FA
   ═══════════════════════════════════════════════════════════════════ */
export const setup2FA = async (req, res) => {
  try {
    const userId = req.user._id;
    const user = await User.findById(userId).select('+twoFASecret');
    if (!user) return fail(res, 'User not found');

    const { base32, otpauthUrl } = generateSecret(user.email);
    const qrCode = await generateQrCode(otpauthUrl);

    user.twoFASecret = base32;
    await user.save({ validateBeforeSave: false });

    return ok(res, {
      secret: base32,
      qrCode,
      message: 'Scan QR code and verify with code',
    });
  } catch (error) {
    logger.error('[setup2FA]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   14. VERIFY 2FA
   ═══════════════════════════════════════════════════════════════════ */
export const verify2FA = async (req, res) => {
  try {
    const { code } = req.body;
    const userId = req.user._id;

    if (!code || code.length !== 6) return fail(res, 'Invalid code');

    const user = await User.findById(userId).select('+twoFASecret');
    if (!user || !user.twoFASecret) return fail(res, 'Setup 2FA first');

    const valid = verifyTotp(user.twoFASecret, code);
    if (!valid) return fail(res, 'Invalid code');

    user.twoFAEnabled = true;
    await user.save({ validateBeforeSave: false });

    return ok(res, { message: '2FA enabled', twoFAEnabled: true });
  } catch (error) {
    logger.error('[verify2FA]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   15. DISABLE 2FA
   ═══════════════════════════════════════════════════════════════════ */
export const disable2FA = async (req, res) => {
  try {
    const { password } = req.body;
    const userId = req.user._id;

    if (!password) return fail(res, 'Password required');

    const user = await User.findById(userId).select('+password');
    if (!user) return fail(res, 'User not found');

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return fail(res, 'Incorrect password');

    user.twoFAEnabled = false;
    user.twoFASecret = '';
    user.backupCodes = [];
    await user.save({ validateBeforeSave: false });

    return ok(res, { message: '2FA disabled', twoFAEnabled: false });
  } catch (error) {
    logger.error('[disable2FA]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   16. LOGIN VERIFY 2FA
   ═══════════════════════════════════════════════════════════════════ */
export const loginVerify2FA = async (req, res) => {
  try {
    const { code } = req.body;
    const userId = req.user._id;

    if (!code || code.length !== 6) return fail(res, 'Invalid code');

    const user = await User.findById(userId).select('+twoFASecret');
    if (!user || !user.twoFAEnabled) return fail(res, '2FA not enabled');

    const valid = verifyTotp(user.twoFASecret, code);
    if (!valid) return fail(res, 'Invalid 2FA code');

    const { sessionId } = await createSession(user._id, req);
    const token = generateToken(user._id);

    await addLoginHistory(user._id, {
      status: 'success',
      mode: 'login_2fa',
      email: user.email,
      ...getDeviceInfo(req),
      timestamp: new Date(),
    });

    return ok(res, {
      userData: stripSensitive(user),
      token,
      sessionId,
      message: 'Logged in with 2FA',
    });
  } catch (error) {
    logger.error('[loginVerify2FA]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   17. GENERATE BACKUP CODES
   ═══════════════════════════════════════════════════════════════════ */
export const generateBackupCodes = async (req, res) => {
  try {
    const { password } = req.body;
    const userId = req.user._id;

    if (!password) return fail(res, 'Password required for verification');

    const user = await User.findById(userId).select('+password');
    if (!user) return fail(res, 'User not found');

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return fail(res, 'Incorrect password');

    const codes = generateBackupCodesUtil(8);
    const hashedCodes = await Promise.all(
      codes.map(async (c) => ({ code: await bcrypt.hash(c, 10), usedAt: null }))
    );

    user.backupCodes = hashedCodes;
    await user.save({ validateBeforeSave: false });

    return ok(res, {
      codes,
      message: 'Backup codes generated. Save them safely!',
    });
  } catch (error) {
    logger.error('[generateBackupCodes]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   18. VERIFY BACKUP CODE
   ═══════════════════════════════════════════════════════════════════ */
export const verifyBackupCode = async (req, res) => {
  try {
    const { code, email } = req.body;
    if (!code || !email) return fail(res, 'Code and email required');

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
      '+backupCodes'
    );
    if (!user) return fail(res, 'User not found');

    const codes = user.backupCodes || [];
    let matchedIndex = -1;

    for (let i = 0; i < codes.length; i++) {
      if (codes[i].usedAt) continue;
      const match = await bcrypt.compare(code, codes[i].code);
      if (match) {
        matchedIndex = i;
        break;
      }
    }

    if (matchedIndex === -1) return fail(res, 'Invalid backup code');

    user.backupCodes[matchedIndex].usedAt = new Date();
    await user.save({ validateBeforeSave: false });

    const token = generateToken(user._id);
    const { sessionId } = await createSession(user._id, req);

    return ok(res, {
      userData: stripSensitive(user),
      token,
      sessionId,
      message: 'Signed in with backup code',
    });
  } catch (error) {
    logger.error('[verifyBackupCode]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   19. FETCH SESSIONS
   ═══════════════════════════════════════════════════════════════════ */
export const fetchSessions = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+activeSessions');
    if (!user) return fail(res, 'User not found');

    const device = getDeviceInfo(req);

    const sessions = (user.activeSessions || [])
      .filter((s) => new Date(s.expiresAt) > new Date())
      .map((s) => ({
        id: s.id,
        deviceId: s.deviceId,
        os: s.os,
        browser: s.browser,
        deviceType: s.deviceType,
        ip: s.ip,
        lastActive: s.lastActive,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        current: s.deviceId === device.deviceId,
      }));

    return ok(res, { sessions });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   20. REVOKE SESSION
   ═══════════════════════════════════════════════════════════════════ */
export const revokeSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user._id;

    await User.findByIdAndUpdate(userId, {
      $pull: { activeSessions: { id: sessionId } },
    });

    return ok(res, { message: 'Session revoked' });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   21. DEACTIVATE ACCOUNT
   ═══════════════════════════════════════════════════════════════════ */
export const deactivateAccount = async (req, res) => {
  try {
    const userId = req.user._id;

    await User.findByIdAndUpdate(userId, {
      isDeactivated: true,
      deactivatedAt: new Date(),
      activeSessions: [],
      presence: 'invisible',
    });

    return ok(res, {
      message: 'Account deactivated. Login again within 30 days to reactivate.',
    });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   22. DELETE ACCOUNT
   ═══════════════════════════════════════════════════════════════════ */
export const deleteAccount = async (req, res) => {
  try {
    const { password } = req.body;
    const userId = req.user._id;

    if (!password) return fail(res, 'Password required');

    const user = await User.findById(userId).select('+password');
    if (!user) return fail(res, 'User not found');

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return fail(res, 'Incorrect password');

    await User.findByIdAndUpdate(userId, {
      deletedAt: new Date(),
      isDeactivated: true,
      activeSessions: [],
      presence: 'invisible',
    });

    return ok(res, { message: 'Account deleted' });
  } catch (error) {
    logger.error('[deleteAccount]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   23. MAGIC LINK — SEND
   ═══════════════════════════════════════════════════════════════════ */
const magicLinkStore = new Map();

export const sendMagicLink = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return fail(res, 'Email required');

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) return ok(res, { message: 'If email exists, magic link sent' });

    const token = crypto.randomBytes(32).toString('hex');
    magicLinkStore.set(token, {
      userId: user._id.toString(),
      expiresAt: Date.now() + 15 * 60 * 1000,
    });

    const loginUrl = `${
      process.env.CLIENT_URL || 'http://localhost:5173'
    }/magic-login/${token}`;
    await sendMagicLinkEmail(user.email, loginUrl);

    return ok(res, { message: 'If email exists, magic link sent' });
  } catch (error) {
    logger.error('[sendMagicLink]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   24. MAGIC LINK — VERIFY
   ═══════════════════════════════════════════════════════════════════ */
export const verifyMagicLink = async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return fail(res, 'Token required');

    const entry = magicLinkStore.get(token);
    magicLinkStore.delete(token);

    if (!entry || entry.expiresAt < Date.now()) {
      return fail(res, 'Invalid or expired link');
    }

    const user = await User.findById(entry.userId);
    if (!user) return fail(res, 'User not found');
    if (user.isDeactivated) return fail(res, 'Account is deactivated');

    const { sessionId } = await createSession(user._id, req);
    const jwtToken = generateToken(user._id);

    await addLoginHistory(user._id, {
      status: 'success',
      mode: 'magic_link',
      email: user.email,
      ...getDeviceInfo(req),
      timestamp: new Date(),
    });

    return ok(res, {
      userData: stripSensitive(user),
      token: jwtToken,
      sessionId,
      message: 'Signed in via magic link',
    });
  } catch (error) {
    logger.error('[verifyMagicLink]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   25. PASSKEYS — REGISTER BEGIN
   ═══════════════════════════════════════════════════════════════════ */
export const passkeyRegisterBegin = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return fail(res, 'User not found');

    const options = await getPasskeyRegistrationOptions(
      user,
      user.passkeys || []
    );
    storeChallenge(user._id.toString(), options.challenge, 'register');

    return ok(res, { options });
  } catch (error) {
    logger.error('[passkeyRegisterBegin]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   26. PASSKEYS — REGISTER COMPLETE
   ═══════════════════════════════════════════════════════════════════ */
export const passkeyRegisterComplete = async (req, res) => {
  try {
    const { id, rawId, response, deviceName } = req.body;
    const userId = req.user._id;

    const expectedChallenge = consumeChallenge(
      userId.toString(),
      'register'
    );
    if (!expectedChallenge)
      return fail(res, 'Registration expired. Try again.');

    const verification = await verifyPasskeyRegistration(
      { id, rawId, response, type: 'public-key' },
      expectedChallenge
    );

    if (!verification.verified) return fail(res, 'Passkey verification failed');

    const user = await User.findById(userId);
    user.passkeys = [
      ...(user.passkeys || []),
      {
        id: verification.registrationInfo.credentialID,
        publicKey: Buffer.from(
          verification.registrationInfo.credentialPublicKey
        ).toString('base64'),
        counter: verification.registrationInfo.counter || 0,
        deviceName: deviceName || 'This device',
        transports: response.transports || [],
        createdAt: new Date(),
      },
    ];
    await user.save({ validateBeforeSave: false });

    return ok(res, { message: 'Passkey registered' });
  } catch (error) {
    logger.error('[passkeyRegisterComplete]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   27. PASSKEYS — LOGIN BEGIN
   ═══════════════════════════════════════════════════════════════════ */
export const passkeyLoginBegin = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return fail(res, 'Email required');

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user || !user.passkeys || user.passkeys.length === 0) {
      return fail(res, 'No passkeys registered for this account');
    }

    const options = await getPasskeyAuthenticationOptions(user, user.passkeys);
    storeChallenge(user._id.toString(), options.challenge, 'login');

    return ok(res, { options, userId: user._id.toString() });
  } catch (error) {
    logger.error('[passkeyLoginBegin]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   28. PASSKEYS — LOGIN COMPLETE
   ═══════════════════════════════════════════════════════════════════ */
export const passkeyLoginComplete = async (req, res) => {
  try {
    const { id, rawId, response, userId } = req.body;

    if (!userId) return fail(res, 'userId required');

    const user = await User.findById(userId);
    if (!user) return fail(res, 'User not found');

    const storedPasskey = (user.passkeys || []).find((pk) => pk.id === id);
    if (!storedPasskey) return fail(res, 'Passkey not found');

    const expectedChallenge = consumeChallenge(userId, 'login');
    if (!expectedChallenge) return fail(res, 'Login expired. Try again.');

    const verification = await verifyPasskeyAuthentication(
      { id, rawId, response, type: 'public-key' },
      expectedChallenge,
      storedPasskey
    );

    if (!verification.verified)
      return fail(res, 'Passkey authentication failed');

    storedPasskey.counter = verification.authenticationInfo.newCounter;
    storedPasskey.lastUsedAt = new Date();
    await user.save({ validateBeforeSave: false });

    const { sessionId } = await createSession(user._id, req);
    const token = generateToken(user._id);

    await addLoginHistory(user._id, {
      status: 'success',
      mode: 'passkey',
      email: user.email,
      ...getDeviceInfo(req),
      timestamp: new Date(),
    });

    return ok(res, {
      userData: stripSensitive(user),
      token,
      sessionId,
      message: 'Signed in with passkey',
    });
  } catch (error) {
    logger.error('[passkeyLoginComplete]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   29. FETCH PASSKEYS
   ═══════════════════════════════════════════════════════════════════ */
export const fetchPasskeys = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('passkeys');
    return ok(res, {
      passkeys: (user.passkeys || []).map((pk) => ({
        id: pk.id,
        deviceName: pk.deviceName,
        createdAt: pk.createdAt,
        lastUsedAt: pk.lastUsedAt,
      })),
    });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   30. DELETE PASSKEY
   ═══════════════════════════════════════════════════════════════════ */
export const deletePasskey = async (req, res) => {
  try {
    const { passkeyId } = req.params;
    await User.findByIdAndUpdate(req.user._id, {
      $pull: { passkeys: { id: passkeyId } },
    });
    return ok(res, { message: 'Passkey deleted' });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   31. BLOCK / UNBLOCK
   ═══════════════════════════════════════════════════════════════════ */
export const blockUser = async (req, res) => {
  try {
    const { userId: targetId } = req.body;
    const myId = req.user._id;

    if (!targetId) return fail(res, 'userId required');
    if (targetId === myId.toString()) return fail(res, 'Cannot block yourself');

    await User.findByIdAndUpdate(myId, {
      $addToSet: { blockedUsers: targetId },
    });

    return ok(res, { message: 'User blocked' });
  } catch (error) {
    return fail(res, error.message);
  }
};

export const unblockUser = async (req, res) => {
  try {
    const { userId: targetId } = req.body;
    const myId = req.user._id;

    await User.findByIdAndUpdate(myId, {
      $pull: { blockedUsers: targetId },
    });

    return ok(res, { message: 'User unblocked' });
  } catch (error) {
    return fail(res, error.message);
  }
};

export const getBlockedUsers = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .populate('blockedUsers', 'fullName profilePic email')
      .select('blockedUsers');
    return ok(res, { blockedUsers: user.blockedUsers || [] });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   32. REPORT USER
   ═══════════════════════════════════════════════════════════════════ */
export const reportUser = async (req, res) => {
  try {
    const { userId: targetId, reason } = req.body;
    const myId = req.user._id;

    if (!targetId || !reason) return fail(res, 'userId and reason required');

    logger.warn(`[report] ${myId} reported ${targetId}: ${reason}`);

    return ok(res, { message: 'Report submitted. We will review it.' });
  } catch (error) {
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   33. LOGIN HISTORY
   ═══════════════════════════════════════════════════════════════════ */
export const getLoginHistory = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+loginHistory');
    return ok(res, { history: user.loginHistory || [] });
  } catch (error) {
    return fail(res, error.message);
  }
};
/* ═══════════════════════════════════════════════════════════════════
   34. GOOGLE OAUTH — REDIRECT
   ═══════════════════════════════════════════════════════════════════ */
export const googleRedirect = async (req, res) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const backendUrl =
      process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
    if (!clientId) return fail(res, 'Google OAuth not configured');

    const url =
      'https://accounts.google.com/o/oauth2/v2/auth?' +
      new URLSearchParams({
        client_id: clientId,
        redirect_uri: `${backendUrl}/api/auth/google/callback`,
        response_type: 'code',
        scope: 'openid email profile',
        access_type: 'offline',
        prompt: 'consent',
      });
    return ok(res, { url });
  } catch (error) {
    logger.error('[googleRedirect]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   35. GOOGLE OAUTH — CALLBACK
   ═══════════════════════════════════════════════════════════════════ */
export const googleCallback = async (req, res) => {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  try {
    const { code } = req.query;
    if (!code) return res.redirect(`${clientUrl}/login`);

    const backendUrl =
      process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;

    /* 1. code → tokens */
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${backendUrl}/api/auth/google/callback`,
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      logger.error('[googleCallback] token exchange failed:', tokenData);
      return res.redirect(`${clientUrl}/login`);
    }

    /* 2. user info */
    const userRes = await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
    );
    const gUser = await userRes.json();
    if (!gUser.email) return res.redirect(`${clientUrl}/login`);

    const email = gUser.email.toLowerCase().trim();

    /* 3. find or create user */
    let user = await User.findOne({ email });
    const googleProvider = {
      providerId: String(gUser.id),
      email,
      name: gUser.name || '',
      avatar: gUser.picture || '',
      linkedAt: new Date(),
    };

    if (user) {
      if (!user.oauthAccounts) user.oauthAccounts = {};
      if (!user.oauthAccounts.google) {
        user.oauthAccounts.google = googleProvider;
        await user.save({ validateBeforeSave: false });
      }
      if (user.isDeactivated) {
        user.isDeactivated = false;
        user.restoredAt = new Date();
        await user.save({ validateBeforeSave: false });
      }
    } else {
      /* unique username generate */
      const base = (email.split('@')[0] || 'user')
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 25) || 'user';
      let username = base.length >= 3 ? base : `${base}user`;
      let n = 1;
      while (await User.findOne({ username })) {
        username = `${base}${n}`.slice(0, 30);
        n++;
      }

      /* model mein password required hai → random strong password */
      const randomPassword = crypto.randomBytes(24).toString('hex');

      user = await User.create({
        fullName: (gUser.name || email.split('@')[0]).slice(0, 50),
        email,
        username,
        password: randomPassword, // pre-save hook hashes
        profilePic: gUser.picture || '',
        bio: '',
        emailVerified: true,
        isVerified: true,
        oauthAccounts: { google: googleProvider },
        lastSeenAt: new Date(),
      });
    }

    /* 4. session + JWT */
    await createSession(user._id, req);
    const token = generateToken(user._id);

    await User.findByIdAndUpdate(user._id, {
      lastSeenAt: new Date(),
      presence: 'available',
    });

    await addLoginHistory(user._id, {
      status: 'success',
      mode: 'google_oauth',
      email,
      ...getDeviceInfo(req),
      timestamp: new Date(),
    });

    /* 5. redirect to frontend with token */
    return res.redirect(
      `${clientUrl}/login?token=${encodeURIComponent(token)}`
    );
  } catch (error) {
    logger.error('[googleCallback]', error.message);
    return res.redirect(`${clientUrl}/login`);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   36. GITHUB OAUTH — REDIRECT
   ═══════════════════════════════════════════════════════════════════ */
export const githubRedirect = async (req, res) => {
  try {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const backendUrl =
      process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
    if (!clientId) return fail(res, 'GitHub OAuth not configured');

    const url =
      'https://github.com/login/oauth/authorize?' +
      new URLSearchParams({
        client_id: clientId,
        redirect_uri: `${backendUrl}/api/auth/github/callback`,
        scope: 'user:email',
      });
    return ok(res, { url });
  } catch (error) {
    logger.error('[githubRedirect]', error.message);
    return fail(res, error.message);
  }
};

/* ═══════════════════════════════════════════════════════════════════
   37. GITHUB OAUTH — CALLBACK
   ═══════════════════════════════════════════════════════════════════ */
export const githubCallback = async (req, res) => {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  try {
    const { code } = req.query;
    if (!code) return res.redirect(`${clientUrl}/login`);

    /* 1. code → access token */
    const tokenRes = await fetch(
      'https://github.com/login/oauth/access_token',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID,
          client_secret: process.env.GITHUB_CLIENT_SECRET,
          code,
        }),
      }
    );
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
      logger.error('[githubCallback] token exchange failed:', tokenData);
      return res.redirect(`${clientUrl}/login`);
    }

    /* 2. user info */
    const userRes = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const ghUser = await userRes.json();

    /* email private ho sakta hai → alag call */
    let email = ghUser.email;
    if (!email) {
      const emailRes = await fetch('https://api.github.com/user/emails', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const emails = await emailRes.json();
      email =
        emails.find((e) => e.primary && e.verified)?.email ||
        emails[0]?.email;
    }
    if (!email) return res.redirect(`${clientUrl}/login`);

    email = email.toLowerCase().trim();

    /* 3. find or create */
    let user = await User.findOne({ email });
    const ghProvider = {
      providerId: String(ghUser.id),
      email,
      name: ghUser.name || ghUser.login || '',
      avatar: ghUser.avatar_url || '',
      linkedAt: new Date(),
    };

    if (user) {
      if (!user.oauthAccounts) user.oauthAccounts = {};
      if (!user.oauthAccounts.github) {
        user.oauthAccounts.github = ghProvider;
        await user.save({ validateBeforeSave: false });
      }
      if (user.isDeactivated) {
        user.isDeactivated = false;
        user.restoredAt = new Date();
        await user.save({ validateBeforeSave: false });
      }
    } else {
      const base = (ghUser.login || email.split('@')[0] || 'user')
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 25) || 'user';
      let username = base.length >= 3 ? base : `${base}user`;
      let n = 1;
      while (await User.findOne({ username })) {
        username = `${base}${n}`.slice(0, 30);
        n++;
      }

      const randomPassword = crypto.randomBytes(24).toString('hex');

      user = await User.create({
        fullName: (
          ghUser.name ||
          ghUser.login ||
          email.split('@')[0]
        ).slice(0, 50),
        email,
        username,
        password: randomPassword,
        profilePic: ghUser.avatar_url || '',
        bio: (ghUser.bio || '').slice(0, 200),
        emailVerified: true,
        isVerified: true,
        oauthAccounts: { github: ghProvider },
        lastSeenAt: new Date(),
      });
    }

    /* 4. session + token */
    await createSession(user._id, req);
    const token = generateToken(user._id);

    await User.findByIdAndUpdate(user._id, {
      lastSeenAt: new Date(),
      presence: 'available',
    });

    await addLoginHistory(user._id, {
      status: 'success',
      mode: 'github_oauth',
      email,
      ...getDeviceInfo(req),
      timestamp: new Date(),
    });

    return res.redirect(
      `${clientUrl}/login?token=${encodeURIComponent(token)}`
    );
  } catch (error) {
    logger.error('[githubCallback]', error.message);
    return res.redirect(`${clientUrl}/login`);
  }
};