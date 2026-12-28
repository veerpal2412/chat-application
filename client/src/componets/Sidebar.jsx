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
import { ChatContext } from '../../context/ChatContext';
import { toast } from 'react-hot-toast';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const PINNED_KEY = 'pinnedUsers';
const MUTED_KEY = 'mutedUsers';
const ARCHIVED_KEY = 'archivedUsers';
const STATUS_KEY = 'userStatus';
const RECENT_KEY = 'recentChats';

const STATUS_OPTIONS = [
  { id: 'available', label: 'Available', dot: 'bg-emerald-500', text: 'text-emerald-400' },
  { id: 'busy', label: 'Busy', dot: 'bg-red-500', text: 'text-red-400' },
  { id: 'away', label: 'Away', dot: 'bg-amber-500', text: 'text-amber-400' },
  { id: 'invisible', label: 'Invisible', dot: 'bg-gray-500', text: 'text-gray-400' },
];

const SORT_OPTIONS = [
  { id: 'recent', label: 'Recent' },
  { id: 'name', label: 'Name A–Z' },
  { id: 'online', label: 'Online first' },
];

const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'online', label: 'Online' },
  { id: 'unread', label: 'Unread' },
];

/* ═══════════════════════════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════════════════════════ */
const displayName = (user) => user?.fullname || user?.fullName || 'User';

const readLS = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeLS = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

const useDebouncedValue = (value, delay = 150) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
};

/* ═══════════════════════════════════════════════════════════════════
   LOGOUT MODAL
   ═══════════════════════════════════════════════════════════════════ */
