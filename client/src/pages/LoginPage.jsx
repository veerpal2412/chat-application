import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import assets from '../assets/assets';
import { useAuth } from '../../context/AuthContext';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REMEMBER_EMAIL_KEY = 'rememberEmail';
const THEME_KEY = 'loginTheme';
const MIN_PASSWORD_LEN = 8;
const MIN_BIO_LEN = 10;
const MAX_BIO_LEN = 200;
const PASSWORD_REVEAL_TIMEOUT = 30000;
const SUCCESS_SCREEN_MS = 800;

const COMMON_DOMAINS = [
  'gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com',
  'icloud.com', 'protonmail.com', 'live.com', 'rediffmail.com',
];

const EMAIL_TYPOS = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com',
  'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmaill.com': 'gmail.com',
  'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahho.com': 'yahoo.com',
  'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outllok.com': 'outlook.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmai.com': 'hotmail.com',
  'iclod.com': 'icloud.com', 'icluod.com': 'icloud.com',
  'proton.com': 'protonmail.com', 'protonmal.com': 'protonmail.com',
};

const SESSION_OPTIONS = [
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
  { value: '7d', label: '1 week' },
  { value: '30d', label: '30 days' },
];

const TESTIMONIALS = [
  { quote: 'Best chat app I have used. So fast and clean!', name: 'Priya S.', role: 'Daily user' },
  { quote: 'Real-time delivery is instant. My team loves it.', name: 'Rahul M.', role: 'Product Manager' },
  { quote: 'Finally an app that just works. Beautiful UI.', name: 'Sneha K.', role: 'Designer' },
  { quote: 'Setup took 30 seconds. Messaging is lightning fast.', name: 'Arjun P.', role: 'Developer' },
];

/* ═══════════════════════════════════════════════════════════════════
   GLOBAL KEYFRAMES — injected once per render (browser dedupes)
   ═══════════════════════════════════════════════════════════════════ */
const GlobalKeyframes = () => (
  <style>{`
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      20% { transform: translateX(-6px); }
      40% { transform: translateX(6px); }
      60% { transform: translateX(-4px); }
      80% { transform: translateX(4px); }
    }
    @keyframes progress {
      0% { width: 0%; }
      100% { width: 100%; }
    }
    @keyframes scaleIn {
      0% { transform: scale(0.85); opacity: 0; }
      100% { transform: scale(1); opacity: 1; }
    }
    @keyframes scan {
      0%, 100% { transform: scale(1); opacity: 0.5; }
      50% { transform: scale(1.4); opacity: 1; }
    }
    @keyframes slideDown {
      0% { transform: translateY(-10px); opacity: 0; }
      100% { transform: translateY(0); opacity: 1; }
    }
    @keyframes fadeUp {
      0% { transform: translateY(8px); opacity: 0; }
      100% { transform: translateY(0); opacity: 1; }
    }
    @keyframes ripple {
      0% { transform: scale(0.8); opacity: 0.6; }
      100% { transform: scale(2); opacity: 0; }
    }
  `}</style>
);

/* ═══════════════════════════════════════════════════════════════════
   UTILITIES
   ═══════════════════════════════════════════════════════════════════ */
const generatePassword = (length = 16) => {
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const digits = '0123456789';
  const symbols = '!@#$%^&*_+-=?';
  const all = lower + upper + digits + symbols;

  let pw = '';
  pw += lower[Math.floor(Math.random() * lower.length)];
  pw += upper[Math.floor(Math.random() * upper.length)];
  pw += digits[Math.floor(Math.random() * digits.length)];
  pw += symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 4; i < length; i++) pw += all[Math.floor(Math.random() * all.length)];

  const arr = pw.split('');
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join('');
};

const suggestEmail = (email) => {
  if (!email || !email.includes('@')) return null;
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf('@');
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (!local || !domain) return null;
  if (COMMON_DOMAINS.includes(domain)) return null;
  if (EMAIL_TYPOS[domain]) return `${local}@${EMAIL_TYPOS[domain]}`;
  return null;
};

const checkPasswordCriteria = (pw) => [
  { label: 'At least 8 characters', met: pw.length >= 8 },
  { label: 'Lowercase letter (a-z)', met: /[a-z]/.test(pw) },
  { label: 'Uppercase letter (A-Z)', met: /[A-Z]/.test(pw) },
  { label: 'Number (0-9)', met: /\d/.test(pw) },
  { label: 'Symbol (!@#$…)', met: /[^a-zA-Z0-9]/.test(pw) },
];

/* ═══════════════════════════════════════════════════════════════════
   VALIDATORS
   ═══════════════════════════════════════════════════════════════════ */
const validateFullName = (v) => {
  if (!v.trim()) return 'Full name is required';
  if (v.trim().length < 2) return 'Must be at least 2 characters';
  if (v.trim().length > 50) return 'Must be under 50 characters';
  return '';
};

const validateEmail = (v) => {
  if (!v.trim()) return 'Email is required';
  if (!EMAIL_REGEX.test(v.trim())) return 'Enter a valid email address';
  return '';
};

const validatePasswordSignup = (pw) => {
  if (!pw) return 'Password is required';
  if (pw.length < MIN_PASSWORD_LEN) return `Must be at least ${MIN_PASSWORD_LEN} characters`;
  const criteria = checkPasswordCriteria(pw);
  if (criteria.filter((c) => c.met).length < 3) return 'Password too weak — meet at least 3 criteria';
  return '';
};

const validatePasswordLogin = (pw) => {
  if (!pw) return 'Password is required';
  if (pw.length < 6) return 'Password is too short';
  return '';
};

const validateConfirmPassword = (v, pw) => {
  if (!v) return 'Please confirm your password';
  if (v !== pw) return 'Passwords do not match';
  return '';
};

const validateBio = (v) => {
  if (!v.trim()) return 'Bio is required';
  if (v.trim().length < MIN_BIO_LEN) return `Must be at least ${MIN_BIO_LEN} characters`;
  if (v.length > MAX_BIO_LEN) return `Must be under ${MAX_BIO_LEN} characters`;
  return '';
};

const getPasswordStrength = (pw) => {
  if (!pw) return { score: 0, label: '', color: 'bg-gray-700', percent: 0 };
  const criteria = checkPasswordCriteria(pw);
  const metCount = criteria.filter((c) => c.met).length;
  const lengthBonus = pw.length >= 12 ? 1 : 0;
  let score = metCount + lengthBonus;
  if (score > 4) score = 4;
  if (score < 1) score = 1;
  const map = {
    1: { score: 1, label: 'Weak', color: 'bg-red-500', percent: 25 },
    2: { score: 2, label: 'Fair', color: 'bg-yellow-500', percent: 50 },
    3: { score: 3, label: 'Good', color: 'bg-lime-500', percent: 75 },
    4: { score: 4, label: 'Strong', color: 'bg-emerald-500', percent: 100 },
  };
  return map[score];
};

const getErrorMessage = (err, fallback = 'Something went wrong') =>
  err?.response?.data?.message || err?.message || fallback;

