import { v2 as cloudinary } from 'cloudinary';
import config from './config.js';
import logger from './logger.js';

cloudinary.config({
  cloud_name: config.cloudinary.cloudName,
  api_key: config.cloudinary.apiKey,
  api_secret: config.cloudinary.apiSecret,
  secure: true,
});

/* Upload image with auto-compression */
export const uploadImage = async (base64, options = {}) => {
  try {
    const result = await cloudinary.uploader.upload(base64, {
      folder: options.folder || 'chatapp/images',
      resource_type: 'image',
      transformation: options.transformation || [
        { quality: 'auto:good', fetch_format: 'auto' },
      ],
      ...options.extra,
    });
    return {
      url: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      bytes: result.bytes,
      format: result.format,
    };
  } catch (err) {
    logger.error('[cloudinary] image upload failed:', err.message);
    throw new Error('Image upload failed');
  }
};

/* Upload avatar with square crop */
export const uploadAvatar = async (base64) => {
  return uploadImage(base64, {
    folder: 'chatapp/avatars',
    transformation: [
      { width: 512, height: 512, crop: 'fill', gravity: 'face', quality: 'auto' },
    ],
  });
};

/* Upload audio (voice message) */
export const uploadAudio = async (base64) => {
  try {
    const result = await cloudinary.uploader.upload(base64, {
      folder: 'chatapp/audio',
      resource_type: 'video', // Cloudinary treats audio as video
    });
    return {
      url: result.secure_url,
      publicId: result.public_id,
      duration: result.duration,
      bytes: result.bytes,
    };
  } catch (err) {
    logger.error('[cloudinary] audio upload failed:', err.message);
    throw new Error('Audio upload failed');
  }
};

/* Upload video */
export const uploadVideo = async (base64) => {
  try {
    const result = await cloudinary.uploader.upload(base64, {
      folder: 'chatapp/videos',
      resource_type: 'video',
      transformation: [{ quality: 'auto', fetch_format: 'auto' }],
    });
    return {
      url: result.secure_url,
      publicId: result.public_id,
      duration: result.duration,
      width: result.width,
      height: result.height,
      thumbnail: result.secure_url.replace(/\.(mp4|mov|webm)$/i, '.jpg'),
    };
  } catch (err) {
    logger.error('[cloudinary] video upload failed:', err.message);
    throw new Error('Video upload failed');
  }
};

/* Upload raw file (PDF, ZIP, DOC) */
export const uploadFile = async (base64, fileName = 'file') => {
  try {
    const result = await cloudinary.uploader.upload(base64, {
      folder: 'chatapp/files',
      resource_type: 'raw',
      public_id: `${Date.now()}_${fileName.replace(/\.[^.]+$/, '')}`,
    });
    return {
      url: result.secure_url,
      publicId: result.public_id,
      bytes: result.bytes,
    };
  } catch (err) {
    logger.error('[cloudinary] file upload failed:', err.message);
    throw new Error('File upload failed');
  }
};

/* Delete uploaded asset */
export const deleteAsset = async (publicId, resourceType = 'image') => {
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    return true;
  } catch (err) {
    logger.warn('[cloudinary] delete failed:', err.message);
    return false;
  }
};

/* Extract public ID from URL (for deletion) */
export const extractPublicId = (url) => {
  if (!url) return null;
  const match = url.match(/\/v\d+\/([^/]+(?:\/[^/]+)*)\./);
  return match ? match[1] : null;
};

export default cloudinary;

/* Compatibility wrapper for messageController */
export const uploadToCloudinary = async (base64, options = {}) => {
  const { resourceType = 'image', folder, extra } = options;

  let result;

  if (resourceType === 'image') {
    result = await uploadImage(base64, { folder, extra });
  } else if (resourceType === 'video') {
    result = await cloudinary.uploader.upload(base64, {
      folder: folder || 'chatapp/audio',
      resource_type: 'video',
      ...extra,
    });

    result = {
      secure_url: result.secure_url,
      public_id: result.public_id,
      duration: result.duration,
      width: result.width,
      height: result.height,
      bytes: result.bytes,
    };
  } else if (resourceType === 'raw') {
    result = await cloudinary.uploader.upload(base64, {
      folder: folder || 'chatapp/files',
      resource_type: 'raw',
      ...extra,
    });

    result = {
      secure_url: result.secure_url,
      public_id: result.public_id,
      bytes: result.bytes,
    };
  } else {
    throw new Error('Unsupported Cloudinary resource type');
  }

  return result;
};
