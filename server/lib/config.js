import 'dotenv/config';

export const config = {
  // Environment
  env: process.env.NODE_ENV || 'development',
  isDev: (process.env.NODE_ENV || 'development') !== 'production',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 8080,

  // URLs
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  backendUrl: process.env.BACKEND_URL || 'http://localhost:8080',

  // Database
  mongoUri: process.env.MONGO_URI,

  // Auth
  jwtSecret: process.env.JWT_SECRET,
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ||
    (process.env.JWT_SECRET ? process.env.JWT_SECRET + '-refresh' : ''),
  jwtExpiry: process.env.JWT_EXPIRY || '7d',
  jwtRefreshExpiry: process.env.JWT_REFRESH_EXPIRY || '30d',

  // Cloudinary
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },

  // Email
  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },

  // Passkeys
  passkeys: {
    rpId: process.env.RP_ID || 'localhost',
    rpOrigin: process.env.RP_ORIGIN || 'http://localhost:5173',
    rpName: process.env.RP_NAME || 'ChatApp',
  },

  // Redis
  redisUrl: process.env.REDIS_URL || '',

  // App
  appVersion: process.env.APP_VERSION || '1.0.0',

  // Limits
  limits: {
    maxFileSize: Number(process.env.MAX_FILE_SIZE) || 25 * 1024 * 1024,
    maxImageSize: Number(process.env.MAX_IMAGE_SIZE) || 10 * 1024 * 1024,
    maxMessageLength: Number(process.env.MAX_MESSAGE_LENGTH) || 5000,
    maxBioLength: 200,
    maxNameLength: 50,
    maxUsernameLength: 30,
  },

  // Rate limits
  rateLimit: {
    login: { windowMs: 15 * 60 * 1000, max: 10 },
    signup: { windowMs: 60 * 60 * 1000, max: 10 },
    message: { windowMs: 60 * 1000, max: 60 },
    api: { windowMs: 60 * 1000, max: 200 },
  },
};

// Validate critical config
if (!config.mongoUri) throw new Error('❌ MONGO_URI is required in .env');
if (!config.jwtSecret) throw new Error('❌ JWT_SECRET is required in .env');

export default config;