const LogoutModal = ({ open, onClose, onConfirm, isLoading }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape' && !isLoading) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isLoading, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog" aria-modal="true"
      onClick={() => !isLoading && onClose()}
    >
      <div
        className="w-full max-w-sm rounded-2xl border-2 border-gray-700 bg-gray-900/95 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-emerald-300">Log out?</h2>
        <p className="mt-2 text-sm text-gray-300">
          You'll need to sign in again to access your chats.
        </p>
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} disabled={isLoading}
            className="flex-1 py-2.5 rounded-md border border-gray-600 text-gray-300 text-sm hover:border-gray-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} disabled={isLoading}
            className="flex-1 py-2.5 rounded-md bg-gradient-to-r from-emerald-400 to-teal-500 text-white text-sm font-medium disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-emerald-300">
            {isLoading ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   CONTEXT MENU
   ═══════════════════════════════════════════════════════════════════ */
const ContextMenu = ({ menu, onClose, onAction }) => {
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menu) return;
    const onClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) onClose();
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

  /* Adjust position to stay in viewport */
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const menuWidth = 180;
  const menuHeight = 200;
  const left = Math.min(menu.x, vw - menuWidth - 8);
  const top = Math.min(menu.y, vh - menuHeight - 8);

  const items = [
    { id: 'pin', label: menu.isPinned ? 'Unpin' : 'Pin to top', icon: '📌' },
    { id: 'mute', label: menu.isMuted ? 'Unmute' : 'Mute', icon: menu.isMuted ? '🔔' : '🔇' },
    { id: 'archive', label: menu.isArchived ? 'Unarchive' : 'Archive', icon: '📦' },
  ];

  return (
    <div
      ref={menuRef}
      className="fixed z-50 w-[180px] rounded-lg bg-gray-900 border border-gray-700 shadow-2xl py-1 overflow-hidden"
      style={{ left, top }}
      role="menu"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          onClick={() => { onAction(item.id, menu.user); onClose(); }}
          className="w-full text-left px-3 py-2 text-sm text-gray-200 hover:bg-white/10 focus:outline-none focus:bg-white/10 flex items-center gap-2"
        >
          <span>{item.icon}</span>
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   PROFILE CARD
   ═══════════════════════════════════════════════════════════════════ */
const ProfileCard = ({ authUser, status, onStatusChange, onClick }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const current = STATUS_OPTIONS.find((s) => s.id === status) || STATUS_OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  const name = authUser?.fullname || authUser?.fullName || 'You';
  const pic = authUser?.profilePic || assets.avatar_icon;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-3 p-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
      >
        <div className="relative shrink-0">
          <img src={pic} alt="" className="w-9 h-9 rounded-full object-cover ring-2 ring-emerald-500/30" />
          <span className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ${current.dot} ring-2 ring-gray-900`} />
        </div>
        <div className="flex-1 min-w-0 text-left">
          <p className="text-sm font-medium text-white truncate">{name}</p>
          <p className={`text-[11px] ${current.text}`}>{current.label}</p>
        </div>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
          className="text-gray-400 hover:text-white text-xs p-1 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400"
          aria-label="Change status"
        >
          ▾
        </button>
      </button>

      {open && (
        <div className="absolute top-full left-0 right-0 mt-1 z-30 rounded-lg bg-gray-900 border border-gray-700 shadow-2xl overflow-hidden">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                onStatusChange(opt.id);
                setOpen(false);
              }}
              className={[
                'w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition focus:outline-none focus:bg-white/10',
                status === opt.id ? 'bg-emerald-500/10 text-emerald-300' : 'text-gray-200 hover:bg-white/5',
              ].join(' ')}
            >
              <span className={`w-2 h-2 rounded-full ${opt.dot}`} />
              <span>{opt.label}</span>
              {status === opt.id && <span className="ml-auto text-emerald-400">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════ */
const Sidebar = () => {
  const {
    getUsers,
    users,
    selectedUser,
    setSelectedUser,
    unseenMessages = {},
    setUnseenMessages,
  } = useContext(ChatContext) || {};

  const { logout, onlineUsers = [], authUser } = useContext(AuthContext) || {};
  const navigate = useNavigate();

  /* ---------- Local state ---------- */
  const [searchInput, setSearchInput] = useState('');
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);
  const [showArchived, setShowArchived] = useState(false);

  /* ---------- Persisted state ---------- */
  const [pinnedUsers, setPinnedUsers] = useState(() => readLS(PINNED_KEY, []));
  const [mutedUsers, setMutedUsers] = useState(() => readLS(MUTED_KEY, []));
  const [archivedUsers, setArchivedUsers] = useState(() => readLS(ARCHIVED_KEY, []));
  const [status, setStatus] = useState(() => readLS(STATUS_KEY, 'available'));
  const [recentChats] = useState(() => readLS(RECENT_KEY, []));

  const menuRef = useRef(null);
  const sortMenuRef = useRef(null);

  const debouncedSearch = useDebouncedValue(searchInput, 150);
  const safeUsers = Array.isArray(users) ? users : [];

  /* ---------- Persistence ---------- */
  useEffect(() => { writeLS(PINNED_KEY, pinnedUsers); }, [pinnedUsers]);
  useEffect(() => { writeLS(MUTED_KEY, mutedUsers); }, [mutedUsers]);
  useEffect(() => { writeLS(ARCHIVED_KEY, archivedUsers); }, [archivedUsers]);
  useEffect(() => { writeLS(STATUS_KEY, status); }, [status]);

  /* ---------- Fetch users on mount ---------- */
  useEffect(() => {
    if (typeof getUsers !== 'function') { setIsLoadingUsers(false); return; }
    let cancelled = false;
    setIsLoadingUsers(true);
    Promise.resolve(getUsers()).catch(() => {}).finally(() => {
      if (!cancelled) setIsLoadingUsers(false);
    });
    return () => { cancelled = true; };
  }, [getUsers]);

  /* ---------- Click outside for menu + sort menu ---------- */
  useEffect(() => {
    if (!isMenuOpen && !showSortMenu) return;

    const onMouseDown = (e) => {
      if (isMenuOpen && menuRef.current && !menuRef.current.contains(e.target)) setIsMenuOpen(false);
      if (showSortMenu && sortMenuRef.current && !sortMenuRef.current.contains(e.target)) setShowSortMenu(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { setIsMenuOpen(false); setShowSortMenu(false); }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isMenuOpen, showSortMenu]);

  /* ---------- Derived list ---------- */
  const visibleUsers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    let list = [...safeUsers];

    // Archive filter
    if (showArchived) {
      list = list.filter((u) => archivedUsers.includes(u._id));
    } else {
      list = list.filter((u) => !archivedUsers.includes(u._id));
    }

    // Search filter
    if (q) {
      list = list.filter((u) => {
        const name = displayName(u).toLowerCase();
        const username = (u.username || '').toLowerCase();
        const bio = (u.bio || '').toLowerCase();
        return name.includes(q) || username.includes(q) || bio.includes(q);
      });
    }

    // Tab filter
    if (filter === 'online') {
      list = list.filter((u) => onlineUsers.includes(u._id));
    } else if (filter === 'unread') {
      list = list.filter((u) => Number(unseenMessages?.[u._id]) > 0);
    }

    // Sort
    const recentIndex = (id) => {
      const idx = recentChats.indexOf(id);
      return idx === -1 ? 999 : idx;
    };

    list.sort((a, b) => {
      // Pinned always first
      const aPin = pinnedUsers.includes(a._id) ? 0 : 1;
      const bPin = pinnedUsers.includes(b._id) ? 0 : 1;
      if (aPin !== bPin) return aPin - bPin;

      if (sortBy === 'name') {
        return displayName(a).localeCompare(displayName(b));
      }
      if (sortBy === 'online') {
        const aOn = onlineUsers.includes(a._id) ? 0 : 1;
        const bOn = onlineUsers.includes(b._id) ? 0 : 1;
        if (aOn !== bOn) return aOn - bOn;
        return displayName(a).localeCompare(displayName(b));
      }
      // recent (default)
      const aR = recentIndex(a._id);
      const bR = recentIndex(b._id);
      if (aR !== bR) return aR - bR;
      return displayName(a).localeCompare(displayName(b));
    });

    return list;
  }, [safeUsers, debouncedSearch, filter, sortBy, onlineUsers, unseenMessages, pinnedUsers, archivedUsers, recentChats, showArchived]);

  const pinnedList = useMemo(
    () => visibleUsers.filter((u) => pinnedUsers.includes(u._id)),
    [visibleUsers, pinnedUsers]
  );
  const unpinnedList = useMemo(
    () => visibleUsers.filter((u) => !pinnedUsers.includes(u._id)),
    [visibleUsers, pinnedUsers]
  );

  const onlineCount = useMemo(
    () => visibleUsers.filter((u) => onlineUsers.includes(u._id)).length,
    [visibleUsers, onlineUsers]
  );

  const totalUnseen = useMemo(
    () =>
      Object.entries(unseenMessages || {}).reduce((sum, [id, n]) => {
        if (mutedUsers.includes(id)) return sum;
        return sum + (Number(n) || 0);
      }, 0),
    [unseenMessages, mutedUsers]
  );

  const archivedCount = archivedUsers.length;

  /* ---------- Handlers ---------- */
  const handleSelectUser = useCallback((user) => {
    setSelectedUser?.(user);
    setUnseenMessages?.((prev) => ({ ...(prev || {}), [user._id]: 0 }));
  }, [setSelectedUser, setUnseenMessages]);

  const handleRefresh = useCallback(async () => {
    if (typeof getUsers !== 'function' || isRefreshing) return;
    try {
      setIsRefreshing(true);
      await getUsers();
    } catch {
      toast.error('Could not refresh users');
    } finally {
      setIsRefreshing(false);
    }
  }, [getUsers, isRefreshing]);

  const handleLogoutConfirm = useCallback(async () => {
    try {
      setIsLoggingOut(true);
      await logout?.();
      setIsLogoutModalOpen(false);
    } catch (err) {
      toast.error(err?.message || 'Logout failed');
    } finally {
      setIsLoggingOut(false);
    }
  }, [logout]);

  const handleContextMenu = useCallback((e, user) => {
    e.preventDefault();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      user,
      isPinned: pinnedUsers.includes(user._id),
      isMuted: mutedUsers.includes(user._id),
      isArchived: archivedUsers.includes(user._id),
    });
  }, [pinnedUsers, mutedUsers, archivedUsers]);

  const handleContextAction = useCallback((action, user) => {
    const id = user._id;
    if (action === 'pin') {
      setPinnedUsers((prev) => {
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
        toast.success(prev.includes(id) ? 'Unpinned' : 'Pinned');
        return next;
      });
    } else if (action === 'mute') {
      setMutedUsers((prev) => {
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
        toast.success(prev.includes(id) ? 'Unmuted' : 'Muted');
        return next;
      });
    } else if (action === 'archive') {
      setArchivedUsers((prev) => {
        const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
        toast.success(prev.includes(id) ? 'Unarchived' : 'Archived');
        return next;
      });
    }
  }, []);

  const handleMarkAllRead = useCallback(() => {
    if (!setUnseenMessages) return;
    setUnseenMessages((prev) => {
      const next = { ...(prev || {}) };
      Object.keys(next).forEach((k) => { next[k] = 0; });
      return next;
    });
    toast.success('All marked as read');
  }, [setUnseenMessages]);

  /* ═══════════════════════════════════════════════════════════════
     RENDER USER ITEM
     ═══════════════════════════════════════════════════════════════ */
  const renderUserItem = (user) => {
    const isSelected = selectedUser?._id === user._id;
    const isOnline = onlineUsers.includes(user._id);
    const unseen = Number(unseenMessages?.[user._id]) || 0;
    const isPinned = pinnedUsers.includes(user._id);
    const isMuted = mutedUsers.includes(user._id);

    return (
      <button
        key={user._id}
        type="button"
        onClick={() => handleSelectUser(user)}
        onContextMenu={(e) => handleContextMenu(e, user)}
        className={[
          'w-full text-left relative flex items-center gap-3 p-2 pl-4 rounded transition',
          'focus:outline-none focus:ring-2 focus:ring-emerald-400',
          isSelected ? 'bg-[#282142]/70' : 'hover:bg-white/5',
        ].join(' ')}
        aria-current={isSelected ? 'true' : undefined}
      >
        <div className="relative shrink-0">
          <img
            src={user?.profilePic || assets.avatar_icon}
            alt=""
            className="w-10 h-10 aspect-square rounded-full object-cover"
          />
          {isOnline && (
            <span
              className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[#1a1a2e]"
              aria-label="Online"
            />
          )}
        </div>

        <div className="flex flex-col leading-5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium truncate">{displayName(user)}</p>
            {isPinned && <span className="text-[10px]" title="Pinned">📌</span>}
            {isMuted && <span className="text-[10px]" title="Muted">🔇</span>}
          </div>
          <p className={`text-xs truncate ${isOnline ? 'text-emerald-400' : 'text-neutral-400'}`}>
            {isOnline ? 'Online' : 'Offline'}
          </p>
        </div>

        {unseen > 0 && !isMuted && (
          <span
            className="shrink-0 min-w-[20px] h-5 px-1.5 flex justify-center items-center rounded-full bg-violet-500 text-white text-[11px] font-medium"
            aria-label={`${unseen} unread messages`}
          >
            {unseen > 99 ? '99+' : unseen}
          </span>
        )}
        {unseen > 0 && isMuted && (
          <span
            className="shrink-0 w-2 h-2 rounded-full bg-violet-500/60"
            aria-label="Unread (muted)"
          />
        )}
      </button>
    );
  };

  /* ═══════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════ */
  return (
    <>
      <div className="bg-[#8185b2]/10 h-full p-5 rounded-r-xl text-white flex flex-col">

        {/* ═════════════ HEADER ═════════════ */}
        <div className="pb-4 shrink-0 space-y-3">

          {/* Top row: logo + menu */}
          <div className="flex justify-between items-center">
            <img src={assets.logo} alt="logo" className="max-w-32" />

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setIsMenuOpen((v) => !v)}
                className="rounded-md p-1 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                aria-label="Open menu"
                aria-expanded={isMenuOpen}
                aria-haspopup="menu"
              >
                <img src={assets.menu_icon} alt="" className="max-h-5" />
              </button>

              {isMenuOpen && (
                <div
                  role="menu"
                  className="absolute top-10 right-0 z-30 w-44 p-2 rounded-md bg-[#282142] border border-gray-600 text-gray-100 shadow-2xl"
                >
                  <button
                    type="button" role="menuitem"
                    onClick={() => { setIsMenuOpen(false); navigate('/profile'); }}
                    className="w-full text-left px-3 py-2 rounded text-sm hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400 flex items-center gap-2"
                  >
                    <span>👤</span> Edit Profile
                  </button>
                  <button
                    type="button" role="menuitem"
                    onClick={() => { setIsMenuOpen(false); handleMarkAllRead(); }}
                    className="w-full text-left px-3 py-2 rounded text-sm hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400 flex items-center gap-2"
                  >
                    <span>✓</span> Mark all read
                  </button>
                  <button
                    type="button" role="menuitem"
                    onClick={() => { setIsMenuOpen(false); handleRefresh(); }}
                    className="w-full text-left px-3 py-2 rounded text-sm hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400 flex items-center gap-2"
                  >
                    <span>↻</span> Refresh
                  </button>
                  <hr className="my-1 border-t border-gray-600" />
                  <button
                    type="button" role="menuitem"
                    onClick={() => { setIsMenuOpen(false); setIsLogoutModalOpen(true); }}
                    className="w-full text-left px-3 py-2 rounded text-sm text-red-400 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-red-400 flex items-center gap-2"
                  >
                    <span>🚪</span> Logout
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Profile card */}
          <ProfileCard
            authUser={authUser}
            status={status}
            onStatusChange={setStatus}
            onClick={() => navigate('/profile')}
          />

          {/* Search */}
          <div className="bg-[#282142] rounded-full flex items-center gap-2 py-2 px-4">
            <img src={assets.search_icon} alt="" className="w-3 opacity-70" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              type="text"
              className="bg-transparent border-none outline-none text-white text-xs placeholder-[#c8c8c8] flex-1"
              placeholder="Search name, username, bio..."
              aria-label="Search users"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="text-[#c8c8c8] hover:text-white text-sm leading-none focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded"
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          {/* Filter tabs */}
          <div className="flex gap-1 bg-black/20 rounded-lg p-1">
            {FILTER_OPTIONS.map((f) => {
              const active = filter === f.id;
              const unreadCount = f.id === 'unread' ? Object.values(unseenMessages || {}).filter((n) => Number(n) > 0).length : 0;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={[
                    'flex-1 py-1.5 text-xs rounded-md transition focus:outline-none focus:ring-2 focus:ring-emerald-400',
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 font-medium'
                      : 'text-gray-400 hover:text-gray-200 hover:bg-white/5',
                  ].join(' ')}
                >
                  {f.label}
                  {unreadCount > 0 && f.id === 'unread' && (
                    <span className="ml-1 text-[10px] bg-violet-500 text-white rounded-full px-1.5">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Stats + sort + archive */}
          <div className="flex items-center justify-between text-[11px] text-gray-400">
            <span>
              {visibleUsers.length} {visibleUsers.length === 1 ? 'chat' : 'chats'} ·{' '}
              <span className="text-emerald-400">{onlineCount} online</span>
            </span>

            <div className="flex items-center gap-1">
              {archivedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchived((v) => !v)}
                  className={[
                    'px-1.5 py-0.5 rounded text-[10px] focus:outline-none focus:ring-2 focus:ring-emerald-400',
                    showArchived
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'text-gray-400 hover:text-amber-300',
                  ].join(' ')}
                  title={showArchived ? 'Back to chats' : `View archived (${archivedCount})`}
                >
                  {showArchived ? '← Back' : `📦 ${archivedCount}`}
                </button>
              )}

              <div className="relative" ref={sortMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowSortMenu((v) => !v)}
                  className="text-gray-400 hover:text-emerald-300 px-1.5 py-0.5 rounded focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  title="Sort by"
                  aria-label="Sort users"
                >
                  ⇅ {SORT_OPTIONS.find((s) => s.id === sortBy)?.label || 'Sort'}
                </button>

                {showSortMenu && (
                  <div className="absolute top-6 right-0 z-30 w-36 rounded-lg bg-[#282142] border border-gray-600 shadow-2xl py-1">
                    {SORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => { setSortBy(opt.id); setShowSortMenu(false); }}
                        className={[
                          'w-full text-left px-3 py-1.5 text-xs transition focus:outline-none focus:bg-white/10',
                          sortBy === opt.id ? 'text-emerald-300 bg-emerald-500/10' : 'text-gray-200 hover:bg-white/5',
                        ].join(' ')}
                      >
                        {opt.label}
                        {sortBy === opt.id && <span className="ml-2 text-emerald-400">✓</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ═════════════ USER LIST ═════════════ */}
        <div className="flex-1 min-h-0 overflow-y-auto -mx-2">

          {/* Loading skeleton */}
          {isLoadingUsers && safeUsers.length === 0 && (
            <div className="space-y-2 px-2">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex items-center gap-3 p-2 pl-4 rounded animate-pulse">
                  <div className="w-10 h-10 rounded-full bg-white/10 shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-24 rounded bg-white/10" />
                    <div className="h-2 w-16 rounded bg-white/5" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty states */}
          {!isLoadingUsers && visibleUsers.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
              <img src={assets.avatar_icon} alt="" className="w-10 opacity-30 mb-2" />
              <p className="text-sm text-gray-400">
                {showArchived
                  ? 'No archived chats'
                  : debouncedSearch.trim()
                  ? 'No matching users'
                  : filter === 'online'
                  ? 'No one online right now'
                  : filter === 'unread'
                  ? 'All caught up!'
                  : 'No users yet'}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                {showArchived
                  ? 'Archive chats from right-click menu'
                  : debouncedSearch.trim()
                  ? 'Try a different search'
                  : filter === 'online'
                  ? 'Check back later'
                  : filter === 'unread'
                  ? 'No unread messages'
                  : 'Invite friends to start chatting'}
              </p>
            </div>
          )}

          {/* Pinned section */}
          {pinnedList.length > 0 && !showArchived && (
            <>
              <div className="px-2 pt-1 pb-1 flex items-center gap-2">
                <span className="text-[10px] uppercase tracking-wider text-gray-500 font-medium">
                  Pinned
                </span>
                <div className="flex-1 h-px bg-white/5" />
              </div>
              {pinnedList.map(renderUserItem)}
              {unpinnedList.length > 0 && (
                <div className="px-2 pt-3 pb-1 flex items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wider text-gray-500 font-medium">
                    All chats
                  </span>
                  <div className="flex-1 h-px bg-white/5" />
                </div>
              )}
            </>
          )}

          {/* Main list */}
          {(!pinnedList.length || showArchived) && unpinnedList.length > 0 && null}
          {(showArchived ? visibleUsers : unpinnedList).map(renderUserItem)}
        </div>

        {/* ═════════════ FOOTER ═════════════ */}
        {totalUnseen > 0 && (
          <div className="shrink-0 mt-3 pt-3 border-t border-white/10 text-[11px] text-gray-400 text-center flex items-center justify-center gap-3">
            <span>
              <span className="text-violet-400 font-medium">{totalUnseen}</span>{' '}
              unread
            </span>
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2 focus:outline-none focus:ring-2 focus:ring-emerald-400 rounded px-1"
            >
              Mark all read
            </button>
          </div>
        )}
      </div>

      {/* ═════════════ MODALS + CONTEXT MENU ═════════════ */}
      <LogoutModal
        open={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleLogoutConfirm}
        isLoading={isLoggingOut}
      />

      <ContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onAction={handleContextAction}
      />
    </>
  );
};

export default Sidebar;