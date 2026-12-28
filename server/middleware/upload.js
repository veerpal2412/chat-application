import multer from 'multer';
import config from '../lib/config.js';

/* Memory storage — we upload to Cloudinary from buffer */
const storage = multer.memoryStorage();

const createUploader = (maxSize, allowedTypes = null) =>
  multer({
    storage,
    limits: { fileSize: maxSize },
    fileFilter: (req, file, cb) => {
      if (allowedTypes && !allowedTypes.includes(file.mimetype)) {
        return cb(new Error(`File type not allowed: ${file.mimetype}`));
      }
      cb(null, true);
    },
  });

/* Image upload */
export const uploadImage = createUploader(
  config.limits.maxImageSize,
  ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
).single('image');

/* File upload (any) */
export const uploadFile = createUploader(config.limits.maxFileSize).single('file');

/* Audio upload */
export const uploadAudio = createUploader(
  10 * 1024 * 1024,
  ['audio/webm', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/mp4']
).single('audio');

/* Video upload */
export const uploadVideo = createUploader(
  config.limits.maxFileSize,
  ['video/mp4', 'video/webm', 'video/quicktime']
).single('video');

/* Multiple files (up to 10) */
export const uploadMultiple = createUploader(
  config.limits.maxFileSize
).array('files', 10);

/* Avatar upload */
export const uploadAvatar = createUploader(
  config.limits.maxImageSize,
  ['image/jpeg', 'image/png', 'image/webp']
).single('avatar');

/* Helper: convert buffer to base64 data URL */
export const bufferToBase64 = (buffer, mimetype) => {
  return `data:${mimetype};base64,${buffer.toString('base64')}`;
};