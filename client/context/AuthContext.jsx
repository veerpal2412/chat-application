import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { io } from 'socket.io-client';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const backendUrl = import.meta.env.VITE_BACKEND_URL;
const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';

const TOKEN_KEY = 'token';
const CSRF_KEY = 'csrfToken';
const DEVICE_ID_KEY = 'deviceId';
const TRUSTED_DEVICES_KEY = 'trustedDevices';
const LOGIN_HISTORY_KEY = 'loginHistory';
const ACTIVITY_LOG_KEY = 'activityLog';
const PREFS_KEY = 'userPrefs';
const PIN_HASH_KEY = 'screenLockPin';
const ANALYTICS_CONSENT_KEY = 'analyticsConsent';

const SESSION_WARN_MS = 60 * 1000;
const SESSION_WARN2_MS = 30 * 1000;
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const AUTO_LOCK_MS = 5 * 60 * 1000;
const REFRESH_ENDPOINT = '/api/auth/refresh';
const BROADCAST_CHANNEL = 'auth-sync';
const MAX_LOGIN_HISTORY = 20;
const MAX_ACTIVITY_LOG = 100;
const RATE_LIMIT_WINDOW = 60 * 1000;
const RATE_LIMIT_MAX = 5;

axios.defaults.baseURL = backendUrl;
axios.defaults.timeout = 15000;

export const AuthContext = createContext(null);

/* ═══════════════════════════════════════════════════════════════════
   UTILS
   ═══════════════════════════════════════════════════════════════════ */
const getErrorMessage = (error, fallback = 'Something went wrong') =>
  error?.response?.data?.message ||
  error?.response?.data?.error ||
  error?.message ||
  fallback;

const decodeJwt = (token) => {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
};

const getTokenTtl = (token) => {
  if (!token) return null;
  const decoded = decodeJwt(token);
  if (!decoded?.exp) return null;
  return decoded.exp * 1000 - Date.now();
};

const isTokenExpired = (token) => {
  if (!token) return true;
  const ttl = getTokenTtl(token);
  return ttl === null || ttl <= 0;
};

const safeReadLS = (key, fallback = null) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const safeWriteLS = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

/* ─────────── Device Fingerprint ─────────── */
const generateDeviceId = () => {
  const parts = [
    navigator.userAgent || '',
    navigator.language || '',
    navigator.platform || '',
    `${screen.width}x${screen.height}`,
    screen.colorDepth,
    new Date().getTimezoneOffset(),
    navigator.hardwareConcurrency || 0,
  ];
  const raw = parts.join('|');
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash << 5) - hash + raw.charCodeAt(i);
    hash |= 0;
  }
  return `dev_${Math.abs(hash).toString(36)}_${Date.now().toString(36)}`;
};

const getDeviceId = () => {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = generateDeviceId();
    try {
      localStorage.setItem(DEVICE_ID_KEY, id);
    } catch {}
  }
  return id;
};

const getDeviceInfo = () => {
  const ua = navigator.userAgent;
  let os = 'Unknown';
  if (/Windows/.test(ua)) os = 'Windows';
  else if (/Mac/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad/.test(ua)) os = 'iOS';

  let browser = 'Unknown';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/Chrome\//.test(ua) && !/Edg/.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua) && !/Chrome/.test(ua)) browser = 'Safari';

  let deviceType = 'Desktop';
  if (/Mobi|Android|iPhone/.test(ua)) deviceType = 'Mobile';
  else if (/iPad|Tablet/.test(ua)) deviceType = 'Tablet';

  return {
    id: getDeviceId(),
    os,
    browser,
    deviceType,
    userAgent: ua,
    screen: `${screen.width}×${screen.height}`,
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
};

/* ─────────── Validation ─────────── */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9_.]{3,30}$/;

const validateEmail = (email) => {
  if (!email) return 'Email is required';
  if (!EMAIL_REGEX.test(email.trim())) return 'Invalid email format';
  return '';
};

const validateUsername = (username) => {
  if (!username) return 'Username is required';
  if (!USERNAME_REGEX.test(username)) return '3-30 chars: lowercase, numbers, . or _';
  return '';
};

const getPasswordStrength = (pw) => {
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

/* ─────────── PIN Hashing ─────────── */
const hashPin = async (pin) => {
  try {
    const data = new TextEncoder().encode(`${pin}:${getDeviceId()}`);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    let h = 0;
    for (let i = 0; i < pin.length; i++) {
      h = (h << 5) - h + pin.charCodeAt(i);
      h |= 0;
    }
    return String(Math.abs(h));
  }
};

/* ─────────── Profile completeness ─────────── */
const computeProfileCompleteness = (user) => {
  if (!user) return { score: 0, missing: ['all'], breakdown: {} };
  const checks = {
    fullname: Boolean(user.fullname?.trim()),
    email: Boolean(user.email?.trim()),
    profilePic: Boolean(user.profilePic),
    bio: Boolean(user.bio?.trim() && user.bio.trim().length >= 10),
    username: Boolean(user.username?.trim()),
    phone: Boolean(user.phone?.trim()),
    location: Boolean(user.location?.trim()),
  };
  const missing = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([key]) => key);
  const total = Object.keys(checks).length;
  const done = total - missing.length;
  return {
    score: Math.round((done / total) * 100),
    missing,
    breakdown: checks,
  };
};

/* ─────────── Base64url helpers for WebAuthn ─────────── */
const base64urlToBuffer = (base64url) => {
  const padding = '='.repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) buffer[i] = raw.charCodeAt(i);
  return buffer.buffer;
};

const bufferToBase64url = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/* ─────────── Compare versions (semver) ─────────── */
const compareVersions = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
};

const getTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
};

/* ═══════════════════════════════════════════════════════════════════
   AXIOS INTERCEPTORS
   ═══════════════════════════════════════════════════════════════════ */
let interceptorsInstalled = false;
let onUnauthorized = null;

const installAxiosInterceptors = () => {
  if (interceptorsInstalled) return;
  interceptorsInstalled = true;

  axios.interceptors.request.use(
    (config) => {
      config.headers = config.headers || {};
      const tok = localStorage.getItem(TOKEN_KEY);
      if (tok && !config.headers['token']) config.headers['token'] = tok;

      const method = (config.method || 'get').toLowerCase();
      if (['post', 'put', 'delete', 'patch'].includes(method)) {
        const csrf = localStorage.getItem(CSRF_KEY);
        if (csrf) config.headers['x-csrf-token'] = csrf;
      }
      config.headers['x-device-id'] = getDeviceId();
      config.headers['x-app-version'] = APP_VERSION;
      return config;
    },
    (error) => Promise.reject(error)
  );

  axios.interceptors.response.use(
    (response) => {
      const csrf = response?.headers?.['x-csrf-token'] || response?.data?.csrfToken;
      if (csrf) localStorage.setItem(CSRF_KEY, csrf);
      return response;
    },
    (error) => {
      const status = error?.response?.status;
      const url = error?.config?.url || '';
      const isAuthEndpoint =
        url.includes('/api/auth/login') ||
        url.includes('/api/auth/signup') ||
        url.includes('/api/auth/check') ||
        url.includes('/api/auth/refresh') ||
        url.includes('/api/auth/forgot-password') ||
        url.includes('/api/auth/verify-otp') ||
        url.includes('/api/auth/send-otp') ||
        url.includes('/api/auth/magic');

      if (status === 401 && !isAuthEndpoint && onUnauthorized) onUnauthorized();
      return Promise.reject(error);
    }
  );
};

/* ═══════════════════════════════════════════════════════════════════
   PROVIDER
   ═══════════════════════════════════════════════════════════════════ */
