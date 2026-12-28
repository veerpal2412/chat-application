import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import assets from '../assets/assets';
import { toast } from 'react-hot-toast';
import { ChatContext } from '../../context/ChatContext';
import { AuthContext } from '../../context/AuthContext';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const MAX_BIO_PREVIEW = 140;
const URL_REGEX = /(https?:\/\/[^\s<>"']+)/g;

const MUTED_KEY = 'mutedUsers';
const BLOCKED_KEY = 'blockedUsers';
const NICKNAMES_KEY = 'nicknames';
const NOTES_KEY = 'notes';

/* ═══════════════════════════════════════════════════════════════════
   ICONS
   ═══════════════════════════════════════════════════════════════════ */
const Icon = ({ path, className = 'w-3.5 h-3.5' }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d={path} />
  </svg>
);
const AtIcon = () => <Icon path="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-4 7.5" />;
const MailIcon = () => <Icon path="M3 8l9 6 9-6M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />;
const PhoneIcon = () => <Icon path="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />;
const PinIcon = () => <Icon path="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z" />;
const GlobeIcon = () => <Icon path="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />;
const CalendarIcon = () => <Icon path="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />;
const CopyIcon = () => <Icon path="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />;
const VideoIcon = () => <Icon path="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />;
const PhoneCallIcon = () => <Icon path="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />;
const FileIcon = () => <Icon path="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />;
const MicIcon = () => <Icon path="M19 11a7 7 0 01-14 0m7 7v4m-4 0h8M12 15a3 3 0 003-3V6a3 3 0 00-6 0v6a3 3 0 003 3z" />;
const DownloadIcon = () => <Icon path="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />;
const BanIcon = () => <Icon path="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />;
const FlagIcon = () => <Icon path="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9" />;
const TagIcon = () => <Icon path="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />;
const NoteIcon = () => <Icon path="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />;
const XIcon = () => <Icon path="M6 18L18 6M6 6l12 12" />;

/* ═══════════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════════ */
const displayName = (user) => user?.fullname || user?.fullName || 'User';

const readLS = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
};
const writeLS = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
};

const extractImages = (messages) => {
  const seen = new Set();
  const out = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg?.image || seen.has(msg.image)) continue;
    seen.add(msg.image);
    out.push({ url: msg.image, messageId: msg._id || `${msg.senderId}-${msg.createdAt}-${i}`, createdAt: msg.createdAt });
  }
  return out;
};

const extractLinks = (messages) => {
  const seen = new Set();
  const out = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg?.text) continue;
    const matches = msg.text.match(URL_REGEX);
    if (!matches) continue;
    for (const url of matches) {
      if (seen.has(url)) continue;
      seen.add(url);
      out.push({ url, createdAt: msg.createdAt });
    }
  }
  return out;
};

const extractFiles = (messages) => {
  const seen = new Set();
  const out = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    const fileUrl = msg?.file || msg?.document || msg?.attachment;
    if (!fileUrl || seen.has(fileUrl)) continue;
    seen.add(fileUrl);
    out.push({
      url: fileUrl,
      name: msg.fileName || msg.file?.name || 'File',
      size: msg.fileSize || null,
      messageId: msg._id || `${msg.senderId}-${msg.createdAt}-${i}`,
      createdAt: msg.createdAt,
    });
  }
  return out;
};

const extractVoice = (messages) => {
  const seen = new Set();
  const out = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    const url = msg?.audio || msg?.voice || msg?.voiceNote;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({
      url,
      duration: msg.duration || null,
      messageId: msg._id || `${msg.senderId}-${msg.createdAt}-${i}`,
      createdAt: msg.createdAt,
    });
  }
  return out;
};

const timeAgo = (date) => {
  if (!date) return '';
  const d = new Date(date);
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const formatMemberSince = (date) => {
  if (!date) return null;
  const d = new Date(date);
  const days = Math.floor((Date.now() - d) / (1000 * 60 * 60 * 24));
  if (days < 1) return 'Today';
  if (days === 1) return '1 day';
  if (days < 30) return `${days} days`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    return `${months} month${months > 1 ? 's' : ''}`;
  }
  const years = Math.floor(days / 365);
  return `${years} year${years > 1 ? 's' : ''}`;
};

