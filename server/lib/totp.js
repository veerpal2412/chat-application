import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import config from './config.js';

export const generateSecret = (email) => {
  const secret = speakeasy.generateSecret({
    name: `${config.passkeys.rpName} (${email})`,
    issuer: config.passkeys.rpName,
    length: 32,
  });
  return {
    base32: secret.base32,
    otpauthUrl: secret.otpauth_url,
  };
};

export const generateQrCode = async (otpauthUrl) => {
  try {
    return await QRCode.toDataURL(otpauthUrl, { width: 300, margin: 2 });
  } catch (err) {
    throw new Error('QR code generation failed');
  }
};

export const verifyTotp = (secret, token) => {
  if (!secret || !token) return false;
  try {
    return speakeasy.totp.verify({
      secret,
      encoding: 'base32',
      token: String(token),
      window: 1,
    });
  } catch {
    return false;
  }
};

export const generateBackupCodes = (count = 8) => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes = [];
  for (let i = 0; i < count; i++) {
    let code = '';
    for (let j = 0; j < 10; j++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    codes.push(`${code.slice(0, 5)}-${code.slice(5)}`);
  }
  return codes;
};