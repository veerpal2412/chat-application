import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import assets from '../assets/assets';
import { AuthContext } from '../../context/AuthContext';
import { toast } from 'react-hot-toast';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_NAME_LEN = 50;
const MAX_BIO_LEN = 200;
const MAX_STATUS_LEN = 80;
const MAX_USERNAME_LEN = 30;
const COMPRESS_MAX_DIM = 512;
const COMPRESS_QUALITY = 0.85;

const USERNAME_REGEX = /^[a-z0-9_.]{3,30}$/;

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'zh', label: '中文' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'ar', label: 'العربية' },
  { code: 'pt', label: 'Português' },
  { code: 'ru', label: 'Русский' },
];

const TIMEZONES = [
  'UTC',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow',
  'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Singapore', 'Asia/Dubai',
  'Australia/Sydney', 'Pacific/Auckland',
];

const STATUS_EMOJIS = ['😀', '😎', '🥳', '😴', '🤔', '💼', '📚', '🏃', '🎮', '🎧', '☕', '🍕', '💻', '🎨', '✈️', '🌟'];

/* ═══════════════════════════════════════════════════════════════════
   UTILS
   ═══════════════════════════════════════════════════════════════════ */
const detectLanguage = () => {
  try {
    return navigator.language.split('-')[0].toLowerCase();
  } catch {
    return 'en';
  }
};

const detectTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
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
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua)) browser = 'Safari';

  return { os, browser };
};

