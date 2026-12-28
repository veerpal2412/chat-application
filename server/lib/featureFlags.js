import cache from './cache.js';

const FLAGS_KEY = 'feature_flags';
const DEFAULT_FLAGS = {
  groupChat: false,
  voiceCalls: false,
  videoCalls: false,
  stories: false,
  reactions: true,
  passkeys: true,
  magicLink: true,
  twoFactor: true,
  fileSharing: true,
  voiceMessages: true,
  messageEdit: true,
  messageDelete: true,
  messageForward: true,
  messageSearch: true,
};

export const getFlags = () => {
  return cache.get(FLAGS_KEY) || DEFAULT_FLAGS;
};

export const setFlags = (newFlags) => {
  const merged = { ...DEFAULT_FLAGS, ...newFlags };
  cache.set(FLAGS_KEY, merged, 5 * 60 * 1000);
  return merged;
};

export const isEnabled = (flag) => {
  const flags = getFlags();
  return Boolean(flags[flag]);
};

export const enableFlag = (flag) => {
  const flags = getFlags();
  flags[flag] = true;
  setFlags(flags);
};

export const disableFlag = (flag) => {
  const flags = getFlags();
  flags[flag] = false;
  setFlags(flags);
};

export const resetFlags = () => {
  setFlags(DEFAULT_FLAGS);
};

export default { getFlags, setFlags, isEnabled, enableFlag, disableFlag, resetFlags };