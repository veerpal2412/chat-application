import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9_.]{3,30}$/;
const PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;
const URL_REGEX = /^https?:\/\/.+\..+/;
const SALT_ROUNDS = 10;

const ROLES = ['user', 'moderator', 'admin'];
const SUBSCRIPTION_TIERS = ['free', 'pro', 'premium'];
const PRONOUNS = ['he/him', 'she/her', 'they/them', 'other', ''];

/* ═══════════════════════════════════════════════════════════════════
   SUB-SCHEMAS
   ═══════════════════════════════════════════════════════════════════ */

const trustedDeviceSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    os: { type: String, default: 'Unknown' },
    browser: { type: String, default: 'Unknown' },
    deviceType: { type: String, default: 'Desktop' },
    screen: { type: String, default: '' },
    language: { type: String, default: '' },
    timezone: { type: String, default: 'UTC' },
    trustedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const passkeySchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    publicKey: { type: String, required: true },
    counter: { type: Number, default: 0 },
    deviceName: { type: String, default: 'This device' },
    transports: [{ type: String }],
    createdAt: { type: Date, default: Date.now },
    lastUsedAt: { type: Date, default: null },
  },
  { _id: false }
);

const oauthAccountSchema = new mongoose.Schema(
  {
    providerId: { type: String, required: true },
    email: { type: String, default: '' },
    name: { type: String, default: '' },
    avatar: { type: String, default: '' },
    linkedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const backupCodeSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    usedAt: { type: Date, default: null },
  },
  { _id: false }
);

const loginHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['success', 'failed', 'rate_limited'],
      required: true,
    },
    mode: { type: String, default: 'login' },
    email: { type: String, default: '' },
    error: { type: String, default: '' },
    os: { type: String, default: '' },
    browser: { type: String, default: '' },
    deviceType: { type: String, default: '' },
    ip: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const sessionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    deviceId: { type: String, default: '' },
    os: { type: String, default: 'Unknown' },
    browser: { type: String, default: 'Unknown' },
    deviceType: { type: String, default: 'Desktop' },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    lastActive: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { _id: false }
);

