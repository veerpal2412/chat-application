import crypto from 'crypto';
import bcrypt from 'bcryptjs';

/* ─── Hashing ─── */
export const hashPassword = async (password) => {
  return bcrypt.hash(password, 10);
};

export const comparePassword = async (password, hash) => {
  return bcrypt.compare(password, hash);
};

export const hashString = (str) => {
  return crypto.createHash('sha256').update(str).digest('hex');
};

/* ─── Random tokens ─── */
export const generateResetToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

export const generateSessionId = () => {
  return crypto.randomBytes(16).toString('hex');
};

export const generateInviteCode = () => {
  return crypto.randomBytes(6).toString('base64url');
};

export const generateOtp = (length = 6) => {
  const min = 10 ** (length - 1);
  const max = 10 ** length - 1;
  return crypto.randomInt(min, max + 1).toString();
};

export const generateBackupCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 10; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return `${code.slice(0, 5)}-${code.slice(5)}`;
};

/* ─── AES-256 encryption (for sensitive data) ─── */
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

const getEncryptionKey = () => {
  const key = process.env.ENCRYPTION_KEY || 'default-encryption-key-change-in-prod-32b!';
  return crypto.createHash('sha256').update(key).digest();
};

export const encrypt = (text) => {
  if (!text) return '';
  try {
    const iv = crypto.randomBytes(IV_LENGTH);
    const key = getEncryptionKey();
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
  } catch (err) {
    throw new Error('Encryption failed');
  }
};

export const decrypt = (encrypted) => {
  if (!encrypted) return '';
  try {
    const parts = encrypted.split(':');
    if (parts.length !== 3) throw new Error('Invalid format');
    const iv = Buffer.from(parts[0], 'hex');
    const authTag = Buffer.from(parts[1], 'hex');
    const encryptedText = parts[2];
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    throw new Error('Decryption failed');
  }
};

/* ─── Timing-safe comparison ─── */
export const safeEqual = (a, b) => {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};