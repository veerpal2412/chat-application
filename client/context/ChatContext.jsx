import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import toast from 'react-hot-toast';
import { AuthContext } from './AuthContext';

/* ═══════════════════════════════════════════════════════════════════
   CONFIG
   ═══════════════════════════════════════════════════════════════════ */
const TYPING_IDLE_MS = 1500;
const TYPING_TIMEOUT_MS = 3000;
const PAGE_SIZE = 50;
const DRAFT_KEY_PREFIX = 'chatDraft_';
const MAX_OFFLINE_QUEUE = 100;

/* ═══════════════════════════════════════════════════════════════════
   UTILS
   ═══════════════════════════════════════════════════════════════════ */
const getErrorMessage = (err, fallback = 'Something went wrong') =>
  err?.response?.data?.message || err?.message || fallback;

const sortByCreatedAt = (arr) =>
  [...arr].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

const mergeMessages = (a, b) => {
  const map = new Map();
  for (const m of a) if (m?._id) map.set(m._id, m);
  for (const m of b) if (m?._id) map.set(m._id, m);
  return sortByCreatedAt(Array.from(map.values()));
};

/* FIX #2: Only real network errors. Our thrown errors have isServerError = true */
const isNetworkError = (error) => {
  if (!error) return false;
  if (error.isServerError) return false;
  if (error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK') return true;
  // Axios error with no response but with config = network failure
  if (!error.response && error.config) return true;
  return false;
};

const isNotFound = (error) => error?.response?.status === 404;

const displayName = (user) => user?.fullname || user?.fullName || 'User';

/* FIX #3: Normalize populated senderId/receiverId/groupId to string IDs */
const toId = (v) => {
  if (!v) return v;
  if (typeof v === 'string') return v;
  if (typeof v === 'object') return v._id?.toString?.() || v.toString?.();
  return v;
};

const normalizeMessage = (msg) => {
  if (!msg || typeof msg !== 'object') return msg;

  const normalized = {
    ...msg,
    senderId: toId(msg.senderId),
    receiverId: toId(msg.receiverId),
    groupId: toId(msg.groupId),
  };

  if (msg.replyTo && typeof msg.replyTo === 'object') {
    normalized.replyTo = {
      ...msg.replyTo,
      senderId: toId(msg.replyTo.senderId),
    };
  }

  if (Array.isArray(msg.readBy)) {
    normalized.readBy = msg.readBy.map(toId);
  }
  if (Array.isArray(msg.deliveredTo)) {
    normalized.deliveredTo = msg.deliveredTo.map(toId);
  }
  if (Array.isArray(msg.reactions)) {
    normalized.reactions = msg.reactions.map((r) => ({
      ...r,
      userId: toId(r.userId),
    }));
  }

  return normalized;
};

const readDraft = (userId) => {
  if (!userId) return '';
  try {
    return localStorage.getItem(DRAFT_KEY_PREFIX + userId) || '';
  } catch {
    return '';
  }
};

const writeDraft = (userId, text) => {
  if (!userId) return;
  try {
    const key = DRAFT_KEY_PREFIX + userId;
    if (text?.trim()) localStorage.setItem(key, text);
    else localStorage.removeItem(key);
  } catch {}
};

/* ═══════════════════════════════════════════════════════════════════
   CONTEXT
   ═══════════════════════════════════════════════════════════════════ */
export const ChatContext = createContext(null);

export const ChatProvider = ({ children }) => {
  const { socket, axios, authUser, isOnline = true } = useContext(AuthContext) || {};

  /* ---------- State ---------- */
  const [messagesByUser, setMessagesByUser] = useState({});
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUserState] = useState(null);
  const [unseenMessages, setUnseenMessages] = useState({});
  const [typingUsers, setTypingUsers] = useState(() => new Set());
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [pagination, setPagination] = useState({});
  const [offlineQueue, setOfflineQueue] = useState([]);

  /* ---------- Refs ---------- */
  const selectedUserRef = useRef(null);
  const authUserIdRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const typingUsersTimeoutsRef = useRef(new Map());
  const messagesByUserRef = useRef({});
  const offlineQueueRef = useRef([]);

  useEffect(() => { selectedUserRef.current = selectedUser; }, [selectedUser]);
  useEffect(() => { authUserIdRef.current = authUser?._id || null; }, [authUser?._id]);
  useEffect(() => { messagesByUserRef.current = messagesByUser; }, [messagesByUser]);
  useEffect(() => { offlineQueueRef.current = offlineQueue; }, [offlineQueue]);

  /* ═══════════════════════════════════════════════════════════════
     BUCKET HELPERS
     ═══════════════════════════════════════════════════════════════ */
  const appendMessage = useCallback((otherUserId, message) => {
    if (!otherUserId || !message?._id) return;
    const normalized = normalizeMessage(message);
    setMessagesByUser((prev) => {
      const list = prev[otherUserId] || [];
      if (list.some((m) => m._id === normalized._id)) return prev;
      return {
        ...prev,
        [otherUserId]: sortByCreatedAt([...list, normalized]),
      };
    });
  }, []);

  const replaceMessage = useCallback((otherUserId, tempId, realMessage) => {
    if (!otherUserId || !realMessage?._id) return;
    const normalized = normalizeMessage(realMessage);
    setMessagesByUser((prev) => {
      const list = prev[otherUserId] || [];
      const hasReal = list.some((m) => m._id === normalized._id);
      let updated;
      if (hasReal) {
        updated = list.filter((m) => m._id !== tempId);
      } else {
        updated = list.map((m) => (m._id === tempId ? normalized : m));
      }
      return { ...prev, [otherUserId]: sortByCreatedAt(updated) };
    });
  }, []);

  const removeMessageFromBuckets = useCallback((messageId) => {
    if (!messageId) return;
    setMessagesByUser((prev) => {
      let changed = false;
      const next = {};
      for (const key in prev) {
        const filtered = prev[key].filter((m) => m._id !== messageId);
        if (filtered.length !== prev[key].length) changed = true;
        next[key] = filtered;
      }
      return changed ? next : prev;
    });
  }, []);

  const updateMessageInBuckets = useCallback((messageId, updater) => {
    if (!messageId) return;
    setMessagesByUser((prev) => {
      let changed = false;
      const next = {};
      for (const key in prev) {
        const list = prev[key];
        const mapped = list.map((m) => {
          if (m._id === messageId) {
            changed = true;
            if (typeof updater === 'function') {
              return normalizeMessage(updater(m));
            }
            return normalizeMessage({ ...m, ...updater });
          }
          return m;
        });
        next[key] = mapped;
      }
      return changed ? next : prev;
    });
  }, []);

  const findMessageById = useCallback((messageId) => {
    if (!messageId) return null;
    const buckets = messagesByUserRef.current;
    for (const list of Object.values(buckets)) {
      const found = list.find((m) => m._id === messageId);
      if (found) return found;
    }
    return null;
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     SELECTED MESSAGES
     ═══════════════════════════════════════════════════════════════ */
  const messages = useMemo(() => {
    if (!selectedUser?._id) return [];
    return messagesByUser[selectedUser._id] || [];
  }, [selectedUser?._id, messagesByUser]);

  /* ═══════════════════════════════════════════════════════════════
     SET SELECTED USER
     ═══════════════════════════════════════════════════════════════ */
  const setSelectedUser = useCallback((user) => {
    setSelectedUserState(user);
    if (user?._id) {
      setUnseenMessages((prev) => ({ ...(prev || {}), [user._id]: 0 }));
    }
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     GET USERS
     ═══════════════════════════════════════════════════════════════ */
  const getUsers = useCallback(async () => {
    if (!axios) return;
    try {
      setIsLoadingUsers(true);
      const { data } = await axios.get('/api/messages/users');
      if (data?.success !== false) {
        setUsers(Array.isArray(data?.users) ? data.users : []);
        if (data?.unseenMessages && typeof data.unseenMessages === 'object') {
          setUnseenMessages((prev) => ({ ...(prev || {}), ...data.unseenMessages }));
        }
      }
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to load users'));
    } finally {
      setIsLoadingUsers(false);
    }
  }, [axios]);

  /* ═══════════════════════════════════════════════════════════════
     GET MESSAGES
     ═══════════════════════════════════════════════════════════════ */
  const getMessages = useCallback(
    async (userId) => {
      if (!axios || !userId) return;
      try {
        setIsLoadingMessages(true);
        const { data } = await axios.get(`/api/messages/${userId}`);
        if (data?.success) {
          const incoming = (Array.isArray(data.messages) ? data.messages : [])
            .map(normalizeMessage);
          setMessagesByUser((prev) => ({
            ...prev,
            [userId]: mergeMessages(prev[userId] || [], incoming),
          }));
          setPagination((prev) => ({
            ...prev,
            [userId]: {
              hasMore: data.hasMore ?? incoming.length >= PAGE_SIZE,
              isLoading: false,
              cursor: incoming[0]?.createdAt || null,
            },
          }));
        }
      } catch (error) {
        toast.error(getErrorMessage(error, 'Failed to load messages'));
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [axios]
  );

  /* ═══════════════════════════════════════════════════════════════
     LOAD OLDER MESSAGES
     ═══════════════════════════════════════════════════════════════ */
  const loadOlderMessages = useCallback(
    async (userId) => {
      if (!axios || !userId) return;
      const state = pagination[userId] || { hasMore: true, isLoading: false, cursor: null };
      if (!state.hasMore || state.isLoading) return;

      const currentList = messagesByUserRef.current[userId] || [];
      const oldest = currentList[0];
      const before = oldest?.createdAt || state.cursor;
      if (!before) return;

      setPagination((prev) => ({ ...prev, [userId]: { ...state, isLoading: true } }));

      try {
        const { data } = await axios.get(`/api/messages/${userId}`, {
          params: { before, limit: PAGE_SIZE },
        });

        if (data?.success) {
          const incoming = (Array.isArray(data.messages) ? data.messages : [])
            .map(normalizeMessage);
          setMessagesByUser((prev) => ({
            ...prev,
            [userId]: mergeMessages(prev[userId] || [], incoming),
          }));
          setPagination((prev) => ({
            ...prev,
            [userId]: {
              hasMore: data.hasMore ?? incoming.length >= PAGE_SIZE,
              isLoading: false,
              cursor: incoming[0]?.createdAt || before,
            },
          }));
        }
      } catch (error) {
        setPagination((prev) => ({ ...prev, [userId]: { ...state, isLoading: false } }));
        console.warn('[pagination] failed:', error?.message);
      }
    },
    [axios, pagination]
  );

  const hasMoreMessages = useCallback(
    (userId) => pagination[userId]?.hasMore ?? true,
    [pagination]
  );

  const isLoadingMoreMessages = useCallback(
    (userId) => pagination[userId]?.isLoading ?? false,
    [pagination]
  );

  /* ═══════════════════════════════════════════════════════════════
     SEND MESSAGE — FIXED
     ═══════════════════════════════════════════════════════════════ */
  const sendMessage = useCallback(
    async (messageData, explicitUserId = null) => {
      const targetId = explicitUserId || selectedUserRef.current?._id;
      if (!axios || !targetId) return null;

      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const optimistic = {
        _id: tempId,
        senderId: authUserIdRef.current,
        receiverId: targetId,
        text: messageData?.text || '',
        image: messageData?.image || '',
        file: messageData?.file || '',
        fileName: messageData?.fileName || '',
        fileSize: messageData?.fileSize || 0,
        audio: messageData?.audio || '',
        duration: messageData?.duration || 0,
        video: messageData?.video || '',
        replyTo: messageData?.replyTo || null,
        reactions: [],
        deliveredTo: [],
        readBy: [],
        createdAt: new Date().toISOString(),
        pending: true,
      };

      appendMessage(targetId, optimistic);
      setIsSending(true);

      if (!isOnline) {
        setOfflineQueue((prev) => {
          const next = [...prev, { tempId, targetId, data: messageData, retries: 0 }];
          return next.slice(-MAX_OFFLINE_QUEUE);
        });
        updateMessageInBuckets(tempId, { pending: false, failed: true, queued: true });
        setIsSending(false);
        toast('Message queued — will send when online', { icon: '📶' });
        return optimistic;
      }

      try {
        const { data } = await axios.post(
          `/api/messages/send/${targetId}`,
          messageData
        );

        // FIX #1: Backend returns { success: true, message: {...} }
        // (handle both `message` and `newMessage` for compatibility)
        if (!data?.success) {
          const err = new Error(data?.message || 'Send failed');
          err.isServerError = true;
          err.response = { data, status: 200 };
          throw err;
        }

        const realMessage = data.message || data.newMessage;
        if (!realMessage) {
          const err = new Error('Server did not return message');
          err.isServerError = true;
          err.response = { data, status: 200 };
          throw err;
        }

        replaceMessage(targetId, tempId, {
          ...realMessage,
          pending: false,
          failed: false,
        });
        return normalizeMessage(realMessage);
      } catch (error) {
        // FIX #2: Real network errors vs server errors
        if (isNetworkError(error)) {
          updateMessageInBuckets(tempId, { pending: false, failed: true });
          setOfflineQueue((prev) => {
            const next = [...prev, { tempId, targetId, data: messageData, retries: 0 }];
            return next.slice(-MAX_OFFLINE_QUEUE);
          });
          toast.error('Connection lost — message will retry');
        } else {
          removeMessageFromBuckets(tempId);
          toast.error(getErrorMessage(error, 'Failed to send message'));
        }
        throw error;
      } finally {
        setIsSending(false);
      }
    },
    [axios, appendMessage, replaceMessage, removeMessageFromBuckets, updateMessageInBuckets, isOnline]
  );

  /* ═══════════════════════════════════════════════════════════════
     RETRY FAILED MESSAGE
     ═══════════════════════════════════════════════════════════════ */
  const retryMessage = useCallback(
    async (tempId) => {
      const item = offlineQueueRef.current.find((q) => q.tempId === tempId);
      const message = findMessageById(tempId);
      const targetId = item?.targetId || message?.receiverId;
      const data = item?.data || (message ? {
        text: message.text,
        image: message.image,
        file: message.file,
        fileName: message.fileName,
        fileSize: message.fileSize,
        audio: message.audio,
        duration: message.duration,
        replyTo: message.replyTo,
      } : null);

      if (!targetId || !data) return;

      setOfflineQueue((prev) => prev.filter((q) => q.tempId !== tempId));
      removeMessageFromBuckets(tempId);

      try {
        await sendMessage(data, targetId);
      } catch {
        // Re-queued by sendMessage
      }
    },
    [findMessageById, removeMessageFromBuckets, sendMessage]
  );

  /* ═══════════════════════════════════════════════════════════════
     OFFLINE QUEUE FLUSH
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!isOnline || offlineQueue.length === 0) return;

    const flush = async () => {
      const queue = [...offlineQueueRef.current];
      for (const item of queue) {
        setOfflineQueue((prev) => prev.filter((q) => q.tempId !== item.tempId));
        removeMessageFromBuckets(item.tempId);
        try {
          await sendMessage(item.data, item.targetId);
        } catch {
          // If still failing, re-queue
        }
      }
    };

    const timer = setTimeout(flush, 500);
    return () => clearTimeout(timer);
  }, [isOnline, offlineQueue.length, sendMessage, removeMessageFromBuckets]);

  /* ═══════════════════════════════════════════════════════════════
     DELETE MESSAGE
     ═══════════════════════════════════════════════════════════════ */
  const deleteMessage = useCallback(
    async (messageId) => {
      if (!axios || !messageId) return false;
      const backup = findMessageById(messageId);
      removeMessageFromBuckets(messageId);
      try {
        const { data } = await axios.delete(`/api/messages/${messageId}`);
        if (data?.success) return true;
        if (backup) {
          const otherId = backup.senderId === authUserIdRef.current
            ? backup.receiverId
            : backup.senderId;
          appendMessage(otherId, backup);
        }
        return false;
      } catch (error) {
        if (backup) {
          const otherId = backup.senderId === authUserIdRef.current
            ? backup.receiverId
            : backup.senderId;
          appendMessage(otherId, backup);
        }
        toast.error(getErrorMessage(error, 'Failed to delete message'));
        return false;
      }
    },
    [axios, findMessageById, removeMessageFromBuckets, appendMessage]
  );

  /* ═══════════════════════════════════════════════════════════════
     EDIT MESSAGE
     ═══════════════════════════════════════════════════════════════ */
  const editMessage = useCallback(
    async (messageId, newText) => {
      if (!axios || !messageId || !newText?.trim()) {
        throw new Error('Invalid edit');
      }
      const message = findMessageById(messageId);
      if (!message) throw new Error('Message not found');

      const originalText = message.text;
      updateMessageInBuckets(messageId, {
        text: newText.trim(),
        edited: true,
        editedAt: new Date().toISOString(),
      });

      try {
        const { data } = await axios.put(`/api/messages/${messageId}`, {
          text: newText.trim(),
        });
        if (data?.success && data?.message) {
          updateMessageInBuckets(messageId, normalizeMessage(data.message));
        }
        return true;
      } catch (error) {
        updateMessageInBuckets(messageId, {
          text: originalText,
          edited: false,
          editedAt: null,
        });
        toast.error(getErrorMessage(error, 'Could not edit message'));
        throw error;
      }
    },
    [axios, findMessageById, updateMessageInBuckets]
  );

  /* ═══════════════════════════════════════════════════════════════
     REACTIONS
     ═══════════════════════════════════════════════════════════════ */
  const reactToMessage = useCallback(
    async (messageId, emoji) => {
      if (!axios || !messageId || !emoji) return false;
      const message = findMessageById(messageId);
      if (!message) return false;

      const myId = authUserIdRef.current;
      const currentReactions = Array.isArray(message.reactions) ? message.reactions : [];
      const existing = currentReactions.find(
        (r) => r.userId === myId && r.emoji === emoji
      );

      const optimisticReactions = existing
        ? currentReactions.filter((r) => !(r.userId === myId && r.emoji === emoji))
        : [
            ...currentReactions.filter((r) => r.userId !== myId),
            { userId: myId, emoji, createdAt: new Date().toISOString() },
          ];
      updateMessageInBuckets(messageId, { reactions: optimisticReactions });

      try {
        const { data } = await axios.post(`/api/messages/${messageId}/react`, { emoji });
        // Backend returns { success: true, message: {...} }
        if (data?.success) {
          if (data.message) {
            updateMessageInBuckets(messageId, normalizeMessage(data.message));
          } else if (data.reactions) {
            updateMessageInBuckets(messageId, { reactions: data.reactions });
          }
        }
        return true;
      } catch (error) {
        updateMessageInBuckets(messageId, { reactions: currentReactions });
        toast.error(getErrorMessage(error, 'Could not react'));
        return false;
      }
    },
    [axios, findMessageById, updateMessageInBuckets]
  );

  /* ═══════════════════════════════════════════════════════════════
     FORWARD MESSAGE
     ═══════════════════════════════════════════════════════════════ */
  const forwardMessage = useCallback(
    async (messageId, userIds) => {
      if (!messageId || !Array.isArray(userIds) || userIds.length === 0) return false;

      const original = findMessageById(messageId);
      if (!original) {
        toast.error('Message not found');
        return false;
      }

      const payload = {};
      if (original.text) payload.text = original.text;
      if (original.image) payload.image = original.image;
      if (original.file) {
        payload.file = original.file;
        payload.fileName = original.fileName;
        payload.fileSize = original.fileSize;
      }
      if (original.audio) {
        payload.audio = original.audio;
        payload.duration = original.duration;
      }
      if (Object.keys(payload).length === 0) {
        toast.error('Nothing to forward');
        return false;
      }

      let successCount = 0;
      let failCount = 0;
      for (const userId of userIds) {
        try {
          await sendMessage(payload, userId);
          successCount++;
        } catch {
          failCount++;
        }
      }

      if (successCount > 0) {
        toast.success(`Forwarded to ${successCount} user${successCount > 1 ? 's' : ''}`);
      }
      if (failCount > 0) {
        toast.error(`Failed to forward to ${failCount}`);
      }

      return successCount > 0;
    },
    [findMessageById, sendMessage]
  );

  /* ═══════════════════════════════════════════════════════════════
     READ RECEIPTS
     ═══════════════════════════════════════════════════════════════ */
  const markAsRead = useCallback(
    async (userId) => {
      if (!axios || !userId) return;
      setUnseenMessages((prev) => ({ ...(prev || {}), [userId]: 0 }));

      setMessagesByUser((prev) => {
        const list = prev[userId] || [];
        const myId = authUserIdRef.current;
        const changed = list.map((m) => {
          if (m.senderId === userId && !(m.readBy || []).includes(myId)) {
            return { ...m, readBy: [...(m.readBy || []), myId] };
          }
          return m;
        });
        return { ...prev, [userId]: changed };
      });

      try {
        await axios.put(`/api/messages/mark/${userId}`);
        if (socket) socket.emit('messagesRead', { userId });
      } catch {
        // best-effort
      }
    },
    [axios, socket]
  );

  const markMessageAsRead = useCallback(
    async (messageId) => {
      if (!axios || !messageId) return;
      const message = findMessageById(messageId);
      if (!message) return;
      const myId = authUserIdRef.current;
      if ((message.readBy || []).includes(myId)) return;

      updateMessageInBuckets(messageId, (m) => ({
        ...m,
        readBy: [...(m.readBy || []), myId],
      }));

      try {
        // Backend single-message endpoint
        await axios.put(`/api/messages/mark-message/${messageId}`);
        if (socket) socket.emit('messageRead', { messageId });
      } catch {
        // best-effort
      }
    },
    [axios, socket, findMessageById, updateMessageInBuckets]
  );

  const markAllAsRead = useCallback(async () => {
    if (!axios) return;
    setUnseenMessages({});
    try {
      await axios.put('/api/messages/mark-all');
      toast.success('All marked as read');
    } catch (error) {
      if (isNotFound(error)) {
        const userIds = Object.keys(unseenMessages || {}).filter(
          (id) => (unseenMessages[id] || 0) > 0
        );
        await Promise.all(
          userIds.map((id) => axios.put(`/api/messages/mark/${id}`).catch(() => {}))
        );
      } else {
        toast.error(getErrorMessage(error, 'Could not mark all as read'));
      }
    }
  }, [axios, unseenMessages]);

  /* ═══════════════════════════════════════════════════════════════
     CLEAR CHAT
     ═══════════════════════════════════════════════════════════════ */
  const clearChatWith = useCallback(
    async (userId) => {
      if (!axios || !userId) return false;
      const backup = messagesByUserRef.current[userId] || [];

      setMessagesByUser((prev) => ({ ...prev, [userId]: [] }));
      setUnseenMessages((prev) => ({ ...(prev || {}), [userId]: 0 }));

      try {
        const { data } = await axios.delete(`/api/messages/clear/${userId}`);
        if (data?.success) {
          toast.success('Chat cleared');
          if (socket) socket.emit('messagesCleared', { userId });
          return true;
        }
        setMessagesByUser((prev) => ({ ...prev, [userId]: backup }));
        return false;
      } catch (error) {
        setMessagesByUser((prev) => ({ ...prev, [userId]: backup }));
        toast.error(getErrorMessage(error, 'Could not clear chat'));
        return false;
      }
    },
    [axios, socket]
  );

  /* ═══════════════════════════════════════════════════════════════
     TYPING INDICATOR
     ═══════════════════════════════════════════════════════════════ */
  const setTyping = useCallback(
    (isTyping) => {
      const current = selectedUserRef.current;
      if (!socket || !current?._id) return;
      socket.emit('typing', { receiverId: current._id, isTyping });
    },
    [socket]
  );

  const notifyTyping = useCallback(() => {
    setTyping(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setTyping(false);
      typingTimeoutRef.current = null;
    }, TYPING_IDLE_MS);
  }, [setTyping]);

  /* ═══════════════════════════════════════════════════════════════
     DRAFTS
     ═══════════════════════════════════════════════════════════════ */
  const saveDraft = useCallback((userId, text) => writeDraft(userId, text || ''), []);
  const getDraft = useCallback((userId) => readDraft(userId), []);
  const clearDraft = useCallback((userId) => writeDraft(userId, ''), []);

  /* ═══════════════════════════════════════════════════════════════
     SEARCH
     ═══════════════════════════════════════════════════════════════ */
  const searchMessages = useCallback(
    (query) => {
      if (!query?.trim()) return [];
      const q = query.toLowerCase().trim();
      return messages.filter((m) => m.text?.toLowerCase().includes(q));
    },
    [messages]
  );

  const searchAllChats = useCallback(
    (query) => {
      if (!query?.trim()) return [];
      const q = query.toLowerCase().trim();
      const results = [];
      for (const [userId, list] of Object.entries(messagesByUserRef.current)) {
        const user = users.find((u) => u._id === userId);
        for (const m of list) {
          if (m.text?.toLowerCase().includes(q)) {
            results.push({ message: m, userId, user, snippet: m.text });
          }
        }
      }
      return results;
    },
    [users]
  );

  /* ═══════════════════════════════════════════════════════════════
     EXPORT
     ═══════════════════════════════════════════════════════════════ */
  const exportChatData = useCallback(
    (userId) => {
      if (!userId) return null;
      const list = messagesByUserRef.current[userId] || [];
      const user = users.find((u) => u._id === userId);
      return {
        exportedAt: new Date().toISOString(),
        with: { id: userId, name: displayName(user), email: user?.email },
        messageCount: list.length,
        messages: list.map((m) => ({
          id: m._id,
          senderId: m.senderId,
          text: m.text,
          image: Boolean(m.image),
          file: m.file ? { name: m.fileName, size: m.fileSize } : null,
          audio: Boolean(m.audio),
          createdAt: m.createdAt,
          edited: Boolean(m.edited),
          reactions: m.reactions || [],
          readBy: m.readBy || [],
        })),
      };
    },
    [users]
  );

  /* ═══════════════════════════════════════════════════════════════
     MESSAGE STATUS
     ═══════════════════════════════════════════════════════════════ */
  const getMessageStatus = useCallback((msg) => {
    if (!msg) return 'unknown';
    if (msg.pending) return 'pending';
    if (msg.failed) return 'failed';
    if (msg.queued) return 'queued';
    const myId = authUserIdRef.current;
    if (msg.senderId === myId) {
      if (Array.isArray(msg.readBy) && msg.readBy.length > 0) return 'read';
      if (Array.isArray(msg.deliveredTo) && msg.deliveredTo.length > 0) return 'delivered';
      return 'sent';
    }
    return 'received';
  }, []);

  /* ═══════════════════════════════════════════════════════════════
     SOCKET LISTENERS
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (rawMsg) => {
      if (!rawMsg?._id) return;
      const msg = normalizeMessage(rawMsg);
      const myId = authUserIdRef.current;
      if (!myId) return;

      const otherId = msg.senderId === myId ? msg.receiverId : msg.senderId;
      const current = selectedUserRef.current;
      const inCurrentChat = current?._id === otherId;
      const isFromMe = msg.senderId === myId;

      appendMessage(otherId, msg);

      if (inCurrentChat && !isFromMe) {
        markMessageAsRead(msg._id);
      } else if (!inCurrentChat && !isFromMe) {
        setUnseenMessages((prev) => ({
          ...(prev || {}),
          [msg.senderId]: (prev?.[msg.senderId] || 0) + 1,
        }));
      }
    };

    const handleMessageDeleted = (payload) => {
      const messageId = payload?.messageId || payload?._id;
      if (messageId) removeMessageFromBuckets(messageId);
    };

    const handleMessageEdited = (edited) => {
      if (!edited?._id) return;
      updateMessageInBuckets(edited._id, normalizeMessage(edited));
    };

    const handleMessageReaction = (payload) => {
      if (!payload?.messageId) return;
      if (Array.isArray(payload.reactions)) {
        updateMessageInBuckets(payload.messageId, { reactions: payload.reactions });
      }
    };

    const handleMessageDelivered = (payload) => {
      if (!payload?.messageId) return;
      updateMessageInBuckets(payload.messageId, (m) => {
        const deliveredTo = Array.isArray(m.deliveredTo) ? [...m.deliveredTo] : [];
        if (payload.receiverId && !deliveredTo.includes(payload.receiverId)) {
          deliveredTo.push(payload.receiverId);
        }
        return { ...m, deliveredTo };
      });
    };

    const handleMessageRead = (payload) => {
      if (!payload?.messageId) return;
      updateMessageInBuckets(payload.messageId, (m) => {
        const readBy = Array.isArray(m.readBy) ? [...m.readBy] : [];
        if (payload.userId && !readBy.includes(payload.userId)) {
          readBy.push(payload.userId);
        }
        return { ...m, readBy };
      });
    };

    const handleMessagesCleared = (payload) => {
      const otherId = payload?.userId;
      if (!otherId) return;
      const clearedAt = payload.clearedAt ? new Date(payload.clearedAt).getTime() : Date.now();
      setMessagesByUser((prev) => {
        const list = prev[otherId] || [];
        const filtered = list.filter((m) => new Date(m.createdAt).getTime() > clearedAt);
        if (filtered.length === list.length) return prev;
        return { ...prev, [otherId]: filtered };
      });
    };

    const handleTyping = ({ userId, isTyping } = {}) => {
      if (!userId) return;

      const existing = typingUsersTimeoutsRef.current.get(userId);
      if (existing) clearTimeout(existing);

      if (isTyping) {
        setTypingUsers((prev) => {
          if (prev.has(userId)) return prev;
          const next = new Set(prev);
          next.add(userId);
          return next;
        });
        const timer = setTimeout(() => {
          setTypingUsers((prev) => {
            if (!prev.has(userId)) return prev;
            const next = new Set(prev);
            next.delete(userId);
            return next;
          });
          typingUsersTimeoutsRef.current.delete(userId);
        }, TYPING_TIMEOUT_MS);
        typingUsersTimeoutsRef.current.set(userId, timer);
      } else {
        setTypingUsers((prev) => {
          if (!prev.has(userId)) return prev;
          const next = new Set(prev);
          next.delete(userId);
          return next;
        });
        typingUsersTimeoutsRef.current.delete(userId);
      }
    };

    socket.on('newMessage', handleNewMessage);
    socket.on('messageDeleted', handleMessageDeleted);
    socket.on('messageEdited', handleMessageEdited);
    socket.on('messageReaction', handleMessageReaction);
    socket.on('messageDelivered', handleMessageDelivered);
    socket.on('messageRead', handleMessageRead);
    socket.on('messagesCleared', handleMessagesCleared);
    socket.on('typing', handleTyping);

    return () => {
      socket.off('newMessage', handleNewMessage);
      socket.off('messageDeleted', handleMessageDeleted);
      socket.off('messageEdited', handleMessageEdited);
      socket.off('messageReaction', handleMessageReaction);
      socket.off('messageDelivered', handleMessageDelivered);
      socket.off('messageRead', handleMessageRead);
      socket.off('messagesCleared', handleMessagesCleared);
      socket.off('typing', handleTyping);

      typingUsersTimeoutsRef.current.forEach((t) => clearTimeout(t));
      typingUsersTimeoutsRef.current.clear();
    };
  }, [socket, appendMessage, removeMessageFromBuckets, updateMessageInBuckets, markMessageAsRead]);

  /* ═══════════════════════════════════════════════════════════════
     LOAD USERS ON MOUNT
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (authUser?._id && axios) {
      getUsers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?._id]);

  /* ═══════════════════════════════════════════════════════════════
     DERIVED
     ═══════════════════════════════════════════════════════════════ */
  const isTyping = useMemo(() => {
    if (!selectedUser?._id) return false;
    return typingUsers.has(selectedUser._id);
  }, [typingUsers, selectedUser?._id]);

  const totalUnseen = useMemo(
    () =>
      Object.values(unseenMessages || {}).reduce(
        (sum, n) => sum + (Number(n) || 0),
        0
      ),
    [unseenMessages]
  );

  const queuedCount = offlineQueue.length;

  /* ═══════════════════════════════════════════════════════════════
     CONTEXT VALUE
     ═══════════════════════════════════════════════════════════════ */
  const value = useMemo(
    () => ({
      messages,
      users,
      selectedUser,
      unseenMessages,
      typingUsers,
      isTyping,
      totalUnseen,
      queuedCount,
      isLoadingUsers,
      isLoadingMessages,
      isSending,
      getUsers,
      getMessages,
      sendMessage,
      deleteMessage,
      editMessage,
      reactToMessage,
      forwardMessage,
      retryMessage,
      setSelectedUser,
      setUnseenMessages,
      setTyping,
      notifyTyping,
      markAsRead,
      markMessageAsRead,
      markAllAsRead,
      clearChatWith,
      loadOlderMessages,
      hasMoreMessages,
      isLoadingMoreMessages,
      saveDraft,
      getDraft,
      clearDraft,
      searchMessages,
      searchAllChats,
      exportChatData,
      getMessageStatus,
    }),
    [
      messages, users, selectedUser, unseenMessages, typingUsers,
      isTyping, totalUnseen, queuedCount,
      isLoadingUsers, isLoadingMessages, isSending,
      getUsers, getMessages, sendMessage, deleteMessage, editMessage,
      reactToMessage, forwardMessage, retryMessage,
      setSelectedUser, setTyping, notifyTyping,
      markAsRead, markMessageAsRead, markAllAsRead, clearChatWith,
      loadOlderMessages, hasMoreMessages, isLoadingMoreMessages,
      saveDraft, getDraft, clearDraft,
      searchMessages, searchAllChats, exportChatData, getMessageStatus,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
};

/* ═══════════════════════════════════════════════════════════════════
   HOOK
   ═══════════════════════════════════════════════════════════════════ */
export const useChat = () => {
  const ctx = useContext(ChatContext);
  if (!ctx) {
    throw new Error('useChat must be used inside a <ChatProvider>');
  }
  return ctx;
};