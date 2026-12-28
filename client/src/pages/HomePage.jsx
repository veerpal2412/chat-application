import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import Sidebar from '../componets/Sidebar';
import ChatContainer from '../componets/ChatConatainer';
import RightSidebar from '../componets/RightSidebar';
import { ChatContext } from '../../context/ChatContext';
import { useAuth } from '../../context/AuthContext';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const ZOOM_MIN = 0.7;
const ZOOM_MAX = 1.5;
const ZOOM_STEP = 0.1;
const IDLE_AWAY_MS = 5 * 60 * 1000; // 5 min
const RECENT_CHATS_KEY = 'recentChats';
const THEME_KEY = 'appTheme';
const SOUND_KEY = 'soundEnabled';
const ZOOM_KEY = 'appZoom';
const MAX_RECENT = 9;

/* ═══════════════════════════════════════════════════════════════════
   HOOKS
   ═══════════════════════════════════════════════════════════════════ */
const useMediaQuery = (query) => {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const handler = (e) => setMatches(e.matches);
    setMatches(mq.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, [query]);
  return matches;
};

const displayName = (user) => user?.fullname || user?.fullName || 'User';

const formatDuration = (secs) => {
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
};

/* ═══════════════════════════════════════════════════════════════════
   ERROR BOUNDARY
   ═══════════════════════════════════════════════════════════════════ */
class ColumnErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error, info) {
    console.error(`[${this.props.name || 'Column'}] error:`, error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full flex flex-col items-center justify-center p-6 text-center text-gray-400">
          <p className="text-2xl mb-2">⚠️</p>
          <p className="text-sm">This panel crashed</p>
          <button
            onClick={() => this.setState({ hasError: false })}
            className="mt-3 px-3 py-1.5 text-xs border border-gray-600 rounded hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Reload panel
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ═══════════════════════════════════════════════════════════════════
   COMMAND PALETTE
   ═══════════════════════════════════════════════════════════════════ */
const CommandPalette = ({ open, onClose, actions, users, onSelectUser }) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const t = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(t);
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedActions = actions
      .filter((a) => {
        if (!q) return true;
        return (
          a.label.toLowerCase().includes(q) ||
          (a.keywords && a.keywords.toLowerCase().includes(q))
        );
      })
      .map((a) => ({ type: 'action', ...a }));

    const matchedUsers = (users || [])
      .filter((u) => !q || displayName(u).toLowerCase().includes(q))
      .map((u) => ({
        type: 'user',
        id: `user-${u._id}`,
        label: displayName(u),
        icon: '👤',
        subtitle: u.email,
        action: () => onSelectUser(u),
      }));

    return [...matchedActions, ...matchedUsers];
  }, [query, actions, users, onSelectUser]);

  useEffect(() => {
    if (activeIndex >= items.length) setActiveIndex(0);
  }, [items, activeIndex]);

  const handleKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % Math.max(items.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + items.length) % Math.max(items.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = items[activeIndex];
      if (item) { item.action(); onClose(); }
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-[15vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border-2 border-gray-700 bg-gray-900/95 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Type a command or search users…"
          className="w-full p-4 bg-transparent text-white text-sm outline-none border-b border-gray-700 placeholder-gray-500"
          aria-label="Command palette search"
        />
        <div className="max-h-[50vh] overflow-y-auto p-2">
          {items.length === 0 && (
            <p className="text-center text-xs text-gray-500 py-6">No results</p>
          )}
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => { item.action(); onClose(); }}
              onMouseEnter={() => setActiveIndex(idx)}
              className={[
                'w-full text-left flex items-center gap-3 px-3 py-2 rounded-md text-sm transition',
                idx === activeIndex
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-gray-200 hover:bg-white/5',
              ].join(' ')}
            >
              <span className="text-base">{item.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="truncate">{item.label}</p>
                {item.subtitle && (
                  <p className="text-[11px] text-gray-500 truncate">{item.subtitle}</p>
                )}
              </div>
              {idx === activeIndex && (
                <span className="text-[10px] text-gray-400">↵</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   SHORTCUTS MODAL
   ═══════════════════════════════════════════════════════════════════ */
const ShortcutsModal = ({ open, onClose, isMac }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const mod = isMac ? '⌘' : 'Ctrl';

  const groups = [
    {
      title: 'Navigation',
      items: [
        { keys: [mod, 'K'], label: 'Command palette' },
        { keys: ['Alt', '1-9'], label: 'Switch to recent chat' },
        { keys: ['Esc'], label: 'Close chat / modal' },
      ],
    },
    {
      title: 'View',
      items: [
        { keys: [mod, 'B'], label: 'Toggle sidebar' },
        { keys: [mod, 'Shift', 'B'], label: 'Toggle contact details' },
        { keys: ['Shift', 'F'], label: 'Focus mode' },
        { keys: ['F'], label: 'Fullscreen' },
        { keys: [mod, '=', '+'], label: 'Zoom in' },
        { keys: [mod, '-'], label: 'Zoom out' },
        { keys: [mod, '0'], label: 'Reset zoom' },
      ],
    },
    {
      title: 'Actions',
      items: [
        { keys: [mod, 'E'], label: 'Export chat' },
        { keys: [mod, 'M'], label: 'Toggle mute' },
        { keys: ['Shift', '?'], label: 'Show this help' },
      ],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border-2 border-gray-700 bg-gray-900/95 p-6 shadow-2xl max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold text-emerald-300">Keyboard shortcuts</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white text-xl leading-none focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded-full w-8 h-8 flex items-center justify-center"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {groups.map((group) => (
          <div key={group.title} className="mb-4 last:mb-0">
            <h3 className="text-xs uppercase tracking-wider text-gray-500 mb-2 mt-3">
              {group.title}
            </h3>
            <ul className="space-y-1.5">
              {group.items.map((s, i) => (
                <li key={i} className="flex justify-between items-center text-sm py-1">
                  <span className="text-gray-300">{s.label}</span>
                  <span className="flex gap-1">
                    {s.keys.map((k, j) => (
                      <kbd
                        key={j}
                        className="px-2 py-0.5 rounded bg-black/40 border border-gray-600 text-[11px] text-gray-200 font-mono"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   QUICK CONTROLS (floating bottom-right)
   ═══════════════════════════════════════════════════════════════════ */
const QuickControls = ({
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  sessionDuration,
  isAway,
  soundEnabled,
  onToggleSound,
  theme,
  onToggleTheme,
  isMobile,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (isMobile) return null;

  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end gap-2">
      {expanded && (
        <div className="flex flex-col items-end gap-1.5 animate-[fadeIn_150ms_ease-out]">
          {/* Session timer */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/70 border border-gray-700 text-[11px] text-gray-300 backdrop-blur-md">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{formatDuration(sessionDuration)}</span>
          </div>

          {/* Zoom controls */}
          <div className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-black/70 border border-gray-700 text-[11px] text-gray-300 backdrop-blur-md">
            <button
              onClick={onZoomOut}
              disabled={zoom <= ZOOM_MIN}
              className="w-6 h-6 rounded-full hover:bg-white/10 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              onClick={onZoomReset}
              className="px-2 hover:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded"
              aria-label="Reset zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              onClick={onZoomIn}
              disabled={zoom >= ZOOM_MAX}
              className="w-6 h-6 rounded-full hover:bg-white/10 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              aria-label="Zoom in"
            >
              +
            </button>
          </div>

          {/* Sound + Theme */}
          <div className="flex items-center gap-1">
            <button
              onClick={onToggleSound}
              className="w-8 h-8 rounded-full bg-black/70 border border-gray-700 hover:border-emerald-500/60 text-sm backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-emerald-400"
              title={soundEnabled ? 'Mute (Ctrl+M)' : 'Unmute (Ctrl+M)'}
              aria-label={soundEnabled ? 'Mute notifications' : 'Unmute notifications'}
            >
              {soundEnabled ? '🔔' : '🔇'}
            </button>
            <button
              onClick={onToggleTheme}
              className="w-8 h-8 rounded-full bg-black/70 border border-gray-700 hover:border-emerald-500/60 text-sm backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-emerald-400"
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? '🌙' : '☀️'}
            </button>
          </div>
        </div>
      )}

      {/* Expand button */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className={[
          'w-10 h-10 rounded-full bg-black/70 border backdrop-blur-md flex items-center justify-center transition-all focus:outline-none focus:ring-2 focus:ring-emerald-400',
          expanded
            ? 'border-emerald-500/60 text-emerald-300 rotate-45'
            : 'border-gray-700 text-gray-300 hover:border-emerald-500/60 hover:text-emerald-300',
          isAway && 'ring-2 ring-amber-500/50',
        ].join(' ')}
        title="Quick controls"
        aria-label="Toggle quick controls"
        aria-expanded={expanded}
      >
        <span className="text-lg leading-none">⚙</span>
      </button>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════ */
const HomePage = () => {
  const {
    selectedUser,
    setSelectedUser,
    unseenMessages = {},
    users = [],
    messages = [],
  } = useContext(ChatContext) || {};
  const { isOnline = true, isSocketConnected = true, authUser } = useAuth() || {};
  const navigate = useNavigate();

  const isMobile = useMediaQuery('(max-width: 767px)');
  const isLg = useMediaQuery('(min-width: 1024px)');
  const isMac = useMemo(
    () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform),
    []
  );

  /* ---------- State ---------- */
  const [showPalette, setShowPalette] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);

  const [zoom, setZoom] = useState(() => {
    try {
      const saved = parseFloat(localStorage.getItem(ZOOM_KEY) || '1');
      return isNaN(saved) ? 1 : Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, saved));
    } catch { return 1; }
  });

  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) || 'dark'; } catch { return 'dark'; }
  });

  const [soundEnabled, setSoundEnabled] = useState(() => {
    try { return JSON.parse(localStorage.getItem(SOUND_KEY) ?? 'true'); } catch { return true; }
  });

  const [recentChats, setRecentChats] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_CHATS_KEY) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });

  const [sessionDuration, setSessionDuration] = useState(0);
  const [isAway, setIsAway] = useState(false);

  const prevUnseenRef = useRef(0);
  const touchStartRef = useRef(null);
  const sessionStartRef = useRef(Date.now());
  const lastActivityRef = useRef(Date.now());

  const hasChat = Boolean(selectedUser);

  /* ---------- Unread count ---------- */
  const totalUnseen = useMemo(
    () =>
      Object.values(unseenMessages || {}).reduce(
        (sum, n) => sum + (Number(n) || 0),
        0
      ),
    [unseenMessages]
  );

  /* ---------- Online count ---------- */
  const onlineCount = useMemo(
    () => (users || []).filter((u) => u._id).length,
    [users]
  );

  /* ═══════════════════════════════════════════════════════════════
     PERSISTENCE EFFECTS
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    try { localStorage.setItem(ZOOM_KEY, String(zoom)); } catch {}
    // Apply zoom globally
    document.documentElement.style.zoom = String(zoom);
    return () => { document.documentElement.style.zoom = '1'; };
  }, [zoom]);

  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
  }, [theme]);

  useEffect(() => {
    try { localStorage.setItem(SOUND_KEY, JSON.stringify(soundEnabled)); } catch {}
  }, [soundEnabled]);

  /* ---------- Track recent chats ---------- */
  useEffect(() => {
    if (!selectedUser?._id) return;
    setRecentChats((prev) => {
      const filtered = (prev || []).filter((id) => id !== selectedUser._id);
      const next = [selectedUser._id, ...filtered].slice(0, MAX_RECENT);
      try { localStorage.setItem(RECENT_CHATS_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }, [selectedUser?._id]);

  /* ---------- Session timer ---------- */
  useEffect(() => {
    const timer = setInterval(() => {
      setSessionDuration(Math.floor((Date.now() - sessionStartRef.current) / 1000));
    }, 60000);
    setSessionDuration(Math.floor((Date.now() - sessionStartRef.current) / 1000));
    return () => clearInterval(timer);
  }, []);

  /* ---------- Auto-away detection ---------- */
  useEffect(() => {
    const handler = () => {
      lastActivityRef.current = Date.now();
      if (isAway) setIsAway(false);
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll', 'mousemove'];
    events.forEach((ev) => window.addEventListener(ev, handler, { passive: true }));

    const check = setInterval(() => {
      if (Date.now() - lastActivityRef.current > IDLE_AWAY_MS) {
        setIsAway(true);
      }
    }, 30000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handler));
      clearInterval(check);
    };
  }, [isAway]);

  /* ---------- Document title ---------- */
  useEffect(() => {
    const name = displayName(selectedUser);
    const base = selectedUser ? `Chat with ${name}` : 'Messages';
    document.title = totalUnseen > 0 ? `(${totalUnseen}) ${base}` : base;
    return () => { document.title = 'Messages'; };
  }, [selectedUser, totalUnseen]);

  /* ---------- Browser notifications ---------- */
  useEffect(() => {
    if (totalUnseen > prevUnseenRef.current && document.hidden && soundEnabled) {
      const diff = totalUnseen - prevUnseenRef.current;
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(`${diff} new message${diff > 1 ? 's' : ''}`, {
            body: 'Click to view',
            tag: 'chat-new-message',
          });
        }
      } catch {}
    }
    prevUnseenRef.current = totalUnseen;
  }, [totalUnseen, soundEnabled]);

  useEffect(() => {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  /* ---------- Fullscreen ---------- */
  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const toggleFullscreen = useCallback(() => {
    try {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.();
    } catch (err) {
      console.warn('[fullscreen] error:', err);
    }
  }, []);

  /* ---------- Lock body scroll ---------- */
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     HANDLERS
     ═══════════════════════════════════════════════════════════════ */
  const handleZoomIn = useCallback(() => {
    setZoom((z) => {
      const next = Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2));
      toast(`Zoom: ${Math.round(next * 100)}%`, { icon: '🔍', duration: 1200 });
      return next;
    });
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => {
      const next = Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2));
      toast(`Zoom: ${Math.round(next * 100)}%`, { icon: '🔍', duration: 1200 });
      return next;
    });
  }, []);

  const handleZoomReset = useCallback(() => {
    setZoom(1);
    toast('Zoom reset to 100%', { icon: '🔍', duration: 1200 });
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((v) => {
      toast(v ? '🔇 Notifications muted' : '🔔 Notifications unmuted', { duration: 1500 });
      return !v;
    });
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleToggleFocusMode = useCallback(() => {
    setFocusMode((v) => {
      const next = !v;
      if (next) {
        // Enter focus: hide both sidebars
        setLeftSidebarOpen(false);
        setRightSidebarOpen(false);
        toast('Focus mode ON', { icon: '🎯', duration: 1500 });
      } else {
        // Exit focus: restore both
        setLeftSidebarOpen(true);
        setRightSidebarOpen(true);
        toast('Focus mode OFF', { icon: '🎯', duration: 1500 });
      }
      return next;
    });
  }, []);

  const handleExportChat = useCallback(() => {
    if (!selectedUser) {
      toast.error('No chat selected');
      return;
    }
    const msgs = Array.isArray(messages) ? messages : [];
    if (msgs.length === 0) {
      toast.error('No messages to export');
      return;
    }

    const myId = authUser?._id;
    const lines = msgs.map((m) => {
      const time = new Date(m.createdAt).toLocaleString();
      const sender = m.senderId === myId ? 'You' : displayName(selectedUser);
      const content = m.text || (m.image ? '[Image]' : '[Attachment]');
      return `[${time}] ${sender}: ${content}`;
    });

    const content = [
      `Chat with ${displayName(selectedUser)}`,
      `Exported: ${new Date().toLocaleString()}`,
      `Messages: ${msgs.length}`,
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
    toast.success(`Exported ${msgs.length} messages`);
  }, [selectedUser, messages, authUser]);

  const handleSwitchToRecent = useCallback((idx) => {
    const userId = recentChats[idx];
    if (!userId) return;
    const user = (users || []).find((u) => u._id === userId);
    if (user) {
      setSelectedUser?.(user);
      toast(`Switched to ${displayName(user)}`, { icon: '⚡', duration: 1200 });
    }
  }, [recentChats, users, setSelectedUser]);

  /* ═══════════════════════════════════════════════════════════════
     KEYBOARD SHORTCUTS
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const onKeyDown = (e) => {
      const target = e.target;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      // Cmd/Ctrl + K → command palette
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowPalette((v) => !v);
        return;
      }

      // Escape
      if (e.key === 'Escape') {
        if (showPalette) { e.preventDefault(); setShowPalette(false); return; }
        if (showShortcuts) { e.preventDefault(); setShowShortcuts(false); return; }
        if (typing) { target.blur(); return; }
        if (selectedUser) setSelectedUser?.(null);
        return;
      }

      if (typing) return;

      // Alt + 1-9 → recent chats
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        handleSwitchToRecent(parseInt(e.key) - 1);
        return;
      }

      // Cmd/Ctrl + Shift + B → right sidebar
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setRightSidebarOpen((v) => !v);
        return;
      }

      // Cmd/Ctrl + B → left sidebar
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setLeftSidebarOpen((v) => !v);
        return;
      }

      // Cmd/Ctrl + =/+ → zoom in
      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        handleZoomIn();
        return;
      }

      // Cmd/Ctrl + - → zoom out
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        handleZoomOut();
        return;
      }

      // Cmd/Ctrl + 0 → reset zoom
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        handleZoomReset();
        return;
      }

      // Cmd/Ctrl + E → export chat
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        handleExportChat();
        return;
      }

      // Cmd/Ctrl + M → mute toggle
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleToggleSound();
        return;
      }

      // Shift + ? → shortcuts
      if (e.shiftKey && e.key === '?') {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      // Shift + F → focus mode
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleToggleFocusMode();
        return;
      }

      // F → fullscreen
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showPalette, showShortcuts, selectedUser, setSelectedUser,
    toggleFullscreen, handleSwitchToRecent, handleZoomIn, handleZoomOut,
    handleZoomReset, handleExportChat, handleToggleSound, handleToggleFocusMode,
  ]);

  /* ---------- Swipe back ---------- */
  const handleTouchStart = useCallback((e) => {
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
    };
  }, []);

  const handleTouchEnd = useCallback((e) => {
    if (!touchStartRef.current || !hasChat) return;
    const { x: startX, y: startY, time } = touchStartRef.current;
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const dx = endX - startX;
    const dy = Math.abs(endY - startY);
    const dt = Date.now() - time;
    if (dx > 80 && startX < 60 && dy < 60 && dt < 400) {
      setSelectedUser?.(null);
    }
    touchStartRef.current = null;
  }, [hasChat, setSelectedUser]);

  /* ---------- Command palette actions ---------- */
  const paletteActions = useMemo(() => {
    const actions = [
      {
        id: 'profile',
        label: 'Go to Profile',
        icon: '👤',
        keywords: 'profile settings account',
        action: () => navigate('/profile'),
      },
      {
        id: 'theme',
        label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`,
        icon: theme === 'dark' ? '☀️' : '🌙',
        keywords: 'theme dark light appearance',
        action: handleToggleTheme,
      },
      {
        id: 'sound',
        label: `${soundEnabled ? 'Mute' : 'Unmute'} notifications`,
        icon: soundEnabled ? '🔇' : '🔔',
        keywords: 'sound mute notifications',
        action: handleToggleSound,
      },
      {
        id: 'focus',
        label: focusMode ? 'Exit focus mode' : 'Enter focus mode',
        icon: '🎯',
        keywords: 'focus minimal hide sidebars',
        action: handleToggleFocusMode,
      },
      {
        id: 'leftsidebar',
        label: `${leftSidebarOpen ? 'Hide' : 'Show'} sidebar`,
        icon: '◧',
        keywords: 'sidebar left hide',
        action: () => setLeftSidebarOpen((v) => !v),
      },
      {
        id: 'rightsidebar',
        label: `${rightSidebarOpen ? 'Hide' : 'Show'} contact details`,
        icon: '◨',
        keywords: 'sidebar profile info right',
        action: () => setRightSidebarOpen((v) => !v),
      },
      {
        id: 'fullscreen',
        label: `${isFullscreen ? 'Exit' : 'Enter'} fullscreen`,
        icon: '⛶',
        keywords: 'fullscreen screen maximize',
        action: toggleFullscreen,
      },
      {
        id: 'zoomIn',
        label: 'Zoom in',
        icon: '🔍',
        keywords: 'zoom in bigger',
        action: handleZoomIn,
      },
      {
        id: 'zoomOut',
        label: 'Zoom out',
        icon: '🔍',
        keywords: 'zoom out smaller',
        action: handleZoomOut,
      },
      {
        id: 'zoomReset',
        label: 'Reset zoom to 100%',
        icon: '🔍',
        keywords: 'zoom reset normal',
        action: handleZoomReset,
      },
      {
        id: 'shortcuts',
        label: 'Show keyboard shortcuts',
        icon: '⌨️',
        keywords: 'keyboard help',
        action: () => setShowShortcuts(true),
      },
      {
        id: 'stats',
        label: `Stats: ${onlineCount} users, ${totalUnseen} unread`,
        icon: '📊',
        keywords: 'stats info count',
        action: () => toast(
          `${onlineCount} users · ${totalUnseen} unread · session ${formatDuration(sessionDuration)}`,
          { icon: '📊', duration: 3000 }
        ),
      },
    ];

    if (selectedUser) {
      actions.unshift(
        {
          id: 'closeChat',
          label: `Close chat with ${displayName(selectedUser)}`,
          icon: '✕',
          keywords: 'close back',
          action: () => setSelectedUser?.(null),
        },
        {
          id: 'exportChat',
          label: `Export chat with ${displayName(selectedUser)}`,
          icon: '💾',
          keywords: 'export download save',
          action: handleExportChat,
        }
      );
    }

    return actions;
  }, [
    rightSidebarOpen, leftSidebarOpen, isFullscreen, focusMode,
    selectedUser, navigate, toggleFullscreen, setSelectedUser,
    handleToggleTheme, handleToggleSound, handleToggleFocusMode,
    handleZoomIn, handleZoomOut, handleZoomReset, handleExportChat,
    theme, soundEnabled, onlineCount, totalUnseen, sessionDuration,
  ]);

  /* ---------- Connection state ---------- */
  const connectionState = !isOnline ? 'offline' : !isSocketConnected ? 'reconnecting' : 'connected';

  /* ---------- Grid columns ---------- */
  const columns = useMemo(() => {
    if (isMobile) return 'minmax(0, 1fr)';
    const cols = [];
    if (leftSidebarOpen) cols.push('minmax(0, 1fr)');
    cols.push(hasChat ? 'minmax(0, 2fr)' : 'minmax(0, 1fr)');
    if (hasChat && rightSidebarOpen && isLg) cols.push('minmax(0, 1fr)');
    return cols.join(' ');
  }, [isMobile, isLg, hasChat, rightSidebarOpen, leftSidebarOpen]);

  /* ═══════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════ */
  return (
    <div
      className={[
        'relative w-full h-screen transition-colors duration-300',
        theme === 'dark'
          ? 'bg-gradient-to-br from-gray-950 via-emerald-950/60 to-black'
          : 'bg-gradient-to-br from-gray-50 via-emerald-50 to-white',
        'sm:px-[6%] sm:py-[4%] lg:px-[12%] lg:py-[5%]',
      ].join(' ')}
    >

      {/* ═════════════ STATUS BANNER ═════════════ */}
      {connectionState !== 'connected' && (
        <div
          role="status"
          aria-live="polite"
          className={[
            'fixed top-0 inset-x-0 z-50 text-white text-xs sm:text-sm text-center py-1.5 font-medium backdrop-blur-sm',
            connectionState === 'offline' ? 'bg-red-600/90' : 'bg-amber-600/90',
          ].join(' ')}
        >
          {connectionState === 'offline'
            ? "You're offline — messages won't send until you reconnect."
            : 'Reconnecting to chat server…'}
        </div>
      )}

      {/* ═════════════ AWAY INDICATOR ═════════════ */}
      {isAway && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 rounded-full bg-amber-500/90 text-white text-xs font-medium backdrop-blur-md shadow-lg">
          💤 You're away
        </div>
      )}

      {/* ═════════════ MAIN GRID ═════════════ */}
      <div
        className={[
          'h-full w-full rounded-2xl overflow-hidden border-2 backdrop-blur-2xl shadow-2xl grid relative transition-[grid-template-columns,background-color,border-color] duration-300 ease-out',
          theme === 'dark'
            ? 'border-gray-700/70 bg-white/[0.03] shadow-black/50'
            : 'border-gray-300/70 bg-white/60 shadow-black/10',
        ].join(' ')}
        style={{ gridTemplateColumns: columns }}
      >
        {/* Sidebar */}
        <div
          className={[
            'h-full min-h-0 overflow-hidden',
            'md:border-r md:border-gray-700/50',
            isMobile
              ? (hasChat ? 'hidden' : 'block')
              : (leftSidebarOpen ? 'block' : 'hidden'),
          ].join(' ')}
        >
          <ColumnErrorBoundary name="Sidebar">
            <Sidebar />
          </ColumnErrorBoundary>
        </div>

        {/* Chat */}
        <div
          className={[
            'h-full min-h-0 overflow-hidden',
            hasChat && rightSidebarOpen && isLg ? 'md:border-r md:border-gray-700/50' : '',
            isMobile ? (hasChat ? 'block' : 'hidden') : 'block',
          ].join(' ')}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <ColumnErrorBoundary name="Chat">
            <ChatContainer />
          </ColumnErrorBoundary>
        </div>

        {/* Right sidebar */}
        <div
          className={[
            'h-full min-h-0 overflow-hidden',
            isMobile
              ? 'hidden'
              : (hasChat && rightSidebarOpen && isLg ? 'block' : 'hidden'),
          ].join(' ')}
        >
          <ColumnErrorBoundary name="RightSidebar">
            <RightSidebar />
          </ColumnErrorBoundary>
        </div>
      </div>

      {/* ═════════════ QUICK CONTROLS ═════════════ */}
      <QuickControls
        zoom={zoom}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onZoomReset={handleZoomReset}
        sessionDuration={sessionDuration}
        isAway={isAway}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        isMobile={isMobile}
      />

      {/* ═════════════ MODALS ═════════════ */}
      <CommandPalette
        open={showPalette}
        onClose={() => setShowPalette(false)}
        actions={paletteActions}
        users={users}
        onSelectUser={(user) => setSelectedUser?.(user)}
      />

      <ShortcutsModal
        open={showShortcuts}
        onClose={() => setShowShortcuts(false)}
        isMac={isMac}
      />
    </div>
  );
};

export default HomePage;