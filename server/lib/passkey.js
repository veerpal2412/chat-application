import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import config from './config.js';

/* In-memory challenge store (use Redis in production) */
const challengeStore = new Map();

export const storeChallenge = (userId, challenge, type) => {
  challengeStore.set(`${type}:${userId}`, {
    challenge,
    timestamp: Date.now(),
  });
};

export const consumeChallenge = (userId, type) => {
  const key = `${type}:${userId}`;
  const data = challengeStore.get(key);
  challengeStore.delete(key);
  if (!data) return null;
  if (Date.now() - data.timestamp > 5 * 60 * 1000) return null; // 5 min
  return data.challenge;
};

export const getPasskeyRegistrationOptions = async (user, existingPasskeys = []) => {
  return generateRegistrationOptions({
    rpName: config.passkeys.rpName,
    rpID: config.passkeys.rpId,
    userID: user._id.toString(),
    userName: user.email,
    userDisplayName: user.fullName,
    timeout: 60000,
    attestationType: 'none',
    excludeCredentials: existingPasskeys.map((pk) => ({
      id: pk.id,
      type: 'public-key',
      transports: pk.transports || [],
    })),
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
  });
};

export const verifyPasskeyRegistration = async (response, expectedChallenge) => {
  return verifyRegistrationResponse({
    response,
    expectedChallenge,
    expectedOrigin: config.passkeys.rpOrigin,
    expectedRPID: config.passkeys.rpId,
  });
};

export const getPasskeyAuthenticationOptions = async (user, passkeys = []) => {
  return generateAuthenticationOptions({
    rpID: config.passkeys.rpId,
    timeout: 60000,
    allowCredentials: passkeys.map((pk) => ({
      id: pk.id,
      type: 'public-key',
      transports: pk.transports || [],
    })),
    userVerification: 'preferred',
  });
};

export const verifyPasskeyAuthentication = async (
  response,
  expectedChallenge,
  storedPasskey
) => {
  return verifyAuthenticationResponse({
    response,
    expectedChallenge,
    expectedOrigin: config.passkeys.rpOrigin,
    expectedRPID: config.passkeys.rpId,
    credential: {
      id: storedPasskey.id,
      publicKey: Buffer.from(storedPasskey.publicKey, 'base64'),
      counter: storedPasskey.counter,
      transports: storedPasskey.transports || [],
    },
  });
};