function compressImage(file, maxDim = COMPRESS_MAX_DIM, quality = COMPRESS_QUALITY) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to load image.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          reject(new Error('Could not process image.'));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function getPasswordStrength(pw) {
  if (!pw) return { score: 0, label: 'Enter a password', color: 'bg-gray-600', text: 'text-gray-400' };
  const checks = [
    pw.length >= 8,
    /[a-z]/.test(pw),
    /[A-Z]/.test(pw),
    /\d/.test(pw),
    /[^a-zA-Z0-9]/.test(pw),
  ];
  const passed = checks.filter(Boolean).length;
  if (passed <= 1) return { score: 1, label: 'Weak', color: 'bg-red-500', text: 'text-red-400' };
  if (passed === 2) return { score: 2, label: 'Fair', color: 'bg-yellow-500', text: 'text-yellow-400' };
  if (passed === 3) return { score: 3, label: 'Good', color: 'bg-lime-500', text: 'text-lime-400' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-500', text: 'text-emerald-400' };
}

const getErrorMessage = (err, fallback) =>
  err?.response?.data?.message || err?.message || fallback;

/* ═══════════════════════════════════════════════════════════════════
   ICONS
   ═══════════════════════════════════════════════════════════════════ */
const Icon = ({ path, className = 'w-4 h-4' }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d={path} />
  </svg>
);

const AtIcon = () => <Icon path="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-4 7.5" />;
const PhoneIcon = () => <Icon path="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />;
const PinIcon = () => <Icon path="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z" />;
const GlobeIcon = () => <Icon path="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />;
const ClockIcon = () => <Icon path="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />;
const TranslateIcon = () => <Icon path="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />;
const BellIcon = () => <Icon path="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />;
const ShieldIcon = () => <Icon path="M9 12l2 2 4-4M12 21c-4.5-1.5-7-5-7-9V6l7-3 7 3v6c0 4-2.5 7.5-7 9z" />;
const DeviceIcon = () => <Icon path="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />;
const TrashIcon = () => <Icon path="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />;
const PauseIcon = () => <Icon path="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />;
const XIcon = () => <Icon path="M6 18L18 6M6 6l12 12" />;
const CheckIcon = () => <Icon path="M5 13l4 4L19 7" />;
const CopyIcon = () => <Icon path="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />;

/* ═══════════════════════════════════════════════════════════════════
   FORM SECTION
   ═══════════════════════════════════════════════════════════════════ */
const FormSection = ({ icon: IconComp, title, subtitle, children }) => (
  <section className="space-y-4">
    <div className="flex items-start gap-3">
      <div className="w-9 h-9 rounded-lg bg-emerald-500/10 ring-1 ring-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
        {IconComp && <IconComp />}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
    </div>
    <div className="pl-12 space-y-3">{children}</div>
  </section>
);

/* ═══════════════════════════════════════════════════════════════════
   TOGGLE
   ═══════════════════════════════════════════════════════════════════ */
const Toggle = ({ checked, onChange, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={[
      'relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-400',
      checked ? 'bg-emerald-500' : 'bg-gray-700',
      disabled && 'opacity-50 cursor-not-allowed',
    ].join(' ')}
  >
    <span
      className={[
        'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
        checked ? 'translate-x-6' : 'translate-x-1',
      ].join(' ')}
    />
  </button>
);

/* ═══════════════════════════════════════════════════════════════════
   DELETE ACCOUNT MODAL
   ═══════════════════════════════════════════════════════════════════ */
const DeleteAccountModal = ({ open, email, onClose, onConfirm, isLoading, error }) => {
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  useEffect(() => {
    if (open) { setPassword(''); setShowPw(false); }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape' && !isLoading) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isLoading, onClose]);

  if (!open) return null;

  const canSubmit = password.length > 0 && !isLoading;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl border-2 border-red-500/40 bg-gray-900/95 p-6 shadow-2xl">
        <h2 className="text-lg font-semibold text-red-400">Delete account</h2>
        <p className="mt-2 text-sm text-gray-300">
          This will permanently delete <span className="font-medium text-white">{email}</span> and all associated data. This action cannot be undone.
        </p>
        <form onSubmit={(e) => { e.preventDefault(); onConfirm(password); }} className="mt-5 space-y-3">
          <label htmlFor="delete-password" className="block text-xs text-gray-400">Confirm your password</label>
          <div className="relative">
            <input
              id="delete-password"
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus disabled={isLoading}
              className="w-full p-2.5 pr-16 bg-black/40 border border-red-500/40 rounded-md text-white focus:outline-none focus:ring-2 focus:ring-red-400 disabled:opacity-60"
              placeholder="Your password" required
            />
            <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-200">
              {showPw ? 'Hide' : 'Show'}
            </button>
          </div>
          {error && <p role="alert" className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-md px-3 py-2">{error}</p>}
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onClose} disabled={isLoading} className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400 disabled:opacity-50">Cancel</button>
            <button type="submit" disabled={!canSubmit} className="flex-1 py-2.5 rounded-md bg-red-600 hover:bg-red-500 text-white text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed">
              {isLoading ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   CONFIRMATION MODAL
   ═══════════════════════════════════════════════════════════════════ */
const ConfirmModal = ({ open, title, message, confirmLabel, onClose, onConfirm, isLoading, variant = 'danger' }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape' && !isLoading) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isLoading, onClose]);

  if (!open) return null;

  const btnColor = variant === 'danger' ? 'bg-red-600 hover:bg-red-500' : 'bg-emerald-500 hover:bg-emerald-400';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl border-2 border-gray-700 bg-gray-900/95 p-6 shadow-2xl">
        <h2 className={`text-lg font-semibold ${variant === 'danger' ? 'text-red-400' : 'text-emerald-300'}`}>{title}</h2>
        <p className="mt-2 text-sm text-gray-300">{message}</p>
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} disabled={isLoading} className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400 disabled:opacity-50">Cancel</button>
          <button type="button" onClick={onConfirm} disabled={isLoading} className={`flex-1 py-2.5 rounded-md text-white text-sm font-medium disabled:opacity-40 ${btnColor}`}>
            {isLoading ? 'Please wait…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   TWO-FACTOR SETUP MODAL
   ═══════════════════════════════════════════════════════════════════ */
const TwoFASetupModal = ({ open, onClose, onEnable }) => {
  const [code, setCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const secret = 'JBSWY3DPEHPK3PXP'; // placeholder

  useEffect(() => {
    if (!open) { setCode(''); setIsVerifying(false); }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleVerify = async (e) => {
    e.preventDefault();
    if (code.length !== 6) return;
    setIsVerifying(true);
    // TODO: POST /api/auth/2fa/verify with { code, secret }
    await new Promise((r) => setTimeout(r, 800));
    setIsVerifying(false);
    if (code === '000000') {
      toast.error('Invalid code');
      return;
    }
    onEnable();
    toast.success('2FA enabled');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl border-2 border-emerald-500/40 bg-gray-900/95 p-6 shadow-2xl">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-emerald-300">Set up 2FA</h2>
            <p className="text-xs text-gray-400 mt-1">Scan the QR with your authenticator app</p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-white p-1 rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-400">
            <XIcon />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3 p-4 bg-white rounded-lg mb-4">
          {/* Placeholder QR - replace with real QR library like `qrcode.react` */}
          <div className="w-40 h-40 bg-gradient-to-br from-black to-gray-800 rounded grid grid-cols-8 gap-0.5 p-2">
            {[...Array(64)].map((_, i) => (
              <div key={i} className={`${(i * 7 + i * 3) % 3 === 0 ? 'bg-white' : 'bg-black'}`} />
            ))}
          </div>
          <div className="text-xs text-gray-700 font-mono select-all">{secret}</div>
        </div>

        <form onSubmit={handleVerify} className="space-y-3">
          <label htmlFor="2fa-code" className="block text-xs text-gray-400">Enter 6-digit code from your app</label>
          <input
            id="2fa-code"
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
            autoFocus
            className="w-full p-3 text-center tracking-[0.5em] text-lg bg-black/40 border border-gray-600 rounded-md text-white focus:outline-none focus:ring-2 focus:ring-emerald-400 font-mono"
          />
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400">Cancel</button>
            <button type="submit" disabled={code.length !== 6 || isVerifying} className="flex-1 py-2.5 rounded-md bg-gradient-to-r from-emerald-400 to-teal-500 text-white text-sm font-medium disabled:opacity-40">
              {isVerifying ? 'Verifying…' : 'Verify & enable'}
            </button>
          </div>
          <p className="text-[10px] text-gray-500 text-center mt-2">Backend endpoint required: `POST /api/auth/2fa/verify`</p>
        </form>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════ */
const ProfilePage = () => {
  const { authUser, updateProfile, axios, logout } = useContext(AuthContext) || {};
  const navigate = useNavigate();

  /* ---------- Tabs ---------- */
  const [activeTab, setActiveTab] = useState('profile');

  /* ---------- Profile state ---------- */
  const originalName = authUser?.fullname ?? '';
  const originalBio = authUser?.bio ?? '';
  const originalPic = authUser?.profilePic ?? '';
  const originalUsername = authUser?.username ?? '';
  const originalStatus = authUser?.statusMessage ?? '';
  const originalEmoji = authUser?.statusEmoji ?? '';
  const originalPhone = authUser?.phone ?? '';
  const originalLocation = authUser?.location ?? '';
  const originalWebsite = authUser?.website ?? '';

  const [name, setName] = useState(originalName);
  const [bio, setBio] = useState(originalBio);
  const [username, setUsername] = useState(originalUsername);
  const [statusMessage, setStatusMessage] = useState(originalStatus);
  const [statusEmoji, setStatusEmoji] = useState(originalEmoji);
  const [phone, setPhone] = useState(originalPhone);
  const [location, setLocation] = useState(originalLocation);
  const [website, setWebsite] = useState(originalWebsite);

  const [selectedImg, setSelectedImg] = useState(null);
  const [removePic, setRemovePic] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const fileInputRef = useRef(null);

  /* ---------- Preferences state ---------- */
  const [language, setLanguage] = useState(authUser?.language ?? detectLanguage());
  const [timezone, setTimezone] = useState(authUser?.timezone ?? detectTimezone());
  const [notifSound, setNotifSound] = useState(authUser?.notifSound ?? true);
  const [notifDesktop, setNotifDesktop] = useState(authUser?.notifDesktop ?? true);
  const [notifEmail, setNotifEmail] = useState(authUser?.notifEmail ?? false);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);

  /* ---------- Security state ---------- */
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [isChangingPw, setIsChangingPw] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState(false);
  const [twoFAEnabled, setTwoFAEnabled] = useState(authUser?.twoFAEnabled ?? false);
  const [loginAlerts, setLoginAlerts] = useState(authUser?.loginAlerts ?? true);
  const [recoveryEmail, setRecoveryEmail] = useState(authUser?.recoveryEmail ?? '');
  const [showTwoFAModal, setShowTwoFAModal] = useState(false);
  const [isSavingSec, setIsSavingSec] = useState(false);

  /* ---------- Danger state ---------- */
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [showClearChatsModal, setShowClearChatsModal] = useState(false);
  const [isClearingChats, setIsClearingChats] = useState(false);
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [isDeactivating, setIsDeactivating] = useState(false);

  /* ---------- Object URL ---------- */
  const previewUrl = useMemo(() => (selectedImg ? URL.createObjectURL(selectedImg) : null), [selectedImg]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  /* ---------- Dirty checks ---------- */
  const isDirty =
    name !== originalName ||
    bio !== originalBio ||
    username !== originalUsername ||
    statusMessage !== originalStatus ||
    statusEmoji !== originalEmoji ||
    phone !== originalPhone ||
    location !== originalLocation ||
    website !== originalWebsite ||
    selectedImg !== null ||
    (removePic && originalPic);

  const prefsDirty =
    language !== (authUser?.language ?? detectLanguage()) ||
    timezone !== (authUser?.timezone ?? detectTimezone()) ||
    notifSound !== (authUser?.notifSound ?? true) ||
    notifDesktop !== (authUser?.notifDesktop ?? true) ||
    notifEmail !== (authUser?.notifEmail ?? false);

  const secDirty =
    twoFAEnabled !== (authUser?.twoFAEnabled ?? false) ||
    loginAlerts !== (authUser?.loginAlerts ?? true) ||
    recoveryEmail !== (authUser?.recoveryEmail ?? '');

  /* ---------- Profile completion ---------- */
  const completion = useMemo(() => {
    const checks = [
      Boolean(previewUrl || authUser?.profilePic),
      name.trim().length >= 2,
      bio.trim().length >= 10,
      username.trim().length >= 3,
    ];
    const done = checks.filter(Boolean).length;
    return { done, total: checks.length, pct: Math.round((done / checks.length) * 100) };
  }, [previewUrl, authUser?.profilePic, name, bio, username]);

  const pwStrength = useMemo(() => getPasswordStrength(newPw), [newPw]);
  const pwMismatch = confirmPw.length > 0 && confirmPw !== newPw;

  /* ═══════════════════════════════════════════════════════════════
     IMAGE HANDLING
     ═══════════════════════════════════════════════════════════════ */
  const validateImage = (file) => {
    if (!file) return 'No file selected.';
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) return 'Only PNG or JPG images are allowed.';
    if (file.size > MAX_IMAGE_BYTES) return `Image is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max 10 MB.`;
    return '';
  };

  const handleFile = useCallback((file) => {
    if (!file) return;
    const msg = validateImage(file);
    if (msg) { setError(msg); return; }
    setError('');
    setSelectedImg(file);
    setRemovePic(false);
  }, []);

  const handlePickImage = (e) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  };

  const handleRemoveImage = () => {
    setSelectedImg(null);
    setRemovePic(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const onDragOver = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); };
  const onDragLeave = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); };
  const onDrop = (e) => {
    e.preventDefault(); e.stopPropagation(); setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  };

  useEffect(() => {
    const onPaste = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) { handleFile(file); e.preventDefault(); break; }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFile]);

  /* ═══════════════════════════════════════════════════════════════
     SAVE PROFILE
     ═══════════════════════════════════════════════════════════════ */
  const handleSubmit = async (e) => {
    e?.preventDefault();
    setError('');

    const trimmedName = name.trim();
    if (trimmedName.length < 2) return setError('Name must be at least 2 characters.');
    if (trimmedName.length > MAX_NAME_LEN) return setError(`Name must be under ${MAX_NAME_LEN} characters.`);
    if (bio.length > MAX_BIO_LEN) return setError(`Bio must be under ${MAX_BIO_LEN} characters.`);

    const trimmedUsername = username.trim().toLowerCase();
    if (trimmedUsername && !USERNAME_REGEX.test(trimmedUsername)) {
      return setError('Username must be 3-30 chars, lowercase letters, numbers, dots, underscores only.');
    }

    if (statusMessage.length > MAX_STATUS_LEN) return setError(`Status must be under ${MAX_STATUS_LEN} characters.`);

    if (website.trim() && !/^https?:\/\/.+\..+/.test(website.trim())) {
      return setError('Website must be a valid URL (e.g., https://example.com)');
    }

    try {
      setIsSaving(true);
      const payload = {
        fullname: trimmedName,
        bio: bio.trim(),
        username: trimmedUsername,
        statusMessage: statusMessage.trim(),
        statusEmoji,
        phone: phone.trim(),
        location: location.trim(),
        website: website.trim(),
      };

      if (selectedImg) payload.profilePic = await compressImage(selectedImg);
      else if (removePic) payload.profilePic = '';

      await updateProfile(payload);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 1500);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save changes. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setName(originalName);
    setBio(originalBio);
    setUsername(originalUsername);
    setStatusMessage(originalStatus);
    setStatusEmoji(originalEmoji);
    setPhone(originalPhone);
    setLocation(originalLocation);
    setWebsite(originalWebsite);
    setSelectedImg(null);
    setRemovePic(false);
    setError('');
    setNameTouched(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  /* ═══════════════════════════════════════════════════════════════
     SAVE PREFERENCES
     ═══════════════════════════════════════════════════════════════ */
  const handleSavePrefs = async () => {
    try {
      setIsSavingPrefs(true);
      await updateProfile({ language, timezone, notifSound, notifDesktop, notifEmail });
      toast.success('Preferences saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save preferences'));
    } finally {
      setIsSavingPrefs(false);
    }
  };

  /* ═══════════════════════════════════════════════════════════════
     SAVE SECURITY
     ═══════════════════════════════════════════════════════════════ */
  const handleSaveSecurity = async () => {
    try {
      setIsSavingSec(true);
      await updateProfile({ twoFAEnabled, loginAlerts, recoveryEmail: recoveryEmail.trim() });
      toast.success('Security settings saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save security settings'));
    } finally {
      setIsSavingSec(false);
    }
  };

  /* ═══════════════════════════════════════════════════════════════
     PASSWORD CHANGE
     ═══════════════════════════════════════════════════════════════ */
  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwError('');

    if (currentPw.length < 1) return setPwError('Enter your current password.');
    if (newPw.length < 8) return setPwError('New password must be at least 8 characters.');
    if (!/[a-z]/.test(newPw) || !/\d/.test(newPw)) return setPwError('New password must include at least one letter and one number.');
    if (newPw !== confirmPw) return setPwError('New password and confirmation do not match.');
    if (currentPw === newPw) return setPwError('New password must differ from your current password.');

    try {
      setIsChangingPw(true);
      await axios.put('/api/auth/change-password', { currentPassword: currentPw, newPassword: newPw });
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
      setPwSuccess(true);
      setTimeout(() => setPwSuccess(false), 4000);
    } catch (err) {
      setPwError(getErrorMessage(err, 'Could not change password. Please try again.'));
    } finally {
      setIsChangingPw(false);
    }
  };

  /* ═══════════════════════════════════════════════════════════════
     DANGER ACTIONS
     ═══════════════════════════════════════════════════════════════ */
  const handleDeleteConfirm = async (password) => {
    setDeleteError('');
    try {
      setIsDeleting(true);
      await axios.delete('/api/auth/delete-account', { data: { password } });
      setShowDeleteModal(false);
      await logout();
      navigate('/login');
    } catch (err) {
      setDeleteError(getErrorMessage(err, 'Could not delete account.'));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleClearChats = async () => {
    try {
      setIsClearingChats(true);
      await axios.delete('/api/messages/clear-all');
      toast.success('All chats cleared');
      setShowClearChatsModal(false);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not clear chats'));
    } finally {
      setIsClearingChats(false);
    }
  };

  const handleDeactivate = async () => {
    try {
      setIsDeactivating(true);
      await axios.post('/api/auth/deactivate');
      await logout();
      navigate('/login');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not deactivate account'));
    } finally {
      setIsDeactivating(false);
    }
  };

  const handleExportData = () => {
    const exportObj = {
      exportedAt: new Date().toISOString(),
      user: {
        id: authUser?._id,
        fullname: authUser?.fullname,
        email: authUser?.email,
        username: authUser?.username,
        bio: authUser?.bio,
        phone: authUser?.phone,
        location: authUser?.location,
        website: authUser?.website,
        createdAt: authUser?.createdAt,
      },
    };
    const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profile-${authUser?._id || 'export'}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  /* ═══════════════════════════════════════════════════════════════
     SHORTCUTS
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeTab === 'profile' && isDirty && !isSaving) handleSubmit();
        else if (activeTab === 'preferences' && prefsDirty && !isSavingPrefs) handleSavePrefs();
        else if (activeTab === 'security' && secDirty && !isSavingSec) handleSaveSecurity();
      }
      if (e.key === 'Escape') {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') document.activeElement.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isDirty, isSaving, prefsDirty, isSavingPrefs, secDirty, isSavingSec, name, bio, username, statusMessage, statusEmoji, phone, location, website, selectedImg, removePic, language, timezone, notifSound, notifDesktop, notifEmail, twoFAEnabled, loginAlerts, recoveryEmail]);

  /* ---------- Unsaved guard ---------- */
  useEffect(() => {
    const dirty = isDirty || prefsDirty || secDirty;
    if (!dirty) return;
    const handler = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty, prefsDirty, secDirty]);

  /* ═══════════════════════════════════════════════════════════════
     RENDER GUARDS
     ═══════════════════════════════════════════════════════════════ */
  if (!authUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-950 via-emerald-950/60 to-black">
        <p className="text-emerald-300/80 text-sm animate-pulse">Loading profile…</p>
      </div>
    );
  }

  const currentPic = removePic ? assets.avatar_icon : previewUrl || authUser.profilePic || assets.logo_icon;
  const memberSince = authUser.createdAt ? new Date(authUser.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long' }) : null;
  const device = getDeviceInfo();

  const handleBack = () => {
    if ((isDirty || prefsDirty || secDirty) && activeTab !== 'danger') {
      const ok = window.confirm('Discard unsaved changes and leave?');
      if (!ok) return;
    }
    navigate(-1);
  };

  const tabs = [
    { id: 'profile', label: 'Profile' },
    { id: 'preferences', label: 'Preferences' },
    { id: 'security', label: 'Security' },
    { id: 'danger', label: 'Danger Zone' },
  ];

  /* ═══════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════ */
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-emerald-950/60 to-black py-6 sm:py-10 px-4">
      <div className="max-w-3xl mx-auto rounded-2xl border-2 border-gray-700/70 bg-white/[0.04] backdrop-blur-2xl shadow-2xl shadow-black/50 text-gray-200 overflow-hidden">

        {/* ─────────── HEADER + TABS ─────────── */}
        <div className="border-b border-gray-700/50 px-6 sm:px-10 pt-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-semibold text-emerald-300">Account settings</h1>
              <p className="text-xs text-gray-400 mt-1">
                {completion.pct === 100 ? 'Your profile is complete 🎉' : `Profile ${completion.pct}% complete`}
              </p>
            </div>
            <button type="button" onClick={handleBack} className="text-xs text-gray-400 hover:text-gray-200 border border-gray-700 rounded-md px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-400">
              Back
            </button>
          </div>

          <div className="mt-3 h-1 w-full rounded-full bg-gray-800 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-500" style={{ width: `${completion.pct}%` }} />
          </div>

          <nav className="flex gap-1 mt-5 -mb-px overflow-x-auto" role="tablist">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              const danger = tab.id === 'danger';
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={[
                    'px-4 py-2.5 text-sm font-medium rounded-t-md border-b-2 transition whitespace-nowrap',
                    active
                      ? danger
                        ? 'border-red-500 text-red-300'
                        : 'border-emerald-400 text-emerald-300'
                      : 'border-transparent text-gray-400 hover:text-gray-200',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* ═══════════════════════════════════════════════════════
           TAB: PROFILE
           ═══════════════════════════════════════════════════════ */}
        {activeTab === 'profile' && (
          <form onSubmit={handleSubmit} className="flex flex-col md:flex-row">

            {/* Preview pane */}
            <aside className="md:w-72 shrink-0 flex flex-col items-center gap-4 px-6 py-10 md:border-r border-b md:border-b-0 border-gray-700/50 bg-white/[0.02]">
              <div className="relative group">
                <button
                  type="button"
                  onClick={() => currentPic && setShowPreviewModal(true)}
                  className="relative block rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  aria-label="View full-size profile picture"
                >
                  <img src={currentPic} alt="Profile preview" className="w-32 h-32 object-cover rounded-full ring-2 ring-emerald-500/40 shadow-lg" />
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute inset-0 rounded-full bg-black/60 text-xs font-medium text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  aria-label="Change profile picture"
                >
                  Change
                </button>
              </div>

              <div className="text-center space-y-1">
                <p className="font-semibold text-emerald-300 truncate max-w-[10rem]">
                  {name.trim() || 'Your name'}
                </p>
                {username && <p className="text-xs text-emerald-400/70">@{username}</p>}
                <p className="text-xs text-gray-400 truncate max-w-[12rem]">{authUser.email || '—'}</p>
                {memberSince && <p className="text-[11px] text-gray-500">Member since {memberSince}</p>}
              </div>

              {currentPic && (selectedImg || authUser.profilePic) && !removePic && (
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="text-xs text-red-400 hover:text-red-300 underline underline-offset-2 focus:outline-none focus:ring-2 focus:ring-red-400 rounded"
                >
                  Remove photo
                </button>
              )}
            </aside>

            {/* Form pane */}
            <div className="flex-1 p-6 sm:p-8 flex flex-col gap-6">

              {/* Avatar upload */}
              <label
                htmlFor="avatar"
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                className={[
                  'flex items-center gap-3 cursor-pointer rounded-lg border border-dashed transition px-4 py-3',
                  isDragging ? 'border-emerald-400 bg-emerald-500/10' : 'border-gray-600 hover:border-emerald-500/60',
                ].join(' ')}
              >
                <input ref={fileInputRef} onChange={handlePickImage} type="file" id="avatar" accept=".png,.jpg,.jpeg,image/png,image/jpeg" className="hidden" />
                <img src={selectedImg ? previewUrl : assets.avatar_icon} alt="" className="w-10 h-10 rounded-full object-cover ring-1 ring-gray-600" />
                <div className="text-sm">
                  <p className="text-gray-200">{selectedImg ? selectedImg.name : 'Upload, drop, or paste an image'}</p>
                  <p className="text-xs text-gray-500">PNG or JPG · up to 10 MB · auto-compressed</p>
                </div>
              </label>

              {/* Basic info section */}
              <FormSection icon={AtIcon} title="Basic information" subtitle="How others see you">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-gray-400">
                    <label htmlFor="name">Display name</label>
                    <span>{name.length}/{MAX_NAME_LEN}</span>
                  </div>
                  <input
                    id="name" value={name}
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => setNameTouched(true)}
                    type="text" maxLength={MAX_NAME_LEN} placeholder="Your name" required
                    className={[
                      'w-full p-2.5 bg-black/30 border rounded-md focus:outline-none focus:ring-2 text-gray-100 placeholder-gray-500',
                      nameTouched && name.trim().length < 2 ? 'border-red-500/60 focus:ring-red-400' : 'border-gray-600 focus:ring-emerald-400',
                    ].join(' ')}
                  />
                  {nameTouched && name.trim().length < 2 && <p className="text-xs text-red-400">Name must be at least 2 characters.</p>}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-gray-400">
                    <label htmlFor="username">Username</label>
                    <span>{username.length}/{MAX_USERNAME_LEN}</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">@</span>
                    <input
                      id="username" value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
                      type="text" maxLength={MAX_USERNAME_LEN}
                      placeholder="yourhandle"
                      className={[
                        'w-full pl-8 pr-3 py-2.5 bg-black/30 border rounded-md focus:outline-none focus:ring-2 text-gray-100 placeholder-gray-500',
                        username && !USERNAME_REGEX.test(username.toLowerCase()) ? 'border-red-500/60 focus:ring-red-400' : 'border-gray-600 focus:ring-emerald-400',
                      ].join(' ')}
                    />
                  </div>
                  {username && !USERNAME_REGEX.test(username.toLowerCase()) && (
                    <p className="text-xs text-red-400">3-30 chars · lowercase letters, numbers, dots, underscores</p>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-gray-400">
                    <label htmlFor="bio">Bio</label>
                    <span className={bio.length > MAX_BIO_LEN ? 'text-red-400' : ''}>{bio.length}/{MAX_BIO_LEN}</span>
                  </div>
                  <textarea
                    id="bio" rows={3} value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={MAX_BIO_LEN} placeholder="Write a short bio…"
                    className="w-full p-2.5 bg-black/30 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 text-gray-100 placeholder-gray-500 resize-none"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-gray-400">
                    <label htmlFor="status">Status message</label>
                    <span>{statusMessage.length}/{MAX_STATUS_LEN}</span>
                  </div>
                  <div className="flex gap-2">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker((v) => !v)}
                        className="w-11 h-11 rounded-md bg-black/30 border border-gray-600 hover:border-emerald-500/60 text-xl focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        aria-label="Choose status emoji"
                      >
                        {statusEmoji || '😊'}
                      </button>
                      {showEmojiPicker && (
                        <div className="absolute top-full left-0 mt-1 z-20 w-64 p-2 rounded-lg bg-gray-900 border border-gray-700 shadow-xl grid grid-cols-8 gap-1">
                          {STATUS_EMOJIS.map((em) => (
                            <button
                              key={em} type="button"
                              onClick={() => { setStatusEmoji(em); setShowEmojiPicker(false); }}
                              className="text-lg hover:bg-white/10 rounded p-1 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <input
                      id="status" value={statusMessage}
                      onChange={(e) => setStatusMessage(e.target.value)}
                      type="text" maxLength={MAX_STATUS_LEN}
                      placeholder="What are you up to?"
                      className="flex-1 p-2.5 bg-black/30 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 text-gray-100 placeholder-gray-500"
                    />
                  </div>
                </div>
              </FormSection>

              {/* Contact section */}
              <FormSection icon={PhoneIcon} title="Contact" subtitle="Optional contact info">
                <div className="space-y-1">
                  <label htmlFor="phone" className="text-xs text-gray-400">Phone number</label>
                  <input
                    id="phone" value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    type="tel" placeholder="+91 98765 43210"
                    className="w-full p-2.5 bg-black/30 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 text-gray-100 placeholder-gray-500"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="website" className="text-xs text-gray-400">Website</label>
                  <input
                    id="website" value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    type="url" placeholder="https://example.com"
                    className="w-full p-2.5 bg-black/30 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 text-gray-100 placeholder-gray-500"
                  />
                </div>
              </FormSection>

              {/* Location section */}
              <FormSection icon={PinIcon} title="Location" subtitle="Where you're based">
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  type="text" placeholder="Mumbai, India"
                  className="w-full p-2.5 bg-black/30 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 text-gray-100 placeholder-gray-500"
                />
              </FormSection>

              {/* Messages */}
              {error && <p role="alert" className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-md px-3 py-2">{error}</p>}
              {success && <p role="status" aria-live="polite" className="text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-3 py-2">Profile updated.</p>}

              {/* Actions */}
              <div className="flex items-center gap-3 pt-1">
                <button type="submit" disabled={!isDirty || isSaving} className="flex-1 py-2.5 bg-gradient-to-r from-emerald-400 via-green-500 to-teal-500 text-white font-medium rounded-full shadow-lg hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-emerald-300">
                  {isSaving ? 'Saving…' : 'Save changes'}
                </button>
                <button type="button" onClick={handleReset} disabled={!isDirty || isSaving} className="px-4 py-2.5 text-sm text-gray-300 border border-gray-600 rounded-full hover:border-gray-400 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-emerald-400">
                  Reset
                </button>
              </div>
            </div>
          </form>
        )}

        {/* ═══════════════════════════════════════════════════════
           TAB: PREFERENCES
           ═══════════════════════════════════════════════════════ */}
        {activeTab === 'preferences' && (
          <div className="p-6 sm:p-8 flex flex-col gap-6 max-w-2xl">

            <FormSection icon={TranslateIcon} title="Language & Region" subtitle="Localization settings">
              <div className="space-y-1">
                <label htmlFor="language" className="text-xs text-gray-400">Language</label>
                <select
                  id="language" value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full p-2.5 bg-black/30 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 text-gray-100"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code} className="bg-gray-900">{l.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="timezone" className="text-xs text-gray-400">Timezone</label>
                <select
                  id="timezone" value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full p-2.5 bg-black/30 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 text-gray-100"
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz} className="bg-gray-900">{tz}</option>
                  ))}
                </select>
                <p className="text-[11px] text-gray-500">Auto-detected: {detectTimezone()}</p>
              </div>
            </FormSection>

            <FormSection icon={BellIcon} title="Notifications" subtitle="Control how you're notified">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-white/[0.02] border border-gray-700/50">
                  <div>
                    <p className="text-sm text-gray-200">Sound</p>
                    <p className="text-xs text-gray-500">Play a sound for new messages</p>
                  </div>
                  <Toggle checked={notifSound} onChange={setNotifSound} />
                </div>

                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-white/[0.02] border border-gray-700/50">
                  <div>
                    <p className="text-sm text-gray-200">Desktop notifications</p>
                    <p className="text-xs text-gray-500">Show browser notifications when tab is hidden</p>
                  </div>
                  <Toggle checked={notifDesktop} onChange={setNotifDesktop} />
                </div>

                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-white/[0.02] border border-gray-700/50">
                  <div>
                    <p className="text-sm text-gray-200">Email notifications</p>
                    <p className="text-xs text-gray-500">Get email summaries and updates</p>
                  </div>
                  <Toggle checked={notifEmail} onChange={setNotifEmail} />
                </div>
              </div>
            </FormSection>

            <button
              type="button"
              onClick={handleSavePrefs}
              disabled={!prefsDirty || isSavingPrefs}
              className="py-2.5 bg-gradient-to-r from-emerald-400 via-green-500 to-teal-500 text-white font-medium rounded-full shadow-lg hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-emerald-300"
            >
              {isSavingPrefs ? 'Saving…' : 'Save preferences'}
            </button>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════
           TAB: SECURITY
           ═══════════════════════════════════════════════════════ */}
        {activeTab === 'security' && (
          <div className="p-6 sm:p-8 flex flex-col gap-8">

            {/* Password change */}
            <form onSubmit={handlePasswordChange} className="flex flex-col gap-5 max-w-md">
              <FormSection icon={ShieldIcon} title="Change password" subtitle="Update your login credentials">
                <div className="space-y-1">
                  <label htmlFor="current-pw" className="text-xs text-gray-400">Current password</label>
                  <div className="relative">
                    <input
                      id="current-pw" type={showCurrentPw ? 'text' : 'password'} value={currentPw}
                      onChange={(e) => setCurrentPw(e.target.value)} disabled={isChangingPw} required
                      className="w-full p-2.5 pr-16 bg-black/30 border border-gray-600 rounded-md text-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                      placeholder="••••••••"
                    />
                    <button type="button" onClick={() => setShowCurrentPw((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-200">
                      {showCurrentPw ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="new-pw" className="text-xs text-gray-400">New password</label>
                  <div className="relative">
                    <input
                      id="new-pw" type={showNewPw ? 'text' : 'password'} value={newPw}
                      onChange={(e) => setNewPw(e.target.value)} disabled={isChangingPw} required minLength={8}
                      className="w-full p-2.5 pr-16 bg-black/30 border border-gray-600 rounded-md text-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                      placeholder="••••••••"
                    />
                    <button type="button" onClick={() => setShowNewPw((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-200">
                      {showNewPw ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {newPw && (
                    <div className="space-y-1 pt-1">
                      <div className="flex gap-1">
                        {[1, 2, 3, 4].map((n) => (
                          <div key={n} className={`h-1 flex-1 rounded-full transition-colors ${n <= pwStrength.score ? pwStrength.color : 'bg-gray-700'}`} />
                        ))}
                      </div>
                      <p className={`text-[11px] ${pwStrength.text}`}>Strength: {pwStrength.label}</p>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label htmlFor="confirm-pw" className="text-xs text-gray-400">Confirm new password</label>
                  <div className="relative">
                    <input
                      id="confirm-pw" type={showConfirmPw ? 'text' : 'password'} value={confirmPw}
                      onChange={(e) => setConfirmPw(e.target.value)} disabled={isChangingPw} required
                      className={`w-full p-2.5 pr-16 bg-black/30 border rounded-md text-gray-100 focus:outline-none focus:ring-2 ${pwMismatch ? 'border-red-500/60 focus:ring-red-400' : 'border-gray-600 focus:ring-emerald-400'}`}
                      placeholder="••••••••"
                    />
                    <button type="button" onClick={() => setShowConfirmPw((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-200">
                      {showConfirmPw ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {pwMismatch && <p className="text-xs text-red-400">Passwords do not match.</p>}
                </div>

                {pwError && <p role="alert" className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-md px-3 py-2">{pwError}</p>}
                {pwSuccess && <p role="status" className="text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-3 py-2">Password changed successfully.</p>}

                <button type="submit" disabled={isChangingPw || pwMismatch || !currentPw || !newPw || !confirmPw} className="py-2.5 bg-gradient-to-r from-emerald-400 via-green-500 to-teal-500 text-white font-medium rounded-full shadow-lg hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-emerald-300">
                  {isChangingPw ? 'Updating…' : 'Update password'}
                </button>
              </FormSection>
            </form>

            {/* 2FA + Alerts + Recovery */}
            <div className="flex flex-col gap-6 max-w-md">
              <FormSection icon={ShieldIcon} title="Two-factor authentication" subtitle="Add an extra layer of security">
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-white/[0.02] border border-gray-700/50">
                  <div>
                    <p className="text-sm text-gray-200">2FA</p>
                    <p className="text-xs text-gray-500">
                      {twoFAEnabled ? 'Enabled via authenticator app' : 'Not enabled'}
                    </p>
                  </div>
                  <Toggle
                    checked={twoFAEnabled}
                    onChange={(v) => {
                      if (v) setShowTwoFAModal(true);
                      else { setTwoFAEnabled(false); toast('2FA disabled — save to apply'); }
                    }}
                  />
                </div>
              </FormSection>

              <FormSection icon={BellIcon} title="Security alerts" subtitle="Get notified about unusual activity">
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-white/[0.02] border border-gray-700/50">
                  <div>
                    <p className="text-sm text-gray-200">Login alerts</p>
                    <p className="text-xs text-gray-500">Email me on new device sign-in</p>
                  </div>
                  <Toggle checked={loginAlerts} onChange={setLoginAlerts} />
                </div>

                <div className="space-y-1">
                  <label htmlFor="recovery-email" className="text-xs text-gray-400">Recovery email</label>
                  <input
                    id="recovery-email" value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    type="email" placeholder="backup@example.com"
                    className="w-full p-2.5 bg-black/30 border border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-400 text-gray-100 placeholder-gray-500"
                  />
                  <p className="text-[11px] text-gray-500">Used to recover your account if you lose access</p>
                </div>
              </FormSection>

              <button
                type="button"
                onClick={handleSaveSecurity}
                disabled={!secDirty || isSavingSec}
                className="py-2.5 bg-gradient-to-r from-emerald-400 via-green-500 to-teal-500 text-white font-medium rounded-full shadow-lg hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-emerald-300"
              >
                {isSavingSec ? 'Saving…' : 'Save security settings'}
              </button>
            </div>

            {/* Active session */}
            <FormSection icon={DeviceIcon} title="Active session" subtitle="Where you're currently signed in">
              <div className="p-4 rounded-lg bg-white/[0.02] border border-gray-700/50 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-gray-200">{device.browser} on {device.os}</p>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">Current</span>
                </div>
                <p className="text-xs text-gray-500">Signed in on this device</p>
                <p className="text-xs text-gray-500">
                  Session started: {authUser?.createdAt ? new Date(authUser.createdAt).toLocaleDateString() : 'recently'}
                </p>
              </div>
            </FormSection>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════
           TAB: DANGER ZONE
           ═══════════════════════════════════════════════════════ */}
        {activeTab === 'danger' && (
          <div className="p-6 sm:p-8 flex flex-col gap-6">

            <div>
              <h2 className="text-lg font-semibold text-emerald-300">Account data</h2>
              <p className="text-xs text-gray-400 mt-1">Download a copy of your profile data in JSON format.</p>
            </div>
            <button type="button" onClick={handleExportData} className="self-start px-4 py-2 rounded-md border border-gray-600 text-sm text-gray-200 hover:border-emerald-500/60 hover:text-emerald-300 transition focus:outline-none focus:ring-2 focus:ring-emerald-400">
              Export my data
            </button>

            <hr className="border-gray-700/50" />

            <div>
              <h2 className="text-lg font-semibold text-amber-300">Chat history</h2>
              <p className="text-xs text-gray-400 mt-1">Delete all your messages with every user. Cannot be undone.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowClearChatsModal(true)}
              className="self-start px-4 py-2 rounded-md border border-amber-500/60 text-sm text-amber-300 hover:bg-amber-500/10 transition focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              Clear all chats
            </button>

            <hr className="border-gray-700/50" />

            <div>
              <h2 className="text-lg font-semibold text-amber-300">Deactivate account</h2>
              <p className="text-xs text-gray-400 mt-1">Temporarily disable your account. You can reactivate by logging in within 30 days.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeactivateModal(true)}
              className="self-start px-4 py-2 rounded-md border border-amber-500/60 text-sm text-amber-300 hover:bg-amber-500/10 transition focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              Deactivate account
            </button>

            <hr className="border-gray-700/50" />

            <div>
              <h2 className="text-lg font-semibold text-red-300">Delete account</h2>
              <p className="text-xs text-gray-400 mt-1">Permanently remove your account and all messages. This cannot be undone.</p>
            </div>
            <button
              type="button"
              onClick={() => { setDeleteError(''); setShowDeleteModal(true); }}
              className="self-start px-4 py-2 rounded-md border border-red-500/60 text-sm text-red-300 hover:bg-red-500/10 transition focus:outline-none focus:ring-2 focus:ring-red-400"
            >
              Delete my account
            </button>
          </div>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════
         MODALS
         ═══════════════════════════════════════════════════════ */}
      <DeleteAccountModal
        open={showDeleteModal}
        email={authUser.email}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteConfirm}
        isLoading={isDeleting}
        error={deleteError}
      />

      <ConfirmModal
        open={showClearChatsModal}
        title="Clear all chats?"
        message="This will delete all messages you've sent and received. This action cannot be undone."
        confirmLabel="Clear all"
        onClose={() => setShowClearChatsModal(false)}
        onConfirm={handleClearChats}
        isLoading={isClearingChats}
        variant="danger"
      />

      <ConfirmModal
        open={showDeactivateModal}
        title="Deactivate account?"
        message="Your account will be hidden from others. You can reactivate by logging in within 30 days."
        confirmLabel="Deactivate"
        onClose={() => setShowDeactivateModal(false)}
        onConfirm={handleDeactivate}
        isLoading={isDeactivating}
        variant="danger"
      />

      <TwoFASetupModal
        open={showTwoFAModal}
        onClose={() => setShowTwoFAModal(false)}
        onEnable={() => { setTwoFAEnabled(true); setShowTwoFAModal(false); }}
      />

      {showPreviewModal && currentPic && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setShowPreviewModal(false)} role="dialog" aria-modal="true"
        >
          <img src={currentPic} alt="Full-size profile" className="max-w-full max-h-full rounded-2xl shadow-2xl" />
        </div>
      )}
    </div>
  );
};

export default ProfilePage;