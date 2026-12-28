import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import { generateToken, generateRefreshToken } from '../lib/jwt.js';
import { getDeviceInfo } from '../lib/utils.js';
import logger from '../lib/logger.js';

class UserService {
  /* ─────── Find by email (with password) ─────── */
  async findByEmail(email) {
    return User.findOne({ email: email.toLowerCase().trim() }).select('+password');
  }

  /* ─────── Find by ID (safe fields) ─────── */
  async findById(userId) {
    return User.findById(userId).select(
      '-password -twoFASecret -backupCodes -activeSessions -loginHistory'
    );
  }

  /* ─────── Create user ─────── */
  async createUser({ email, fullName, password, bio = '', username, req }) {
    const exists = await User.findOne({ email: email.toLowerCase().trim() });
    if (exists) throw new Error('Account with this email already exists');

    if (username) {
      const u = username.toLowerCase().trim();
      const existingU = await User.findOne({ username: u });
      if (existingU) throw new Error('Username already taken');
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      bio: bio || '',
      username: username ? username.toLowerCase().trim() : undefined,
      emailVerified: false,
      lastSeenAt: new Date(),
    });

    return user;
  }

  /* ─────── Login — creates session ─────── */
  async login({ email, password, req }) {
    const user = await this.findByEmail(email);
    if (!user) throw new Error('Invalid email or password');
    if (user.isDeactivated) throw new Error('Account is deactivated');

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) throw new Error('Invalid email or password');

    /* 2FA check */
    if (user.twoFAEnabled) {
      const tempToken = generateToken(user._id, '5m');
      return { requires2FA: true, tempToken, user: null, token: null };
    }

    /* Create session */
    const session = await this.createSession(user._id, req);
    const token = generateToken(user._id);

    await this.updatePresence(user._id, 'available');

    return {
      requires2FA: false,
      user: this.sanitize(user),
      token,
      sessionId: session.id,
    };
  }

  /* ─────── Create session ─────── */
  async createSession(userId, req) {
    const device = getDeviceInfo(req);
    const sessionId = require('crypto').randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await User.findByIdAndUpdate(userId, {
      $push: {
        activeSessions: {
          $each: [{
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
          }],
          $slice: -10,
        },
      },
      $set: {
        lastLoginAt: new Date(),
        lastLoginIp: device.ip,
      },
      $inc: { loginCount: 1 },
    });

    return { id: sessionId, expiresAt };
  }

  /* ─────── Update presence ─────── */
  async updatePresence(userId, presence, lastSeenAt = new Date()) {
    await User.findByIdAndUpdate(userId, { presence, lastSeenAt });
  }

  /* ─────── Sanitize user for client ─────── */
  sanitize(user) {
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
  }

  /* ─────── Log login attempt ─────── */
  async logLoginAttempt(userId, entry) {
    try {
      await User.findByIdAndUpdate(userId, {
        $push: {
          loginHistory: {
            $each: [{ ...entry, timestamp: new Date() }],
            $position: 0,
            $slice: 20,
          },
        },
      });
    } catch (err) {
      logger.warn('[userService.logLoginAttempt]', err.message);
    }
  }

  /* ─────── Trust device ─────── */
  async trustDevice(userId, deviceInfo) {
    await User.findByIdAndUpdate(userId, {
      $addToSet: {
        trustedDevices: {
          id: deviceInfo.deviceId,
          os: deviceInfo.os,
          browser: deviceInfo.browser,
          deviceType: deviceInfo.deviceType,
          trustedAt: new Date(),
        },
      },
    });
  }

  /* ─────── Find many users ─────── */
  async findManyByIds(userIds, select = 'fullName profilePic email') {
    return User.find({ _id: { $in: userIds } }).select(select).lean();
  }

  /* ─────── Search users ─────── */
  async search(query, limit = 20) {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    return User.find({
      isDeactivated: false,
      deletedAt: null,
      $or: [
        { fullName: { $regex: q, $options: 'i' } },
        { username: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
      ],
    })
      .select('fullName username email profilePic bio presence lastSeenAt')
      .limit(limit)
      .lean();
  }

  /* ─────── Block user ─────── */
  async blockUser(userId, targetId) {
    if (userId.toString() === targetId.toString()) {
      throw new Error('Cannot block yourself');
    }
    await User.findByIdAndUpdate(userId, {
      $addToSet: { blockedUsers: targetId },
    });
  }

  async unblockUser(userId, targetId) {
    await User.findByIdAndUpdate(userId, {
      $pull: { blockedUsers: targetId },
    });
  }
}

export default new UserService();