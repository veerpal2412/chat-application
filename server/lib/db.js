import mongoose from 'mongoose';
import logger from './logger.js';
import config from './config.js';

let isConnected = false;

export const connetDB = async () => {
  if (isConnected) {
    logger.info('[db] Already connected');
    return;
  }

  try {
    mongoose.set('strictQuery', true);

    await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
      minPoolSize: 2,
      retryWrites: true,
    });

    isConnected = true;
    logger.info(`[db] Connected: ${mongoose.connection.host}`);

    mongoose.connection.on('error', (err) => {
      logger.error('[db] Error:', err.message);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('[db] Disconnected');
      isConnected = false;
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('[db] Reconnected');
      isConnected = true;
    });
  } catch (error) {
    logger.error('[db] Connection failed:', error.message);
    throw error;
  }
};

export const disconnectDB = async () => {
  if (!isConnected) return;
  await mongoose.connection.close();
  isConnected = false;
  logger.info('[db] Disconnected manually');
};

export const isDbConnected = () => isConnected;