/* Friendly error messages — transform raw backend errors */
const getFriendlyError = (err, fallback = 'Something went wrong. Please try again.') => {
  const raw = getErrorMessage(err, fallback);
  const lower = raw.toLowerCase();

  if (lower.includes('invalid email or password') || lower.includes('invalid credentials')) {
    return 'Incorrect email or password. If you forgot it, click "Forgot password?".';
  }
  if (lower.includes('too many attempts') || lower.includes('rate limit')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (lower.includes('user not found') || lower.includes('no account') || lower.includes('not registered')) {
    return 'No account found with this email. Try creating a new account.';
  }
  if (lower.includes('already exists') || lower.includes('already registered')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (lower.includes('network') || lower.includes('timeout') || lower.includes('econnaborted')) {
    return 'Connection problem. Check your internet and try again.';
  }
  return raw;
};

/* ═══════════════════════════════════════════════════════════════════
   ICONS
   ═══════════════════════════════════════════════════════════════════ */
const Icon = ({ path, className = 'w-4 h-4' }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d={path} />
  </svg>
);

const MailIcon = () => <Icon path="M3 8l9 6 9-6M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />;
const LockIcon = () => <Icon path="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />;
const UserIcon = () => <Icon path="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />;
const FingerprintIcon = () => <Icon path="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3m-2.118 6.844A21.88 21.88 0 0015.171 17m3.839 1.132c.645-2.266.99-4.659.99-7.132A8 8 0 008 4.07M3 15.364c.64-1.319 1-2.8 1-4.364 0-1.457.39-2.823 1.07-4" />;
const EyeIcon = ({ open }) =>
  open ? (
    <Icon path="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
  ) : (
    <Icon path="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
  );
const AlertIcon = () => <Icon path="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />;
const CheckIcon = () => <Icon path="M5 13l4 4L19 7" />;
const ArrowLeftIcon = () => <Icon path="M15 19l-7-7 7-7" />;
const SparkleIcon = () => <Icon path="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />;
const ShuffleIcon = () => <Icon path="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />;
const ShieldIcon = () => <Icon path="M9 12l2 2 4-4M12 21c-4.5-1.5-7-5-7-9V6l7-3 7 3v6c0 4-2.5 7.5-7 9z" />;
const CopyIcon = () => <Icon path="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />;
const QuoteIcon = () => <Icon path="M9.5 21L7 14.5c0-1.5 0-3 .5-4.5C8.5 8 10 6.5 12 6v2c-1 0-1.5 1-1.5 2.5H12V21H9.5zm7 0L14 14.5c0-1.5 0-3 .5-4.5C15.5 8 17 6.5 19 6v2c-1 0-1.5 1-1.5 2.5H19V21h-2.5z" />;
const SunIcon = () => <Icon path="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />;
const MoonIcon = () => <Icon path="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />;
const BoltIcon = () => <Icon path="M13 10V3L4 14h7v7l9-11h-7z" />;
const ClockIcon = () => <Icon path="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />;

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>
);

const GitHubIcon = ({ className = 'w-[18px] h-[18px]' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path fill="currentColor" d="M12 .3a12 12 0 00-3.8 23.4c.6.1.8-.3.8-.6v-2.1c-3.3.7-4-1.6-4-1.6-.5-1.4-1.3-1.8-1.3-1.8-1.1-.8.1-.8.1-.8 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.4 11.4 0 016 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0012 .3z"/>
  </svg>
);

/* ═══════════════════════════════════════════════════════════════════
   BRAND MARK (with status dot + gradient wordmark)
   ═══════════════════════════════════════════════════════════════════ */
const BrandMark = ({ size = 'md', theme = 'dark' }) => {
  const isDark = theme === 'dark';
  const imgSize = size === 'lg' ? 'w-10 h-10' : size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const dotSize = size === 'lg' ? 'w-3 h-3' : 'w-2.5 h-2.5';
  const textSize = size === 'lg' ? 'text-xl' : 'text-lg';
  return (
    <div className={`flex items-center gap-2.5`}>
      <div className="relative">
        <img src={assets.logo_big} alt="logo" className={imgSize} />
        <span
          className={`absolute -bottom-0.5 -right-0.5 ${dotSize} rounded-full bg-emerald-500 ring-2 animate-pulse ${
            isDark ? 'ring-[#022c22]' : 'ring-white'
          }`}
        />
      </div>
      <span className={`${textSize} font-bold tracking-tight ${isDark ? 'text-white' : 'text-gray-900'}`}>
        Chat<span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent">App</span>
      </span>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   FORM INPUT
   ═══════════════════════════════════════════════════════════════════ */
const FormInput = ({
  id, type = 'text', value, onChange, onBlur, placeholder,
  icon: IconComp, error, rightSlot, hint, autoComplete, autoFocus, disabled, theme = 'dark', ...rest
}) => (
  <div className="space-y-1.5">
    <div className="relative group">
      <div
        className={[
          'absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors',
          error ? 'text-red-400' : theme === 'dark' ? 'text-gray-500 group-focus-within:text-emerald-400' : 'text-gray-400 group-focus-within:text-emerald-500',
        ].join(' ')}
      >
        {IconComp && <IconComp />}
      </div>
      <input
        id={id} type={type} value={value} onChange={onChange} onBlur={onBlur}
        placeholder={placeholder} autoComplete={autoComplete} autoFocus={autoFocus}
        disabled={disabled}
        className={[
          'w-full pl-11 py-3 pr-4 rounded-xl text-sm font-medium',
          'transition-all duration-200 outline-none',
          rightSlot ? 'pr-12' : 'pr-4',
          theme === 'dark'
            ? 'bg-white/[0.04] border border-white/[0.08] text-white placeholder-gray-500 focus:bg-white/[0.06]'
            : 'bg-gray-50 border border-gray-200 text-gray-900 placeholder-gray-400 focus:bg-white',
          error
            ? 'border-red-500/60 focus:border-red-400 focus:ring-4 focus:ring-red-500/10'
            : theme === 'dark'
            ? 'hover:border-white/20 focus:border-emerald-500/60 focus:ring-4 focus:ring-emerald-500/15'
            : 'hover:border-emerald-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10',
          disabled && 'opacity-50 cursor-not-allowed',
        ].join(' ')}
        {...rest}
      />
      {rightSlot && (
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2">{rightSlot}</div>
      )}
    </div>
    {error && (
      <div className="flex items-center gap-1.5 text-xs text-red-400 pl-1">
        <AlertIcon /><span>{error}</span>
      </div>
    )}
    {hint && !error && (
      <div className={`text-xs pl-1 ${theme === 'dark' ? 'text-gray-500' : 'text-gray-500'}`}>{hint}</div>
    )}
  </div>
);

/* ═══════════════════════════════════════════════════════════════════
   PASSWORD CRITERIA
   ═══════════════════════════════════════════════════════════════════ */
const PasswordCriteria = ({ password, theme = 'dark' }) => {
  const criteria = checkPasswordCriteria(password);
  return (
    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
      {criteria.map((c) => (
        <div
          key={c.label}
          className={`flex items-center gap-2 text-[11px] transition-colors ${
            c.met ? 'text-emerald-400' : theme === 'dark' ? 'text-gray-500' : 'text-gray-400'
          }`}
        >
          <div
            className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition-colors ${
              c.met ? 'bg-emerald-500/20 text-emerald-400' : theme === 'dark' ? 'bg-white/5' : 'bg-gray-100'
            }`}
          >
            {c.met && <div className="scale-75"><CheckIcon /></div>}
          </div>
          <span>{c.label}</span>
        </div>
      ))}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   TRUST BADGES
   ═══════════════════════════════════════════════════════════════════ */
const TrustBadges = ({ isDark }) => (
  <div
    className={`mt-5 pt-4 border-t flex items-center justify-center gap-3 text-[10px] font-medium ${
      isDark ? 'border-white/[0.04] text-gray-500' : 'border-gray-100 text-gray-400'
    }`}
  >
    <span className="flex items-center gap-1">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
      SSL Secured
    </span>
    <span className="opacity-30">·</span>
    <span className="flex items-center gap-1">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
      Fast
    </span>
    <span className="opacity-30">·</span>
    <span className="flex items-center gap-1">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
      2FA Ready
    </span>
  </div>
);

/* ═══════════════════════════════════════════════════════════════════
   KEYBOARD HINT
   ═══════════════════════════════════════════════════════════════════ */
const KeyboardHint = ({ isDark }) => (
  <div className={`hidden sm:flex items-center justify-center gap-1.5 mt-4 text-[10px] ${isDark ? 'text-gray-600' : 'text-gray-400'}`}>
    <span>Press</span>
    <kbd className={`px-1.5 py-0.5 rounded border font-medium ${isDark ? 'border-white/10 bg-white/[0.04] text-gray-400' : 'border-gray-200 bg-gray-100 text-gray-500'}`}>
      Ctrl
    </kbd>
    <span>+</span>
    <kbd className={`px-1.5 py-0.5 rounded border font-medium ${isDark ? 'border-white/10 bg-white/[0.04] text-gray-400' : 'border-gray-200 bg-gray-100 text-gray-500'}`}>
      Enter
    </kbd>
    <span>to submit</span>
  </div>
);

/* ═══════════════════════════════════════════════════════════════════
   SOCIAL PROOF
   ═══════════════════════════════════════════════════════════════════ */
const SocialProof = ({ isDark }) => (
  <div className="flex items-center justify-center gap-2.5 mb-5">
    <div className="flex -space-x-1.5">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className={`w-5 h-5 rounded-full ring-2 bg-gradient-to-br ${
            ['from-emerald-400 to-teal-500', 'from-teal-400 to-cyan-500', 'from-green-400 to-emerald-500', 'from-cyan-400 to-sky-500'][i]
          } ${isDark ? 'ring-[#080d0a]' : 'ring-white'}`}
        />
      ))}
    </div>
    <span className={`text-xs ${isDark ? 'text-gray-500' : 'text-gray-500'}`}>
      <strong className={isDark ? 'text-white' : 'text-gray-900'}>2,340+</strong> users online now
    </span>
  </div>
);

/* ═══════════════════════════════════════════════════════════════════
   TERMS MODAL
   ═══════════════════════════════════════════════════════════════════ */
const TermsModal = ({ open, onClose, type = 'terms', onAccept }) => {
  const [scrolledToBottom, setScrolledToBottom] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => { if (open) setScrolledToBottom(false); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 20) setScrolledToBottom(true);
  };

  if (!open) return null;
  const title = type === 'terms' ? 'Terms of Use' : 'Privacy Policy';
  const content = type === 'terms' ? (
    <>
      <h3 className="font-semibold text-white mb-2">1. Acceptance of Terms</h3>
      <p className="mb-4">By using this service, you agree to these terms. If you do not agree, please do not use the service.</p>
      <h3 className="font-semibold text-white mb-2">2. User Conduct</h3>
      <p className="mb-4">You agree to use the service only for lawful purposes. You are responsible for all content you send and receive.</p>
      <h3 className="font-semibold text-white mb-2">3. Account Security</h3>
      <p className="mb-4">You are responsible for maintaining the confidentiality of your password. Notify us immediately of any unauthorized use.</p>
      <h3 className="font-semibold text-white mb-2">4. Content Ownership</h3>
      <p className="mb-4">You retain ownership of all content you share. By using the service, you grant us a limited license to store and transmit your content.</p>
      <h3 className="font-semibold text-white mb-2">5. Prohibited Activities</h3>
      <p className="mb-4">Spam, harassment, illegal content, impersonation, and automated scraping are strictly prohibited.</p>
      <h3 className="font-semibold text-white mb-2">6. Termination</h3>
      <p className="mb-4">We reserve the right to terminate accounts that violate these terms without prior notice.</p>
      <h3 className="font-semibold text-white mb-2">7. Limitation of Liability</h3>
      <p className="mb-4">The service is provided "as is" without warranties. We are not liable for any damages.</p>
      <h3 className="font-semibold text-white mb-2">8. Changes to Terms</h3>
      <p className="mb-4">We may update these terms. Continued use means you accept the updated terms.</p>
    </>
  ) : (
    <>
      <h3 className="font-semibold text-white mb-2">1. Information We Collect</h3>
      <p className="mb-4">We collect your name, email, password hash, bio, and profile picture. We also log device info for security.</p>
      <h3 className="font-semibold text-white mb-2">2. How We Use Your Information</h3>
      <p className="mb-4">Your information is used to provide, maintain, and improve the service. We never sell your data.</p>
      <h3 className="font-semibold text-white mb-2">3. Data Sharing</h3>
      <p className="mb-4">We only share data when required by law, to protect our rights, or with your consent.</p>
      <h3 className="font-semibold text-white mb-2">4. Data Security</h3>
      <p className="mb-4">We use industry-standard encryption. Passwords are stored using bcrypt hashing.</p>
      <h3 className="font-semibold text-white mb-2">5. Cookies</h3>
      <p className="mb-4">We use essential cookies for authentication. No tracking or advertising cookies.</p>
      <h3 className="font-semibold text-white mb-2">6. Your Rights</h3>
      <p className="mb-4">You can access, correct, or delete your data at any time from profile settings.</p>
      <h3 className="font-semibold text-white mb-2">7. Data Retention</h3>
      <p className="mb-4">We retain your data as long as your account exists. Deleted accounts are purged within 30 days.</p>
      <h3 className="font-semibold text-white mb-2">8. Contact Us</h3>
      <p className="mb-4">For privacy concerns, contact us at privacy@chatapp.example.</p>
    </>
  );

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog" aria-modal="true" onClick={onClose}
      style={{ animation: 'scaleIn 150ms ease-out' }}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/[0.08] bg-[#0a0f0c] shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-white/[0.06]">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button
            type="button" onClick={onClose}
            className="text-gray-400 hover:text-white rounded-lg p-1.5 hover:bg-white/[0.06] transition"
          >
            <Icon path="M6 18L18 6M6 6l12 12" className="w-5 h-5" />
          </button>
        </div>
        <div ref={containerRef} onScroll={handleScroll} className="p-5 max-h-[50vh] overflow-y-auto text-sm text-gray-300 leading-relaxed">
          {content}
        </div>
        <div className="p-5 border-t border-white/[0.06] flex gap-2.5">
          <button
            type="button" onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-white/10 text-gray-300 text-sm font-medium hover:bg-white/[0.04] transition"
          >
            Cancel
          </button>
          <button
            type="button" onClick={() => { onAccept?.(); onClose(); }} disabled={!scrolledToBottom}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-95 transition"
          >
            {scrolledToBottom ? 'Accept' : 'Scroll to accept'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   TESTIMONIALS
   ═══════════════════════════════════════════════════════════════════ */
const Testimonials = () => {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % TESTIMONIALS.length), 5000);
    return () => clearInterval(t);
  }, []);
  const t = TESTIMONIALS[idx];
  return (
    <div className="pt-6 border-t border-white/[0.06]">
      <div className="flex items-start gap-3" key={idx} style={{ animation: 'fadeUp 300ms ease-out' }}>
        <div className="text-emerald-400/40 shrink-0 mt-0.5">
          <QuoteIcon />
        </div>
        <div className="flex-1">
          <p className="text-sm text-gray-300 leading-relaxed italic">"{t.quote}"</p>
          <div className="flex items-center gap-2.5 mt-3">
            <div className="w-8 h-8 rounded-full bg-emerald-500/20 ring-1 ring-emerald-500/30 flex items-center justify-center text-emerald-300 text-xs font-bold">
              {t.name.charAt(0)}
            </div>
            <div>
              <p className="text-xs text-white font-medium">{t.name}</p>
              <p className="text-[10px] text-gray-500">{t.role}</p>
            </div>
          </div>
        </div>
      </div>
      <div className="flex gap-1.5 mt-4">
        {TESTIMONIALS.map((_, i) => (
          <button
            key={i} type="button" onClick={() => setIdx(i)}
            className={`h-1 rounded-full transition-all ${i === idx ? 'w-6 bg-emerald-400' : 'w-1 bg-white/20 hover:bg-white/40'}`}
            aria-label={`Show testimonial ${i + 1}`}
          />
        ))}
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   FORGOT PASSWORD MODAL
   ═══════════════════════════════════════════════════════════════════ */
const ForgotPasswordModal = ({ open, onClose, initialEmail = '' }) => {
  const { axios } = useAuth();
  const [email, setEmail] = useState(initialEmail);
  const [isSending, setIsSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) { setEmail(initialEmail); setIsSending(false); setSent(false); setError(''); }
  }, [open, initialEmail]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape' && !isSending) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isSending, onClose]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const err = validateEmail(email);
    if (err) return setError(err);
    try {
      setIsSending(true);
      await axios.post('/api/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(getFriendlyError(err, 'Could not send reset email.'));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog" aria-modal="true" onClick={() => !isSending && onClose()}
      style={{ animation: 'scaleIn 150ms ease-out' }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0a0f0c] p-7 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        {sent ? (
          <>
            <div className="flex flex-col items-center text-center py-2">
              <div
                className="w-14 h-14 rounded-full bg-emerald-500/15 ring-2 ring-emerald-500/30 flex items-center justify-center text-emerald-400 mb-4"
                style={{ animation: 'scaleIn 300ms ease-out' }}
              >
                <div className="scale-150"><CheckIcon /></div>
              </div>
              <h2 className="text-lg font-semibold text-white mb-2">Check your inbox</h2>
              <p className="text-sm text-gray-400 leading-relaxed">
                If <span className="text-emerald-300 font-medium">{email}</span> is registered, a reset link is on its way.
              </p>
              <p className="text-xs text-gray-500 mt-2">Didn't get it? Check spam folder.</p>
            </div>
            <button
              type="button" onClick={onClose}
              className="mt-6 w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-sm font-semibold hover:opacity-95 transition"
            >
              Back to sign in
            </button>
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold text-white mb-1">Reset your password</h2>
            <p className="text-sm text-gray-400 mb-5">Enter your email and we'll send a reset link.</p>
            <form onSubmit={handleSubmit} className="space-y-4">
              <FormInput
                id="forgot-email" type="email" value={email}
                onChange={(e) => { setEmail(e.target.value); if (error) setError(''); }}
                placeholder="you@example.com" icon={MailIcon} error={error}
                autoFocus disabled={isSending} required theme="dark"
              />
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button" onClick={onClose} disabled={isSending}
                  className="flex-1 py-2.5 rounded-xl border border-white/10 text-gray-300 text-sm font-medium hover:bg-white/[0.04] disabled:opacity-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit" disabled={isSending || !email.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-95 active:scale-[0.98] transition flex items-center justify-center gap-2"
                >
                  {isSending && <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />}
                  {isSending ? 'Sending…' : 'Send link'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════ */
const LoginPage = () => {
  const {
    login,
    loginWithGoogle,
    loginWithGitHub,
    checkAuth,
    authUser,
    isOnline,
    isLoading: authLoading,
    rateLimitRemaining,
    isPasskeySupported,
    authenticatePasskey,
    sendMagicLink,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  /* ---------- Mode + step ---------- */
  const [currState, setCurrState] = useState('Sign up');
  const [step, setStep] = useState(1);

  /* ---------- Fields ---------- */
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [bio, setBio] = useState('');
  const [sessionDuration, setSessionDuration] = useState('1d');

  /* ---------- UI state ---------- */
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0); // for shake animation
  const [fieldErrors, setFieldErrors] = useState({});
  const [forgotModalOpen, setForgotModalOpen] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [termsType, setTermsType] = useState('terms');
  const [showCriteria, setShowCriteria] = useState(false);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) || 'dark'; } catch { return 'dark'; }
  });
  const [emailSuggestion, setEmailSuggestion] = useState(null);

  /* ---------- Social / OAuth ---------- */
  const [socialLoading, setSocialLoading] = useState(null);
  const [handlingOAuth, setHandlingOAuth] = useState(false);

  /* ---------- Magic link ---------- */
  const [magicSending, setMagicSending] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);

  /* ---------- Passkey ---------- */
  const [passkeyLoading, setPasskeyLoading] = useState(false);

  /* ---------- Session expired banner ---------- */
  const [sessionExpired, setSessionExpired] = useState(false);

  /* ---------- Success screen ---------- */
  const [loginSuccess, setLoginSuccess] = useState(false);

  const formRef = useRef(null);
  const successDestRef = useRef('/');
  const passwordRevealTimerRef = useRef(null);

  const isSignup = currState === 'Sign up';
  const onBioStep = isSignup && step === 2;
  const pwStrength = getPasswordStrength(password);
  const isDark = theme === 'dark';

  /* ---------- Theme ---------- */
  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
  }, [theme]);

  /* ---------- Password auto-hide after 30s ---------- */
  useEffect(() => {
    if (!showPassword) return;
    passwordRevealTimerRef.current = setTimeout(() => setShowPassword(false), PASSWORD_REVEAL_TIMEOUT);
    return () => clearTimeout(passwordRevealTimerRef.current);
  }, [showPassword]);

  /* ---------- Prefill remembered email ---------- */
  useEffect(() => {
    try {
      const remembered = localStorage.getItem(REMEMBER_EMAIL_KEY);
      if (remembered) {
        setEmail(remembered);
        setRememberMe(true);
        setCurrState('Login');
      } else setRememberMe(false);
    } catch {}
  }, []);

  /* ---------- Session expired detection ---------- */
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const reason = params.get('reason');
      const errParam = params.get('error');
      const isExpired =
        reason === 'expired' ||
        errParam === 'session_expired' ||
        location.state?.sessionExpired === true;

      if (isExpired) {
        setSessionExpired(true);
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- OAuth callback: pick up ?token= from URL ---------- */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthToken = params.get('token');
    if (!oauthToken) return;
    try { localStorage.setItem('token', oauthToken); } catch {}
    window.history.replaceState({}, '', window.location.pathname);
    setHandlingOAuth(true);
    checkAuth({ silent: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- OAuth success → show success screen ---------- */
  useEffect(() => {
    if (!handlingOAuth || !authUser || loginSuccess) return;
    toast.success('Signed in successfully');
    successDestRef.current = location.state?.from?.pathname || '/';
    setLoginSuccess(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, handlingOAuth, loginSuccess]);

  /* ---------- OAuth failure → reset handlingOAuth so form shows ---------- */
  useEffect(() => {
    if (!handlingOAuth || authLoading) return;
    if (authUser) return;
    setHandlingOAuth(false);
  }, [handlingOAuth, authLoading, authUser]);

  /* ---------- Success screen → navigate after delay ---------- */
  useEffect(() => {
    if (!loginSuccess) return;
    const destination = successDestRef.current || '/';
    const timer = setTimeout(() => {
      navigate(destination, { replace: true });
    }, SUCCESS_SCREEN_MS);
    return () => clearTimeout(timer);
  }, [loginSuccess, navigate]);

  /* ---------- Safety net: authenticated → redirect ---------- */
  useEffect(() => {
    if (!authUser || handlingOAuth || loginSuccess) return;
    const from = location.state?.from?.pathname || '/';
    if (location.pathname === from) return;
    navigate(from, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser, handlingOAuth, loginSuccess, navigate, location.state, location.pathname]);

  /* ---------- Auto-focus ---------- */
  useEffect(() => {
    let id = 'email';
    if (isSignup && step === 1) id = 'fullName';
    else if (isSignup && step === 2) id = 'bio';
    const t = setTimeout(() => document.getElementById(id)?.focus(), 100);
    return () => clearTimeout(t);
  }, [currState, step, isSignup]);

  /* ---------- Email suggestion ---------- */
  useEffect(() => {
    if (!isSignup) { setEmailSuggestion(null); return; }
    const t = setTimeout(() => setEmailSuggestion(suggestEmail(email)), 400);
    return () => clearTimeout(t);
  }, [email, isSignup]);

  /* ---------- Keyboard shortcuts ---------- */
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!isSubmitting) formRef.current?.requestSubmit?.();
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        switchState(isSignup ? 'Login' : 'Sign up');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignup, isSubmitting]);

  /* ---------- Caps lock ---------- */
  const handlePasswordKeyUp = (e) => {
    if (typeof e.getModifierState === 'function') setCapsLockOn(e.getModifierState('CapsLock'));
  };

  /* ---------- Reset / switch ---------- */
  const resetForm = () => {
    setFullName(''); setEmail(''); setPassword(''); setConfirmPassword(''); setBio('');
    setStep(1); setAgreed(false); setError(''); setFieldErrors({});
    setShowPassword(false); setShowConfirm(false); setCapsLockOn(false);
    setShowCriteria(false); setEmailSuggestion(null);
    setMagicLinkSent(false);
  };

  const switchState = (next) => {
    setCurrState(next);
    setSessionExpired(false);
    resetForm();
  };

  /* ---------- Trigger error with shake + friendly message ---------- */
  const triggerError = (err, fallback) => {
    const msg = err ? getFriendlyError(err, fallback) : fallback;
    setError(msg);
    setErrorKey((k) => k + 1);
  };

  /* ---------- Field validation ---------- */
  const runFieldValidation = (field, value) => {
    switch (field) {
      case 'fullName': return validateFullName(value);
      case 'email': return validateEmail(value);
      case 'password': return isSignup ? validatePasswordSignup(value) : validatePasswordLogin(value);
      case 'confirmPassword': return validateConfirmPassword(value, password);
      case 'bio': return validateBio(value);
      default: return '';
    }
  };

  const onBlur = (field, value) => {
    const err = runFieldValidation(field, value);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const clearFieldError = (field) => {
    if (fieldErrors[field]) setFieldErrors((prev) => ({ ...prev, [field]: '' }));
  };

  /* ---------- Password generator ---------- */
  const handleGeneratePassword = () => {
    const pw = generatePassword(16);
    setPassword(pw); setConfirmPassword(pw);
    setShowPassword(true); setShowConfirm(true);
    setFieldErrors((prev) => ({ ...prev, password: '', confirmPassword: '' }));
    setShowCriteria(true);
    toast.success('Password generated');
  };

  const handleCopyPassword = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      toast.success('Password copied');
    } catch { toast.error('Could not copy'); }
  };

  const handleAcceptSuggestion = () => {
    if (emailSuggestion) {
      setEmail(emailSuggestion); setEmailSuggestion(null);
      toast.success('Email updated');
    }
  };

  /* ---------- Social login ---------- */
  const handleSocialLogin = async (provider) => {
    if (socialLoading || !isOnline) return;
    setSocialLoading(provider);
    try {
      if (provider === 'google') await loginWithGoogle();
      else if (provider === 'github') await loginWithGitHub();
    } catch (err) {
      toast.error(getFriendlyError(err, `${provider} login failed`));
    } finally {
      setTimeout(() => setSocialLoading(null), 800);
    }
  };

  /* ---------- Magic link ---------- */
  const handleMagicLink = async () => {
    const emailErr = validateEmail(email);
    if (emailErr) {
      setFieldErrors((prev) => ({ ...prev, email: emailErr }));
      return;
    }
    if (magicSending || !isOnline) return;
    setMagicSending(true);
    try {
      await sendMagicLink(email.trim());
      setMagicLinkSent(true);
    } catch (err) {
      toast.error(getFriendlyError(err, 'Could not send magic link'));
    } finally {
      setMagicSending(false);
    }
  };

  /* ---------- Passkey ---------- */
  const handlePasskeyLogin = async () => {
    const emailErr = validateEmail(email);
    if (emailErr) {
      setFieldErrors((prev) => ({ ...prev, email: 'Enter your email to use passkey' }));
      return;
    }
    if (passkeyLoading || !isOnline) return;
    setPasskeyLoading(true);
    try {
      await authenticatePasskey(email.trim());
      successDestRef.current = location.state?.from?.pathname || '/';
      setLoginSuccess(true);
    } catch (err) {
      toast.error(getFriendlyError(err, 'Passkey sign-in failed'));
    } finally {
      setPasskeyLoading(false);
    }
  };

  /* ---------- Submit ---------- */
  const onSubmitHandler = async (event) => {
    event.preventDefault();
    setError('');

    if (!agreed) { triggerError(null, 'Please agree to the terms to continue.'); return; }
    if (!isOnline) { triggerError(null, 'You are offline. Reconnect to continue.'); return; }

    if (isSignup && step === 1) {
      const errors = {
        fullName: validateFullName(fullName),
        email: validateEmail(email),
        password: validatePasswordSignup(password),
        confirmPassword: validateConfirmPassword(confirmPassword, password),
      };
      setFieldErrors(errors);
      if (Object.values(errors).every((e) => !e)) setStep(2);
      return;
    }

    if (isSignup && step === 2) {
      const bioErr = validateBio(bio);
      if (bioErr) { setFieldErrors((prev) => ({ ...prev, bio: bioErr })); return; }
    }

    if (!isSignup) {
      const errors = { email: validateEmail(email), password: validatePasswordLogin(password) };
      setFieldErrors(errors);
      if (Object.values(errors).some(Boolean)) return;
    }

    const payload = isSignup
      ? { fullName: fullName.trim(), email: email.trim(), password, bio: bio.trim() }
      : { email: email.trim(), password, sessionDuration };

    try {
      setIsSubmitting(true);
      await login(isSignup ? 'signup' : 'login', payload);
      try {
        if (rememberMe) localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim());
        else localStorage.removeItem(REMEMBER_EMAIL_KEY);
      } catch {}
      successDestRef.current = location.state?.from?.pathname || '/';
      setLoginSuccess(true);
    } catch (err) {
      triggerError(err, 'Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitLabel = isSubmitting
    ? 'Please wait…'
    : !isOnline
    ? 'No connection…'
    : isSignup
    ? onBioStep ? 'Complete sign up' : 'Continue'
    : 'Sign in';

  /* ═══════════════════════════════════════════════════════════════
     LOADING SCREEN HELPER
     ═══════════════════════════════════════════════════════════════ */
  const renderLoading = (message) => (
    <>
      <GlobalKeyframes />
      <div
        className={`min-h-screen flex items-center justify-center ${
          isDark ? 'bg-[#080d0a]' : 'bg-gradient-to-br from-gray-50 via-emerald-50 to-white'
        }`}
      >
        <div className="flex flex-col items-center gap-4" style={{ animation: 'scaleIn 300ms ease-out' }}>
          <div className="relative">
            <div className="w-14 h-14 rounded-full border-[3px] border-emerald-500/20 border-t-emerald-500 animate-spin" />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-3 h-3 rounded-full bg-emerald-500/40 animate-pulse" />
            </div>
          </div>
          <p className={`text-sm font-medium ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
            {message}
          </p>
        </div>
      </div>
    </>
  );

  /* ═══════════════════════════════════════════════════════════════
     SUCCESS SCREEN
     ═══════════════════════════════════════════════════════════════ */
  if (loginSuccess) {
    return (
      <>
        <GlobalKeyframes />
        <div
          className={`min-h-screen flex items-center justify-center p-4 ${
            isDark ? 'bg-[#080d0a]' : 'bg-gradient-to-br from-gray-50 via-emerald-50 to-white'
          }`}
        >
          {/* Background glow */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full bg-emerald-500/10 blur-[100px]" />
          </div>

          <div
            className="relative flex flex-col items-center gap-6"
            style={{ animation: 'scaleIn 400ms cubic-bezier(0.34, 1.56, 0.64, 1)' }}
          >
            {/* Checkmark circle */}
            <div className="relative">
              {/* Ripple rings */}
              <span
                className="absolute inset-0 rounded-full bg-emerald-500/30"
                style={{ animation: 'ripple 1.2s ease-out infinite' }}
              />
              <span
                className="absolute inset-0 rounded-full bg-emerald-500/20"
                style={{ animation: 'ripple 1.2s ease-out 0.4s infinite' }}
              />
              <div className="relative w-20 h-20 rounded-full bg-emerald-500/20 ring-4 ring-emerald-500/40 flex items-center justify-center">
                <div className="scale-[2.5] text-emerald-400">
                  <CheckIcon />
                </div>
              </div>
            </div>

            {/* Text */}
            <div className="text-center">
              <h2 className={`text-2xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-gray-900'}`}>
                Welcome back!
              </h2>
              <p className={`text-sm mt-1 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                Redirecting you…
              </p>
            </div>

            {/* Progress bar */}
            <div className={`w-40 h-1 rounded-full overflow-hidden ${isDark ? 'bg-white/[0.06]' : 'bg-gray-200'}`}>
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full"
                style={{ animation: `progress ${SUCCESS_SCREEN_MS}ms ease-out forwards` }}
              />
            </div>
          </div>
        </div>
      </>
    );
  }

  /* ═══════════════════════════════════════════════════════════════
     LOADING SCREEN CHECK
     ═══════════════════════════════════════════════════════════════ */
  if (authLoading) return renderLoading('Checking your session…');
  if (handlingOAuth) return renderLoading('Signing you in…');
  if (authUser && !loginSuccess && !handlingOAuth) return renderLoading('Redirecting…');

  /* ═══════════════════════════════════════════════════════════════
     RENDER — MAIN FORM
     ═══════════════════════════════════════════════════════════════ */
  return (
    <>
      <GlobalKeyframes />
      <div
        className={[
          'min-h-screen relative overflow-hidden flex items-center justify-center p-4 sm:p-6 lg:p-8 transition-[padding] duration-300',
          !isOnline && 'pt-16',
          isDark ? 'bg-[#080d0a]' : 'bg-gradient-to-br from-gray-50 via-emerald-50 to-white',
        ].join(' ')}
      >
        {/* Offline banner */}
        {!isOnline && (
          <div
            role="alert"
            className="fixed top-0 left-0 right-0 z-50 bg-amber-500 text-white text-sm font-semibold py-2.5 px-4 text-center shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2"
            style={{ animation: 'slideDown 300ms ease-out' }}
          >
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            You're offline — check your internet connection
          </div>
        )}

        {/* Background décor */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {isDark ? (
            <>
              <div className="absolute -top-40 -left-40 w-[500px] h-[500px] rounded-full bg-emerald-500/15 blur-[120px]" />
              <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full bg-teal-500/15 blur-[120px]" />
              <div className="absolute top-1/4 right-1/3 w-[400px] h-[400px] rounded-full bg-emerald-400/5 blur-[100px]" />
              <div
                className="absolute inset-0 opacity-[0.03]"
                style={{
                  backgroundImage:
                    'linear-gradient(rgba(255,255,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,1) 1px, transparent 1px)',
                  backgroundSize: '60px 60px',
                }}
              />
            </>
          ) : (
            <>
              <div className="absolute -top-40 -left-40 w-[500px] h-[500px] rounded-full bg-emerald-300/30 blur-[120px]" />
              <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full bg-teal-300/30 blur-[120px]" />
            </>
          )}
        </div>

        {/* Back to home */}
        <Link
          to="/"
          className={[
            'absolute top-5 left-5 z-30 inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium transition-all',
            'focus:outline-none focus:ring-2 focus:ring-emerald-400 active:scale-95',
            isDark
              ? 'bg-white/[0.05] border border-white/10 text-gray-300 hover:bg-white/10 hover:border-white/20'
              : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-md',
          ].join(' ')}
        >
          <ArrowLeftIcon />
          <span>Back to home</span>
        </Link>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          className={[
            'absolute top-5 right-5 z-30 p-2.5 rounded-full border transition-all',
            'focus:outline-none focus:ring-2 focus:ring-emerald-400 active:scale-90',
            isDark
              ? 'bg-white/[0.05] border-white/10 text-gray-300 hover:bg-white/10 hover:border-white/20'
              : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50 shadow-md',
          ].join(' ')}
          aria-label="Toggle theme"
          title="Toggle theme"
        >
          {isDark ? <SunIcon /> : <MoonIcon />}
        </button>

        {/* Main container */}
        <div className="relative w-full max-w-[1100px] z-10">
          <div
            className={[
              'grid lg:grid-cols-[1.05fr_1fr] rounded-3xl overflow-hidden border backdrop-blur-2xl',
              isDark
                ? 'border-white/[0.08] bg-white/[0.02] shadow-2xl shadow-black/60'
                : 'border-black/[0.06] bg-white/70 shadow-2xl shadow-black/10',
            ].join(' ')}
          >
            {/* ═════════ LEFT: BRAND ═════════ */}
            <aside className="relative hidden lg:flex flex-col justify-between p-10 xl:p-12 bg-gradient-to-br from-emerald-950 via-emerald-900/60 to-teal-950 border-r border-white/[0.06] overflow-hidden">
              <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-emerald-500/15 blur-3xl" />
              <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-teal-500/15 blur-3xl" />

              <div className="relative z-10">
                <div className="mb-10">
                  <BrandMark size="md" theme="dark" />
                </div>

                <h1 className="text-4xl xl:text-[42px] font-bold leading-[1.15] text-white mb-4 tracking-tight">
                  Where every{' '}
                  <span className="bg-gradient-to-r from-emerald-300 via-teal-300 to-emerald-400 bg-clip-text text-transparent">
                    message
                  </span>
                  <br />
                  feels instant.
                </h1>
                <p className="text-[15px] text-gray-400 leading-relaxed max-w-sm mb-10">
                  Real-time messaging that just works. Secure, fast, and beautifully simple.
                </p>

                <div className="space-y-2.5">
                  {[
                    { icon: BoltIcon, title: 'Real-time delivery', sub: 'Messages arrive instantly' },
                    { icon: ShieldIcon, title: 'End-to-end encryption', sub: '256-bit bank-grade security' },
                    { icon: SparkleIcon, title: 'Rich media support', sub: 'Images, videos, files & more' },
                  ].map((f, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06] hover:-translate-y-0.5 transition-all cursor-default"
                      style={{ animation: `fadeUp 400ms ease-out ${i * 80}ms both` }}
                    >
                      <div className="w-9 h-9 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400 shrink-0">
                        <f.icon />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-white">{f.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{f.sub}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="relative z-10">
                <Testimonials />
              </div>
            </aside>

            {/* ═════════ RIGHT: FORM ═════════ */}
            <div className="p-7 sm:p-10 xl:p-12 flex flex-col">
              {/* Mobile compact hero */}
              <div className="lg:hidden text-center mb-6">
                <div className="flex justify-center mb-2">
                  <BrandMark size="lg" theme={theme} />
                </div>
                <p className={`text-xs ${isDark ? 'text-gray-500' : 'text-gray-500'}`}>
                  Real-time messaging. Secure. Instant.
                </p>
              </div>

              {/* Social proof (only on login view) */}
              {!isSignup && !magicLinkSent && <SocialProof isDark={isDark} />}

              {/* Session expired banner */}
              {sessionExpired && (
                <div
                  role="alert"
                  className={`mb-5 p-3.5 rounded-xl text-sm flex items-start gap-2.5 ${
                    isDark
                      ? 'bg-amber-500/[0.08] border border-amber-500/25 text-amber-300'
                      : 'bg-amber-50 border border-amber-200 text-amber-800'
                  }`}
                  style={{ animation: 'slideDown 300ms ease-out' }}
                >
                  <div className="shrink-0 mt-0.5"><ClockIcon /></div>
                  <div className="flex-1">
                    <p className="font-medium">Your session expired</p>
                    <p className="text-xs opacity-80 mt-0.5">Please sign in again to continue.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSessionExpired(false)}
                    className="shrink-0 opacity-60 hover:opacity-100 transition"
                    aria-label="Dismiss"
                  >
                    <Icon path="M6 18L18 6M6 6l12 12" className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Rate limit banner */}
              {rateLimitRemaining > 0 && (
                <div
                  role="alert"
                  className={`mb-5 p-3.5 rounded-xl text-sm flex items-center gap-2.5 ${
                    isDark
                      ? 'bg-red-500/[0.08] border border-red-500/25 text-red-300'
                      : 'bg-red-50 border border-red-200 text-red-700'
                  }`}
                  style={{ animation: 'slideDown 300ms ease-out' }}
                >
                  <div className="shrink-0"><AlertIcon /></div>
                  <div className="flex-1">
                    <p className="font-medium">Too many attempts</p>
                    <p className="text-xs opacity-80 mt-0.5">
                      Try again in <span className="font-semibold">{rateLimitRemaining}s</span>
                    </p>
                  </div>
                </div>
              )}

              {/* Header */}
              <div className="mb-6">
                <h2 className={`text-2xl sm:text-3xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-gray-900'}`}>
                  {isSignup ? 'Create account' : magicLinkSent ? 'Check your inbox' : 'Welcome back'}
                </h2>
                <p className={`text-sm mt-1.5 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                  {isSignup
                    ? 'Join the conversation in seconds'
                    : magicLinkSent
                    ? `We sent a magic link to ${email}`
                    : 'Sign in to continue'}
                </p>
              </div>

              {/* ═════════ MAGIC LINK SENT STATE ═════════ */}
              {!isSignup && magicLinkSent ? (
                <div className="flex flex-col items-center text-center py-6" style={{ animation: 'scaleIn 300ms ease-out' }}>
                  <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-5 ${
                    isDark ? 'bg-emerald-500/15 ring-2 ring-emerald-500/30 text-emerald-400' : 'bg-emerald-100 ring-2 ring-emerald-300 text-emerald-600'
                  }`}>
                    <div className="scale-125"><MailIcon /></div>
                  </div>
                  <p className={`text-sm leading-relaxed max-w-xs mb-6 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    Click the link in the email to sign in instantly. The link expires in 15 minutes.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMagicLinkSent(false);
                      setError('');
                      setFieldErrors({});
                    }}
                    className={`text-sm font-medium transition ${
                      isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-600 hover:text-emerald-700'
                    }`}
                  >
                    Use a different email
                  </button>
                </div>
              ) : (
                <>
                  {/* Stepper */}
                  {isSignup && (
                    <div className="flex items-center gap-3 mb-5">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                            step >= 1
                              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30'
                              : isDark ? 'bg-white/[0.06] text-gray-500' : 'bg-gray-100 text-gray-400'
                          }`}
                        >
                          {step > 1 ? <CheckIcon /> : '1'}
                        </div>
                        <span className={`text-xs font-semibold ${step >= 1 ? 'text-emerald-400' : isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                          Credentials
                        </span>
                      </div>
                      <div className={`flex-1 h-[2px] rounded-full transition-colors ${step >= 2 ? 'bg-emerald-500' : isDark ? 'bg-white/[0.06]' : 'bg-gray-200'}`} />
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                            step >= 2
                              ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30'
                              : isDark ? 'bg-white/[0.06] text-gray-500' : 'bg-gray-100 text-gray-400'
                          }`}
                        >
                          2
                        </div>
                        <span className={`text-xs font-semibold ${step >= 2 ? 'text-emerald-400' : isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                          Profile
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Social buttons */}
                  {!isSignup && (
                    <>
                      <div className="grid grid-cols-2 gap-3 mb-5">
                        <button
                          type="button"
                          onClick={() => handleSocialLogin('google')}
                          disabled={Boolean(socialLoading) || !isOnline}
                          className={[
                            'flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl text-sm font-medium transition-all',
                            'focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-60 disabled:cursor-not-allowed',
                            'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]',
                            isDark
                              ? 'bg-white/[0.04] border border-white/[0.08] text-white hover:bg-white/[0.08] hover:border-white/20'
                              : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300 shadow-sm',
                          ].join(' ')}
                        >
                          {socialLoading === 'google' ? (
                            <span className="w-4 h-4 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
                          ) : (
                            <GoogleIcon />
                          )}
                          <span>{socialLoading === 'google' ? 'Connecting…' : 'Google'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSocialLogin('github')}
                          disabled={Boolean(socialLoading) || !isOnline}
                          className={[
                            'flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl text-sm font-medium transition-all',
                            'focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-60 disabled:cursor-not-allowed',
                            'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]',
                            isDark
                              ? 'bg-white/[0.04] border border-white/[0.08] text-white hover:bg-white/[0.08] hover:border-white/20'
                              : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300 shadow-sm',
                          ].join(' ')}
                        >
                          {socialLoading === 'github' ? (
                            <span className="w-4 h-4 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
                          ) : (
                            <GitHubIcon className={`w-[18px] h-[18px] ${isDark ? 'text-white' : 'text-gray-800'}`} />
                          )}
                          <span>{socialLoading === 'github' ? 'Connecting…' : 'GitHub'}</span>
                        </button>
                      </div>
                      <div className={`flex items-center gap-3 mb-5 text-xs ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                        <div className={`flex-1 h-px ${isDark ? 'bg-white/[0.06]' : 'bg-gray-200'}`} />
                        <span className="uppercase tracking-wider font-medium">or continue with email</span>
                        <div className={`flex-1 h-px ${isDark ? 'bg-white/[0.06]' : 'bg-gray-200'}`} />
                      </div>
                    </>
                  )}

                  {/* Form */}
                  <form ref={formRef} onSubmit={onSubmitHandler} className="flex flex-col gap-4" noValidate>

                    {/* STEP 1 */}
                    {!onBioStep && (
                      <>
                        {isSignup && (
                          <FormInput
                            id="fullName" value={fullName}
                            onChange={(e) => { setFullName(e.target.value); clearFieldError('fullName'); }}
                            onBlur={() => onBlur('fullName', fullName)}
                            placeholder="Full name" icon={UserIcon} error={fieldErrors.fullName}
                            autoComplete="name" theme={theme}
                          />
                        )}

                        <FormInput
                          id="email" type="email" value={email}
                          onChange={(e) => { setEmail(e.target.value); clearFieldError('email'); setEmailSuggestion(null); }}
                          onBlur={() => onBlur('email', email)}
                          placeholder="Email address" icon={MailIcon} error={fieldErrors.email}
                          autoComplete="email" theme={theme}
                        />

                        {emailSuggestion && (
                          <div
                            className={`-mt-2 flex items-center gap-2 text-xs border rounded-xl px-3 py-2.5 ${
                              isDark ? 'bg-emerald-500/[0.08] border-emerald-500/25' : 'bg-emerald-50 border-emerald-200'
                            }`}
                            style={{ animation: 'slideDown 250ms ease-out' }}
                          >
                            <span className={isDark ? 'text-gray-300' : 'text-gray-700'}>
                              Did you mean{' '}
                              <button
                                type="button"
                                onClick={handleAcceptSuggestion}
                                className="text-emerald-400 hover:text-emerald-300 font-semibold underline underline-offset-2"
                              >
                                {emailSuggestion}
                              </button>
                              ?
                            </span>
                          </div>
                        )}

                        <div>
                          <FormInput
                            id="password" type={showPassword ? 'text' : 'password'} value={password}
                            onChange={(e) => { setPassword(e.target.value); clearFieldError('password'); }}
                            onBlur={() => onBlur('password', password)}
                            onKeyUp={handlePasswordKeyUp}
                            onFocus={() => isSignup && setShowCriteria(true)}
                            placeholder="Password" icon={LockIcon} error={fieldErrors.password}
                            autoComplete={isSignup ? 'new-password' : 'current-password'}
                            theme={theme}
                            rightSlot={
                              <button
                                type="button"
                                onClick={() => setShowPassword((s) => !s)}
                                className={`p-2 rounded-lg transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                                  isDark ? 'text-gray-400 hover:text-emerald-300 hover:bg-white/[0.04]' : 'text-gray-500 hover:text-emerald-600 hover:bg-gray-100'
                                }`}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                              >
                                <EyeIcon open={showPassword} />
                              </button>
                            }
                          />

                          {isSignup && (
                            <div className="flex items-center gap-2 mt-2.5">
                              <button
                                type="button"
                                onClick={handleGeneratePassword}
                                className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border font-medium transition active:scale-95 ${
                                  isDark
                                    ? 'border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-300 hover:bg-emerald-500/15'
                                    : 'border-emerald-500/30 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                }`}
                              >
                                <ShuffleIcon /> Generate
                              </button>
                              {password && (
                                <button
                                  type="button"
                                  onClick={handleCopyPassword}
                                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border font-medium transition active:scale-95 ${
                                    isDark
                                      ? 'border-white/10 bg-white/[0.04] text-gray-300 hover:bg-white/[0.08]'
                                      : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                                  }`}
                                  aria-label="Copy password"
                                >
                                  <CopyIcon /> Copy
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {capsLockOn && (
                          <div className="flex items-center gap-1.5 text-xs text-amber-400 -mt-2">
                            <AlertIcon /><span>Caps Lock is on</span>
                          </div>
                        )}

                        {isSignup && password && (
                          <div className="space-y-2 -mt-1">
                            <div className={`h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-white/[0.06]' : 'bg-gray-200'}`}>
                              <div
                                className={`h-full transition-all duration-300 ${pwStrength.color}`}
                                style={{ width: `${pwStrength.percent}%` }}
                              />
                            </div>
                            <p className={`text-[11px] flex items-center gap-2 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                              <span>Strength:</span>
                              <span className={`font-semibold ${isDark ? 'text-white' : 'text-gray-900'}`}>{pwStrength.label}</span>
                            </p>
                          </div>
                        )}

                        {isSignup && showCriteria && password && <PasswordCriteria password={password} theme={theme} />}

                        {isSignup && (
                          <FormInput
                            id="confirmPassword" type={showConfirm ? 'text' : 'password'} value={confirmPassword}
                            onChange={(e) => { setConfirmPassword(e.target.value); clearFieldError('confirmPassword'); }}
                            onBlur={() => onBlur('confirmPassword', confirmPassword)}
                            placeholder="Confirm password" icon={LockIcon} error={fieldErrors.confirmPassword}
                            autoComplete="new-password" theme={theme}
                            rightSlot={
                              <button
                                type="button"
                                onClick={() => setShowConfirm((s) => !s)}
                                className={`p-2 rounded-lg transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                                  isDark ? 'text-gray-400 hover:text-emerald-300 hover:bg-white/[0.04]' : 'text-gray-500 hover:text-emerald-600 hover:bg-gray-100'
                                }`}
                              >
                                <EyeIcon open={showConfirm} />
                              </button>
                            }
                          />
                        )}

                        {!isSignup && (
                          <div>
                            <label className={`text-xs font-medium mb-2 block ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                              Stay signed in for
                            </label>
                            <div className="grid grid-cols-4 gap-1.5">
                              {SESSION_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => setSessionDuration(opt.value)}
                                  className={[
                                    'text-xs py-2 px-1 rounded-lg border font-medium transition-all active:scale-95 focus:outline-none focus:ring-2 focus:ring-emerald-400',
                                    sessionDuration === opt.value
                                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-400'
                                      : isDark
                                      ? 'bg-white/[0.03] border-white/[0.06] text-gray-400 hover:border-white/20'
                                      : 'bg-gray-50 border-gray-200 text-gray-600 hover:border-emerald-300',
                                  ].join(' ')}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {!isSignup && (
                          <div className="flex justify-between items-center text-xs -mt-1">
                            <label className={`flex items-center gap-2 cursor-pointer select-none ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                              <input
                                type="checkbox" checked={rememberMe}
                                onChange={(e) => setRememberMe(e.target.checked)}
                                className="accent-emerald-500 w-4 h-4 rounded"
                              />
                              <span>Remember me</span>
                            </label>
                            <button
                              type="button" onClick={() => setForgotModalOpen(true)}
                              className="text-emerald-400 hover:text-emerald-300 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded px-1"
                            >
                              Forgot password?
                            </button>
                          </div>
                        )}
                      </>
                    )}

                    {/* STEP 2: BIO */}
                    {onBioStep && (
                      <div className="space-y-1.5">
                        <div className={`flex justify-between text-xs font-medium ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                          <label htmlFor="bio">Tell us about yourself</label>
                          <span className={bio.length > MAX_BIO_LEN ? 'text-red-400' : ''}>
                            {bio.length}/{MAX_BIO_LEN}
                          </span>
                        </div>
                        <textarea
                          id="bio" value={bio}
                          onChange={(e) => { setBio(e.target.value); clearFieldError('bio'); }}
                          onBlur={() => onBlur('bio', bio)}
                          rows={4} maxLength={MAX_BIO_LEN}
                          placeholder="Write a short bio so others know who you are…"
                          className={[
                            'w-full p-3.5 rounded-xl text-sm transition-all resize-none outline-none',
                            isDark
                              ? 'bg-white/[0.04] border border-white/[0.08] text-white placeholder-gray-500 focus:bg-white/[0.06]'
                              : 'bg-gray-50 border border-gray-200 text-gray-900 placeholder-gray-400 focus:bg-white',
                            fieldErrors.bio
                              ? 'border-red-500/60 focus:border-red-400 focus:ring-4 focus:ring-red-500/10'
                              : isDark
                              ? 'hover:border-white/20 focus:border-emerald-500/60 focus:ring-4 focus:ring-emerald-500/15'
                              : 'hover:border-emerald-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10',
                          ].join(' ')}
                        />
                        {fieldErrors.bio && (
                          <div className="flex items-center gap-1.5 text-xs text-red-400">
                            <AlertIcon /><span>{fieldErrors.bio}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Terms */}
                    {!onBioStep && (
                      <label className={`flex items-start gap-2.5 text-xs cursor-pointer select-none ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                        <input
                          type="checkbox" checked={agreed}
                          onChange={(e) => { setAgreed(e.target.checked); if (e.target.checked) setError(''); }}
                          className="accent-emerald-500 w-4 h-4 mt-0.5 shrink-0"
                        />
                        <span className="leading-relaxed">
                          I agree to the{' '}
                          <button
                            type="button"
                            onClick={(e) => { e.preventDefault(); setTermsType('terms'); setTermsModalOpen(true); }}
                            className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2 font-medium"
                          >
                            terms
                          </button>{' '}
                          &{' '}
                          <button
                            type="button"
                            onClick={(e) => { e.preventDefault(); setTermsType('privacy'); setTermsModalOpen(true); }}
                            className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2 font-medium"
                          >
                            privacy policy
                          </button>
                        </span>
                      </label>
                    )}

                    {/* Global error with shake */}
                    {error && (
                      <div
                        key={errorKey}
                        role="alert"
                        className={`flex items-start gap-2 text-sm rounded-xl px-3 py-3 ${
                          isDark
                            ? 'text-red-300 bg-red-500/[0.08] border border-red-500/25'
                            : 'text-red-700 bg-red-50 border border-red-200'
                        }`}
                        style={{ animation: 'shake 400ms ease-in-out' }}
                      >
                        <div className="text-red-400 mt-0.5"><AlertIcon /></div>
                        <span>{error}</span>
                      </div>
                    )}

                    {/* Submit */}
                    <button
                      type="submit"
                      disabled={isSubmitting || !isOnline}
                      className="mt-2 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-500 text-white font-semibold text-sm shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.99] transition-all disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none flex items-center justify-center gap-2 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2 focus:ring-offset-transparent"
                    >
                      {isSubmitting && <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />}
                      {submitLabel}
                    </button>

                    {onBioStep && (
                      <button
                        type="button" onClick={() => setStep(1)}
                        className={`text-xs flex items-center justify-center gap-1.5 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded py-1.5 transition ${
                          isDark ? 'text-gray-400 hover:text-white' : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        <ArrowLeftIcon /> Back to credentials
                      </button>
                    )}
                  </form>

                  {/* Alternative sign-in methods */}
                  {!isSignup && !onBioStep && (
                    <div
                      className="mt-5 pt-5 border-t border-dashed"
                      style={{ borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)' }}
                    >
                      <p className={`text-[11px] uppercase tracking-wider font-semibold mb-3 text-center ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                        Or sign in with
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={handleMagicLink}
                          disabled={magicSending || !isOnline}
                          className={[
                            'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-medium transition-all',
                            'focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-60 disabled:cursor-not-allowed',
                            'active:scale-95',
                            isDark
                              ? 'bg-white/[0.03] border border-white/[0.08] text-gray-300 hover:bg-white/[0.06] hover:border-white/20 hover:text-white'
                              : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-emerald-300 hover:text-emerald-600',
                          ].join(' ')}
                        >
                          {magicSending ? (
                            <span className="w-3.5 h-3.5 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
                          ) : (
                            <MailIcon />
                          )}
                          <span>{magicSending ? 'Sending…' : 'Magic link'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handlePasskeyLogin}
                          disabled={passkeyLoading || !isPasskeySupported || !isOnline}
                          title={!isPasskeySupported ? 'Passkeys not supported on this browser' : 'Sign in with fingerprint or face'}
                          className={[
                            'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-medium transition-all',
                            'focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-60 disabled:cursor-not-allowed',
                            'active:scale-95',
                            isDark
                              ? 'bg-white/[0.03] border border-white/[0.08] text-gray-300 hover:bg-white/[0.06] hover:border-white/20 hover:text-white'
                              : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-emerald-300 hover:text-emerald-600',
                          ].join(' ')}
                        >
                          {passkeyLoading ? (
                            <div className="relative w-[18px] h-[18px] flex items-center justify-center">
                              <span
                                className="absolute inset-0 rounded-full bg-emerald-400/40"
                                style={{ animation: 'scan 1.2s ease-in-out infinite' }}
                              />
                              <FingerprintIcon />
                            </div>
                          ) : (
                            <FingerprintIcon />
                          )}
                          <span>{passkeyLoading ? 'Verifying…' : 'Passkey'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Switch mode */}
              <div className={`mt-6 pt-6 border-t text-sm text-center ${isDark ? 'border-white/[0.06]' : 'border-gray-200'}`}>
                {isSignup ? (
                  <p className={isDark ? 'text-gray-400' : 'text-gray-600'}>
                    Already have an account?{' '}
                    <button
                      type="button" onClick={() => switchState('Login')}
                      className="font-semibold text-emerald-400 hover:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded px-1 transition"
                    >
                      Sign in
                    </button>
                  </p>
                ) : (
                  <p className={isDark ? 'text-gray-400' : 'text-gray-600'}>
                    New here?{' '}
                    <button
                      type="button" onClick={() => switchState('Sign up')}
                      className="font-semibold text-emerald-400 hover:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded px-1 transition"
                    >
                      Create an account
                    </button>
                  </p>
                )}
              </div>

              {/* Trust badges + keyboard hint */}
              <TrustBadges isDark={isDark} />
              <KeyboardHint isDark={isDark} />
            </div>
          </div>
        </div>

        {/* Modals */}
        <ForgotPasswordModal
          open={forgotModalOpen}
          onClose={() => setForgotModalOpen(false)}
          initialEmail={email}
        />
        <TermsModal
          open={termsModalOpen}
          onClose={() => setTermsModalOpen(false)}
          type={termsType}
          onAccept={() => setAgreed(true)}
        />
      </div>
    </>
  );
};

export default LoginPage;