const pushSubscriptionSchema = new mongoose.Schema(
  {
    endpoint: { type: String, required: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
    lastUsedAt: { type: Date, default: null },
  },
  { _id: false }
);

const socialLinksSchema = new mongoose.Schema(
  {
    instagram: { type: String, default: '' },
    twitter: { type: String, default: '' },
    linkedin: { type: String, default: '' },
    github: { type: String, default: '' },
    youtube: { type: String, default: '' },
  },
  { _id: false }
);

const subscriptionSchema = new mongoose.Schema(
  {
    tier: { type: String, enum: SUBSCRIPTION_TIERS, default: 'free' },
    startedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    autoRenew: { type: Boolean, default: false },
    paymentProvider: { type: String, default: '' },
    customerId: { type: String, default: '' },
    subscriptionId: { type: String, default: '' },
  },
  { _id: false }
);

/* ═══════════════════════════════════════════════════════════════════
   MAIN USER SCHEMA
   ═══════════════════════════════════════════════════════════════════ */
const userSchema = new mongoose.Schema(
  {
    /* ─────────────── Core Identity ─────────────── */

    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Please provide a valid email'],
    },

    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [50, 'Name must be under 50 characters'],
    },

    username: {
      type: String,
      lowercase: true,
      trim: true,
      match: [
        USERNAME_REGEX,
        'Username must be 3-30 chars: lowercase letters, numbers, . or _',
      ],
    },

    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false,
    },

    /* ─────────────── Profile ─────────────── */
    profilePic: { type: String, default: '' },

    bio: {
      type: String,
      default: '',
      maxlength: [200, 'Bio must be under 200 characters'],
    },

    phone: {
      type: String,
      default: '',
      validate: {
        validator: (v) => !v || PHONE_REGEX.test(v),
        message: 'Invalid phone number (use E.164 format like +919876543210)',
      },
    },

    location: { type: String, default: '', maxlength: 100 },

    website: {
      type: String,
      default: '',
      validate: {
        validator: (v) => !v || URL_REGEX.test(v),
        message: 'Website must be a valid URL (https://...)',
      },
    },

    pronouns: {
      type: String,
      enum: PRONOUNS,
      default: '',
    },

    birthday: { type: Date, default: null },
    socialLinks: { type: socialLinksSchema, default: () => ({}) },
    interests: [{ type: String, maxlength: 30 }],

    /* ─────────────── Status / Presence ─────────────── */
    statusMessage: {
      type: String,
      default: '',
      maxlength: [80, 'Status must be under 80 characters'],
    },

    statusEmoji: { type: String, default: '' },

    presence: {
      type: String,
      enum: ['available', 'busy', 'away', 'invisible'],
      default: 'available',
    },

    lastSeenAt: { type: Date, default: Date.now, index: true },
    lastActiveDeviceId: { type: String, default: '' },

    /* ─────────────── Security ─────────────── */
    role: { type: String, enum: ROLES, default: 'user' },
    isVerified: { type: Boolean, default: false },
    emailVerified: { type: Boolean, default: false },

    twoFAEnabled: { type: Boolean, default: false },
    twoFASecret: { type: String, default: '', select: false },
    backupCodes: { type: [backupCodeSchema], default: [], select: false },

    loginAlerts: { type: Boolean, default: true },
    recoveryEmail: { type: String, default: '', lowercase: true, trim: true },

    recoveryPhone: {
      type: String,
      default: '',
      validate: {
        validator: (v) => !v || PHONE_REGEX.test(v),
        message: 'Invalid recovery phone',
      },
    },

    passwordResetToken: { type: String, default: '', select: false },
    passwordResetExpires: { type: Date, default: null, select: false },
    passwordChangedAt: { type: Date, default: null },
    lastPasswordResetAt: { type: Date, default: null },

    emailVerifyToken: { type: String, default: '', select: false },
    emailVerifyExpires: { type: Date, default: null, select: false },

    /* ─────────────── Account State ─────────────── */
    isDeactivated: { type: Boolean, default: false },
    deactivatedAt: { type: Date, default: null },
    restoredAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },

    deletedBy: {
      type: String,
      enum: ['self', 'admin', 'system', ''],
      default: '',
    },

    deletionReason: { type: String, default: '', maxlength: 500 },
    onboardingCompleted: { type: Boolean, default: false },

    /* ─────────────── Devices / Auth Methods ─────────────── */
    trustedDevices: { type: [trustedDeviceSchema], default: [] },
    passkeys: { type: [passkeySchema], default: [] },

    oauthAccounts: {
      google: { type: oauthAccountSchema, default: null },
      github: { type: oauthAccountSchema, default: null },
      apple: { type: oauthAccountSchema, default: null },
    },

    pushSubscriptions: { type: [pushSubscriptionSchema], default: [] },

    /* ─────────────── Sessions / Login Info ─────────────── */
    activeSessions: { type: [sessionSchema], default: [], select: false },

    lastLoginAt: { type: Date, default: null },
    lastLoginIp: { type: String, default: '' },
    loginCount: { type: Number, default: 0 },

    loginHistory: {
      type: [loginHistorySchema],
      default: [],
      select: false,
    },

    /* ─────────────── Social / Relations ─────────────── */
    blockedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    mutedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    pinnedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    starredMessages: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Message' }],

    pinnedGroups: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Group' }],
    mutedGroups: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Group' }],
    archivedGroups: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Group' }],

    blockedDomains: [{ type: String, lowercase: true, trim: true }],

    nicknames: { type: Map, of: String, default: {} },
    notes: { type: Map, of: String, default: {} },

    /* ─────────────── Preferences ─────────────── */
    preferences: {
      theme: { type: String, enum: ['dark', 'light', 'auto'], default: 'dark' },
      language: { type: String, default: 'en' },
      timezone: { type: String, default: 'UTC' },
      notifications: {
        sound: { type: Boolean, default: true },
        desktop: { type: Boolean, default: true },
        email: { type: Boolean, default: false },
        push: { type: Boolean, default: true },
      },
    },

    analyticsConsent: {
      granted: { type: Boolean, default: false },
      timestamp: { type: Date, default: null },
    },

    subscription: { type: subscriptionSchema, default: () => ({}) },

    referralCode: { type: String },
    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