const computeStats = (messages) => {
  const msgCount = messages.length;
  const mediaCount = messages.filter((m) => m?.image).length;
  const fileCount = messages.filter((m) => m?.file || m?.document || m?.attachment).length;
  const voiceCount = messages.filter((m) => m?.audio || m?.voice || m?.voiceNote).length;
  const linkCount = messages.reduce((sum, m) => {
    if (!m?.text) return sum;
    const matches = m.text.match(URL_REGEX);
    return sum + (matches ? matches.length : 0);
  }, 0);

  let daysChatting = 0;
  if (messages.length > 0) {
    const earliest = messages.reduce((min, m) => {
      const t = new Date(m.createdAt).getTime();
      return t < min ? t : min;
    }, Infinity);
    if (isFinite(earliest)) {
      daysChatting = Math.max(1, Math.floor((Date.now() - earliest) / (1000 * 60 * 60 * 24)));
    }
  }

  return { msgCount, mediaCount, fileCount, voiceCount, linkCount, daysChatting };
};

/* ═══════════════════════════════════════════════════════════════════
   MODALS
   ═══════════════════════════════════════════════════════════════════ */
const ModalWrapper = ({ onClose, children, maxWidth = 'max-w-sm' }) => {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog" aria-modal="true"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} rounded-2xl border-2 border-gray-700 bg-gray-900/95 p-6 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};

const Lightbox = ({ url, onClose }) => {
  useEffect(() => {
    if (!url) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [url, onClose]);

  if (!url) return null;

  const handleDownload = async () => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `media-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog" aria-modal="true" aria-label="Image viewer"
    >
      <div className="absolute top-4 right-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
        <button
          type="button" onClick={handleDownload}
          className="text-white text-xs font-medium bg-black/60 hover:bg-black/80 px-3 py-2 rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          Download
        </button>
        <button
          type="button" onClick={onClose}
          className="text-white text-2xl w-10 h-10 flex items-center justify-center bg-black/60 hover:bg-black/80 rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-400"
          aria-label="Close"
        >
          ×
        </button>
      </div>
      <img src={url} alt="Full size" className="max-w-full max-h-full rounded-lg shadow-2xl" onClick={(e) => e.stopPropagation()} />
    </div>
  );
};

const BlockModal = ({ open, name, onClose, onConfirm, isLoading }) => {
  if (!open) return null;
  return (
    <ModalWrapper onClose={() => !isLoading && onClose()}>
      <h2 className="text-lg font-semibold text-red-400">Block {name}?</h2>
      <p className="mt-2 text-sm text-gray-300">
        They won't be able to message you or see your profile. You can unblock anytime.
      </p>
      <div className="mt-5 flex gap-2">
        <button
          type="button" onClick={onClose} disabled={isLoading}
          className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          Cancel
        </button>
        <button
          type="button" onClick={onConfirm} disabled={isLoading}
          className="flex-1 py-2.5 rounded-md bg-red-600 hover:bg-red-500 text-white text-sm font-medium disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-red-400"
        >
          {isLoading ? 'Blocking…' : 'Block user'}
        </button>
      </div>
    </ModalWrapper>
  );
};

const ReportModal = ({ open, name, onClose, onConfirm, isLoading }) => {
  const [reason, setReason] = useState('');

  useEffect(() => { if (open) setReason(''); }, [open]);

  if (!open) return null;

  return (
    <ModalWrapper onClose={() => !isLoading && onClose()}>
      <h2 className="text-lg font-semibold text-amber-400">Report {name}</h2>
      <p className="mt-2 text-sm text-gray-300">
        Tell us what happened. We'll review and take action.
      </p>
      <textarea
        value={reason} onChange={(e) => setReason(e.target.value)}
        rows={4} maxLength={500} placeholder="Describe the issue..."
        className="mt-4 w-full p-2.5 bg-black/30 border border-gray-600 rounded-md text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
      />
      <div className="mt-4 flex gap-2">
        <button
          type="button" onClick={onClose} disabled={isLoading}
          className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          Cancel
        </button>
        <button
          type="button" onClick={() => onConfirm(reason)} disabled={isLoading || !reason.trim()}
          className="flex-1 py-2.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-sm font-medium disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          {isLoading ? 'Sending…' : 'Submit report'}
        </button>
      </div>
    </ModalWrapper>
  );
};

const NicknameModal = ({ open, currentValue, name, onClose, onSave }) => {
  const [value, setValue] = useState('');

  useEffect(() => { if (open) setValue(currentValue || ''); }, [open, currentValue]);

  if (!open) return null;

  return (
    <ModalWrapper onClose={onClose}>
      <h2 className="text-lg font-semibold text-emerald-300">Set nickname</h2>
      <p className="mt-2 text-sm text-gray-300">
        Give <span className="font-medium text-white">{name}</span> a custom name only you'll see.
      </p>
      <input
        type="text" value={value} onChange={(e) => setValue(e.target.value)}
        autoFocus maxLength={30} placeholder="e.g., Work Friend, Mom..."
        className="mt-4 w-full p-2.5 bg-black/30 border border-gray-600 rounded-md text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
      />
      <div className="mt-4 flex gap-2">
        <button
          type="button" onClick={onClose}
          className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          Cancel
        </button>
        <button
          type="button" onClick={() => onSave(value.trim())}
          className="flex-1 py-2.5 rounded-md bg-gradient-to-r from-emerald-400 to-teal-500 text-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-300"
        >
          Save
        </button>
      </div>
    </ModalWrapper>
  );
};

const NoteModal = ({ open, currentValue, name, onClose, onSave }) => {
  const [value, setValue] = useState('');

  useEffect(() => { if (open) setValue(currentValue || ''); }, [open, currentValue]);

  if (!open) return null;

  return (
    <ModalWrapper onClose={onClose}>
      <h2 className="text-lg font-semibold text-amber-300">Personal note</h2>
      <p className="mt-2 text-sm text-gray-300">
        Add a private note about <span className="font-medium text-white">{name}</span>. Only you'll see it.
      </p>
      <textarea
        value={value} onChange={(e) => setValue(e.target.value)}
        rows={3} maxLength={500} autoFocus
        placeholder="e.g., Met at conference, prefers email..."
        className="mt-4 w-full p-2.5 bg-black/30 border border-gray-600 rounded-md text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
      />
      <div className="mt-4 flex gap-2">
        <button
          type="button" onClick={onClose}
          className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          Cancel
        </button>
        <button
          type="button" onClick={() => onSave(value.trim())}
          className="flex-1 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-300"
        >
          Save
        </button>
      </div>
    </ModalWrapper>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   INFO ROW
   ═══════════════════════════════════════════════════════════════════ */
const InfoRow = ({ icon: IconComp, label, value, prefix, link, copyable = true }) => {
  const handleCopy = async (e) => {
    e?.stopPropagation();
    e?.preventDefault();
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error('Could not copy');
    }
  };

  const content = (
    <>
      <div className="flex items-center gap-2 text-gray-500 shrink-0">
        {IconComp && <IconComp />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[10px] uppercase tracking-wider text-gray-500">{label}</p>
        <p className="text-xs text-gray-200 truncate">
          {prefix}{value}
        </p>
      </div>
      {copyable && (
        <button
          type="button"
          onClick={handleCopy}
          className="shrink-0 opacity-0 group-hover:opacity-100 focus:opacity-100 transition text-gray-400 hover:text-emerald-300 p-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400"
          aria-label={`Copy ${label}`}
        >
          <CopyIcon />
        </button>
      )}
    </>
  );

  if (link) {
    return (
      <a
        href={link}
        target={link.startsWith('http') ? '_blank' : undefined}
        rel={link.startsWith('http') ? 'noopener noreferrer' : undefined}
        className="group flex items-center gap-3 p-2 rounded-md bg-white/[0.02] hover:bg-white/[0.05] border border-white/5 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
      >
        {content}
      </a>
    );
  }

  return (
    <div className="group flex items-center gap-3 p-2 rounded-md bg-white/[0.02] hover:bg-white/[0.05] border border-white/5 transition">
      {content}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   STAT CARD
   ═══════════════════════════════════════════════════════════════════ */
const StatCard = ({ value, label, icon: IconComp }) => (
  <div className="flex flex-col items-center justify-center p-2 rounded-md bg-white/[0.03] border border-white/5">
    <div className="text-emerald-400 mb-1">
      {IconComp && <IconComp />}
    </div>
    <p className="text-sm font-semibold text-white">{value}</p>
    <p className="text-[10px] text-gray-500 text-center">{label}</p>
  </div>
);

/* ═══════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════ */
const RightSidebar = () => {
  const { selectedUser, setSelectedUser, messages } = useContext(ChatContext) || {};
  const { onlineUsers = [], authUser } = useContext(AuthContext) || {};

  const safeMessages = Array.isArray(messages) ? messages : [];

  /* ---------- Local UI state ---------- */
  const [activeTab, setActiveTab] = useState('media');
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState(true);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  /* ---------- Modals ---------- */
  const [showBlockModal, setShowBlockModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showNicknameModal, setShowNicknameModal] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [isBlocking, setIsBlocking] = useState(false);
  const [isReporting, setIsReporting] = useState(false);

  /* ---------- Persisted ---------- */
  const [mutedUsers, setMutedUsers] = useState(() => readLS(MUTED_KEY, []));
  const [blockedUsers, setBlockedUsers] = useState(() => readLS(BLOCKED_KEY, []));
  const [nicknames, setNicknames] = useState(() => readLS(NICKNAMES_KEY, {}));
  const [notes, setNotes] = useState(() => readLS(NOTES_KEY, {}));

  const moreMenuRef = useRef(null);

  /* ---------- Derived data ---------- */
  const images = useMemo(() => extractImages(safeMessages), [safeMessages]);
  const links = useMemo(() => extractLinks(safeMessages), [safeMessages]);
  const files = useMemo(() => extractFiles(safeMessages), [safeMessages]);
  const voice = useMemo(() => extractVoice(safeMessages), [safeMessages]);
  const stats = useMemo(() => computeStats(safeMessages), [safeMessages]);

  const isMuted = selectedUser ? mutedUsers.includes(selectedUser._id) : false;
  const isBlocked = selectedUser ? blockedUsers.includes(selectedUser._id) : false;
  const currentNickname = selectedUser ? nicknames[selectedUser._id] || '' : '';
  const currentNote = selectedUser ? notes[selectedUser._id] || '' : '';

  /* ---------- Reset on user switch ---------- */
  useEffect(() => {
    setActiveTab('media');
    setBioExpanded(false);
    setLightboxUrl(null);
    setShowMoreMenu(false);
  }, [selectedUser?._id]);

  /* ---------- Reload persisted on user switch (in case Sidebar changed them) ---------- */
  useEffect(() => {
    setMutedUsers(readLS(MUTED_KEY, []));
    setBlockedUsers(readLS(BLOCKED_KEY, []));
  }, [selectedUser?._id]);

  /* ---------- Click outside for more menu ---------- */
  useEffect(() => {
    if (!showMoreMenu) return;
    const onClick = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) setShowMoreMenu(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setShowMoreMenu(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [showMoreMenu]);

  /* ═══════════════════════════════════════════════════════════════
     HANDLERS
     ═══════════════════════════════════════════════════════════════ */
  const handleCopyBio = async () => {
    if (!selectedUser?.bio) return;
    try {
      await navigator.clipboard.writeText(selectedUser.bio);
      toast.success('Bio copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  const handleCopyLink = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  const handleClose = () => setSelectedUser?.(null);

  const handleToggleMute = () => {
    if (!selectedUser) return;
    setMutedUsers((prev) => {
      const next = prev.includes(selectedUser._id)
        ? prev.filter((id) => id !== selectedUser._id)
        : [...prev, selectedUser._id];
      writeLS(MUTED_KEY, next);
      toast.success(prev.includes(selectedUser._id) ? 'Unmuted' : 'Muted');
      return next;
    });
  };

  const handleBlockConfirm = async () => {
    if (!selectedUser) return;
    try {
      setIsBlocking(true);
      // TODO: call POST /api/auth/block with { userId: selectedUser._id }
      // For now, persist locally
      setBlockedUsers((prev) => {
        const next = prev.includes(selectedUser._id) ? prev : [...prev, selectedUser._id];
        writeLS(BLOCKED_KEY, next);
        return next;
      });
      toast.success(`${displayName(selectedUser)} blocked`);
      setShowBlockModal(false);
    } catch (err) {
      toast.error(err?.message || 'Could not block user');
    } finally {
      setIsBlocking(false);
    }
  };

  const handleUnblock = () => {
    if (!selectedUser) return;
    setBlockedUsers((prev) => {
      const next = prev.filter((id) => id !== selectedUser._id);
      writeLS(BLOCKED_KEY, next);
      toast.success('User unblocked');
      return next;
    });
  };

  const handleReportConfirm = async (reason) => {
    if (!selectedUser) return;
    try {
      setIsReporting(true);
      // TODO: call POST /api/auth/report with { userId, reason }
      await new Promise((r) => setTimeout(r, 500));
      toast.success('Report submitted');
      setShowReportModal(false);
    } catch (err) {
      toast.error(err?.message || 'Could not submit report');
    } finally {
      setIsReporting(false);
    }
  };

  const handleSaveNickname = (value) => {
    if (!selectedUser) return;
    setNicknames((prev) => {
      const next = { ...prev };
      if (value) next[selectedUser._id] = value;
      else delete next[selectedUser._id];
      writeLS(NICKNAMES_KEY, next);
      toast.success(value ? 'Nickname saved' : 'Nickname cleared');
      return next;
    });
    setShowNicknameModal(false);
  };

  const handleSaveNote = (value) => {
    if (!selectedUser) return;
    setNotes((prev) => {
      const next = { ...prev };
      if (value) next[selectedUser._id] = value;
      else delete next[selectedUser._id];
      writeLS(NOTES_KEY, next);
      toast.success(value ? 'Note saved' : 'Note cleared');
      return next;
    });
    setShowNoteModal(false);
  };

  const handleExportChat = () => {
    if (!selectedUser || safeMessages.length === 0) {
      toast.error('No messages to export');
      return;
    }
    const myId = authUser?._id;
    const lines = safeMessages.map((m) => {
      const time = new Date(m.createdAt).toLocaleString();
      const sender = m.senderId === myId ? 'You' : displayName(selectedUser);
      const content = m.text || (m.image ? '[Image]' : '[Attachment]');
      return `[${time}] ${sender}: ${content}`;
    });
    const content = [
      `Chat with ${displayName(selectedUser)}`,
      `Exported: ${new Date().toLocaleString()}`,
      `Messages: ${safeMessages.length}`,
      '─'.repeat(60),
      '',
      ...lines,
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chat-${displayName(selectedUser).replace(/\s+/g, '-')}-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${safeMessages.length} messages`);
  };

  /* ═══════════════════════════════════════════════════════════════
     RENDER GUARD
     ═══════════════════════════════════════════════════════════════ */
  if (!selectedUser) return null;

  const name = displayName(selectedUser);
  const bio = selectedUser.bio || '';
  const isBioLong = bio.length > MAX_BIO_PREVIEW;
  const displayedBio = isBioLong && !bioExpanded ? bio.slice(0, MAX_BIO_PREVIEW) + '…' : bio;
  const isOnline = onlineUsers.includes(selectedUser._id);

  /* ---------- Info items ---------- */
  const infoItems = [];
  if (selectedUser.username) infoItems.push({ icon: AtIcon, label: 'Username', value: selectedUser.username, prefix: '@' });
  if (selectedUser.email) infoItems.push({ icon: MailIcon, label: 'Email', value: selectedUser.email, link: `mailto:${selectedUser.email}` });
  if (selectedUser.phone) infoItems.push({ icon: PhoneIcon, label: 'Phone', value: selectedUser.phone, link: `tel:${selectedUser.phone}` });
  if (selectedUser.location) infoItems.push({ icon: PinIcon, label: 'Location', value: selectedUser.location });
  if (selectedUser.website) infoItems.push({ icon: GlobeIcon, label: 'Website', value: selectedUser.website, link: selectedUser.website });
  if (selectedUser.createdAt) infoItems.push({ icon: CalendarIcon, label: 'Member since', value: formatMemberSince(selectedUser.createdAt), copyable: false });

  /* ---------- Tabs ---------- */
  const tabs = [
    { id: 'media', label: 'Media', count: images.length },
    { id: 'files', label: 'Files', count: files.length },
    { id: 'voice', label: 'Voice', count: voice.length },
    { id: 'links', label: 'Links', count: links.length },
  ];

  /* ---------- Display name with nickname ---------- */
  const displayLabel = currentNickname || name;

  /* ═══════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════ */
  return (
    <div className="bg-[#8185B2]/10 text-white w-full h-full flex flex-col border-l border-gray-700/50">

      {/* ═════════════ HEADER ═════════════ */}
      <div className="shrink-0 relative pt-10 pb-4 px-5 flex flex-col items-center gap-2 border-b border-white/10">

        {/* Close button */}
        <button
          type="button" onClick={handleClose}
          className="absolute top-3 right-3 lg:hidden rounded-full p-1.5 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          aria-label="Close profile panel"
        >
          <span className="text-lg leading-none">×</span>
        </button>

        {/* Avatar */}
        <button
          type="button"
          onClick={() => selectedUser.profilePic && setLightboxUrl(selectedUser.profilePic)}
          className="relative rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-400 group"
          aria-label="View profile picture"
        >
          <img
            src={selectedUser.profilePic || assets.avatar_icon}
            alt={name}
            className={`w-20 h-20 aspect-square rounded-full object-cover ring-2 transition ${
              isBlocked ? 'ring-red-500/60 opacity-70' : 'ring-emerald-500/30 group-hover:ring-emerald-400/60'
            }`}
          />
          {isOnline && !isBlocked && (
            <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-emerald-500 ring-2 ring-gray-900" aria-label="Online" />
          )}
          {isBlocked && (
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 text-[9px] px-1.5 py-0.5 rounded-full bg-red-600 text-white font-medium uppercase tracking-wide">
              Blocked
            </span>
          )}
        </button>

        {/* Name + status */}
        <div className="text-center min-w-0 w-full">
          <h1 className="text-lg font-medium truncate flex items-center justify-center gap-2">
            {displayLabel}
            {isMuted && <span className="text-xs" title="Muted">🔇</span>}
          </h1>
          {currentNickname && (
            <p className="text-[11px] text-gray-500 truncate">({name})</p>
          )}
          <p className={`text-[11px] mt-0.5 ${isOnline && !isBlocked ? 'text-emerald-400' : 'text-gray-500'}`}>
            {isBlocked ? 'Blocked' : isOnline ? 'Online' : 'Offline'}
          </p>
        </div>

        {/* Quick action buttons */}
        <div className="flex items-center gap-2 mt-1">
          <button
            type="button"
            onClick={() => toast('Voice calls coming soon')}
            disabled={isBlocked}
            className="w-9 h-9 rounded-full bg-white/5 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/40 flex items-center justify-center text-gray-300 hover:text-emerald-300 transition focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Voice call" title="Voice call"
          >
            <PhoneCallIcon />
          </button>
          <button
            type="button"
            onClick={() => toast('Video calls coming soon')}
            disabled={isBlocked}
            className="w-9 h-9 rounded-full bg-white/5 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/40 flex items-center justify-center text-gray-300 hover:text-emerald-300 transition focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Video call" title="Video call"
          >
            <VideoIcon />
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
              isMuted
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300 hover:bg-amber-500/30'
                : 'bg-white/5 border-white/10 text-gray-300 hover:bg-emerald-500/20 hover:border-emerald-500/40 hover:text-emerald-300'
            }`}
            aria-label={isMuted ? 'Unmute' : 'Mute'} title={isMuted ? 'Unmute' : 'Mute'}
          >
            <span className="text-sm">{isMuted ? '🔇' : '🔔'}</span>
          </button>
        </div>

        {/* Bio */}
        {bio ? (
          <div className="relative group w-full mt-1">
            <p className="text-xs text-gray-300 text-center px-2 leading-relaxed break-words">
              {displayedBio}
              {isBioLong && (
                <button
                  type="button"
                  onClick={() => setBioExpanded((v) => !v)}
                  className="ml-1 text-emerald-400 hover:text-emerald-300 underline text-[11px] focus:outline-none"
                >
                  {bioExpanded ? 'Show less' : 'Read more'}
                </button>
              )}
            </p>
            <button
              type="button" onClick={handleCopyBio}
              className="absolute -top-6 right-0 opacity-0 group-hover:opacity-100 focus:opacity-100 transition text-[10px] text-gray-300 bg-black/70 border border-gray-700 rounded px-1.5 py-0.5 hover:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              aria-label="Copy bio"
            >
              Copy
            </button>
          </div>
        ) : (
          <p className="text-xs text-gray-500 italic">No bio</p>
        )}
      </div>

      {/* ═════════════ INFO + STATS (scrollable) ═════════════ */}
      <div className="flex-1 min-h-0 overflow-y-auto">

        {/* Info section */}
        {infoItems.length > 0 && (
          <div className="px-4 py-3 border-b border-white/10">
            <button
              type="button"
              onClick={() => setInfoExpanded((v) => !v)}
              className="w-full flex items-center justify-between mb-2 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded px-1"
            >
              <span className="text-[10px] uppercase tracking-wider text-gray-500 font-medium">
                Contact info
              </span>
              <span className="text-gray-500 text-xs">{infoExpanded ? '▾' : '▸'}</span>
            </button>

            {infoExpanded && (
              <div className="space-y-1.5">
                {infoItems.map((item, i) => (
                  <InfoRow key={i} {...item} />
                ))}
              </div>
            )}

            {/* Personal note */}
            {currentNote && (
              <div className="mt-3 p-2 rounded-md bg-amber-500/[0.06] border border-amber-500/20">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] uppercase tracking-wider text-amber-400 flex items-center gap-1">
                    <NoteIcon /> Your note
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowNoteModal(true)}
                    className="text-[10px] text-amber-400 hover:underline focus:outline-none"
                  >
                    Edit
                  </button>
                </div>
                <p className="text-xs text-gray-300 break-words">{currentNote}</p>
              </div>
            )}
          </div>
        )}

        {/* Stats */}
        {stats.msgCount > 0 && (
          <div className="px-4 py-3 border-b border-white/10">
            <p className="text-[10px] uppercase tracking-wider text-gray-500 font-medium mb-2">
              Shared stats
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              <StatCard value={stats.msgCount} label="Messages" />
              <StatCard value={stats.mediaCount} label="Media" />
              <StatCard value={stats.voiceCount} label="Voice" />
              <StatCard value={stats.daysChatting} label="Days" />
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex px-3 pt-3 gap-1 border-b border-white/10">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={[
                  'px-2.5 py-2 text-[11px] font-medium rounded-t-md border-b-2 transition focus:outline-none focus:ring-2 focus:ring-emerald-400 flex items-center gap-1',
                  active
                    ? 'border-emerald-400 text-emerald-300'
                    : 'border-transparent text-gray-400 hover:text-gray-200',
                ].join(' ')}
                aria-selected={active} role="tab"
              >
                {tab.label}
                {tab.count > 0 && (
                  <span className={`text-[9px] px-1 py-0.5 rounded-full ${
                    active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-gray-700 text-gray-400'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        <div className="px-4 py-4">

          {/* MEDIA */}
          {activeTab === 'media' && (
            images.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {images.map((img) => (
                  <button
                    key={img.messageId} type="button"
                    onClick={() => setLightboxUrl(img.url)}
                    className="relative aspect-square rounded-md overflow-hidden bg-black/30 focus:outline-none focus:ring-2 focus:ring-emerald-400 group"
                    aria-label="Open image"
                  >
                    <img src={img.url} alt="Shared media" loading="lazy"
                      className="w-full h-full object-cover opacity-90 group-hover:opacity-100 group-hover:scale-105 transition" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mb-3">
                  <img src={assets.gallery_icon} alt="" className="w-5 opacity-50" />
                </div>
                <p className="text-xs text-gray-400">No shared media yet</p>
                <p className="text-[11px] text-gray-500 mt-1">Images you exchange will appear here</p>
              </div>
            )
          )}

          {/* FILES */}
          {activeTab === 'files' && (
            files.length > 0 ? (
              <ul className="space-y-2">
                {files.map((file) => (
                  <li key={file.messageId} className="group">
                    <div className="flex items-center gap-2 p-2 rounded-md bg-white/[0.03] hover:bg-white/[0.06] border border-gray-700/40 transition">
                      <div className="w-8 h-8 rounded bg-emerald-500/10 flex items-center justify-center text-emerald-400 shrink-0">
                        <FileIcon />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-gray-200 truncate">{file.name}</p>
                        {file.createdAt && <p className="text-[10px] text-gray-500">{timeAgo(file.createdAt)}</p>}
                      </div>
                      <a
                        href={file.url} target="_blank" rel="noopener noreferrer" download
                        className="shrink-0 text-gray-400 hover:text-emerald-300 p-1 rounded opacity-0 group-hover:opacity-100 focus:opacity-100 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        aria-label="Download file"
                      >
                        <DownloadIcon />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mb-3 text-gray-500">
                  <FileIcon />
                </div>
                <p className="text-xs text-gray-400">No files shared yet</p>
                <p className="text-[11px] text-gray-500 mt-1">Documents and attachments will appear here</p>
              </div>
            )
          )}

          {/* VOICE */}
          {activeTab === 'voice' && (
            voice.length > 0 ? (
              <ul className="space-y-2">
                {voice.map((v) => (
                  <li key={v.messageId}>
                    <div className="flex items-center gap-2 p-2 rounded-md bg-white/[0.03] border border-gray-700/40">
                      <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-400 shrink-0">
                        <MicIcon />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-gray-200">{v.duration ? `${v.duration}s` : 'Voice message'}</p>
                        {v.createdAt && <p className="text-[10px] text-gray-500">{timeAgo(v.createdAt)}</p>}
                      </div>
                      <a
                        href={v.url} target="_blank" rel="noopener noreferrer"
                        className="shrink-0 text-gray-400 hover:text-emerald-300 p-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        aria-label="Play voice"
                      >
                        ▶
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mb-3 text-gray-500">
                  <MicIcon />
                </div>
                <p className="text-xs text-gray-400">No voice messages yet</p>
                <p className="text-[11px] text-gray-500 mt-1">Voice notes will appear here</p>
              </div>
            )
          )}

          {/* LINKS */}
          {activeTab === 'links' && (
            links.length > 0 ? (
              <ul className="space-y-2">
                {links.map((link) => (
                  <li key={link.url} className="group">
                    <div className="flex items-start gap-2 p-2 rounded-md bg-white/[0.03] hover:bg-white/[0.06] border border-gray-700/40 transition">
                      <a
                        href={link.url} target="_blank" rel="noopener noreferrer"
                        className="flex-1 min-w-0 text-xs text-emerald-300 hover:text-emerald-200 break-all"
                      >
                        {link.url}
                      </a>
                      <button
                        type="button" onClick={() => handleCopyLink(link.url)}
                        className="shrink-0 text-[10px] text-gray-400 hover:text-emerald-300 border border-gray-700 rounded px-1.5 py-0.5 opacity-0 group-hover:opacity-100 focus:opacity-100 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        aria-label="Copy link"
                      >
                        Copy
                      </button>
                    </div>
                    {link.createdAt && (
                      <p className="text-[10px] text-gray-500 mt-0.5 ml-2">{timeAgo(link.createdAt)}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <p className="text-xs text-gray-400">No links shared yet</p>
                <p className="text-[11px] text-gray-500 mt-1">URLs from messages will appear here</p>
              </div>
            )
          )}
        </div>
      </div>

      {/* ═════════════ FOOTER ═════════════ */}
      <div className="shrink-0 p-3 border-t border-white/10 relative" ref={moreMenuRef}>

        {showMoreMenu && (
          <div className="absolute bottom-full left-3 right-3 mb-1 rounded-lg bg-[#282142] border border-gray-600 shadow-2xl py-1 z-30">
            <button
              type="button" onClick={() => { setShowNicknameModal(true); setShowMoreMenu(false); }}
              className="w-full text-left px-3 py-2 text-xs text-gray-200 hover:bg-white/10 focus:outline-none focus:bg-white/10 flex items-center gap-2"
            >
              <TagIcon /> {currentNickname ? 'Edit nickname' : 'Set nickname'}
            </button>
            <button
              type="button" onClick={() => { setShowNoteModal(true); setShowMoreMenu(false); }}
              className="w-full text-left px-3 py-2 text-xs text-gray-200 hover:bg-white/10 focus:outline-none focus:bg-white/10 flex items-center gap-2"
            >
              <NoteIcon /> {currentNote ? 'Edit note' : 'Add note'}
            </button>
            <button
              type="button" onClick={() => { handleExportChat(); setShowMoreMenu(false); }}
              className="w-full text-left px-3 py-2 text-xs text-gray-200 hover:bg-white/10 focus:outline-none focus:bg-white/10 flex items-center gap-2"
            >
              <DownloadIcon /> Export chat
            </button>
            <hr className="my-1 border-t border-gray-600" />
            {!isBlocked ? (
              <button
                type="button" onClick={() => { setShowBlockModal(true); setShowMoreMenu(false); }}
                className="w-full text-left px-3 py-2 text-xs text-red-400 hover:bg-white/10 focus:outline-none focus:bg-white/10 flex items-center gap-2"
              >
                <BanIcon /> Block user
              </button>
            ) : (
              <button
                type="button" onClick={() => { handleUnblock(); setShowMoreMenu(false); }}
                className="w-full text-left px-3 py-2 text-xs text-emerald-400 hover:bg-white/10 focus:outline-none focus:bg-white/10 flex items-center gap-2"
              >
                <BanIcon /> Unblock user
              </button>
            )}
            <button
              type="button" onClick={() => { setShowReportModal(true); setShowMoreMenu(false); }}
              className="w-full text-left px-3 py-2 text-xs text-amber-400 hover:bg-white/10 focus:outline-none focus:bg-white/10 flex items-center gap-2"
            >
              <FlagIcon /> Report user
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowMoreMenu((v) => !v)}
          className="w-full py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full text-sm font-medium text-gray-200 flex items-center justify-center gap-2 focus:outline-none focus:ring-2 focus:ring-emerald-400 transition"
        >
          <span>⚙</span>
          More actions
          <span className="text-xs">{showMoreMenu ? '▾' : '▴'}</span>
        </button>
      </div>

      {/* ═════════════ MODALS ═════════════ */}
      <Lightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />

      <BlockModal
        open={showBlockModal} name={name}
        onClose={() => setShowBlockModal(false)}
        onConfirm={handleBlockConfirm} isLoading={isBlocking}
      />

      <ReportModal
        open={showReportModal} name={name}
        onClose={() => setShowReportModal(false)}
        onConfirm={handleReportConfirm} isLoading={isReporting}
      />

      <NicknameModal
        open={showNicknameModal} currentValue={currentNickname} name={name}
        onClose={() => setShowNicknameModal(false)}
        onSave={handleSaveNickname}
      />

      <NoteModal
        open={showNoteModal} currentValue={currentNote} name={name}
        onClose={() => setShowNoteModal(false)}
        onSave={handleSaveNote}
      />
    </div>
  );
};

export default RightSidebar;