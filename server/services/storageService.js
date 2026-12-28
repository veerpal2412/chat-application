import cloudinary from '../lib/cloudinary.js';
import logger from '../lib/logger.js';

class StorageService {
  async uploadImage(base64, folder = 'chatapp/images') {
    try {
      const result = await cloudinary.uploader.upload(base64, {
        folder,
        resource_type: 'image',
        transformation: [{ quality: 'auto:good', fetch_format: 'auto' }],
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
      logger.error('[storage.uploadImage]', err.message);
      throw new Error('Image upload failed');
    }
  }

  async uploadAvatar(base64) {
    try {
      const result = await cloudinary.uploader.upload(base64, {
        folder: 'chatapp/avatars',
        resource_type: 'image',
        transformation: [
          { width: 512, height: 512, crop: 'fill', gravity: 'face', quality: 'auto' },
        ],
      });
      return {
        url: result.secure_url,
        publicId: result.public_id,
      };
    } catch (err) {
      logger.error('[storage.uploadAvatar]', err.message);
      throw new Error('Avatar upload failed');
    }
  }

  async uploadFile(base64, fileName = 'file') {
    try {
      const result = await cloudinary.uploader.upload(base64, {
        folder: 'chatapp/files',
        resource_type: 'raw',
        public_id: `${Date.now()}_${(fileName || 'file').replace(/\.[^.]+$/, '')}`,
      });
      return {
        url: result.secure_url,
        publicId: result.public_id,
        bytes: result.bytes,
      };
    } catch (err) {
      logger.error('[storage.uploadFile]', err.message);
      throw new Error('File upload failed');
    }
  }

  async uploadAudio(base64) {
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
      logger.error('[storage.uploadAudio]', err.message);
      throw new Error('Audio upload failed');
    }
  }

  async uploadVideo(base64) {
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
      logger.error('[storage.uploadVideo]', err.message);
      throw new Error('Video upload failed');
    }
  }

  async delete(publicId, resourceType = 'image') {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
      return true;
    } catch (err) {
      logger.warn('[storage.delete]', err.message);
      return false;
    }
  }

  extractPublicId(url) {
    if (!url) return null;
    const match = url.match(/\/v\d+\/([^/]+(?:\/[^/]+)*)\./);
    return match ? match[1] : null;
  }
}

export default new StorageService();