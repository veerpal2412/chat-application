/* Escape HTML special characters */
export const escapeHtml = (str) => {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

/* Strip HTML tags */
export const stripHtml = (str) => {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>/g, '');
};

/* Sanitize message text — remove dangerous scripts */
export const sanitizeMessage = (text) => {
  if (typeof text !== 'string') return '';
  return text
    .replace(/<script[^>]*>.*?<\/script>/gis, '')
    .replace(/<iframe[^>]*>.*?<\/iframe>/gis, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
};

/* Sanitize user profile fields */
export const sanitizeUserInput = (obj) => {
  const out = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (typeof value === 'string') {
      out[key] = stripHtml(value).trim();
    } else {
      out[key] = value;
    }
  }
  return out;
};

/* Sanitize file name */
export const sanitizeFileName = (name) => {
  if (!name) return 'file';
  return name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.+/g, '.')
    .slice(0, 100);
};

/* Extract URLs from text */
export const extractUrls = (text) => {
  if (typeof text !== 'string') return [];
  const regex = /(https?:\/\/[^\s<>"']+)/g;
  return text.match(regex) || [];
};
/* Sanitize message for individual viewer */
export const sanitizeForViewer = (message, viewerId) => {
  if (!message) return null;

  const msg = typeof message.toObject === 'function'
    ? message.toObject()
    : { ...message };

  delete msg.__v;

  if (typeof msg.text === 'string') {
    msg.text = sanitizeMessage(msg.text);
  }

  return msg;
};