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
import { formatMessageTime } from '../lib/utills';
import { ChatContext } from '../../context/ChatContext';
import { AuthContext } from '../../context/AuthContext';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_LEN = 2000;
const TRUNCATE_AT = 200;
const SCROLL_THRESHOLD_PX = 120;
const GROUP_TIME_MS = 60 * 1000;
const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥'];
const STAR_KEY = 'starredMessages';
const PIN_KEY = 'pinnedMessages';

const EMOJIS = [
  '😀', '😂', '😊', '🥰', '😍', '😎', '🤔', '😅', '😢', '😭',
  '😡', '🥳', '😴', '🤯', '😘', '😋', '🤗', '🙃', '😬', '🥺',
  '👍', '👎', '👏', '🙏', '🤝', '💪', '✌️', '👋', '🙌', '👀',
  '❤️', '💔', '🔥', '✨', '🎉', '💯', '✅', '❌', '⚡', '🎁',
  '😮', '🤩', '😤', '🥺', '😱', '🤐', '🤑', '😏', '🤡', '💀',
];

/* ═══════════════════════════════════════════════════════════════════
   UTILS
   ═══════════════════════════════════════════════════════════════════ */
const fileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });

const isSameDay = (a, b) => {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
};

const formatDateSeparator = (date) => {
  const d = new Date(date);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (isSameDay(d, today)) return 'Today';
  if (isSameDay(d, yesterday)) return 'Yesterday';

  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
  });
};

