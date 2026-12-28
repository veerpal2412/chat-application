import config from './config.js';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_REGEX = /^[a-z0-9_.]{3,30}$/;
export const PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;
export const URL_REGEX = /^https?:\/\/.+\..+/;
export const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const isValidEmail = (email) =>
  typeof email === 'string' && EMAIL_REGEX.test(email.trim());

export const isValidUsername = (username) =>
  typeof username === 'string' && USERNAME_REGEX.test(username);

export const isValidPhone = (phone) =>
  typeof phone === 'string' && PHONE_REGEX.test(phone);

export const isValidUrl = (url) =>
  typeof url === 'string' && URL_REGEX.test(url);

export const isValidObjectId = (id) =>
  typeof id === 'string' && OBJECT_ID_REGEX.test(id);

export const isValidPassword = (password) =>
  typeof password === 'string' &&
  password.length >= 6 &&
  password.length <= 100;

export const getPasswordStrength = (pw) => {
  if (!pw) return { score: 0, label: 'Empty', color: 'bg-gray-600', percent: 0 };
  const checks = [
    pw.length >= 8,
    pw.length >= 12,
    /[a-z]/.test(pw) && /[A-Z]/.test(pw),
    /\d/.test(pw),
    /[^a-zA-Z0-9]/.test(pw),
  ];
  const passed = checks.filter(Boolean).length;
  const map = {
    0: { score: 0, label: 'Empty', color: 'bg-gray-600', percent: 0 },
    1: { score: 1, label: 'Weak', color: 'bg-red-500', percent: 25 },
    2: { score: 2, label: 'Fair', color: 'bg-yellow-500', percent: 50 },
    3: { score: 3, label: 'Good', color: 'bg-lime-500', percent: 75 },
    4: { score: 4, label: 'Strong', color: 'bg-emerald-500', percent: 100 },
  };
  return map[Math.min(passed, 4)] || map[0];
};

export const validateEmail = (email) => {
  if (!email) return 'Email is required';
  if (!isValidEmail(email)) return 'Invalid email format';
  return '';
};

export const validateUsername = (username) => {
  if (!username) return 'Username is required';
  if (!isValidUsername(username)) {
    return 'Username must be 3-30 chars: lowercase, numbers, . or _';
  }
  return '';
};

export const validatePassword = (password, { requireStrong = false } = {}) => {
  if (!password) return 'Password is required';
  if (password.length < 6) return 'Password must be at least 6 characters';
  if (password.length > 100) return 'Password too long';
  if (requireStrong) {
    const strength = getPasswordStrength(password);
    if (strength.score < 3) return 'Password too weak';
  }
  return '';
};

export const validateFullName = (name) => {
  if (!name) return 'Full name is required';
  const trimmed = name.trim();
  if (trimmed.length < 2) return 'Name must be at least 2 characters';
  if (trimmed.length > config.limits.maxNameLength) {
    return `Name must be under ${config.limits.maxNameLength} characters`;
  }
  return '';
};

export const validateBio = (bio) => {
  if (!bio) return '';
  if (bio.length > config.limits.maxBioLength) {
    return `Bio must be under ${config.limits.maxBioLength} characters`;
  }
  return '';
};

export const validatePhone = (phone) => {
  if (!phone) return '';
  if (!isValidPhone(phone)) return 'Invalid phone number (use E.164 format)';
  return '';
};

export const validateWebsite = (website) => {
  if (!website) return '';
  if (!isValidUrl(website)) return 'Website must be a valid URL (https://...)';
  return '';
};

export const validateMessage = (text) => {
  if (!text) return '';
  if (text.length > config.limits.maxMessageLength) {
    return `Message too long (max ${config.limits.maxMessageLength})`;
  }
  return '';
};