/* ═══════════════════════════════════════════════════════════════════
   INDEXES
   ═══════════════════════════════════════════════════════════════════ */
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ username: 1 }, { unique: true, sparse: true });
userSchema.index({ referralCode: 1 }, { unique: true, sparse: true });
userSchema.index({ lastSeenAt: -1 });
userSchema.index({ presence: 1, lastSeenAt: -1 });
userSchema.index({ role: 1 });
userSchema.index({ isDeactivated: 1 });
userSchema.index({ isVerified: 1 });
userSchema.index({ createdAt: -1 });
userSchema.index({ 'subscription.tier': 1 });
userSchema.index({ 'subscription.expiresAt': 1 }, { sparse: true });

/* ═══════════════════════════════════════════════════════════════════
   VIRTUALS
   ═══════════════════════════════════════════════════════════════════ */
userSchema.virtual('initials').get(function () {
  if (!this.fullName) return '?';
  return this.fullName
    .split(' ')
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('');
});

userSchema.virtual('isOnline').get(function () {
  if (this.presence === 'invisible') return false;
  if (!this.lastSeenAt) return false;
  return Date.now() - new Date(this.lastSeenAt).getTime() < 2 * 60 * 1000;
});

userSchema.virtual('isSubscriptionActive').get(function () {
  if (this.subscription?.tier === 'free') return true;
  if (!this.subscription?.expiresAt) return false;
  return new Date(this.subscription.expiresAt) > new Date();
});

userSchema.virtual('age').get(function () {
  if (!this.birthday) return null;
  const ageDiff = Date.now() - new Date(this.birthday).getTime();
  return Math.floor(ageDiff / (1000 * 60 * 60 * 24 * 365.25));
});

/* ═══════════════════════════════════════════════════════════════════
   MIDDLEWARE — SINGLE COMBINED PRE-SAVE HOOK
   All async — no `next` parameter, no next() calls anywhere.
   Safe on Mongoose 6, 7, 8.
   ═══════════════════════════════════════════════════════════════════ */
userSchema.pre('save', async function () {
  /* 1. Hash password if modified */
  if (this.isModified('password')) {
    const salt = await bcrypt.genSalt(SALT_ROUNDS);
    this.password = await bcrypt.hash(this.password, salt);
    this.passwordChangedAt = new Date();
  }

  /* 2. Normalize email / username */
  if (this.email) this.email = this.email.toLowerCase().trim();
  if (this.username) this.username = this.username.toLowerCase().trim();

  /* 3. Cap login history to last 20 */
  if (this.isModified('loginHistory') && this.loginHistory.length > 20) {
    this.loginHistory = this.loginHistory.slice(0, 20);
  }

  /* 4. Cap trusted devices to last 10 */
  if (this.isModified('trustedDevices') && this.trustedDevices.length > 10) {
    this.trustedDevices = this.trustedDevices.slice(0, 10);
  }

  /* 5. Cap push subscriptions to last 5 */
  if (
    this.isModified('pushSubscriptions') &&
    this.pushSubscriptions.length > 5
  ) {
    this.pushSubscriptions = this.pushSubscriptions.slice(-5);
  }

  /* 6. Auto-generate referral code for new users */
  if (this.isNew && !this.referralCode) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    this.referralCode = code;
  }

  /* 7. Track deactivation / restore timestamps */
  if (this.isModified('isDeactivated')) {
    if (this.isDeactivated && !this.deactivatedAt) {
      this.deactivatedAt = new Date();
    } else if (!this.isDeactivated && this.deactivatedAt) {
      this.restoredAt = new Date();
      this.deactivatedAt = null;
    }
  }
});

/* ═══════════════════════════════════════════════════════════════════
   INSTANCE METHODS
   ═══════════════════════════════════════════════════════════════════ */

userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password) {
    const user = await User.findById(this._id).select('+password');
    return bcrypt.compare(candidatePassword, user.password);
  }
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toPublicProfile = function () {
  return {
    _id: this._id,
    email: this.email,
    fullName: this.fullName,
    username: this.username,
    profilePic: this.profilePic,
    bio: this.bio,
    phone: this.phone,
    location: this.location,
    website: this.website,
    pronouns: this.pronouns,
    birthday: this.birthday,
    socialLinks: this.socialLinks,
    interests: this.interests,
    statusMessage: this.statusMessage,
    statusEmoji: this.statusEmoji,
    presence: this.presence,
    lastSeenAt: this.lastSeenAt,
    role: this.role,
    isVerified: this.isVerified,
    twoFAEnabled: this.twoFAEnabled,
    emailVerified: this.emailVerified,
    preferences: this.preferences,
    subscription: this.subscription,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

userSchema.methods.hasBlocked = function (userId) {
  return this.blockedUsers.some((id) => id.equals(userId));
};

userSchema.methods.isDeviceTrusted = function (deviceId) {
  return this.trustedDevices.some((d) => d.id === deviceId);
};

userSchema.methods.isPremium = function () {
  if (this.subscription?.tier === 'free') return false;
  if (!this.subscription?.expiresAt) return false;
  return new Date(this.subscription.expiresAt) > new Date();
};

userSchema.methods.getGroupMemberLimit = function () {
  if (this.subscription?.tier === 'premium') return 1000;
  if (this.subscription?.tier === 'pro') return 500;
  return 100;
};

userSchema.methods.addPushSubscription = function (subscription) {
  if (!subscription?.endpoint) return false;
  this.pushSubscriptions = this.pushSubscriptions.filter(
    (s) => s.endpoint !== subscription.endpoint
  );
  this.pushSubscriptions.push({
    endpoint: subscription.endpoint,
    keys: {
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    },
    userAgent: subscription.userAgent || '',
    createdAt: new Date(),
  });
  return true;
};

userSchema.methods.removePushSubscription = function (endpoint) {
  const before = this.pushSubscriptions.length;
  this.pushSubscriptions = this.pushSubscriptions.filter(
    (s) => s.endpoint !== endpoint
  );
  return before !== this.pushSubscriptions.length;
};

userSchema.methods.getActivePushSubscriptions = function () {
  return this.pushSubscriptions || [];
};

/* ═══════════════════════════════════════════════════════════════════
   STATIC METHODS
   ═══════════════════════════════════════════════════════════════════ */

userSchema.statics.findByEmail = function (email) {
  return this.findOne({ email: email.toLowerCase().trim() }).select('+password');
};

userSchema.statics.findByUsername = function (username) {
  return this.findOne({ username: username.toLowerCase().trim() });
};

userSchema.statics.findByReferralCode = function (code) {
  return this.findOne({ referralCode: code.toUpperCase().trim() });
};

userSchema.statics.findActive = function (query) {
  return this.findOne({
    ...query,
    isDeactivated: false,
    deletedAt: null,
  });
};

userSchema.statics.getOnlineUsers = function () {
  const twoMinAgo = new Date(Date.now() - 2 * 60 * 1000);
  return this.find({
    lastSeenAt: { $gte: twoMinAgo },
    presence: { $ne: 'invisible' },
  }).select('_id fullName profilePic presence');
};

userSchema.statics.search = function (query, limit = 20) {
  const q = query.trim().toLowerCase();
  return this.find({
    $and: [
      { isDeactivated: false, deletedAt: null },
      {
        $or: [
          { fullName: { $regex: q, $options: 'i' } },
          { username: { $regex: q, $options: 'i' } },
          { email: { $regex: q, $options: 'i' } },
        ],
      },
    ],
  })
    .select(
      '_id fullName username email profilePic bio presence lastSeenAt isVerified'
    )
    .limit(limit);
};

userSchema.statics.getVerifiedUsers = function (limit = 50) {
  return this.find({
    isVerified: true,
    isDeactivated: false,
    deletedAt: null,
  })
    .select('_id fullName username profilePic bio')
    .limit(limit)
    .lean();
};

userSchema.statics.getExpiringSubscriptions = function (daysAhead = 7) {
  const cutoff = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return this.find({
    'subscription.tier': { $ne: 'free' },
    'subscription.expiresAt': { $lte: cutoff, $gt: new Date() },
  }).select('_id email fullName subscription');
};

userSchema.statics.getUsersInGroup = function (groupId) {
  return this.find({ pinnedGroups: groupId })
    .select('_id fullName profilePic')
    .lean();
};

/* ═══════════════════════════════════════════════════════════════════
   MODEL
   ═══════════════════════════════════════════════════════════════════ */
const User = mongoose.model('User', userSchema);

export default User;