const linkify = (text) => {
  if (!text) return [];
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = [];
  let last = 0;
  let match;
  while ((match = urlRegex.exec(text)) !== null) {
    if (match.index > last) parts.push({ type: 'text', content: text.slice(last, match.index) });
    parts.push({ type: 'link', content: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ type: 'text', content: text.slice(last) });
  return parts;
};

const formatFileSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const formatDuration = (secs) => {
  if (!secs) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const validateImageFile = (file) => {
  if (!file) return 'No file selected.';
  if (!file.type.startsWith('image/')) return 'Please select an image file.';
  if (file.size > MAX_IMAGE_BYTES) {
    return `Image too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max 10 MB.`;
  }
  return '';
};

const validateFile = (file) => {
  if (!file) return 'No file selected.';
  if (file.size > MAX_FILE_BYTES) {
    return `File too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max 25 MB.`;
  }
  return '';
};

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

const groupMessagesBySender = (messages) => {
  return messages.map((msg, idx) => {
    const prev = messages[idx - 1];
    const isSameSender = prev && prev.senderId === msg.senderId;
    const withinTime = prev && new Date(msg.createdAt) - new Date(prev.createdAt) < GROUP_TIME_MS;
    const isGrouped = isSameSender && withinTime && isSameDay(prev.createdAt, msg.createdAt);

    const next = messages[idx + 1];
    const nextSameSender = next && next.senderId === msg.senderId;
    const nextWithinTime = next && new Date(next.createdAt) - new Date(msg.createdAt) < GROUP_TIME_MS;
    const isLastInGroup = !nextSameSender || !nextWithinTime || !isSameDay(msg.createdAt, next.createdAt);

    return { msg, isGrouped, isLastInGroup, idx };
  });
};

const getFileIcon = (fileName = '') => {
  const ext = fileName.split('.').pop()?.toLowerCase();
  if (['pdf'].includes(ext)) return '📕';
  if (['doc', 'docx'].includes(ext)) return '📘';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return '📗';
  if (['ppt', 'pptx'].includes(ext)) return '📙';
  if (['zip', 'rar', '7z'].includes(ext)) return '🗜️';
  if (['mp4', 'mov', 'avi', 'mkv'].includes(ext)) return '🎬';
  if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) return '🎵';
  if (['txt', 'md'].includes(ext)) return '📄';
  if (['js', 'jsx', 'ts', 'tsx', 'py', 'java', 'cpp', 'html', 'css'].includes(ext)) return '💻';
  return '📎';
};

/* ═══════════════════════════════════════════════════════════════════
   EMOJI PICKER
   ═══════════════════════════════════════════════════════════════════ */
const EmojiPicker = ({ open, onClose, onSelect }) => {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      className="absolute bottom-full left-0 mb-2 w-[280px] sm:w-[340px] max-h-[260px] overflow-y-auto rounded-xl bg-gray-900/95 border border-gray-700 shadow-2xl p-2 grid grid-cols-8 sm:grid-cols-10 gap-1 backdrop-blur-xl z-30"
      role="dialog" aria-label="Emoji picker"
    >
      {EMOJIS.map((emoji) => (
        <button
          key={emoji} type="button"
          onClick={() => onSelect(emoji)}
          className="text-xl hover:bg-white/10 rounded p-1 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
          aria-label={`Insert ${emoji}`}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   CONTEXT MENU (right-click on message)
   ═══════════════════════════════════════════════════════════════════ */
const ContextMenu = ({ menu, onClose, onAction }) => {
  const ref = useRef(null);

  useEffect(() => {
    if (!menu) return;
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const menuWidth = 200;
  const items = menu.items || [];
  const menuHeight = items.length * 36 + 8;
  const left = Math.min(menu.x, vw - menuWidth - 8);
  const top = Math.min(menu.y, vh - menuHeight - 8);

  return (
    <div
      ref={ref}
      className="fixed z-50 w-[200px] rounded-lg bg-gray-900 border border-gray-700 shadow-2xl py-1 overflow-hidden"
      style={{ left, top }}
      role="menu"
    >
      {items.map((item) => (
        <button
          key={item.id} type="button" role="menuitem"
          onClick={() => { onAction(item.id, menu.msg); onClose(); }}
          className={[
            'w-full text-left px-3 py-2 text-sm hover:bg-white/10 focus:outline-none focus:bg-white/10 flex items-center gap-2 transition',
            item.danger ? 'text-red-400' : 'text-gray-200',
          ].join(' ')}
        >
          <span>{item.icon}</span>
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   FORWARD MODAL
   ═══════════════════════════════════════════════════════════════════ */
const ForwardModal = ({ open, users, onClose, onForward, isForwarding }) => {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(new Set());

  useEffect(() => {
    if (open) { setSearch(''); setSelected(new Set()); }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape' && !isForwarding) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isForwarding, onClose]);

  if (!open) return null;

  const filtered = (users || []).filter((u) =>
    displayName(u).toLowerCase().includes(search.toLowerCase())
  );

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    onForward(ids);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => !isForwarding && onClose()}>
      <div className="w-full max-w-md rounded-2xl border-2 border-gray-700 bg-gray-900/95 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-emerald-300">Forward to</h2>
        <p className="text-xs text-gray-400 mt-1">Select one or more contacts</p>

        <input
          value={search} onChange={(e) => setSearch(e.target.value)}
          autoFocus placeholder="Search users…"
          className="mt-4 w-full p-2.5 bg-black/30 border border-gray-600 rounded-md text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
        />

        <div className="mt-3 max-h-60 overflow-y-auto space-y-1">
          {filtered.length === 0 && (
            <p className="text-xs text-gray-500 text-center py-4">No users found</p>
          )}
          {filtered.map((user) => {
            const isSel = selected.has(user._id);
            return (
              <button
                key={user._id} type="button"
                onClick={() => toggle(user._id)}
                className={[
                  'w-full flex items-center gap-3 p-2 rounded-md transition focus:outline-none focus:ring-2 focus:ring-emerald-400',
                  isSel ? 'bg-emerald-500/20 border border-emerald-500/40' : 'hover:bg-white/5 border border-transparent',
                ].join(' ')}
              >
                <img src={user.profilePic || assets.avatar_icon} alt="" className="w-8 h-8 rounded-full object-cover" />
                <p className="flex-1 text-left text-sm text-gray-200 truncate">{displayName(user)}</p>
                {isSel && <span className="text-emerald-400 text-sm">✓</span>}
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} disabled={isForwarding}
            className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400">
            Cancel
          </button>
          <button type="button" onClick={handleSubmit} disabled={isForwarding || selected.size === 0}
            className="flex-1 py-2.5 rounded-md bg-gradient-to-r from-emerald-400 to-teal-500 text-white text-sm font-medium disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-emerald-300">
            {isForwarding ? 'Forwarding…' : `Forward (${selected.size})`}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   VOICE RECORDER HOOK
   ═══════════════════════════════════════════════════════════════════ */
const useVoiceRecorder = () => {
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioUrl, setAudioUrl] = useState(null);
  const [audioBlob, setAudioBlob] = useState(null);
  const [error, setError] = useState('');

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const chunksRef = useRef([]);
  const startTimeRef = useRef(0);

  const start = useCallback(async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      startTimeRef.current = Date.now();

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };

      recorder.start();
      setIsRecording(true);
      setDuration(0);

      timerRef.current = setInterval(() => {
        setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 1000);
    } catch (err) {
      setError('Microphone access denied');
      toast.error('Could not access microphone');
    }
  }, []);

  const stop = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
  }, []);

  const cancel = useCallback(() => {
    stop();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setAudioBlob(null);
    setDuration(0);
  }, [stop, audioUrl]);

  const reset = useCallback(() => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setAudioBlob(null);
    setDuration(0);
    setError('');
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  return {
    isRecording,
    duration,
    audioUrl,
    audioBlob,
    error,
    start,
    stop,
    cancel,
    reset,
  };
};

/* ═══════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════ */
const ChatContainer = () => {
  const {
    messages,
    selectedUser,
    setSelectedUser,
    sendMessage,
    getMessages,
    deleteMessage,
    reactToMessage,
    editMessage,
    forwardMessage,
    isTyping: isOtherTyping,
    notifyTyping,
    isLoadingMessages,
    isSending,
    users = [],
  } = useContext(ChatContext) || {};

  const { authUser, onlineUsers = [], isUserOnline } = useContext(AuthContext) || {};

  const messageList = Array.isArray(messages) ? messages : [];
  const myId = authUser?._id;

  const checkOnline = (id) =>
    isUserOnline ? isUserOnline(id) : onlineUsers.includes(id);

  /* ---------- State ---------- */
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState(null);
  const [pendingFile, setPendingFile] = useState(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [newMessagesCount, setNewMessagesCount] = useState(0);
  const [expanded, setExpanded] = useState(() => new Set());
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);

  /* ---------- New: Reply, Edit, Context Menu ---------- */
  const [replyTo, setReplyTo] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [editText, setEditText] = useState('');
  const [contextMenu, setContextMenu] = useState(null);

  /* ---------- New: Reaction picker ---------- */
  const [reactionPickerFor, setReactionPickerFor] = useState(null);

  /* ---------- New: Search ---------- */
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState([]);
  const [searchIndex, setSearchIndex] = useState(0);

  /* ---------- New: Star / Pin (local) ---------- */
  const [starredIds, setStarredIds] = useState(() => readLS(STAR_KEY, []));
  const [pinnedIds, setPinnedIds] = useState(() => readLS(PIN_KEY, []));

  /* ---------- New: Forward modal ---------- */
  const [forwardModalOpen, setForwardModalOpen] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState(null);
  const [isForwarding, setIsForwarding] = useState(false);

  /* ---------- New: Highlight target ---------- */
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);

  /* ---------- Voice recorder ---------- */
  const voice = useVoiceRecorder();

  /* ---------- Refs ---------- */
  const scrollEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const generalFileInputRef = useRef(null);
  const searchInputRef = useRef(null);
  const messageRefs = useRef(new Map());
  const prevLenRef = useRef(0);
  const hasLoadedRef = useRef(false);
  const touchStartRef = useRef(null);

  /* ---------- Pending image preview ---------- */
  const pendingPreviewUrl = useMemo(
    () => (pendingImage ? URL.createObjectURL(pendingImage) : null),
    [pendingImage]
  );

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    };
  }, [pendingPreviewUrl]);

  /* ---------- Persist star/pin ---------- */
  useEffect(() => { writeLS(STAR_KEY, starredIds); }, [starredIds]);
  useEffect(() => { writeLS(PIN_KEY, pinnedIds); }, [pinnedIds]);

  /* ═══════════════════════════════════════════════════════════════
     LOAD MESSAGES
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!selectedUser?._id) return;

    hasLoadedRef.current = false;
    prevLenRef.current = 0;
    setNewMessagesCount(0);
    setExpanded(new Set());
    setPendingImage(null);
    setPendingFile(null);
    setInput('');
    setShowEmoji(false);
    setReplyTo(null);
    setEditingMessage(null);
    setShowSearch(false);
    setSearchQuery('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (generalFileInputRef.current) generalFileInputRef.current.value = '';

    try {
      Promise.resolve(getMessages?.(selectedUser._id)).catch((err) =>
        console.error('[chat] getMessages:', err)
      );
    } catch (err) {
      console.error('[chat] getMessages threw:', err);
    }

    const focusTimer = setTimeout(() => textareaRef.current?.focus(), 60);
    return () => clearTimeout(focusTimer);
  }, [selectedUser?._id, getMessages]);

  /* ═══════════════════════════════════════════════════════════════
     SCROLL
     ═══════════════════════════════════════════════════════════════ */
  const scrollToBottom = useCallback((behavior = 'smooth') => {
    scrollEndRef.current?.scrollIntoView({ behavior });
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < SCROLL_THRESHOLD_PX;
    setIsNearBottom(near);
    if (near) setNewMessagesCount(0);
  }, []);

  useEffect(() => {
    const len = messageList.length;
    const prevLen = prevLenRef.current;

    if (len > 0 && !hasLoadedRef.current) {
      hasLoadedRef.current = true;
      prevLenRef.current = len;
      requestAnimationFrame(() => scrollToBottom('auto'));
      return;
    }

    prevLenRef.current = len;
    if (len === prevLen || len < prevLen) return;

    const el = scrollContainerRef.current;
    const near = el
      ? el.scrollHeight - el.scrollTop - el.clientHeight < SCROLL_THRESHOLD_PX
      : true;
    const lastMsg = messageList[len - 1];
    const ownMessage = lastMsg?.senderId === myId;

    if (near || ownMessage) {
      scrollToBottom('smooth');
      setNewMessagesCount(0);
    } else {
      setNewMessagesCount((c) => c + (len - prevLen));
    }
  }, [messageList, myId, scrollToBottom]);

  /* ═══════════════════════════════════════════════════════════════
     TEXTAREA AUTO-RESIZE
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  /* ═══════════════════════════════════════════════════════════════
     IMAGE / FILE SELECTION
     ═══════════════════════════════════════════════════════════════ */
  const handleImageSelected = useCallback((file) => {
    const msg = validateImageFile(file);
    if (msg) { toast.error(msg); return; }
    setPendingImage(file);
  }, []);

  const handleFileSelected = useCallback((file) => {
    const msg = validateFile(file);
    if (msg) { toast.error(msg); return; }
    setPendingFile(file);
  }, []);

  const handlePickImage = (e) => {
    const file = e.target.files?.[0];
    if (file) handleImageSelected(file);
  };

  const handlePickFile = (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelected(file);
  };

  const handleRemovePendingImage = () => {
    setPendingImage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemovePendingFile = () => {
    setPendingFile(null);
    if (generalFileInputRef.current) generalFileInputRef.current.value = '';
  };

  const onDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer?.types?.includes('Files')) setIsDragging(true);
  };
  const onDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };
  const onDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.type.startsWith('image/')) handleImageSelected(file);
    else handleFileSelected(file);
  };

  useEffect(() => {
    const onPaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) { handleImageSelected(file); e.preventDefault(); break; }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleImageSelected]);

  /* ═══════════════════════════════════════════════════════════════
     SEND
     ═══════════════════════════════════════════════════════════════ */
  const handleSendMessage = async (e) => {
    e?.preventDefault();
    if (isSending) return;

    const text = input.trim();
    if (!text && !pendingImage && !pendingFile) return;
    if (text.length > MAX_TEXT_LEN) {
      toast.error(`Message is too long (max ${MAX_TEXT_LEN} characters).`);
      return;
    }

    try {
      const payload = {};
      if (text) payload.text = text;
      if (replyTo) payload.replyTo = replyTo._id;

      if (text || replyTo) {
        await sendMessage(payload);
      }

      if (pendingImage) {
        const base64 = await fileToBase64(pendingImage);
        await sendMessage({ image: base64, ...(replyTo && { replyTo: replyTo._id }) });
      }

      if (pendingFile) {
        const base64 = await fileToBase64(pendingFile);
        await sendMessage({
          file: base64,
          fileName: pendingFile.name,
          fileSize: pendingFile.size,
          ...(replyTo && { replyTo: replyTo._id }),
        });
      }

      setInput('');
      setReplyTo(null);
      handleRemovePendingImage();
      handleRemovePendingFile();
      setShowEmoji(false);
    } catch (err) {
      toast.error(err?.message || 'Failed to send message.');
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage(e);
    }
  };

  const handleEmojiSelect = (emoji) => {
    const el = textareaRef.current;
    if (!el) { setInput((v) => v + emoji); return; }
    const start = el.selectionStart ?? input.length;
    const end = el.selectionEnd ?? input.length;
    const newValue = input.slice(0, start) + emoji + input.slice(end);
    setInput(newValue);
    requestAnimationFrame(() => {
      el.focus();
      const newPos = start + emoji.length;
      el.setSelectionRange(newPos, newPos);
    });
  };

  /* ═══════════════════════════════════════════════════════════════
     VOICE MESSAGE
     ═══════════════════════════════════════════════════════════════ */
  const handleStartVoice = () => {
    if (isSending) return;
    voice.start();
  };

  const handleStopVoice = () => {
    voice.stop();
  };

  const handleSendVoice = async () => {
    if (!voice.audioBlob) return;
    try {
      const base64 = await fileToBase64(voice.audioBlob);
      await sendMessage({
        audio: base64,
        duration: voice.duration,
        ...(replyTo && { replyTo: replyTo._id }),
      });
      voice.reset();
      setReplyTo(null);
    } catch (err) {
      toast.error(err?.message || 'Could not send voice message');
    }
  };

  const handleCancelVoice = () => {
    voice.cancel();
  };

  /* ═══════════════════════════════════════════════════════════════
     REACTIONS
     ═══════════════════════════════════════════════════════════════ */
  const handleReact = useCallback(async (msg, emoji) => {
    setReactionPickerFor(null);
    try {
      if (typeof reactToMessage === 'function') {
        await reactToMessage(msg._id, emoji);
      } else {
        toast('Reactions need backend support', { icon: 'ℹ️' });
      }
    } catch (err) {
      toast.error(err?.message || 'Could not react');
    }
  }, [reactToMessage]);

  const getReactionSummary = (msg) => {
    const reactions = Array.isArray(msg.reactions) ? msg.reactions : [];
    const summary = new Map();
    reactions.forEach((r) => {
      if (!r?.emoji) return;
      const entry = summary.get(r.emoji) || { emoji: r.emoji, count: 0, userIds: [] };
      entry.count += 1;
      entry.userIds.push(r.userId);
      summary.set(r.emoji, entry);
    });
    return Array.from(summary.values());
  };

  /* ═══════════════════════════════════════════════════════════════
     EDIT MESSAGE
     ═══════════════════════════════════════════════════════════════ */
  const handleStartEdit = (msg) => {
    setEditingMessage(msg);
    setEditText(msg.text || '');
  };

  const handleSaveEdit = async () => {
    if (!editingMessage) return;
    const trimmed = editText.trim();
    if (!trimmed) { toast.error('Message cannot be empty'); return; }
    try {
      if (typeof editMessage === 'function') {
        await editMessage(editingMessage._id, trimmed);
        toast.success('Message edited');
      } else {
        toast('Editing needs backend support', { icon: 'ℹ️' });
      }
      setEditingMessage(null);
      setEditText('');
    } catch (err) {
      toast.error(err?.message || 'Could not edit message');
    }
  };

  const handleCancelEdit = () => {
    setEditingMessage(null);
    setEditText('');
  };

  /* ═══════════════════════════════════════════════════════════════
     FORWARD
     ═══════════════════════════════════════════════════════════════ */
  const handleOpenForward = (msg) => {
    if (typeof forwardMessage !== 'function') {
      toast('Forwarding needs backend support', { icon: 'ℹ️' });
      return;
    }
    setForwardingMessage(msg);
    setForwardModalOpen(true);
  };

  const handleConfirmForward = async (userIds) => {
    if (!forwardingMessage) return;
    try {
      setIsForwarding(true);
      await forwardMessage(forwardingMessage._id, userIds);
      toast.success(`Forwarded to ${userIds.length} user${userIds.length > 1 ? 's' : ''}`);
      setForwardModalOpen(false);
      setForwardingMessage(null);
    } catch (err) {
      toast.error(err?.message || 'Could not forward');
    } finally {
      setIsForwarding(false);
    }
  };

  /* ═══════════════════════════════════════════════════════════════
     STAR / PIN
     ═══════════════════════════════════════════════════════════════ */
  const toggleStar = useCallback((msgId) => {
    setStarredIds((prev) => {
      const next = prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId];
      toast.success(prev.includes(msgId) ? 'Unstarred' : 'Starred');
      return next;
    });
  }, []);

  const togglePin = useCallback((msgId) => {
    setPinnedIds((prev) => {
      const next = prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId];
      toast.success(prev.includes(msgId) ? 'Unpinned' : 'Pinned');
      return next;
    });
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     JUMP TO MESSAGE
     ═══════════════════════════════════════════════════════════════ */
  const jumpToMessage = useCallback((msgId) => {
    const el = messageRefs.current.get(msgId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMessageId(msgId);
      setTimeout(() => setHighlightedMessageId(null), 2000);
    } else {
      toast('Message not in view — scroll to find it', { icon: 'ℹ️' });
    }
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     SEARCH
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchMatches([]);
      setSearchIndex(0);
      return;
    }
    const q = searchQuery.toLowerCase();
    const matches = messageList
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) => m.text && m.text.toLowerCase().includes(q));
    setSearchMatches(matches);
    setSearchIndex(0);
    if (matches.length > 0) {
      jumpToMessage(matches[0].m._id);
    }
  }, [searchQuery, messageList, jumpToMessage]);

  const handleNextMatch = () => {
    if (searchMatches.length === 0) return;
    const next = (searchIndex + 1) % searchMatches.length;
    setSearchIndex(next);
    jumpToMessage(searchMatches[next].m._id);
  };

  const handlePrevMatch = () => {
    if (searchMatches.length === 0) return;
    const prev = (searchIndex - 1 + searchMatches.length) % searchMatches.length;
    setSearchIndex(prev);
    jumpToMessage(searchMatches[prev].m._id);
  };

  const handleCloseSearch = () => {
    setShowSearch(false);
    setSearchQuery('');
    setSearchMatches([]);
    setSearchIndex(0);
  };

  /* ═══════════════════════════════════════════════════════════════
     CTRL+F → SEARCH
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && selectedUser) {
        e.preventDefault();
        setShowSearch(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
      if (e.key === 'Escape' && showSearch) {
        handleCloseSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedUser, showSearch]);

  /* ═══════════════════════════════════════════════════════════════
     MESSAGE HELPERS
     ═══════════════════════════════════════════════════════════════ */
  const toggleExpand = (key) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCopyMessage = async (text, withName = false, sender = '') => {
    try {
      const content = withName ? `${sender}: ${text}` : text;
      await navigator.clipboard.writeText(content);
      toast.success('Copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  const handleDeleteMessage = async (msg) => {
    if (!deleteMessage) { toast.error('Delete not available'); return; }
    const ok = window.confirm('Delete this message?');
    if (!ok) return;
    try {
      await deleteMessage(msg._id);
      toast.success('Message deleted');
    } catch {
      toast.error('Could not delete');
    }
  };

  const handleContextMenu = useCallback((e, msg) => {
    e.preventDefault();
    const isOwn = msg.senderId === myId;
    const items = [
      { id: 'reply', label: 'Reply', icon: '↩️' },
      ...(msg.text ? [
        { id: 'copy', label: 'Copy', icon: '📋' },
        { id: 'copyName', label: 'Copy with name', icon: '📋' },
      ] : []),
      { id: 'star', label: starredIds.includes(msg._id) ? 'Unstar' : 'Star', icon: '⭐' },
      { id: 'pin', label: pinnedIds.includes(msg._id) ? 'Unpin' : 'Pin', icon: '📌' },
      { id: 'forward', label: 'Forward', icon: '➡️' },
      { id: 'react', label: 'React', icon: '😊' },
      ...(isOwn ? [
        { id: 'edit', label: 'Edit', icon: '✏️' },
        { id: 'delete', label: 'Delete', icon: '🗑️', danger: true },
      ] : []),
    ];
    setContextMenu({ x: e.clientX, y: e.clientY, msg, items });
  }, [myId, starredIds, pinnedIds]);

  const handleContextAction = useCallback((actionId, msg) => {
    switch (actionId) {
      case 'reply':
        setReplyTo(msg);
        textareaRef.current?.focus();
        break;
      case 'copy':
        handleCopyMessage(msg.text);
        break;
      case 'copyName': {
        const sender = msg.senderId === myId ? 'You' : displayName(selectedUser);
        handleCopyMessage(msg.text, true, sender);
        break;
      }
      case 'star':
        toggleStar(msg._id);
        break;
      case 'pin':
        togglePin(msg._id);
        break;
      case 'forward':
        handleOpenForward(msg);
        break;
      case 'react':
        setReactionPickerFor(msg._id);
        break;
      case 'edit':
        handleStartEdit(msg);
        break;
      case 'delete':
        handleDeleteMessage(msg);
        break;
    }
  }, [myId, selectedUser, starredIds, pinnedIds]);

  /* ═══════════════════════════════════════════════════════════════
     SWIPE TO REPLY (mobile)
     ═══════════════════════════════════════════════════════════════ */
  const handleTouchStart = useCallback((e, msg) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, msg };
  }, []);

  const handleTouchMove = useCallback((e, msg) => {
    if (!touchStartRef.current) return;
    const dx = e.touches[0].clientX - touchStartRef.current.x;
    if (dx > 60) {
      setReplyTo(msg);
      touchStartRef.current = null;
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    touchStartRef.current = null;
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     GROUPING
     ═══════════════════════════════════════════════════════════════ */
  const groupedMessages = useMemo(
    () => groupMessagesBySender(messageList),
    [messageList]
  );

  const pinnedMessages = useMemo(
    () => messageList.filter((m) => pinnedIds.includes(m._id)),
    [messageList, pinnedIds]
  );

  const isOnline = selectedUser ? checkOnline(selectedUser._id) : false;

  /* ═══════════════════════════════════════════════════════════════
     RENDER — NO CHAT
     ═══════════════════════════════════════════════════════════════ */
  if (!selectedUser) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-gray-500 bg-white/[0.02] max-md:hidden">
        <div className="w-20 h-20 rounded-full bg-emerald-500/10 flex items-center justify-center ring-2 ring-emerald-500/20">
          <img src={assets.logo_icon} alt="" className="max-w-12 opacity-80" />
        </div>
        <p className="text-lg font-medium text-white">Chat any time, anywhere</p>
        <p className="text-xs text-gray-400">Select a conversation from the sidebar</p>
      </div>
    );
  }

  /* ═══════════════════════════════════════════════════════════════
     RENDER — CHAT OPEN
     ═══════════════════════════════════════════════════════════════ */
  const showEmpty = !isLoadingMessages && messageList.length === 0;

  return (
    <div className="h-full flex flex-col backdrop-blur-lg relative bg-gradient-to-b from-transparent to-black/20">

      {/* ═════════════ HEADER ═════════════ */}
      <header className="flex items-center gap-3 py-3 px-4 border-b border-white/10 shrink-0 bg-black/20 backdrop-blur-sm">
        <button
          type="button" onClick={() => setSelectedUser?.(null)}
          className="md:hidden rounded-full p-1.5 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          aria-label="Back to conversations"
        >
          <img src={assets.arrow_icon} alt="" className="w-5" />
        </button>

        <div className="relative">
          <img
            src={selectedUser.profilePic || assets.avatar_icon}
            alt={displayName(selectedUser)}
            className="w-10 h-10 rounded-full object-cover ring-2 ring-emerald-500/30"
          />
          {isOnline && (
            <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-gray-950 animate-pulse" aria-label="Online" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-base text-white font-medium truncate">{displayName(selectedUser)}</p>
          <p className="text-[11px] text-gray-400 leading-tight">
            {isOtherTyping ? (
              <span className="text-emerald-400">typing…</span>
            ) : isOnline ? 'Online' : 'Offline'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => { setShowSearch(true); setTimeout(() => searchInputRef.current?.focus(), 40); }}
          className="rounded-full p-1.5 hover:bg-white/10 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
          aria-label="Search messages" title="Search (Ctrl+F)"
        >
          <img src={assets.search_icon} alt="" className="w-4 opacity-70" />
        </button>
      </header>

      {/* ═════════════ SEARCH BAR ═════════════ */}
      {showSearch && (
        <div className="shrink-0 px-4 py-2 border-b border-white/10 bg-black/40 backdrop-blur-sm flex items-center gap-2">
          <img src={assets.search_icon} alt="" className="w-4 opacity-60" />
          <input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) handlePrevMatch();
                else handleNextMatch();
              }
            }}
            placeholder="Search messages…"
            className="flex-1 bg-transparent border-none outline-none text-sm text-white placeholder-gray-500"
          />
          {searchMatches.length > 0 && (
            <span className="text-xs text-gray-400">
              {searchIndex + 1} of {searchMatches.length}
            </span>
          )}
          <button
            type="button" onClick={handlePrevMatch}
            disabled={searchMatches.length === 0}
            className="px-2 py-1 text-xs rounded hover:bg-white/10 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            aria-label="Previous match" title="Previous (Shift+Enter)"
          >
            ↑
          </button>
          <button
            type="button" onClick={handleNextMatch}
            disabled={searchMatches.length === 0}
            className="px-2 py-1 text-xs rounded hover:bg-white/10 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            aria-label="Next match" title="Next (Enter)"
          >
            ↓
          </button>
          <button
            type="button" onClick={handleCloseSearch}
            className="px-2 py-1 text-xs rounded hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400"
            aria-label="Close search"
          >
            ✕
          </button>
        </div>
      )}

      {/* ═════════════ PINNED BAR ═════════════ */}
      {pinnedMessages.length > 0 && (
        <div className="shrink-0 px-4 py-2 border-b border-white/10 bg-amber-500/[0.06] flex items-center gap-2">
          <span className="text-xs">📌</span>
          <span className="text-xs text-amber-300 font-medium">
            {pinnedMessages.length} pinned
          </span>
          <div className="flex-1 flex gap-1 overflow-x-auto">
            {pinnedMessages.slice(0, 3).map((m) => (
              <button
                key={m._id} type="button"
                onClick={() => jumpToMessage(m._id)}
                className="text-[10px] text-gray-300 bg-black/40 hover:bg-black/60 border border-amber-500/30 rounded px-2 py-0.5 truncate max-w-[120px] focus:outline-none focus:ring-2 focus:ring-amber-400"
                title={m.text}
              >
                {m.text || (m.image ? '📷 Image' : '📎 File')}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ═════════════ MESSAGES ═════════════ */}
      <div
        className="relative flex-1 min-h-0"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="h-full overflow-y-auto p-3 pb-6 flex flex-col"
          aria-live="polite"
        >
          {/* Loading skeleton */}
          {isLoadingMessages && messageList.length === 0 && (
            <div className="flex-1 flex flex-col gap-4 px-2 py-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`flex ${i % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
                  <div className="h-10 rounded-2xl bg-white/5 animate-pulse" style={{ width: `${30 + ((i * 17) % 40)}%` }} />
                </div>
              ))}
            </div>
          )}

          {/* Empty */}
          {showEmpty && (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 gap-3">
              <img src={selectedUser.profilePic || assets.avatar_icon} alt="" className="w-20 h-20 rounded-full object-cover opacity-50 ring-4 ring-emerald-500/10" />
              <p className="text-sm font-medium text-gray-300">No messages yet</p>
              <p className="text-xs text-gray-500">Say hi to {displayName(selectedUser)}! 👋</p>
            </div>
          )}

          {/* Messages */}
          {groupedMessages.map(({ msg, isGrouped, isLastInGroup, idx }) => {
            const prev = messageList[idx - 1];
            const showDate = !prev || !isSameDay(prev.createdAt, msg.createdAt);
            const isOwn = msg.senderId === myId;
            const key = msg._id || `${msg.senderId}-${msg.createdAt}-${idx}`;
            const senderPic = isOwn
              ? authUser?.profilePic || assets.avatar_icon
              : selectedUser.profilePic || assets.avatar_icon;

            const shouldTruncate = msg.text && msg.text.length > TRUNCATE_AT;
            const isExpanded = expanded.has(key);
            const displayText = shouldTruncate && !isExpanded ? msg.text.slice(0, TRUNCATE_AT) + '…' : msg.text;

            const isPending = msg.pending;
            const isRead = msg.readBy && msg.readBy.length > 0;
            const isStarred = starredIds.includes(msg._id);
            const isPinned = pinnedIds.includes(msg._id);
            const isHighlighted = highlightedMessageId === msg._id;
            const isEditing = editingMessage?._id === msg._id;
            const reactionSummary = getReactionSummary(msg);

            // Reply lookup
            let repliedMessage = null;
            if (msg.replyTo) {
              if (typeof msg.replyTo === 'object') repliedMessage = msg.replyTo;
              else repliedMessage = messageList.find((m) => m._id === msg.replyTo);
            }

            // Search highlight
            const searchQueryLower = searchQuery.trim().toLowerCase();
            const hasSearchMatch = searchQueryLower && msg.text && msg.text.toLowerCase().includes(searchQueryLower);

            return (
              <React.Fragment key={key}>
                {showDate && (
                  <div className="flex items-center justify-center my-4">
                    <div className="h-px flex-1 max-w-[80px] bg-white/10" />
                    <span className="text-[11px] text-gray-400 bg-black/40 border border-white/10 rounded-full px-3 py-1 mx-3 backdrop-blur-sm">
                      {formatDateSeparator(msg.createdAt)}
                    </span>
                    <div className="h-px flex-1 max-w-[80px] bg-white/10" />
                  </div>
                )}

                <div
                  ref={(el) => { if (msg._id) messageRefs.current.set(msg._id, el); }}
                  className={[
                    'group flex items-end gap-2 message-enter',
                    isOwn ? 'justify-end' : 'justify-start flex-row-reverse',
                    isGrouped ? 'mt-0.5' : 'mt-3',
                    isHighlighted && 'animate-[highlight_2s_ease-out]',
                  ].join(' ')}
                  onContextMenu={(e) => handleContextMenu(e, msg)}
                  onTouchStart={(e) => handleTouchStart(e, msg)}
                  onTouchMove={(e) => handleTouchMove(e, msg)}
                  onTouchEnd={handleTouchEnd}
                >
                  <div className="relative max-w-[75%] md:max-w-[65%]">

                    {/* Hover toolbar */}
                    {!isEditing && (
                      <div className={[
                        'absolute -top-8 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex gap-1 z-10',
                        isOwn ? 'right-0' : 'left-0',
                      ].join(' ')}>
                        <button
                          type="button" onClick={() => { setReplyTo(msg); textareaRef.current?.focus(); }}
                          className="text-[10px] text-gray-300 bg-black/80 border border-gray-700 rounded-md px-2 py-1 hover:text-emerald-300 hover:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                          aria-label="Reply"
                        >
                          ↩ Reply
                        </button>
                        <button
                          type="button" onClick={() => toggleStar(msg._id)}
                          className={[
                            'text-[10px] bg-black/80 border rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-amber-400',
                            isStarred ? 'text-amber-400 border-amber-500/50' : 'text-gray-300 border-gray-700 hover:text-amber-300 hover:border-amber-500/50',
                          ].join(' ')}
                          aria-label={isStarred ? 'Unstar' : 'Star'}
                        >
                          {isStarred ? '★' : '☆'}
                        </button>
                        {msg.text && (
                          <button
                            type="button" onClick={() => handleCopyMessage(msg.text)}
                            className="text-[10px] text-gray-300 bg-black/80 border border-gray-700 rounded-md px-2 py-1 hover:text-emerald-300 hover:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                            aria-label="Copy message"
                          >
                            Copy
                          </button>
                        )}
                        {isOwn && !isPending && msg.text && (
                          <button
                            type="button" onClick={() => handleStartEdit(msg)}
                            className="text-[10px] text-gray-300 bg-black/80 border border-gray-700 rounded-md px-2 py-1 hover:text-emerald-300 hover:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                            aria-label="Edit message"
                          >
                            Edit
                          </button>
                        )}
                        {isOwn && !isPending && (
                          <button
                            type="button" onClick={() => handleDeleteMessage(msg)}
                            className="text-[10px] text-red-400 bg-black/80 border border-gray-700 rounded-md px-2 py-1 hover:text-red-300 hover:border-red-500/50 focus:outline-none focus:ring-2 focus:ring-red-400"
                            aria-label="Delete message"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}

                    {/* Reply preview inside message */}
                    {repliedMessage && (
                      <button
                        type="button"
                        onClick={() => jumpToMessage(repliedMessage._id)}
                        className="mb-1 flex items-start gap-2 p-2 rounded-lg bg-black/30 border-l-2 border-emerald-500/50 hover:bg-black/50 transition text-left w-full max-w-full focus:outline-none focus:ring-2 focus:ring-emerald-400"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-[10px] text-emerald-400 font-medium">
                            {repliedMessage.senderId === myId ? 'You' : displayName(selectedUser)}
                          </p>
                          <p className="text-[11px] text-gray-400 truncate">
                            {repliedMessage.text || (repliedMessage.image ? '📷 Image' : '📎 File')}
                          </p>
                        </div>
                      </button>
                    )}

                    {/* Message bubble or editor */}
                    {isEditing ? (
                      <div className="bg-black/60 rounded-2xl p-2 border border-emerald-500/40">
                        <textarea
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          autoFocus rows={2} maxLength={MAX_TEXT_LEN}
                          className="w-full p-2 bg-transparent text-white text-sm outline-none resize-none"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSaveEdit(); }
                            if (e.key === 'Escape') handleCancelEdit();
                          }}
                        />
                        <div className="flex justify-end gap-2 mt-1">
                          <button type="button" onClick={handleCancelEdit}
                            className="text-xs text-gray-400 hover:text-gray-200 px-2 py-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400">
                            Cancel
                          </button>
                          <button type="button" onClick={handleSaveEdit}
                            className="text-xs text-white bg-emerald-500 hover:bg-emerald-400 px-3 py-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-300">
                            Save
                          </button>
                        </div>
                      </div>
                    ) : msg.image ? (
                      <button
                        type="button" onClick={() => setLightboxUrl(msg.image)}
                        className="relative rounded-2xl overflow-hidden border border-white/10 mb-0 shadow-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 group/img"
                        aria-label="Open image"
                      >
                        <img src={msg.image} alt="Shared" className="block w-full h-auto max-w-[230px]" />
                        <div className="absolute inset-0 bg-black/0 group-hover/img:bg-black/30 transition flex items-center justify-center">
                          <span className="opacity-0 group-hover/img:opacity-100 text-white text-xs font-medium bg-black/70 rounded px-2 py-1 transition">View</span>
                        </div>
                      </button>
                    ) : msg.file ? (
                      <div className="flex items-center gap-2 p-2.5 rounded-2xl bg-gray-800/60 border border-white/10 max-w-[280px]">
                        <span className="text-2xl">{getFileIcon(msg.fileName)}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-gray-100 truncate font-medium">{msg.fileName || 'File'}</p>
                          {msg.fileSize && <p className="text-[10px] text-gray-500">{formatFileSize(msg.fileSize)}</p>}
                        </div>
                        <a href={msg.file} download={msg.fileName || 'file'} target="_blank" rel="noopener noreferrer"
                          className="shrink-0 text-emerald-400 hover:text-emerald-300 p-1 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded"
                          aria-label="Download file">
                          ⬇
                        </a>
                      </div>
                    ) : msg.audio ? (
                      <div className="p-2 rounded-2xl bg-emerald-500/30 max-w-[260px]">
                        <audio controls src={msg.audio} className="w-full h-8" />
                        {msg.duration && <p className="text-[10px] text-gray-300 mt-1">{formatDuration(msg.duration)}</p>}
                      </div>
                    ) : (
                      <p className={[
                        'px-3 py-2 md:text-sm font-light break-words whitespace-pre-wrap text-white shadow-md',
                        isOwn
                          ? 'bg-gradient-to-br from-emerald-500/40 to-emerald-600/30 rounded-2xl rounded-br-md'
                          : 'bg-gradient-to-br from-slate-700/50 to-slate-800/40 rounded-2xl rounded-bl-md',
                        isPending && 'opacity-60',
                        hasSearchMatch && 'ring-2 ring-yellow-400/60',
                      ].join(' ')}>
                        {linkify(displayText).map((part, i) =>
                          part.type === 'link' ? (
                            <a key={i} href={part.content} target="_blank" rel="noopener noreferrer"
                              className="underline text-blue-300 hover:text-blue-200 break-all">
                              {part.content}
                            </a>
                          ) : (
                            <span key={i}>{part.content}</span>
                          )
                        )}
                        {shouldTruncate && (
                          <button type="button" onClick={() => toggleExpand(key)}
                            className="ml-1 text-[11px] underline text-emerald-300 hover:text-emerald-200 focus:outline-none">
                            {isExpanded ? 'Show less' : 'Read more'}
                          </button>
                        )}
                      </p>
                    )}

                    {/* Reaction picker on hover (quick reactions) */}
                    {reactionPickerFor === msg._id && (
                      <div className={[
                        'absolute -top-14 bg-gray-900 border border-gray-700 rounded-full shadow-2xl flex gap-1 p-1.5 z-20 animate-[fadeIn_150ms_ease-out]',
                        isOwn ? 'right-0' : 'left-0',
                      ].join(' ')}>
                        {QUICK_REACTIONS.map((emoji) => (
                          <button
                            key={emoji} type="button"
                            onClick={() => handleReact(msg, emoji)}
                            className="text-lg hover:scale-125 transition-transform focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded-full p-1"
                            aria-label={`React with ${emoji}`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Reactions display */}
                    {reactionSummary.length > 0 && (
                      <div className={`flex flex-wrap gap-1 mt-1 ${isOwn ? 'justify-end' : 'justify-start'}`}>
                        {reactionSummary.map((r) => (
                          <button
                            key={r.emoji} type="button"
                            onClick={() => handleReact(msg, r.emoji)}
                            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-800/80 hover:bg-gray-700 border border-white/10 text-xs transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
                            title={`${r.count} reaction${r.count > 1 ? 's' : ''}`}
                          >
                            <span>{r.emoji}</span>
                            <span className="text-gray-300">{r.count}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Timestamp + badges */}
                    {isLastInGroup && (
                      <div className={[
                        'flex items-center gap-1.5 mt-1 text-[10px] text-gray-500',
                        isOwn ? 'justify-end' : 'justify-start',
                      ].join(' ')}>
                        {isStarred && <span title="Starred">⭐</span>}
                        {isPinned && <span title="Pinned">📌</span>}
                        <span title={new Date(msg.createdAt).toLocaleString()}>
                          {formatMessageTime(msg.createdAt)}
                        </span>
                        {msg.edited && <span className="italic">(edited)</span>}
                        {isOwn && (
                          <span className={isPending ? 'text-gray-500' : isRead ? 'text-emerald-400' : 'text-gray-400'}
                            aria-label={isRead ? 'Read' : 'Sent'}>
                            {isPending ? '⏳' : isRead ? '✓✓' : '✓'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Avatar */}
                  <div className="w-7 shrink-0">
                    {isLastInGroup && (
                      <img src={senderPic} alt="" className="w-7 h-7 rounded-full object-cover ring-1 ring-white/10" />
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })}

          {/* Typing */}
          {isOtherTyping && (
            <div className="flex items-end gap-2 mt-3 justify-start flex-row-reverse">
              <div className="w-7 shrink-0">
                <img src={selectedUser.profilePic || assets.avatar_icon} alt="" className="w-7 h-7 rounded-full object-cover ring-1 ring-white/10" />
              </div>
              <div className="bg-gradient-to-br from-slate-700/50 to-slate-800/40 rounded-2xl rounded-bl-md px-4 py-3 shadow-md">
                <div className="flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Scroll-to-bottom */}
        {!isNearBottom && (
          <button
            type="button" onClick={() => scrollToBottom('smooth')}
            className="absolute bottom-4 right-4 flex items-center gap-1.5 bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-medium px-3 py-2 rounded-full shadow-lg backdrop-blur focus:outline-none focus:ring-2 focus:ring-emerald-300"
            aria-label="Scroll to latest messages"
          >
            <img src={assets.arrow_icon} alt="" className="w-3 rotate-90" />
            {newMessagesCount > 0 ? `${newMessagesCount} new` : 'Latest'}
          </button>
        )}

        {/* Drag overlay */}
        {isDragging && (
          <div className="absolute inset-2 rounded-xl border-2 border-dashed border-emerald-400 bg-emerald-500/10 backdrop-blur-sm flex items-center justify-center pointer-events-none">
            <p className="text-sm text-emerald-200 font-medium">Drop image or file to attach</p>
          </div>
        )}
      </div>

      {/* ═════════════ COMPOSER ═════════════ */}
      <footer className="border-t border-white/10 p-3 shrink-0 bg-black/20 backdrop-blur-sm">

        {/* Reply preview */}
        {replyTo && (
          <div className="mb-2 flex items-start gap-2 bg-emerald-500/[0.08] border-l-2 border-emerald-500 rounded-r-lg p-2">
            <div className="flex-1 min-w-0">
              <p className="text-[10px] text-emerald-400 font-medium">
                Replying to {replyTo.senderId === myId ? 'yourself' : displayName(selectedUser)}
              </p>
              <p className="text-xs text-gray-400 truncate">
                {replyTo.text || (replyTo.image ? '📷 Image' : replyTo.file ? '📎 File' : '🎤 Voice')}
              </p>
            </div>
            <button type="button" onClick={() => setReplyTo(null)}
              className="text-gray-400 hover:text-red-400 p-1 focus:outline-none focus:ring-2 focus:ring-red-400 rounded"
              aria-label="Cancel reply">
              ✕
            </button>
          </div>
        )}

        {/* Pending image preview */}
        {pendingPreviewUrl && (
          <div className="mb-2 flex items-center gap-2 bg-black/40 border border-white/10 rounded-xl p-2 backdrop-blur">
            <img src={pendingPreviewUrl} alt="Preview" className="w-14 h-14 rounded-lg object-cover" />
            <div className="flex-1 min-w-0">
              <p className="text-xs text-gray-200 truncate">{pendingImage?.name || 'Image'}</p>
              <p className="text-[10px] text-gray-400">{pendingImage ? formatFileSize(pendingImage.size) : ''}</p>
            </div>
            <button type="button" onClick={handleRemovePendingImage}
              className="text-xs text-red-400 hover:text-red-300 focus:outline-none focus:ring-2 focus:ring-red-400 rounded px-2 py-1"
              aria-label="Remove attachment">
              Remove
            </button>
          </div>
        )}

        {/* Pending file preview */}
        {pendingFile && (
          <div className="mb-2 flex items-center gap-2 bg-black/40 border border-white/10 rounded-xl p-2 backdrop-blur">
            <span className="text-2xl">{getFileIcon(pendingFile.name)}</span>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-gray-200 truncate">{pendingFile.name}</p>
              <p className="text-[10px] text-gray-400">{formatFileSize(pendingFile.size)}</p>
            </div>
            <button type="button" onClick={handleRemovePendingFile}
              className="text-xs text-red-400 hover:text-red-300 focus:outline-none focus:ring-2 focus:ring-red-400 rounded px-2 py-1"
              aria-label="Remove file">
              Remove
            </button>
          </div>
        )}

        {/* Voice recorder UI */}
        {(voice.isRecording || voice.audioBlob) && (
          <div className="mb-2 flex items-center gap-2 bg-red-500/10 border border-red-500/40 rounded-xl p-2 backdrop-blur">
            {voice.isRecording ? (
              <>
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                <span className="text-xs text-red-400 font-medium">Recording {formatDuration(voice.duration)}</span>
                <div className="flex-1 flex gap-0.5 items-center justify-center">
                  {[...Array(20)].map((_, i) => (
                    <span key={i}
                      className="w-0.5 bg-red-400 animate-pulse"
                      style={{ height: `${10 + (i % 5) * 6}px`, animationDelay: `${i * 60}ms` }} />
                  ))}
                </div>
                <button type="button" onClick={handleStopVoice}
                  className="text-xs bg-red-500 hover:bg-red-400 text-white px-3 py-1 rounded focus:outline-none focus:ring-2 focus:ring-red-300">
                  Stop
                </button>
                <button type="button" onClick={handleCancelVoice}
                  className="text-xs text-gray-400 hover:text-red-400 px-2 py-1 focus:outline-none focus:ring-2 focus:ring-red-400 rounded">
                  ✕
                </button>
              </>
            ) : (
              <>
                <audio controls src={voice.audioUrl} className="flex-1 h-8" />
                <button type="button" onClick={handleSendVoice}
                  className="text-xs bg-emerald-500 hover:bg-emerald-400 text-white px-3 py-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-300">
                  Send
                </button>
                <button type="button" onClick={handleCancelVoice}
                  className="text-xs text-gray-400 hover:text-red-400 px-2 py-1 focus:outline-none focus:ring-2 focus:ring-red-400 rounded">
                  ✕
                </button>
              </>
            )}
          </div>
        )}

        <form onSubmit={handleSendMessage} className="flex items-end gap-2 relative">
          {/* Emoji picker */}
          <div className="relative mb-1">
            <EmojiPicker open={showEmoji} onClose={() => setShowEmoji(false)} onSelect={handleEmojiSelect} />
            <button type="button" onClick={() => setShowEmoji((v) => !v)}
              className="rounded-full p-1.5 hover:bg-white/10 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
              aria-label="Open emoji picker">
              <span className="text-xl">😊</span>
            </button>
          </div>

          {/* Input pill */}
          <div className={[
            'flex-1 flex items-end bg-gray-100/10 rounded-2xl transition-all',
            isInputFocused ? 'ring-2 ring-emerald-400/50 bg-gray-100/15' : 'ring-1 ring-white/5',
          ].join(' ')}>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (e.target.value.trim() && notifyTyping) notifyTyping();
              }}
              onKeyDown={handleKeyDown}
              onFocus={() => setIsInputFocused(true)}
              onBlur={() => setIsInputFocused(false)}
              rows={1}
              placeholder={replyTo ? 'Type your reply…' : 'Send a message…'}
              aria-label="Message"
              className="flex-1 text-sm p-3 border-none rounded-lg outline-none text-white placeholder-gray-400 bg-transparent resize-none max-h-[160px] min-h-[44px] leading-6"
            />

            {/* Image attach */}
            <input ref={fileInputRef} onChange={handlePickImage} type="file" id="image-upload" accept="image/png,image/jpeg,image/jpg,image/webp" hidden />
            <label htmlFor="image-upload"
              className="cursor-pointer mb-3 ml-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400"
              aria-label="Attach image" title="Attach image (paste or drop)">
              <img src={assets.gallery_icon} alt="" className="w-5 opacity-80 hover:opacity-100 transition" />
            </label>

            {/* File attach */}
            <input ref={generalFileInputRef} onChange={handlePickFile} type="file" id="file-upload" hidden />
            <label htmlFor="file-upload"
              className="cursor-pointer mb-3 ml-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400"
              aria-label="Attach file" title="Attach file (max 25 MB)">
              <span className="text-base opacity-80 hover:opacity-100 transition">📎</span>
            </label>

            {/* Voice mic */}
            {!voice.isRecording && !voice.audioBlob && (
              <button type="button" onClick={handleStartVoice}
                className="mb-3 ml-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400"
                aria-label="Record voice message" title="Voice message">
                <span className="text-base opacity-80 hover:opacity-100 transition">🎤</span>
              </button>
            )}
          </div>

          {/* Send */}
          <button type="submit" disabled={isSending || (!input.trim() && !pendingImage && !pendingFile && !replyTo)}
            className="mb-1 rounded-full p-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-emerald-400"
            aria-label="Send message">
            {isSending ? (
              <div className="w-7 h-7 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
            ) : (
              <img src={assets.send_button} alt="" className="w-7" />
            )}
          </button>
        </form>

        {/* Char counter */}
        {input.length > MAX_TEXT_LEN * 0.8 && (
          <p className={['text-[10px] text-right mt-1', input.length >= MAX_TEXT_LEN ? 'text-red-400' : 'text-gray-500'].join(' ')}>
            {input.length}/{MAX_TEXT_LEN}
          </p>
        )}
      </footer>

      {/* ═════════════ CONTEXT MENU ═════════════ */}
      <ContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} onAction={handleContextAction} />

      {/* ═════════════ FORWARD MODAL ═════════════ */}
      <ForwardModal
        open={forwardModalOpen} users={users}
        onClose={() => { setForwardModalOpen(false); setForwardingMessage(null); }}
        onForward={handleConfirmForward} isForwarding={isForwarding}
      />

      {/* ═════════════ LIGHTBOX ═════════════ */}
      {lightboxUrl && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)} role="dialog" aria-modal="true" aria-label="Image viewer">
          <button type="button" onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 text-white text-2xl hover:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded-full w-10 h-10 flex items-center justify-center bg-black/50"
            aria-label="Close">
            ×
          </button>
          <img src={lightboxUrl} alt="Full size" className="max-w-full max-h-full rounded-lg shadow-2xl" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
};

export default ChatContainer;