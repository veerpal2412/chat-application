import jwt from 'jsonwebtoken';
import config from './config.js';

export const generateToken = (userId, expiresIn = config.jwtExpiry) => {
  return jwt.sign({ userId: userId.toString() }, config.jwtSecret, { expiresIn });
};

export const generateRefreshToken = (userId) => {
  return jwt.sign(
    { userId: userId.toString(), type: 'refresh' },
    config.jwtRefreshSecret,
    { expiresIn: config.jwtRefreshExpiry }
  );
};

export const verifyToken = (token) => {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
};

export const verifyRefreshToken = (token) => {
  try {
    return jwt.verify(token, config.jwtRefreshSecret);
  } catch {
    return null;
  }
};

export const decodeToken = (token) => jwt.decode(token);

export const getTokenExpiry = (token) => {
  const decoded = decodeToken(token);
  return decoded?.exp ? decoded.exp * 1000 : null;
};

export const isTokenExpired = (token) => {
  const exp = getTokenExpiry(token);
  return exp ? exp <= Date.now() : true;
};

export const getTokenTtl = (token) => {
  const exp = getTokenExpiry(token);
  return exp ? Math.max(exp - Date.now(), 0) : null;
};