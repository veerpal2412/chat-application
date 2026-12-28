import config from './config.js';
import { sanitizeFileName } from './sanitizers.js';

/* Detect file type from base64 data URL */
export const getFileInfoFromBase64 = (base64) => {
  if (!base64 || typeof base64 !== 'string') return null;
  const match = base64.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;

  const mimeType = match[1];
  const data = match[2];
  const size = Math.floor((data.length * 3) / 4);

  return { mimeType, size, data };
};

/* Validate file size */
export const validateFileSize = (base64, maxBytes = config.limits.maxFileSize) => {
  const info = getFileInfoFromBase64(base64);
  if (!info) return { valid: false, error: 'Invalid file data' };
  if (info.size > maxBytes) {
    const mb = (maxBytes / 1024 / 1024).toFixed(1);
    return { valid: false, error: `File too large (max ${mb} MB)` };
  }
  return { valid: true, size: info.size, mimeType: info.mimeType };
};

/* Validate image */
export const validateImage = (base64) => {
  const info = getFileInfoFromBase64(base64);
  if (!info) return { valid: false, error: 'Invalid image' };
  if (!info.mimeType.startsWith('image/')) {
    return { valid: false, error: 'Not an image file' };
  }
  if (info.size > config.limits.maxImageSize) {
    const mb = (config.limits.maxImageSize / 1024 / 1024).toFixed(1);
    return { valid: false, error: `Image too large (max ${mb} MB)` };
  }
  return { valid: true, size: info.size, mimeType: info.mimeType };
};

/* Validate audio */
export const validateAudio = (base64) => {
  const info = getFileInfoFromBase64(base64);
  if (!info) return { valid: false, error: 'Invalid audio' };
  if (!info.mimeType.startsWith('audio/')) {
    return { valid: false, error: 'Not an audio file' };
  }
  return { valid: true, size: info.size, mimeType: info.mimeType };
};

/* Validate video */
export const validateVideo = (base64) => {
  const info = getFileInfoFromBase64(base64);
  if (!info) return { valid: false, error: 'Invalid video' };
  if (!info.mimeType.startsWith('video/')) {
    return { valid: false, error: 'Not a video file' };
  }
  if (info.size > config.limits.maxFileSize) {
    const mb = (config.limits.maxFileSize / 1024 / 1024).toFixed(1);
    return { valid: false, error: `Video too large (max ${mb} MB)` };
  }
  return { valid: true, size: info.size, mimeType: info.mimeType };
};

/* Get extension from mime type */
export const getExtensionFromMime = (mimeType) => {
  const map = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'audio/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/mp4': 'm4a',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'application/pdf': 'pdf',
  };
  return map[mimeType] || 'bin';
};

/* Prepare filename */
export const prepareFileName = (fileName, mimeType) => {
  const safe = sanitizeFileName(fileName || 'file');
  const ext = getExtensionFromMime(mimeType);
  return safe.includes('.') ? safe : `${safe}.${ext}`;
};