export const AuthProvider = ({
  children,
  idleTimeoutMs = IDLE_TIMEOUT_MS,
  autoLockMs = AUTO_LOCK_MS,
  enableRefresh = true,
  enableAutoLock = true,
  enableVersionCheck = false,
  enableMaintenanceMode = false,
  enableFeatureFlags = false,
}) => {
  /* ---------- State ---------- */
  const [token, setToken] = useState(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (!stored || isTokenExpired(stored)) {
      try { localStorage.removeItem(TOKEN_KEY); } catch {}
      return null;
    }
    return stored;
  });

  const [authUser, setAuthUser] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [socket, setSocket] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [lastError, setLastError] = useState(null);

  const [isLocked, setIsLocked] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [twoFAEnabled, setTwoFAEnabled] = useState(false);
  const [trustedDevices, setTrustedDevices] = useState(() => safeReadLS(TRUSTED_DEVICES_KEY, []));
  const [loginHistory, setLoginHistory] = useState(() => safeReadLS(LOGIN_HISTORY_KEY, []));
  const [activityLog, setActivityLog] = useState(() => safeReadLS(ACTIVITY_LOG_KEY, []));
  const [preferences, setPreferences] = useState(() =>
    safeReadLS(PREFS_KEY, {
      theme: 'dark',
      language: 'en',
      timezone: getTimezone(),
      notificationsEnabled: true,
    })
  );
  const [notificationPermission, setNotificationPermission] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [rateLimitState, setRateLimitState] = useState({ attempts: [], blockedUntil: 0 });
  const [networkQuality, setNetworkQuality] = useState('unknown');

  const [featureFlags, setFeatureFlags] = useState({});
  const [maintenance, setMaintenance] = useState({ active: false, message: '', until: null });
  const [clientUpdate, setClientUpdate] = useState({
    required: false,
    latestVersion: APP_VERSION,
    url: '',
  });
  const [analyticsConsent, setAnalyticsConsent] = useState(() =>
    safeReadLS(ANALYTICS_CONSENT_KEY, null)
  );
  const [announcements, setAnnouncements] = useState([]);
  const [linkedAccounts, setLinkedAccounts] = useState([]);
  const [backupCodes, setBackupCodes] = useState({ codes: [], generatedAt: null });
  const [passkeys, setPasskeys] = useState([]);
  const [suspiciousActivity, setSuspiciousActivity] = useState(null);
  const [debugMode, setDebugMode] = useState(false);
  const [timezoneChanged, setTimezoneChanged] = useState(false);
  const [sessionExtendPrompt, setSessionExtendPrompt] = useState(false);
  const [loginIp, setLoginIp] = useState(null);

  /* ---------- Refs ---------- */
  const socketRef = useRef(null);
  const expiryTimerRef = useRef(null);
  const warnTimerRef = useRef(null);
  const warn2TimerRef = useRef(null);
  const warnedRef = useRef(false);
  const idleTimerRef = useRef(null);
  const autoLockTimerRef = useRef(null);
  const broadcastRef = useRef(null);
  const refreshingRef = useRef(false);
  const authUserRef = useRef(null);
  const scheduleExpiryRef = useRef(null);
  const clearSessionRef = useRef(null);
  const extendSessionRef = useRef(null);
  const pingTimerRef = useRef(null);
  const tzTimerRef = useRef(null);
  const maintenanceTimerRef = useRef(null);
  const lastKnownTzRef = useRef(getTimezone());
  const checkingAuthRef = useRef(false);   // ← ADD: prevents double checkAuth

  useEffect(() => {
    authUserRef.current = authUser;
  }, [authUser]);

  const deviceInfo = useMemo(() => getDeviceInfo(), []);

  /* ═══════════════════════════════════════════════════════════════
     DEBUG
     ═══════════════════════════════════════════════════════════════ */
  const debugLog = useCallback(
    (...args) => {
      if (debugMode) console.log('[auth-debug]', ...args);
    },
    [debugMode]
  );

  const toggleDebugMode = useCallback(() => {
    setDebugMode((v) => {
      toast(v ? 'Debug mode off' : 'Debug mode ON', { icon: '🐛' });
      return !v;
    });
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     ACTIVITY LOG
     ═══════════════════════════════════════════════════════════════ */
  const logActivity = useCallback(
    (action, meta = {}) => {
      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        action,
        meta,
        timestamp: new Date().toISOString(),
        deviceId: deviceInfo.id,
      };
      setActivityLog((prev) => {
        const next = [entry, ...prev].slice(0, MAX_ACTIVITY_LOG);
        safeWriteLS(ACTIVITY_LOG_KEY, next);
        return next;
      });
      if (debugMode) console.log('[auth-activity]', action, meta);
    },
    [deviceInfo.id, debugMode]
  );

  const addToLoginHistory = useCallback(
    (entry) => {
      const full = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        deviceInfo: {
          os: deviceInfo.os,
          browser: deviceInfo.browser,
          deviceType: deviceInfo.deviceType,
        },
        ...entry,
      };
      setLoginHistory((prev) => {
        const next = [full, ...prev].slice(0, MAX_LOGIN_HISTORY);
        safeWriteLS(LOGIN_HISTORY_KEY, next);
        return next;
      });
    },
    [deviceInfo]
  );

  /* ═══════════════════════════════════════════════════════════════
     BROADCAST
     ═══════════════════════════════════════════════════════════════ */
  const broadcast = useCallback((type, payload) => {
    try {
      broadcastRef.current?.postMessage({ type, payload });
    } catch {}
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     SOCKET
     ═══════════════════════════════════════════════════════════════ */
  const disconnectSocket = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.off();
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setSocket(null);
    setOnlineUsers([]);
    setIsSocketConnected(false);
    setReconnectAttempt(0);
  }, []);

  const connectSocket = useCallback(
    (userData) => {
      if (!userData?._id) return;

      /* Skip if existing socket is healthy (connected OR mid-handshake) */
      if (socketRef.current) {
        if (socketRef.current.connected) return;
        if (socketRef.current.active) return;      // connecting / reconnecting
        socketRef.current.off();
        socketRef.current.disconnect();
        socketRef.current = null;
      }

      const liveToken = localStorage.getItem(TOKEN_KEY) || '';

      const newSocket = io(backendUrl, {
        query: {
          userId: userData._id,
          deviceId: deviceInfo.id,
          token: liveToken,                        // backend query se bhi padh sakta hai
        },
        auth: { token: liveToken },                // socket.io v4 standard
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 15,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 8000,
        randomizationFactor: 0.5,
        timeout: 10000,
      });

      newSocket.on('connect', () => {
        if (import.meta.env.DEV) {
          console.log('[socket] connected:', newSocket.id);
        }
        setIsSocketConnected(true);
        setReconnectAttempt(0);
        newSocket.emit('getOnlineUsers');
      });

      newSocket.on('disconnect', (reason) => {
        setIsSocketConnected(false);
        setOnlineUsers([]);
        if (reason === 'io client disconnect') newSocket.disconnect();
      });

      newSocket.on('connect_error', (err) => {
        setIsSocketConnected(false);
        setReconnectAttempt((n) => n + 1);
        if (import.meta.env.DEV) {
          console.warn('[socket] connect_error:', err.message);
        }
      });

      newSocket.on('reconnect_attempt', (attempt) => setReconnectAttempt(attempt));

      newSocket.on('getOnlineUsers', (userIds) => {
        setOnlineUsers(Array.isArray(userIds) ? userIds : []);
      });

      newSocket.on('forceLogout', ({ reason } = {}) => {
        toast.error(reason || 'Session ended from another device');
        clearSessionRef.current?.(false);
      });

      newSocket.on('featureFlags', (flags) => {
        setFeatureFlags(flags || {});
        broadcast('feature-flags-updated', flags);
      });

      newSocket.on('maintenance', (info) => {
        setMaintenance({
          active: Boolean(info?.active),
          message: info?.message || '',
          until: info?.until || null,
        });
      });

      newSocket.on('announcement', (announcement) => {
        if (!announcement?.id) return;
        setAnnouncements((prev) => {
          if (prev.some((a) => a.id === announcement.id)) return prev;
          return [announcement, ...prev].slice(0, 5);
        });
      });

      newSocket.on('suspiciousActivity', (info) => {
        setSuspiciousActivity(info);
        toast.error(`⚠️ Suspicious activity: ${info?.message || 'Review your account'}`);
      });

      socketRef.current = newSocket;
      setSocket(newSocket);
    },
    [deviceInfo.id, broadcast]
  );

  /* ═══════════════════════════════════════════════════════════════
     TOKEN / SESSION
     ═══════════════════════════════════════════════════════════════ */
  const clearExpiryTimers = useCallback(() => {
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
    if (warnTimerRef.current) {
      clearTimeout(warnTimerRef.current);
      warnTimerRef.current = null;
    }
    if (warn2TimerRef.current) {
      clearTimeout(warn2TimerRef.current);
      warn2TimerRef.current = null;
    }
    warnedRef.current = false;
    setSessionExtendPrompt(false);
  }, []);

  const clearSession = useCallback(
    (notify = false) => {
      clearExpiryTimers();
      try {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(CSRF_KEY);
      } catch {}
      setToken(null);
      setAuthUser(null);
      setOnlineUsers([]);
      setSessions([]);
      setIsLocked(false);
      setTwoFAEnabled(false);
      setLinkedAccounts([]);
      setSuspiciousActivity(null);
      delete axios.defaults.headers.common['token'];
      disconnectSocket();

      if (notify) toast.error('Your session has expired. Please log in again.');
      broadcast('session-expired');
      logActivity('session_cleared', { notify });
    },
    [clearExpiryTimers, disconnectSocket, broadcast, logActivity]
  );

  useEffect(() => {
    clearSessionRef.current = clearSession;
  }, [clearSession]);

  const tryRefreshToken = useCallback(async () => {
    if (!enableRefresh || refreshingRef.current) return false;
    refreshingRef.current = true;
    try {
      const { data } = await axios.post(
        REFRESH_ENDPOINT,
        {},
        { validateStatus: (s) => s < 500 }
      );
      if (data?.success && data?.token) {
        localStorage.setItem(TOKEN_KEY, data.token);
        setToken(data.token);
        axios.defaults.headers.common['token'] = data.token;

        /* ───── Socket ko naye token se update karo ───── */
        if (socketRef.current) {
          socketRef.current.auth = { token: data.token };
          // Agar disconnected hai to naye token ke saath reconnect
          if (!socketRef.current.connected && !socketRef.current.active) {
            socketRef.current.connect();
          }
        }

        scheduleExpiryRef.current?.(data.token);
        broadcast('token-refreshed', { token: data.token });
        logActivity('token_refreshed');
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      refreshingRef.current = false;
    }
  }, [enableRefresh, broadcast, logActivity]);

  const extendSession = useCallback(async () => {
    try {
      const ok = await tryRefreshToken();
      if (ok) {
        setSessionExtendPrompt(false);
        toast.success('Session extended');
        logActivity('session_extended');
      } else {
        toast.error('Could not extend session');
      }
    } catch {
      toast.error('Could not extend session');
    }
  }, [tryRefreshToken, logActivity]);

  useEffect(() => {
    extendSessionRef.current = extendSession;
  }, [extendSession]);

  const scheduleExpiry = useCallback(
    (newToken) => {
      clearExpiryTimers();
      if (!newToken) return;

      const ttl = getTokenTtl(newToken);
      if (ttl === null) return;
      if (ttl <= 0) {
        clearSession(true);
        return;
      }

      const warnIn = ttl - SESSION_WARN_MS;
      if (warnIn > 0) {
        warnTimerRef.current = setTimeout(() => {
          if (warnedRef.current || document.hidden) return;
          warnedRef.current = true;
          setSessionExtendPrompt(true);
          toast('Session expires in 1 minute — extend?', {
            icon: '⚠️',
            duration: 10000,
            action: { label: 'Extend', onClick: () => extendSessionRef.current?.() },
          });
        }, warnIn);
      }

      const warn2In = ttl - SESSION_WARN2_MS;
      if (warn2In > 0) {
        warn2TimerRef.current = setTimeout(() => {
          if (document.hidden) return;
          toast('Session expires in 30 seconds!', { icon: '🚨', duration: 5000 });
        }, warn2In);
      }

      expiryTimerRef.current = setTimeout(
        async () => {
          const refreshed = await tryRefreshToken();
          if (!refreshed) clearSession(true);
        },
        Math.max(ttl - 5000, 0)
      );
    },
    [clearExpiryTimers, clearSession, tryRefreshToken]
  );

  useEffect(() => {
    scheduleExpiryRef.current = scheduleExpiry;
  }, [scheduleExpiry]);

  /* ═══════════════════════════════════════════════════════════════
     IDLE / AUTOLOCK
     ═══════════════════════════════════════════════════════════════ */
  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (!authUserRef.current) return;
    idleTimerRef.current = setTimeout(() => {
      if (!authUserRef.current) return;
      clearSession(false);
      toast.error('Logged out due to inactivity.');
      logActivity('idle_logout');
    }, idleTimeoutMs);
  }, [idleTimeoutMs, clearSession, logActivity]);

  const resetAutoLockTimer = useCallback(() => {
    if (autoLockTimerRef.current) clearTimeout(autoLockTimerRef.current);
    if (!enableAutoLock || !authUserRef.current || isLocked) return;
    if (!localStorage.getItem(PIN_HASH_KEY)) return;
    autoLockTimerRef.current = setTimeout(() => {
      if (!authUserRef.current) return;
      setIsLocked(true);
      broadcast('lock');
      logActivity('auto_locked');
    }, autoLockMs);
  }, [autoLockMs, enableAutoLock, isLocked, broadcast, logActivity]);

  useEffect(() => {
    if (!authUser || !idleTimeoutMs) return;
    const events = ['mousedown', 'keydown', 'touchstart', 'scroll', 'visibilitychange'];
    let lastReset = 0;
    const handler = () => {
      const now = Date.now();
      if (now - lastReset < 1000) return;
      lastReset = now;
      resetIdleTimer();
      resetAutoLockTimer();
    };
    events.forEach((ev) => window.addEventListener(ev, handler, { passive: true }));
    resetIdleTimer();
    resetAutoLockTimer();
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handler));
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (autoLockTimerRef.current) clearTimeout(autoLockTimerRef.current);
    };
  }, [authUser, idleTimeoutMs, resetIdleTimer, resetAutoLockTimer]);

  /* ═══════════════════════════════════════════════════════════════
     BROADCAST RECEIVER
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(BROADCAST_CHANNEL);
    broadcastRef.current = channel;

    channel.onmessage = (e) => {
      const { type, payload } = e.data || {};
      if (type === 'logout' || type === 'session-expired') {
        clearSessionRef.current?.(false);
      } else if (type === 'token-refreshed' && payload?.token) {
        localStorage.setItem(TOKEN_KEY, payload.token);
        setToken(payload.token);
      } else if (type === 'lock') setIsLocked(true);
      else if (type === 'unlock') setIsLocked(false);
      else if (type === 'preferences-updated' && payload) {
        setPreferences((prev) => ({ ...prev, ...payload }));
      } else if (type === 'feature-flags-updated' && payload) {
        setFeatureFlags(payload);
      }
    };

    return () => {
      channel.close();
      broadcastRef.current = null;
    };
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     SESSION CHECK (REWRITTEN — with guard)
     ═══════════════════════════════════════════════════════════════ */
  const checkAuth = useCallback(
    async ({ silent = false } = {}) => {
      /* Guard — ek time pe ek hi checkAuth chale */
      if (checkingAuthRef.current) return;

      const stored = localStorage.getItem(TOKEN_KEY);
      if (!stored) {
        setIsLoading(false);
        return;
      }

      checkingAuthRef.current = true;
      setIsLoading(true);

      try {
        if (isTokenExpired(stored)) {
          const refreshed = await tryRefreshToken();
          if (!refreshed) {
            clearSession(false);
            return;
          }
        }

        const activeToken = localStorage.getItem(TOKEN_KEY);
        axios.defaults.headers.common['token'] = activeToken;

        const attempt = async (n = 0) => {
          try {
            const { data } = await axios.get('/api/auth/check');
            if (data.success) {
              const user = data.userData || data.user;
              if (!user) {
                clearSession(false);
                return;
              }
              setAuthUser(user);
              setToken(activeToken);
              setLastError(null);
              setTwoFAEnabled(Boolean(user.twoFAEnabled));
              if (data.featureFlags) setFeatureFlags(data.featureFlags);
              if (data.maintenance) setMaintenance(data.maintenance);
              if (data.loginIp) setLoginIp(data.loginIp);
              connectSocket(user);
              scheduleExpiry(activeToken);
              logActivity('session_restored');
            } else {
              clearSession(false);
            }
          } catch (error) {
            const status = error?.response?.status;
            if (status === 401 || status === 403) {
              clearSession(false);
              return;
            }
            if (n < 1) {
              await new Promise((r) => setTimeout(r, 1500));
              return attempt(n + 1);
            }
            setLastError(getErrorMessage(error, 'Session check failed'));
            if (!silent) toast.error(getErrorMessage(error, 'Session check failed'));
          }
        };

        await attempt();
      } finally {
        checkingAuthRef.current = false;
        setIsLoading(false);
      }
    },
    [clearSession, connectSocket, scheduleExpiry, tryRefreshToken, logActivity]
  );

  /* ═══════════════════════════════════════════════════════════════
     RATE LIMIT
     ═══════════════════════════════════════════════════════════════ */
  const checkRateLimit = useCallback(() => {
    const now = Date.now();
    if (rateLimitState.blockedUntil > now) {
      const secs = Math.ceil((rateLimitState.blockedUntil - now) / 1000);
      return { allowed: false, message: `Too many attempts. Try again in ${secs}s.` };
    }
    const recent = rateLimitState.attempts.filter((t) => now - t < RATE_LIMIT_WINDOW);
    if (recent.length >= RATE_LIMIT_MAX) {
      const blockedUntil = now + RATE_LIMIT_WINDOW;
      setRateLimitState({ attempts: recent, blockedUntil });
      return { allowed: false, message: 'Too many attempts. Try again in 60s.' };
    }
    return { allowed: true };
  }, [rateLimitState]);

  const recordFailedAttempt = useCallback(() => {
    const now = Date.now();
    setRateLimitState((prev) => ({
      attempts: [...prev.attempts.filter((t) => now - t < RATE_LIMIT_WINDOW), now],
      blockedUntil: prev.blockedUntil,
    }));
  }, []);

  const resetRateLimit = useCallback(() => {
    setRateLimitState({ attempts: [], blockedUntil: 0 });
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     PUBLIC API — AUTH
     ═══════════════════════════════════════════════════════════════ */
  const login = useCallback(
    async (state, credentials) => {
      if (state === 'login') {
        const rl = checkRateLimit();
        if (!rl.allowed) {
          const err = new Error(rl.message);
          setLastError(rl.message);
          addToLoginHistory({ status: 'rate_limited', email: credentials?.email });
          throw err;
        }
      }

      try {
        const payload = {
          ...credentials,
          deviceId: deviceInfo.id,
          timezone: getTimezone(),
        };

        const { data } = await axios.post(`/api/auth/${state}`, payload);

        if (!data.success) throw new Error(data.message || 'Authentication failed');
        if (!data.token) throw new Error('Server did not return an authentication token');

        const user = data.userData || data.user;
        if (!user) throw new Error('Server did not return user data');

        axios.defaults.headers.common['token'] = data.token;
        localStorage.setItem(TOKEN_KEY, data.token);
        setToken(data.token);
        setAuthUser(user);
        setTwoFAEnabled(Boolean(user.twoFAEnabled));
        setLastError(null);
        resetRateLimit();
        if (data.loginIp) setLoginIp(data.loginIp);
        connectSocket(user);
        scheduleExpiry(data.token);

        addToLoginHistory({ status: 'success', email: credentials?.email, mode: state });
        logActivity('login', { mode: state });

        toast.success(data.message || 'Logged in successfully');
        return data;
      } catch (error) {
        const msg = getErrorMessage(error, 'Authentication failed');
        setLastError(msg);
        if (state === 'login') {
          recordFailedAttempt();
          addToLoginHistory({ status: 'failed', email: credentials?.email, error: msg });
        }
        throw new Error(msg);
      }
    },
    [
      connectSocket,
      scheduleExpiry,
      checkRateLimit,
      recordFailedAttempt,
      resetRateLimit,
      deviceInfo.id,
      addToLoginHistory,
      logActivity,
    ]
  );

  const signup = useCallback((credentials) => login('signup', credentials), [login]);

  const logout = useCallback(async () => {
    try {
      await axios.post('/api/auth/logout', { deviceId: deviceInfo.id }, { timeout: 3000 });
    } catch {}
    logActivity('logout');
    clearSession(false);
    broadcast('logout');
    toast.success('Logged out successfully');
  }, [clearSession, broadcast, deviceInfo.id, logActivity]);

  const logoutAll = useCallback(async () => {
    try {
      await axios.post('/api/auth/logout-all', {}, { timeout: 3000 });
    } catch {}
    logActivity('logout_all');
    clearSession(false);
    broadcast('logout');
    toast.success('Logged out from all devices');
  }, [clearSession, broadcast, logActivity]);

  const updateProfile = useCallback(
    async (body) => {
      try {
        const { data } = await axios.put('/api/auth/update-profile', body);
        if (!data.success) throw new Error(data.message || 'Profile update failed');
        setAuthUser(data.user || data.userData);
        toast.success('Profile updated successfully');
        logActivity('profile_updated');
        return data;
      } catch (error) {
        const msg = getErrorMessage(error, 'Profile update failed');
        setLastError(msg);
        throw new Error(msg);
      }
    },
    [logActivity]
  );

  const refreshSession = useCallback(async () => {
    await checkAuth({ silent: true });
  }, [checkAuth]);

  /* ═══════════════════════════════════════════════════════════════
     PASSWORD
     ═══════════════════════════════════════════════════════════════ */
  const changePassword = useCallback(
    async ({ currentPassword, newPassword }) => {
      try {
        const { data } = await axios.put('/api/auth/change-password', {
          currentPassword,
          newPassword,
        });
        if (!data.success) throw new Error(data.message || 'Password change failed');
        toast.success('Password changed successfully');
        logActivity('password_changed');
        return data;
      } catch (error) {
        const msg = getErrorMessage(error, 'Password change failed');
        setLastError(msg);
        throw new Error(msg);
      }
    },
    [logActivity]
  );

  const forgotPassword = useCallback(
    async (email) => {
      const emailErr = validateEmail(email);
      if (emailErr) throw new Error(emailErr);
      try {
        const { data } = await axios.post('/api/auth/forgot-password', {
          email: email.trim(),
        });
        toast.success('Reset link sent — check your email');
        logActivity('forgot_password', { email });
        return data;
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Could not send reset link'));
      }
    },
    [logActivity]
  );

  /* ═══════════════════════════════════════════════════════════════
     2FA
     ═══════════════════════════════════════════════════════════════ */
  const setup2FA = useCallback(async () => {
    try {
      const { data } = await axios.post('/api/auth/2fa/setup');
      if (!data.success) throw new Error(data.message || '2FA setup failed');
      return {
        secret: data.secret,
        qrCode: data.qrCode,
        backupCodes: data.backupCodes,
      };
    } catch (error) {
      throw new Error(getErrorMessage(error, '2FA setup failed'));
    }
  }, []);

  const verify2FA = useCallback(
    async (code) => {
      try {
        const { data } = await axios.post('/api/auth/2fa/verify', { code });
        if (!data.success) throw new Error(data.message || 'Invalid code');
        setTwoFAEnabled(true);
        toast.success('2FA enabled');
        logActivity('2fa_enabled');
        return data;
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Verification failed'));
      }
    },
    [logActivity]
  );

  const disable2FA = useCallback(
    async (password) => {
      try {
        const { data } = await axios.post('/api/auth/2fa/disable', { password });
        if (!data.success) throw new Error(data.message || '2FA disable failed');
        setTwoFAEnabled(false);
        toast.success('2FA disabled');
        logActivity('2fa_disabled');
        return data;
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Could not disable 2FA'));
      }
    },
    [logActivity]
  );

  const generateBackupCodes = useCallback(
    async (password) => {
      try {
        const { data } = await axios.post('/api/auth/2fa/backup-codes', { password });
        if (!data.success) throw new Error(data.message || 'Could not generate codes');
        setBackupCodes({
          codes: data.codes || [],
          generatedAt: new Date().toISOString(),
        });
        logActivity('backup_codes_generated');
        return data.codes || [];
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Could not generate backup codes'));
      }
    },
    [logActivity]
  );

  const verifyBackupCode = useCallback(
    async (code) => {
      try {
        const { data } = await axios.post('/api/auth/2fa/verify-backup', { code });
        if (!data.success) throw new Error(data.message || 'Invalid backup code');
        logActivity('backup_code_used');
        return data;
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Invalid backup code'));
      }
    },
    [logActivity]
  );

  const downloadBackupCodes = useCallback(() => {
    if (backupCodes.codes.length === 0) {
      toast.error('No backup codes to download');
      return;
    }
    const content = [
      '═══════════════════════════════════════════',
      '       CHAT APP — BACKUP CODES',
      '═══════════════════════════════════════════',
      '',
      `Generated: ${new Date(backupCodes.generatedAt).toLocaleString()}`,
      '',
      'Keep these safe. Each code works ONCE.',
      'Store offline. Do not share.',
      '',
      '───────────────────────────────────────────',
      ...backupCodes.codes.map((c, i) => `${String(i + 1).padStart(2, '0')}.  ${c}`),
      '───────────────────────────────────────────',
      '',
      'If you lose access to your 2FA device,',
      'use one of these codes to sign in.',
      '',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-codes-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Backup codes downloaded');
  }, [backupCodes]);

  /* ═══════════════════════════════════════════════════════════════
     MAGIC LINK
     ═══════════════════════════════════════════════════════════════ */
  const sendMagicLink = useCallback(
    async (email) => {
      const emailErr = validateEmail(email);
      if (emailErr) throw new Error(emailErr);
      try {
        const { data } = await axios.post('/api/auth/magic-link', {
          email: email.trim(),
          deviceId: deviceInfo.id,
        });
        toast.success('Magic link sent — check your email');
        logActivity('magic_link_requested', { email });
        return data;
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Could not send magic link'));
      }
    },
    [deviceInfo.id, logActivity]
  );

  const verifyMagicLink = useCallback(
    async (magicToken) => {
      try {
        const { data } = await axios.post('/api/auth/magic-link/verify', {
          token: magicToken,
          deviceId: deviceInfo.id,
        });
        if (!data.success) throw new Error(data.message || 'Invalid or expired link');
        if (!data.token) throw new Error('Server did not return a token');
        const user = data.userData || data.user;
        if (!user) throw new Error('Server did not return user data');

        axios.defaults.headers.common['token'] = data.token;
        localStorage.setItem(TOKEN_KEY, data.token);
        setToken(data.token);
        setAuthUser(user);
        setTwoFAEnabled(Boolean(user.twoFAEnabled));
        connectSocket(user);
        scheduleExpiry(data.token);

        addToLoginHistory({ status: 'success', email: user.email, mode: 'magic_link' });
        logActivity('login', { mode: 'magic_link' });

        toast.success('Signed in via magic link');
        return data;
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Magic link verification failed'));
      }
    },
    [connectSocket, scheduleExpiry, addToLoginHistory, logActivity, deviceInfo.id]
  );

  /* ═══════════════════════════════════════════════════════════════
     PASSKEYS
     ═══════════════════════════════════════════════════════════════ */
  const isPasskeySupported = useMemo(() => {
    return (
      typeof window !== 'undefined' &&
      Boolean(window.PublicKeyCredential) &&
      typeof navigator.credentials?.create === 'function'
    );
  }, []);

  const registerPasskey = useCallback(
    async (deviceName = 'This device') => {
      if (!isPasskeySupported) throw new Error('Passkeys not supported on this browser');
      try {
        const { data: options } = await axios.post('/api/auth/passkey/register/begin', {
          deviceId: deviceInfo.id,
        });
        if (!options?.challenge) throw new Error('Server did not return registration options');

        const publicKey = {
          ...options,
          challenge: base64urlToBuffer(options.challenge),
          user: { ...options.user, id: base64urlToBuffer(options.user.id) },
          excludeCredentials: (options.excludeCredentials || []).map((c) => ({
            ...c,
            id: base64urlToBuffer(c.id),
          })),
        };

        const credential = await navigator.credentials.create({ publicKey });
        if (!credential) throw new Error('No credential created');

        const registrationData = {
          id: credential.id,
          rawId: bufferToBase64url(credential.rawId),
          type: credential.type,
          response: {
            clientDataJSON: bufferToBase64url(credential.response.clientDataJSON),
            attestationObject: bufferToBase64url(credential.response.attestationObject),
          },
          deviceName,
          deviceId: deviceInfo.id,
        };

        const { data } = await axios.post(
          '/api/auth/passkey/register/complete',
          registrationData
        );
        if (!data.success) throw new Error(data.message || 'Registration failed');

        toast.success('Passkey registered');
        logActivity('passkey_registered', { deviceName });
        return data.passkey || { id: credential.id, deviceName };
      } catch (error) {
        if (error?.name === 'NotAllowedError') throw new Error('Passkey registration cancelled');
        throw new Error(getErrorMessage(error, 'Passkey registration failed'));
      }
    },
    [isPasskeySupported, deviceInfo.id, logActivity]
  );

  const authenticatePasskey = useCallback(
    async (email) => {
      if (!isPasskeySupported) throw new Error('Passkeys not supported on this browser');
      try {
        const { data: options } = await axios.post('/api/auth/passkey/login/begin', {
          email: email?.trim(),
          deviceId: deviceInfo.id,
        });
        if (!options?.challenge) throw new Error('Server did not return login options');

        const publicKey = {
          ...options,
          challenge: base64urlToBuffer(options.challenge),
          allowCredentials: (options.allowCredentials || []).map((c) => ({
            ...c,
            id: base64urlToBuffer(c.id),
          })),
        };

        const assertion = await navigator.credentials.get({ publicKey });
        if (!assertion) throw new Error('No assertion');

        const authData = {
          id: assertion.id,
          rawId: bufferToBase64url(assertion.rawId),
          type: assertion.type,
          response: {
            clientDataJSON: bufferToBase64url(assertion.response.clientDataJSON),
            authenticatorData: bufferToBase64url(assertion.response.authenticatorData),
            signature: bufferToBase64url(assertion.response.signature),
            userHandle: assertion.response.userHandle
              ? bufferToBase64url(assertion.response.userHandle)
              : null,
          },
          deviceId: deviceInfo.id,
        };

        const { data } = await axios.post('/api/auth/passkey/login/complete', authData);
        if (!data.success || !data.token) {
          throw new Error(data.message || 'Authentication failed');
        }
        const user = data.userData || data.user;
        if (!user) throw new Error('Server did not return user data');

        axios.defaults.headers.common['token'] = data.token;
        localStorage.setItem(TOKEN_KEY, data.token);
        setToken(data.token);
        setAuthUser(user);
        connectSocket(user);
        scheduleExpiry(data.token);

        addToLoginHistory({ status: 'success', email: user.email, mode: 'passkey' });
        logActivity('login', { mode: 'passkey' });

        toast.success('Signed in with passkey');
        return data;
      } catch (error) {
        if (error?.name === 'NotAllowedError') throw new Error('Passkey authentication cancelled');
        throw new Error(getErrorMessage(error, 'Passkey authentication failed'));
      }
    },
    [
      isPasskeySupported,
      deviceInfo.id,
      connectSocket,
      scheduleExpiry,
      addToLoginHistory,
      logActivity,
    ]
  );

  const fetchPasskeys = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/auth/passkeys');
      if (data.success) {
        setPasskeys(data.passkeys || []);
        return data.passkeys || [];
      }
      return [];
    } catch {
      return [];
    }
  }, []);

  const deletePasskey = useCallback(
    async (passkeyId) => {
      try {
        await axios.delete(`/api/auth/passkeys/${passkeyId}`);
        setPasskeys((prev) => prev.filter((p) => p.id !== passkeyId));
        toast.success('Passkey removed');
        logActivity('passkey_deleted', { passkeyId });
      } catch (error) {
        toast.error(getErrorMessage(error, 'Could not remove passkey'));
      }
    },
    [logActivity]
  );

  /* ═══════════════════════════════════════════════════════════════
     OTP
     ═══════════════════════════════════════════════════════════════ */
  const sendVerificationOtp = useCallback(async (email) => {
    const emailErr = validateEmail(email);
    if (emailErr) throw new Error(emailErr);
    try {
      const { data } = await axios.post('/api/auth/send-otp', { email: email.trim() });
      toast.success('Verification code sent');
      return data;
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Could not send OTP'));
    }
  }, []);

  const verifyEmailOtp = useCallback(
    async (email, otp) => {
      try {
        const { data } = await axios.post('/api/auth/verify-otp', {
          email: email.trim(),
          otp,
        });
        if (!data.success) throw new Error(data.message || 'Invalid OTP');
        toast.success('Email verified');
        logActivity('email_verified');
        return data;
      } catch (error) {
        throw new Error(getErrorMessage(error, 'Verification failed'));
      }
    },
    [logActivity]
  );

  /* ═══════════════════════════════════════════════════════════════
     SESSIONS
     ═══════════════════════════════════════════════════════════════ */
  const fetchSessions = useCallback(async () => {
    try {
      setIsLoadingSessions(true);
      const { data } = await axios.get('/api/auth/sessions');
      if (data.success) {
        setSessions(data.sessions || []);
        return data.sessions || [];
      }
      return [];
    } catch (error) {
      console.warn('[sessions] fetch failed:', error?.message);
      setSessions([
        {
          id: deviceInfo.id,
          ...deviceInfo,
          current: true,
          lastActive: new Date().toISOString(),
        },
      ]);
      return [];
    } finally {
      setIsLoadingSessions(false);
    }
  }, [deviceInfo]);

  const revokeSession = useCallback(
    async (sessionId) => {
      try {
        await axios.delete(`/api/auth/sessions/${sessionId}`);
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        toast.success('Session revoked');
        logActivity('session_revoked', { sessionId });
      } catch (error) {
        toast.error(getErrorMessage(error, 'Could not revoke session'));
      }
    },
    [logActivity]
  );

  /* ═══════════════════════════════════════════════════════════════
     SCREEN LOCK (PIN)
     ═══════════════════════════════════════════════════════════════ */
  const setupPin = useCallback(
    async (pin) => {
      if (!/^\d{4,6}$/.test(pin)) throw new Error('PIN must be 4-6 digits');
      const hash = await hashPin(pin);
      localStorage.setItem(PIN_HASH_KEY, hash);
      logActivity('pin_setup');
      toast.success('Screen lock enabled');
    },
    [logActivity]
  );

  const verifyPin = useCallback(
    async (pin) => {
      const stored = localStorage.getItem(PIN_HASH_KEY);
      if (!stored) return true;
      const hash = await hashPin(pin);
      if (hash === stored) {
        setIsLocked(false);
        broadcast('unlock');
        logActivity('unlocked');
        return true;
      }
      return false;
    },
    [broadcast, logActivity]
  );

  const removePin = useCallback(
    async (pin) => {
      const ok = await verifyPin(pin);
      if (!ok) throw new Error('Incorrect PIN');
      localStorage.removeItem(PIN_HASH_KEY);
      setIsLocked(false);
      logActivity('pin_removed');
      toast.success('Screen lock disabled');
    },
    [verifyPin, logActivity]
  );

  const lockNow = useCallback(() => {
    if (!localStorage.getItem(PIN_HASH_KEY)) {
      toast.error('Set a PIN first');
      return;
    }
    setIsLocked(true);
    broadcast('lock');
    logActivity('manual_lock');
  }, [broadcast, logActivity]);

  /* ═══════════════════════════════════════════════════════════════
     TRUSTED DEVICES
     ═══════════════════════════════════════════════════════════════ */
  const trustCurrentDevice = useCallback(() => {
    const entry = {
      id: deviceInfo.id,
      ...deviceInfo,
      trustedAt: new Date().toISOString(),
    };
    setTrustedDevices((prev) => {
      const filtered = prev.filter((d) => d.id !== entry.id);
      const next = [entry, ...filtered].slice(0, 10);
      safeWriteLS(TRUSTED_DEVICES_KEY, next);
      return next;
    });
    toast.success('Device marked as trusted');
    logActivity('device_trusted');
  }, [deviceInfo, logActivity]);

  const untrustDevice = useCallback(
    (deviceId) => {
      setTrustedDevices((prev) => {
        const next = prev.filter((d) => d.id !== deviceId);
        safeWriteLS(TRUSTED_DEVICES_KEY, next);
        return next;
      });
      logActivity('device_untrusted', { deviceId });
    },
    [logActivity]
  );

  const isDeviceTrusted = useCallback(
    (id = deviceInfo.id) => trustedDevices.some((d) => d.id === id),
    [trustedDevices, deviceInfo.id]
  );

  /* ═══════════════════════════════════════════════════════════════
     PREFERENCES
     ═══════════════════════════════════════════════════════════════ */
  const updatePreferences = useCallback(
    (updates) => {
      setPreferences((prev) => {
        const next = { ...prev, ...updates };
        safeWriteLS(PREFS_KEY, next);
        broadcast('preferences-updated', next);
        return next;
      });
    },
    [broadcast]
  );

  /* ═══════════════════════════════════════════════════════════════
     NOTIFICATIONS
     ═══════════════════════════════════════════════════════════════ */
  const requestNotificationPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return 'unsupported';
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
      return result;
    } catch {
      return 'denied';
    }
  }, []);

  useEffect(() => {
    if (typeof Notification === 'undefined') return;
    setNotificationPermission(Notification.permission);
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     NETWORK QUALITY
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!authUser) return;
    const ping = async () => {
      const start = Date.now();
      try {
        await axios.get('/api/status', { timeout: 5000 });
        const latency = Date.now() - start;
        if (latency < 300) setNetworkQuality('good');
        else if (latency < 1000) setNetworkQuality('fair');
        else setNetworkQuality('poor');
      } catch {
        setNetworkQuality(isOnline ? 'fair' : 'offline');
      }
    };
    ping();
    pingTimerRef.current = setInterval(ping, 30000);
    return () => {
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
    };
  }, [authUser, isOnline]);

  /* ═══════════════════════════════════════════════════════════════
     SOCIAL LOGIN (FIX: real errors shown)
     ═══════════════════════════════════════════════════════════════ */
  const loginWithGoogle = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/auth/google');
      if (data?.url) {
        window.location.href = data.url;
        return;
      }
      toast.error(data?.message || 'Google login not available');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Google login failed'));
    }
  }, []);

  const loginWithGitHub = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/auth/github');
      if (data?.url) {
        window.location.href = data.url;
        return;
      }
      toast.error(data?.message || 'GitHub login not available');
    } catch (error) {
      toast.error(getErrorMessage(error, 'GitHub login failed'));
    }
  }, []);

  const loginWithApple = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/auth/apple');
      if (data?.url) {
        window.location.href = data.url;
        return;
      }
      toast.error(data?.message || 'Apple login not available');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Apple login failed'));
    }
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     ACCOUNT LINKING
     ═══════════════════════════════════════════════════════════════ */
  const fetchLinkedAccounts = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/auth/linked-accounts');
      if (data.success) {
        setLinkedAccounts(data.accounts || []);
        return data.accounts || [];
      }
      return [];
    } catch {
      return [];
    }
  }, []);

  const linkProvider = useCallback(async (provider) => {
    try {
      const { data } = await axios.get(`/api/auth/${provider}/link`);
      if (data?.url) {
        window.location.href = data.url;
        return data;
      }
      toast(`${provider} linking coming soon`, { icon: '🔜' });
      return null;
    } catch {
      toast(`${provider} linking coming soon`, { icon: '🔜' });
      return null;
    }
  }, []);

  const unlinkProvider = useCallback(
    async (provider) => {
      try {
        await axios.delete(`/api/auth/${provider}/unlink`);
        setLinkedAccounts((prev) => prev.filter((a) => a.provider !== provider));
        toast.success(`${provider} unlinked`);
        logActivity('provider_unlinked', { provider });
      } catch (error) {
        toast.error(getErrorMessage(error, 'Could not unlink'));
      }
    },
    [logActivity]
  );

  /* ═══════════════════════════════════════════════════════════════
     ANALYTICS
     ═══════════════════════════════════════════════════════════════ */
  const setAnalyticsConsentValue = useCallback(
    (consent) => {
      const value = {
        granted: Boolean(consent),
        timestamp: new Date().toISOString(),
      };
      setAnalyticsConsent(value);
      safeWriteLS(ANALYTICS_CONSENT_KEY, value);
      broadcast('analytics-consent', value);
      logActivity('analytics_consent', { granted: value.granted });
      toast.success(consent ? 'Analytics enabled' : 'Analytics disabled');
    },
    [broadcast, logActivity]
  );

  const hasAnalyticsConsent = useMemo(
    () => analyticsConsent?.granted === true,
    [analyticsConsent]
  );

  /* ═══════════════════════════════════════════════════════════════
     VERSION CHECK (silent, opt-in)
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!enableVersionCheck) return;
    const checkVersion = async () => {
      try {
        const { data } = await axios.get('/api/status/version', { timeout: 5000 });
        if (!data?.latestVersion) return;
        const cmp = compareVersions(data.latestVersion, APP_VERSION);
        if (cmp > 0) {
          setClientUpdate({
            required: Boolean(data.forceUpdate),
            latestVersion: data.latestVersion,
            url: data.updateUrl || '',
          });
        }
      } catch {
        // ignore
      }
    };
    checkVersion();
    const timer = setInterval(checkVersion, 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, [enableVersionCheck]);

  /* ═══════════════════════════════════════════════════════════════
     MAINTENANCE POLL (silent, opt-in)
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!enableMaintenanceMode) return;
    const checkMaintenance = async () => {
      try {
        const { data } = await axios.get('/api/status/maintenance', { timeout: 5000 });
        if (data?.active !== undefined) {
          setMaintenance({
            active: Boolean(data.active),
            message: data.message || '',
            until: data.until || null,
          });
        }
      } catch {
        // ignore
      }
    };
    checkMaintenance();
    maintenanceTimerRef.current = setInterval(checkMaintenance, 60000);
    return () => {
      if (maintenanceTimerRef.current) clearInterval(maintenanceTimerRef.current);
    };
  }, [enableMaintenanceMode]);

  /* ═══════════════════════════════════════════════════════════════
     FEATURE FLAGS (silent, opt-in)
     ═══════════════════════════════════════════════════════════════ */
  const fetchFeatureFlags = useCallback(async () => {
    if (!enableFeatureFlags) return {};
    try {
      const { data } = await axios.get('/api/status/features', { timeout: 5000 });
      if (data?.flags) {
        setFeatureFlags(data.flags);
        broadcast('feature-flags-updated', data.flags);
        return data.flags;
      }
      return {};
    } catch {
      return {};
    }
  }, [enableFeatureFlags, broadcast]);

  useEffect(() => {
    if (!enableFeatureFlags) return;
    fetchFeatureFlags();
  }, [enableFeatureFlags, fetchFeatureFlags]);

  const isFeatureEnabled = useCallback(
    (flag) => Boolean(featureFlags?.[flag]),
    [featureFlags]
  );

  /* ═══════════════════════════════════════════════════════════════
     TIMEZONE DETECTION
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!authUser) return;
    const checkTz = () => {
      const current = getTimezone();
      if (current !== lastKnownTzRef.current) {
        lastKnownTzRef.current = current;
        setTimezoneChanged(true);
        logActivity('timezone_changed', { from: preferences.timezone, to: current });
      }
    };
    checkTz();
    tzTimerRef.current = setInterval(checkTz, 60000);
    return () => {
      if (tzTimerRef.current) clearInterval(tzTimerRef.current);
    };
  }, [authUser, preferences.timezone, logActivity]);

  const syncTimezone = useCallback(async () => {
    const tz = getTimezone();
    updatePreferences({ timezone: tz });
    setTimezoneChanged(false);
    try {
      await axios.put('/api/auth/update-profile', { timezone: tz });
      toast.success(`Timezone synced: ${tz}`);
      logActivity('timezone_synced', { timezone: tz });
    } catch {
      // preferences still updated locally
    }
  }, [updatePreferences, logActivity]);

  /* ═══════════════════════════════════════════════════════════════
     ANNOUNCEMENTS
     ═══════════════════════════════════════════════════════════════ */
  const fetchAnnouncements = useCallback(async () => {
    try {
      const { data } = await axios.get('/api/status/announcements', { timeout: 5000 });
      if (data?.announcements) {
        setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
        return data.announcements;
      }
      return [];
    } catch {
      return [];
    }
  }, []);

  const dismissAnnouncement = useCallback((id) => {
    setAnnouncements((prev) => prev.filter((a) => a.id !== id));
  }, []);

  useEffect(() => {
    if (!authUser) return;
    fetchAnnouncements();
  }, [authUser, fetchAnnouncements]);

  /* ═══════════════════════════════════════════════════════════════
     SUSPICIOUS ACTIVITY
     ═══════════════════════════════════════════════════════════════ */
  const detectSuspiciousActivity = useCallback(() => {
    const recent = loginHistory.slice(0, 10);
    const failed = recent.filter((h) => h.status === 'failed').length;
    const fromNewDevice = recent.some(
      (h) =>
        h.deviceInfo?.os !== deviceInfo.os || h.deviceInfo?.browser !== deviceInfo.browser
    );
    if (failed >= 3 && fromNewDevice) {
      setSuspiciousActivity({
        type: 'multiple_failed_logins',
        message: `${failed} failed login attempts from a new device`,
        timestamp: new Date().toISOString(),
      });
      return true;
    }
    return false;
  }, [loginHistory, deviceInfo]);

  const dismissSuspiciousActivity = useCallback(() => {
    setSuspiciousActivity(null);
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     CROSS-TAB SYNC
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== TOKEN_KEY) return;
      if (!e.newValue) {
        setAuthUser(null);
        setToken(null);
        delete axios.defaults.headers.common['token'];
        disconnectSocket();
        clearExpiryTimers();
      } else if (e.newValue !== token) {
        setToken(e.newValue);
        axios.defaults.headers.common['token'] = e.newValue;
        checkAuth({ silent: true });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [token, checkAuth, disconnectSocket, clearExpiryTimers]);

  /* ═══════════════════════════════════════════════════════════════
     VISIBILITY
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (!authUserRef.current) return;
      const stored = localStorage.getItem(TOKEN_KEY);
      if (!stored) return;
      if (isTokenExpired(stored)) {
        tryRefreshToken().then((ok) => {
          if (!ok) clearSession(true);
        });
      } else {
        const ttl = getTokenTtl(stored);
        if (ttl !== null && ttl < SESSION_WARN_MS * 2) tryRefreshToken();
      }
      if (socketRef.current && !socketRef.current.connected && !socketRef.current.active) {
        socketRef.current.connect();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [tryRefreshToken, clearSession]);

  /* ═══════════════════════════════════════════════════════════════
     ONLINE / OFFLINE
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setNetworkQuality('good');
      if (socketRef.current && !socketRef.current.connected && !socketRef.current.active && authUserRef.current) {
        socketRef.current.connect();
      }
    };
    const onOffline = () => {
      setIsOnline(false);
      setNetworkQuality('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     GLOBAL 401
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    onUnauthorized = () => {
      if (authUserRef.current) clearSession(true);
    };
    return () => {
      onUnauthorized = null;
    };
  }, [clearSession]);

  /* ═══════════════════════════════════════════════════════════════
     BOOTSTRAP (FIX: handle ?error= params)
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    installAxiosInterceptors();

    /* OAuth error params handle karo (?token= LoginPage handle karta hai) */
    try {
      const params = new URLSearchParams(window.location.search);
      const oauthError = params.get('error');
      const oauthErrorDesc = params.get('error_description');

      if (oauthError) {
        toast.error(oauthErrorDesc || `Login failed: ${oauthError}`);
        window.history.replaceState(
          {},
          '',
          window.location.pathname + window.location.hash
        );
      }
    } catch {}

    checkAuth();

    return () => {
      clearExpiryTimers();
      disconnectSocket();
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (autoLockTimerRef.current) clearTimeout(autoLockTimerRef.current);
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      if (tzTimerRef.current) clearInterval(tzTimerRef.current);
      if (maintenanceTimerRef.current) clearInterval(maintenanceTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     DERIVED
     ═══════════════════════════════════════════════════════════════ */
  const onlineUsersSet = useMemo(() => new Set(onlineUsers), [onlineUsers]);

  const isUserOnline = useCallback(
    (userId) => onlineUsersSet.has(userId),
    [onlineUsersSet]
  );

  const sessionExpiresAt = useMemo(() => {
    if (!token) return null;
    const decoded = decodeJwt(token);
    if (!decoded?.exp) return null;
    return decoded.exp * 1000;
  }, [token]);

  const sessionTtlMs = useMemo(() => {
    if (!sessionExpiresAt) return null;
    return Math.max(sessionExpiresAt - Date.now(), 0);
  }, [sessionExpiresAt]);

  const profileCompleteness = useMemo(
    () => computeProfileCompleteness(authUser),
    [authUser]
  );

  const rateLimitRemaining = useMemo(() => {
    if (rateLimitState.blockedUntil > Date.now()) {
      return Math.ceil((rateLimitState.blockedUntil - Date.now()) / 1000);
    }
    return 0;
  }, [rateLimitState]);

  /* ═══════════════════════════════════════════════════════════════
     VALUE
     ═══════════════════════════════════════════════════════════════ */
  const value = useMemo(
    () => ({
      axios,
      authUser,
      setAuthUser,
      token,
      isAuthenticated: Boolean(authUser),
      isLoading,

      socket,
      isSocketConnected,
      reconnectAttempt,
      isOnline,
      networkQuality,
      onlineUsers,
      isUserOnline,

      sessionExpiresAt,
      sessionTtlMs,
      lastError,
      clearError: () => setLastError(null),
      sessionExtendPrompt,
      extendSession,

      login,
      signup,
      logout,
      logoutAll,
      checkAuth,
      refreshSession,
      tryRefreshToken,
      updateProfile,

      changePassword,
      forgotPassword,
      getPasswordStrength,
      validateEmail,
      validateUsername,

      twoFAEnabled,
      setup2FA,
      verify2FA,
      disable2FA,
      backupCodes,
      generateBackupCodes,
      verifyBackupCode,
      downloadBackupCodes,

      sendMagicLink,
      verifyMagicLink,

      isPasskeySupported,
      passkeys,
      registerPasskey,
      authenticatePasskey,
      fetchPasskeys,
      deletePasskey,

      sendVerificationOtp,
      verifyEmailOtp,

      sessions,
      isLoadingSessions,
      fetchSessions,
      revokeSession,

      isLocked,
      setupPin,
      verifyPin,
      removePin,
      lockNow,

      deviceInfo,
      trustedDevices,
      trustCurrentDevice,
      untrustDevice,
      isDeviceTrusted,

      preferences,
      updatePreferences,

      notificationPermission,
      requestNotificationPermission,

      loginWithGoogle,
      loginWithGitHub,
      loginWithApple,

      linkedAccounts,
      fetchLinkedAccounts,
      linkProvider,
      unlinkProvider,

      rateLimitRemaining,

      loginHistory,
      activityLog,
      logActivity,

      profileCompleteness,

      featureFlags,
      fetchFeatureFlags,
      isFeatureEnabled,

      maintenance,

      clientUpdate,
      appVersion: APP_VERSION,

      analyticsConsent,
      hasAnalyticsConsent,
      setAnalyticsConsent: setAnalyticsConsentValue,

      announcements,
      fetchAnnouncements,
      dismissAnnouncement,

      timezoneChanged,
      syncTimezone,

      suspiciousActivity,
      detectSuspiciousActivity,
      dismissSuspiciousActivity,

      debugMode,
      toggleDebugMode,
      debugLog,

      loginIp,
    }),
    [
      authUser, token, isLoading,
      socket, isSocketConnected, reconnectAttempt, isOnline, networkQuality,
      onlineUsers, isUserOnline,
      sessionExpiresAt, sessionTtlMs, lastError, sessionExtendPrompt, extendSession,
      login, signup, logout, logoutAll, checkAuth, refreshSession, tryRefreshToken, updateProfile,
      changePassword, forgotPassword,
      twoFAEnabled, setup2FA, verify2FA, disable2FA,
      backupCodes, generateBackupCodes, verifyBackupCode, downloadBackupCodes,
      sendMagicLink, verifyMagicLink,
      isPasskeySupported, passkeys, registerPasskey, authenticatePasskey, fetchPasskeys, deletePasskey,
      sendVerificationOtp, verifyEmailOtp,
      sessions, isLoadingSessions, fetchSessions, revokeSession,
      isLocked, setupPin, verifyPin, removePin, lockNow,
      deviceInfo, trustedDevices, trustCurrentDevice, untrustDevice, isDeviceTrusted,
      preferences, updatePreferences,
      notificationPermission, requestNotificationPermission,
      loginWithGoogle, loginWithGitHub, loginWithApple,
      linkedAccounts, fetchLinkedAccounts, linkProvider, unlinkProvider,
      rateLimitRemaining,
      loginHistory, activityLog, logActivity,
      profileCompleteness,
      featureFlags, fetchFeatureFlags, isFeatureEnabled,
      maintenance,
      clientUpdate,
      analyticsConsent, hasAnalyticsConsent, setAnalyticsConsentValue,
      announcements, fetchAnnouncements, dismissAnnouncement,
      timezoneChanged, syncTimezone,
      suspiciousActivity, detectSuspiciousActivity, dismissSuspiciousActivity,
      debugMode, toggleDebugMode, debugLog,
      loginIp,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

/* ═══════════════════════════════════════════════════════════════════
   HOOKS
   ═══════════════════════════════════════════════════════════════════ */
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    if (import.meta.env.DEV) {
      console.error(
        '[useAuth] Called outside <AuthProvider>. Wrap your app root in <AuthProvider>.'
      );
    }
    throw new Error('useAuth must be used inside an <AuthProvider>');
  }
  return ctx;
};

export const useAuthUser = () => useAuth().authUser;
export const useIsAuthenticated = () => useAuth().isAuthenticated;
export const useSession = () => {
  const {
    sessionExpiresAt,
    sessionTtlMs,
    refreshSession,
    sessionExtendPrompt,
    extendSession,
  } = useAuth();
  return {
    sessionExpiresAt,
    sessionTtlMs,
    refreshSession,
    sessionExtendPrompt,
    extendSession,
  };
};
export const useOnlineStatus = () => {
  const { isOnline, isSocketConnected, networkQuality } = useAuth();
  return { isOnline, isSocketConnected, networkQuality };
};
export const useFeature = (flag) => useAuth().isFeatureEnabled(flag);
export const useMaintenance = () => useAuth().maintenance;
export const useAnalytics = () => {
  const { hasAnalyticsConsent, setAnalyticsConsent } = useAuth();
  return { hasConsent: hasAnalyticsConsent, setConsent: setAnalyticsConsent };
};