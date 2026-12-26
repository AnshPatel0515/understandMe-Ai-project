import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  AlertCircle,
  Bookmark,
  Check,
  Copy,
  FileText,
  Globe2,
  History,
  Loader2,
  PanelLeft,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { listUserExplanations, saveHistoryItem } from '../lib/db';
import {
  appendSearchText,
  deleteAllConversations,
  deleteConversationWithMessages,
  generateConversationTitle,
  getChatHistoryEnabled,
  getConversation,
  loadMoreConversations,
  makeSafeChatId,
  renameConversation,
  saveConversationMessage,
  setChatHistoryEnabled,
  setConversationPinned,
  subscribeConversationMessages,
  subscribeConversations,
  timestampToMillis,
  toggleConversationArchive,
  updateConversationMessage,
  updateConversationProgress,
  createConversation,
} from '../lib/chatHistory';
import { getLanguageMeta, LANGUAGES } from '../lib/constants';
import { streamStandaloneChat } from '../lib/toolsApi';
import { ChatHistoryPanel } from '../components/ChatHistoryPanel';
import type {
  ChatMessage,
  ChatMessageStatus,
  ConversationDoc,
  SavedExplanationDoc,
} from '../types';

interface PreloadedContext {
  title: string;
  summary?: string;
  explanation?: string;
  extractedText?: string;
}

interface ChatLocationState {
  question?: string;
  context?: PreloadedContext;
}

interface ChatPageProps {
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
}

const SUGGESTED_PROMPTS = [
  'Explain how compound interest works with a simple example',
  'Summarize the key differences between AI, ML, and Deep Learning',
  'Help me write a polite follow-up email after a job interview',
  'Explain photosynthesis like I am 10 years old',
];

const STREAM_SAVE_INTERVAL_MS = 1800;
const DESKTOP_HISTORY_STORAGE_KEY = 'understandme_chat_history_open';

export function ChatPage({ onOpenAuth }: ChatPageProps) {
  const { user, profile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { conversationId: routeConvId } = useParams<{ conversationId?: string }>();

  const [savedDocs, setSavedDocs] = useState<SavedExplanationDoc[]>([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [preloadedContext, setPreloadedContext] = useState<PreloadedContext | null>(null);
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingReply, setStreamingReply] = useState('');
  const [error, setError] = useState('');
  const [lastFailedContext, setLastFailedContext] = useState<{
    question: string;
    userMsg: ChatMessage;
    earlierHistory: ChatMessage[];
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  // Persistent Chat History state
  const [liveConversations, setLiveConversations] = useState<ConversationDoc[]>([]);
  const [olderConversations, setOlderConversations] = useState<ConversationDoc[]>([]);
  const [lastCursor, setLastCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [historyEnabled, setHistoryEnabled] = useState(true);
  const [savingSetting, setSavingSetting] = useState(false);
  const [syncError, setSyncError] = useState('');

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeConversation, setActiveConversation] = useState<ConversationDoc | null>(null);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [conversationNotice, setConversationNotice] = useState('');

  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [desktopHistoryOpen, setDesktopHistoryOpen] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem(DESKTOP_HISTORY_STORAGE_KEY);
      return raw === null ? true : raw === '1';
    } catch {
      return true;
    }
  });

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const handledStateRef = useRef(false);
  const streamingLocalRef = useRef(false);
  const streamingTextRef = useRef('');
  const activeStreamSaveRef = useRef<{
    ownerId: string;
    convId: string;
    assistantMsgId: string;
    orderIndex: number;
    language: string;
    title: string;
    searchText: string;
    docContextTitle: string;
    messageCount: number;
    ensureConvPromise: Promise<ConversationDoc | null>;
    saveChain: Promise<void>;
  } | null>(null);

  const activeConvIdRef = useRef<string | null>(null);
  const activeConvRef = useRef<ConversationDoc | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const historyEnabledRef = useRef(true);
  const createdMsgIdsRef = useRef<Set<string>>(new Set());
  const skipNextRouteResetRef = useRef<string | null>(null);
  const hasPaginatedRef = useRef(false);

  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    activeConvRef.current = activeConversation;
  }, [activeConversation]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    historyEnabledRef.current = historyEnabled;
  }, [historyEnabled]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DESKTOP_HISTORY_STORAGE_KEY, desktopHistoryOpen ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [desktopHistoryOpen]);

  // Merge live first page with any paginated older conversations cleanly
  const conversations = useMemo(() => {
    const map = new Map<string, ConversationDoc>();
    olderConversations.forEach((c) => map.set(c.id, c));
    liveConversations.forEach((c) => map.set(c.id, c));
    return Array.from(map.values()).sort(
      (a, b) =>
        (timestampToMillis(b.updatedAt) || timestampToMillis(b.createdAt)) -
        (timestampToMillis(a.updatedAt) || timestampToMillis(a.createdAt)),
    );
  }, [liveConversations, olderConversations]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      window.speechSynthesis?.cancel();
    };
  }, []);

  // Auto-scroll message stream
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, streamingReply, loading]);

  // Keep latest response visible when mobile virtual keyboard opens or resizes
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      const el = scrollContainerRef.current;
      if (!el) return;
      window.requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  // Sync preferred language for new conversations only
  useEffect(() => {
    if (profile?.preferredLanguage && !activeConvIdRef.current) {
      setTargetLanguage(profile.preferredLanguage);
    }
  }, [profile?.preferredLanguage]);

  // Load saved documents for context grounding
  useEffect(() => {
    if (!user) {
      setSavedDocs([]);
      return;
    }
    let cancelled = false;
    listUserExplanations(user.uid)
      .then((docs) => {
        if (!cancelled) setSavedDocs(docs);
      })
      .catch(() => {
        if (!cancelled) setSavedDocs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Load chat history save preference
  useEffect(() => {
    if (!user) {
      setHistoryEnabled(true);
      return;
    }
    let cancelled = false;
    getChatHistoryEnabled(user.uid)
      .then((enabled) => {
        if (!cancelled) setHistoryEnabled(enabled);
      })
      .catch(() => {
        if (!cancelled) setHistoryEnabled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Live cross-device subscription to the user's conversation list (bounded limit 30)
  useEffect(() => {
    if (!user) {
      setLiveConversations([]);
      setOlderConversations([]);
      setLastCursor(null);
      setHasMore(false);
      setLoadingConversations(false);
      setActiveConversationId(null);
      setActiveConversation(null);
      setSyncError('');
      createdMsgIdsRef.current.clear();
      return;
    }

    setLoadingConversations(true);
    setSyncError('');
    const unsubscribe = subscribeConversations(
      user.uid,
      (list, cursor, more) => {
        setLiveConversations(list);
        setOlderConversations((prev) =>
          prev.length === 0 ? prev : prev.filter((c) => !list.some((live) => live.id === c.id)),
        );
        setLastCursor((prevCursor) => (hasPaginatedRef.current && prevCursor ? prevCursor : cursor));
        setHasMore((prevMore) => (hasPaginatedRef.current ? prevMore : more));
        setLoadingConversations(false);
        setSyncError('');

        // Keep active conversation metadata in sync across devices
        const currentId = activeConvIdRef.current;
        if (currentId) {
          const updated = list.find((c) => c.id === currentId);
          if (updated) {
            setActiveConversation(updated);
          }
        }
      },
      () => {
        setLoadingConversations(false);
        setSyncError('Unable to sync chat history right now.');
      },
    );

    return () => {
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // Subscribe to the active conversation's messages for cross-device live sync
  useEffect(() => {
    if (!user || !activeConversationId) return;
    // Skip wiping messages if we're actively streaming locally on this device
    if (streamingLocalRef.current) return;

    let initialLoaded = false;
    const unsubscribe = subscribeConversationMessages(
      user.uid,
      activeConversationId,
      (remoteMessages) => {
        if (streamingLocalRef.current) return;
        remoteMessages.forEach((m) => createdMsgIdsRef.current.add(m.id));
        if (remoteMessages.length > 0 || initialLoaded) {
          setMessages(remoteMessages);
        } else if (messagesRef.current.length === 0) {
          setMessages([]);
        }
        initialLoaded = true;
        setLoadingConversation(false);
      },
      () => {
        setLoadingConversation(false);
        setSyncError('Could not load conversation messages right now.');
      },
    );

    return () => {
      unsubscribe();
    };
  }, [user?.uid, activeConversationId]);

  // Load conversation when URL route changes (/chat vs /chat/:conversationId)
  useEffect(() => {
    if (!routeConvId) {
      if (activeConvIdRef.current && !streamingLocalRef.current) {
        abortRef.current?.abort();
        abortRef.current = null;
        window.speechSynthesis?.cancel();
        setSpeakingId(null);
        setActiveConversationId(null);
        setActiveConversation(null);
        setMessages([]);
        setStreamingReply('');
        setLoading(false);
        setError('');
        setLastFailedContext(null);
        createdMsgIdsRef.current.clear();
      }
      setLoadingConversation(false);
      return;
    }

    // Do not interrupt a newly created chat when we replace URL /chat -> /chat/:id
    if (skipNextRouteResetRef.current === routeConvId || activeConvIdRef.current === routeConvId) {
      skipNextRouteResetRef.current = null;
      return;
    }

    if (!user) {
      setConversationNotice('Sign in to view your private saved conversations.');
      setActiveConversationId(null);
      setActiveConversation(null);
      setMessages([]);
      setLoadingConversation(false);
      return;
    }

    let cancelled = false;
    abortRef.current?.abort();
    abortRef.current = null;
    streamingLocalRef.current = false;
    streamingTextRef.current = '';
    activeStreamSaveRef.current = null;
    window.speechSynthesis?.cancel();
    setSpeakingId(null);
    setStreamingReply('');
    setLoading(false);
    setError('');
    setLastFailedContext(null);
    setConversationNotice('');
    setLoadingConversation(true);
    setMessages([]);
    createdMsgIdsRef.current.clear();

    getConversation(user.uid, routeConvId)
      .then((conv) => {
        if (cancelled) return;
        if (!conv) {
          setConversationNotice('This conversation was not found or belongs to another account.');
          setActiveConversationId(null);
          setActiveConversation(null);
          setLoadingConversation(false);
          navigate('/chat', { replace: true });
          return;
        }
        setActiveConversation(conv);
        setActiveConversationId(conv.id);
        activeConvRef.current = conv;
        activeConvIdRef.current = conv.id;
        if (conv.language) setTargetLanguage(conv.language);
        setSelectedDocId('');
        if (conv.documentContextTitle) {
          setPreloadedContext({ title: conv.documentContextTitle });
        } else {
          setPreloadedContext(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setConversationNotice('This conversation could not be loaded right now.');
        setActiveConversationId(null);
        setActiveConversation(null);
        setLoadingConversation(false);
        navigate('/chat', { replace: true });
      });

    return () => {
      cancelled = true;
    };
  }, [routeConvId, user?.uid, navigate]);

  const activeDoc = savedDocs.find((d) => d.id === selectedDocId) || null;
  const effectiveContext: PreloadedContext | undefined = activeDoc
    ? {
        title: activeDoc.title,
        summary: activeDoc.summary,
        explanation: activeDoc.result.explanation,
        extractedText: activeDoc.result.extractedText,
      }
    : preloadedContext || undefined;

  const persistAssistantMessage = useCallback(
    async (
      ownerId: string,
      convId: string,
      messageId: string,
      content: string,
      language: string,
      status: ChatMessageStatus,
      orderIndex: number,
    ) => {
      if (createdMsgIdsRef.current.has(messageId)) {
        await updateConversationMessage({
          ownerId,
          conversationId: convId,
          messageId,
          content,
          status,
          language,
        });
      } else {
        createdMsgIdsRef.current.add(messageId);
        try {
          await saveConversationMessage({
            ownerId,
            conversationId: convId,
            messageId,
            role: 'assistant',
            content,
            language,
            status,
            orderIndex,
          });
        } catch (err) {
          createdMsgIdsRef.current.delete(messageId);
          throw err;
        }
      }
    },
    [],
  );

  const handleStop = () => {
    const partial = streamingTextRef.current;
    const streamCtx = activeStreamSaveRef.current;

    abortRef.current?.abort();
    abortRef.current = null;
    streamingLocalRef.current = false;
    streamingTextRef.current = '';
    activeStreamSaveRef.current = null;

    if (partial.trim()) {
      const stoppedMsgId = streamCtx?.assistantMsgId || makeSafeChatId('msg');
      const stoppedOrder = streamCtx?.orderIndex ?? messagesRef.current.length;
      const stoppedLang = streamCtx?.language || targetLanguage;
      setMessages((prev) => [
        ...prev,
        {
          id: stoppedMsgId,
          role: 'assistant',
          content: partial,
          language: stoppedLang,
          status: 'incomplete',
          orderIndex: stoppedOrder,
          timestamp: Date.now(),
        },
      ]);

      if (streamCtx) {
        void streamCtx.saveChain
          .then(() => streamCtx.ensureConvPromise)
          .then(async (conv) => {
            if (!conv) return;
            await persistAssistantMessage(
              streamCtx.ownerId,
              streamCtx.convId,
              stoppedMsgId,
              partial,
              stoppedLang,
              'incomplete',
              stoppedOrder,
            );
            await updateConversationProgress({
              ownerId: streamCtx.ownerId,
              conversationId: streamCtx.convId,
              title: streamCtx.title,
              lastMessagePreview: partial,
              searchText: appendSearchText(streamCtx.searchText, partial, streamCtx.title),
              language: stoppedLang,
              documentContextTitle: streamCtx.docContextTitle,
              messageCount: streamCtx.messageCount,
            });
            setSyncError('');
          })
          .catch(() => {
            setSyncError('Response kept here, but could not sync stopped message.');
          });
      }
    }

    setStreamingReply('');
    setLoading(false);
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    streamingLocalRef.current = false;
    streamingTextRef.current = '';
    activeStreamSaveRef.current = null;
    window.speechSynthesis?.cancel();
    setSpeakingId(null);
    setMessages([]);
    setStreamingReply('');
    setLoading(false);
    setError('');
    setConversationNotice('');
    setLastFailedContext(null);
    setActiveConversationId(null);
    setActiveConversation(null);
    activeConvIdRef.current = null;
    activeConvRef.current = null;
    createdMsgIdsRef.current.clear();
    if (profile?.preferredLanguage) setTargetLanguage(profile.preferredLanguage);
    if (location.pathname !== '/chat') {
      navigate('/chat');
    }
  };

  const handleSelectConversation = (conv: ConversationDoc) => {
    if (conv.id === activeConvIdRef.current) return;
    setConversationNotice('');
    navigate(`/chat/${conv.id}`);
  };

  const handleLoadMore = async () => {
    if (!user || !lastCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await loadMoreConversations(user.uid, lastCursor);
      setOlderConversations((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const next = [...prev];
        page.items.forEach((item) => {
          if (!seen.has(item.id)) next.push(item);
        });
        return next;
      });
      setLastCursor(page.lastCursor);
      setHasMore(page.hasMore);
      hasPaginatedRef.current = true;
    } catch {
      setSyncError('Could not load older conversations.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRenameConversation = async (conv: ConversationDoc, nextTitle: string) => {
    if (!user) return;
    try {
      await renameConversation(user.uid, conv.id, nextTitle, conv.searchText);
      if (activeConvIdRef.current === conv.id && activeConvRef.current) {
        setActiveConversation({ ...activeConvRef.current, title: nextTitle });
      }
      setSyncError('');
    } catch {
      setSyncError('Could not rename this conversation.');
    }
  };

  const handleTogglePin = async (conv: ConversationDoc) => {
    if (!user) return;
    try {
      await setConversationPinned(user.uid, conv.id, !conv.pinned);
      setSyncError('');
    } catch {
      setSyncError('Could not update pin status.');
    }
  };

  const handleToggleArchive = async (conv: ConversationDoc) => {
    if (!user) return;
    try {
      await toggleConversationArchive(user.uid, conv.id, !conv.archived, Boolean(conv.pinned));
      setSyncError('');
    } catch {
      setSyncError('Could not update archive status.');
    }
  };

  const handleDeleteConversation = async (conv: ConversationDoc) => {
    if (!user) return;
    try {
      await deleteConversationWithMessages(user.uid, conv.id);
      setOlderConversations((prev) => prev.filter((c) => c.id !== conv.id));
      if (activeConvIdRef.current === conv.id) {
        handleNewChat();
      }
      setSyncError('');
    } catch {
      setSyncError('Could not delete this conversation.');
    }
  };

  const handleDeleteAll = async () => {
    if (!user) return;
    try {
      await deleteAllConversations(user.uid);
      setLiveConversations([]);
      setOlderConversations([]);
      setLastCursor(null);
      setHasMore(false);
      hasPaginatedRef.current = false;
      handleNewChat();
      setSyncError('');
    } catch {
      setSyncError('Could not delete all conversations right now.');
    }
  };

  const handleToggleHistoryEnabled = async (enabled: boolean) => {
    if (!user || savingSetting) return;
    setSavingSetting(true);
    try {
      await setChatHistoryEnabled(user.uid, enabled);
      setHistoryEnabled(enabled);
      setSyncError('');
    } catch {
      setSyncError('Could not update chat history setting.');
    } finally {
      setSavingSetting(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleListen = (msg: ChatMessage) => {
    if (!('speechSynthesis' in window)) return;
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(msg.content);
    const meta = getLanguageMeta(msg.language || targetLanguage);
    utter.lang = meta.bcp47;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utter);
  };

  const handleSaveReply = async (msg: ChatMessage) => {
    if (!user || savedIds[msg.id]) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'chat',
        toolLabel: 'AI Chat',
        title: msg.content.slice(0, 72) + (msg.content.length > 72 ? '…' : ''),
        summary: msg.content.slice(0, 220),
        language: msg.language || targetLanguage,
        data: { message: msg.content, contextTitle: effectiveContext?.title ?? null },
      });
      setSavedIds((prev) => ({ ...prev, [msg.id]: true }));
    } catch {
      setError('Could not save this response to history.');
    }
  };

  const sendMessage = async (
    rawQuestion: string,
    contextOverride?: PreloadedContext,
    historyOverride?: ChatMessage[],
    options?: {
      reuseUserMsg?: ChatMessage;
      replaceAssistantMsg?: ChatMessage;
      trailingAfterAssistant?: ChatMessage[];
    },
  ) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;
    setError('');
    setConversationNotice('');
    setLastFailedContext(null);
    setStreamingReply('');

    const ctxToUse = contextOverride ?? effectiveContext;
    const baseHistory = historyOverride ?? messagesRef.current;

    const userMsg: ChatMessage = options?.reuseUserMsg ?? {
      id: makeSafeChatId('msg'),
      role: 'user',
      content: q,
      language: targetLanguage,
      status: 'complete',
      orderIndex: baseHistory.length,
      timestamp: Date.now(),
    };

    const isReusingUser = Boolean(options?.reuseUserMsg);
    const nextHistory = [...baseHistory, userMsg];
    const assistantMsgId = options?.replaceAssistantMsg?.id || makeSafeChatId('msg');
    const assistantOrderIndex =
      options?.replaceAssistantMsg?.orderIndex ?? (userMsg.orderIndex ?? baseHistory.length) + 1;

    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    streamingLocalRef.current = true;
    streamingTextRef.current = '';

    // Set up non-blocking Firestore sync if signed in & saving enabled
    const shouldPersist = Boolean(user && historyEnabledRef.current);
    let streamSave: typeof activeStreamSaveRef.current = null;

    if (shouldPersist && user) {
      const ownerId = user.uid;
      const existingConv = activeConvRef.current;
      const docContextTitle = ctxToUse?.title || existingConv?.documentContextTitle || '';
      const convId = existingConv?.id || makeSafeChatId('conv');
      const convTitle = existingConv?.title || generateConversationTitle(q, docContextTitle);
      const baseSearch = appendSearchText(existingConv?.searchText || '', q, convTitle);

      let ensureConvPromise: Promise<ConversationDoc | null>;
      if (existingConv) {
        ensureConvPromise = Promise.resolve(existingConv);
      } else {
        const optimisticConv: ConversationDoc = {
          id: convId,
          ownerId,
          title: convTitle,
          lastMessagePreview: q.slice(0, 240),
          searchText: baseSearch,
          language: targetLanguage,
          documentContextTitle: docContextTitle,
          pinned: false,
          archived: false,
          messageCount: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setActiveConversationId(convId);
        setActiveConversation(optimisticConv);
        activeConvIdRef.current = convId;
        activeConvRef.current = optimisticConv;
        skipNextRouteResetRef.current = convId;
        navigate(`/chat/${convId}`, { replace: true });

        ensureConvPromise = createConversation({
          ownerId,
          conversationId: convId,
          title: convTitle,
          language: targetLanguage,
          documentContextTitle: docContextTitle,
          firstMessagePreview: q,
        })
          .then((created) => {
            if (activeConvIdRef.current === convId) {
              setActiveConversation(created);
              activeConvRef.current = created;
            }
            return created;
          })
          .catch(() => {
            setSyncError('Offline or unable to sync chat right now. Your messages stay visible here.');
            return null;
          });
      }

      const initialChain = ensureConvPromise.then(async (conv) => {
        if (!conv) return;
        if (!isReusingUser && !createdMsgIdsRef.current.has(userMsg.id)) {
          createdMsgIdsRef.current.add(userMsg.id);
          try {
            await saveConversationMessage({
              ownerId,
              conversationId: convId,
              messageId: userMsg.id,
              role: 'user',
              content: userMsg.content,
              language: targetLanguage,
              status: 'complete',
              orderIndex: userMsg.orderIndex ?? baseHistory.length,
            });
          } catch {
            createdMsgIdsRef.current.delete(userMsg.id);
            setSyncError('Could not sync your last message right now.');
          }
        }
        try {
          await updateConversationProgress({
            ownerId,
            conversationId: convId,
            title: convTitle,
            lastMessagePreview: q,
            searchText: baseSearch,
            language: targetLanguage,
            documentContextTitle: docContextTitle,
            messageCount: Math.max(nextHistory.length, existingConv?.messageCount ?? 0),
          });
        } catch {
          // non-blocking
        }
      });

      streamSave = {
        ownerId,
        convId,
        assistantMsgId,
        orderIndex: assistantOrderIndex,
        language: targetLanguage,
        title: convTitle,
        searchText: baseSearch,
        docContextTitle,
        messageCount: Math.max(nextHistory.length + 1, existingConv?.messageCount ?? 0),
        ensureConvPromise,
        saveChain: initialChain,
      };
      activeStreamSaveRef.current = streamSave;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';
    let lastPartialSaveAt = 0;

    try {
      await streamStandaloneChat(
        {
          question: q,
          targetLanguage,
          documentContext: ctxToUse,
          history: baseHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        },
        (chunk) => {
          accumulated += chunk;
          streamingTextRef.current = accumulated;
          setStreamingReply(accumulated);

          if (streamSave && !controller.signal.aborted) {
            const now = Date.now();
            if (now - lastPartialSaveAt >= STREAM_SAVE_INTERVAL_MS && accumulated.trim()) {
              lastPartialSaveAt = now;
              const snapshot = accumulated;
              const s = streamSave;
              s.saveChain = s.saveChain
                .then(() => s.ensureConvPromise)
                .then(async (conv) => {
                  if (!conv || !streamingLocalRef.current) return;
                  await persistAssistantMessage(
                    s.ownerId,
                    s.convId,
                    s.assistantMsgId,
                    snapshot,
                    s.language,
                    'streaming',
                    s.orderIndex,
                  );
                })
                .catch(() => {
                  // non-blocking during streaming
                });
            }
          }
        },
        controller.signal,
      );

      if (!controller.signal.aborted && accumulated.trim()) {
        const finalMsg: ChatMessage = {
          id: assistantMsgId,
          role: 'assistant',
          content: accumulated,
          language: targetLanguage,
          status: 'complete',
          orderIndex: assistantOrderIndex,
          timestamp: Date.now(),
        };
        setMessages([...nextHistory, finalMsg, ...(options?.trailingAfterAssistant || [])]);

        if (streamSave) {
          const s = streamSave;
          const finalText = accumulated;
          s.saveChain = s.saveChain
            .then(() => s.ensureConvPromise)
            .then(async (conv) => {
              if (!conv) return;
              await persistAssistantMessage(
                s.ownerId,
                s.convId,
                s.assistantMsgId,
                finalText,
                s.language,
                'complete',
                s.orderIndex,
              );
              await updateConversationProgress({
                ownerId: s.ownerId,
                conversationId: s.convId,
                title: s.title,
                lastMessagePreview: finalText,
                searchText: appendSearchText(s.searchText, finalText, s.title),
                language: s.language,
                documentContextTitle: s.docContextTitle,
                messageCount: s.messageCount,
              });
              setSyncError('');
            })
            .catch(() => {
              setSyncError('Generated reply is visible here, but could not sync to your account.');
            });
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;

      if (accumulated.trim()) {
        const partialMsg: ChatMessage = {
          id: assistantMsgId,
          role: 'assistant',
          content: accumulated,
          language: targetLanguage,
          status: 'incomplete',
          orderIndex: assistantOrderIndex,
          timestamp: Date.now(),
        };
        setMessages([...nextHistory, partialMsg, ...(options?.trailingAfterAssistant || [])]);

        if (streamSave) {
          const s = streamSave;
          const partialText = accumulated;
          s.saveChain = s.saveChain
            .then(() => s.ensureConvPromise)
            .then(async (conv) => {
              if (!conv) return;
              await persistAssistantMessage(
                s.ownerId,
                s.convId,
                s.assistantMsgId,
                partialText,
                s.language,
                'incomplete',
                s.orderIndex,
              );
              await updateConversationProgress({
                ownerId: s.ownerId,
                conversationId: s.convId,
                title: s.title,
                lastMessagePreview: partialText,
                searchText: appendSearchText(s.searchText, partialText, s.title),
                language: s.language,
                documentContextTitle: s.docContextTitle,
                messageCount: s.messageCount,
              });
            })
            .catch(() => {
              setSyncError('Partial reply is visible here, but could not sync right now.');
            });
        }
      } else if (options?.replaceAssistantMsg) {
        // Keep the existing assistant message marked failed so retry can update in place
        const failedMsg: ChatMessage = {
          ...options.replaceAssistantMsg,
          status: 'failed',
        };
        setMessages([...nextHistory, failedMsg, ...(options?.trailingAfterAssistant || [])]);
        if (streamSave) {
          const s = streamSave;
          void s.saveChain
            .then(() => s.ensureConvPromise)
            .then(async (conv) => {
              if (!conv) return;
              await persistAssistantMessage(
                s.ownerId,
                s.convId,
                s.assistantMsgId,
                failedMsg.content,
                s.language,
                'failed',
                s.orderIndex,
              );
            })
            .catch(() => {
              // ignore non-blocking status update failure
            });
        }
      }

      setLastFailedContext({ question: q, userMsg, earlierHistory: baseHistory });
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (activeStreamSaveRef.current === streamSave) {
        activeStreamSaveRef.current = null;
      }
      streamingLocalRef.current = false;
      streamingTextRef.current = '';
      setStreamingReply('');
      setLoading(false);
    }
  };

  const handleRegenerate = (assistantIndex: number) => {
    if (loading) return;
    const prevUserIndex = assistantIndex - 1;
    const prevUserMsg = messages[prevUserIndex];
    const targetAssistantMsg = messages[assistantIndex];
    if (prevUserIndex < 0 || prevUserMsg?.role !== 'user' || !targetAssistantMsg) return;

    const earlierHistory = messages.slice(0, prevUserIndex);
    const trailingAfterAssistant = messages.slice(assistantIndex + 1);
    void sendMessage(prevUserMsg.content, undefined, earlierHistory, {
      reuseUserMsg: prevUserMsg,
      replaceAssistantMsg: targetAssistantMsg,
      trailingAfterAssistant,
    });
  };

  const handleSend = (e?: FormEvent) => {
    e?.preventDefault();
    void sendMessage(input);
  };

  // Handle incoming context/question from other tools (Document Explainer, Ask Your Doc, etc.)
  useEffect(() => {
    if (handledStateRef.current) return;
    const state = location.state as ChatLocationState | null;
    if (!state || (!state.question && !state.context)) return;
    handledStateRef.current = true;
    if (state.context) {
      setPreloadedContext(state.context);
    }
    navigate(location.pathname, { replace: true, state: null });
    if (state.question?.trim()) {
      void sendMessage(state.question, state.context, []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  return (
    <div className="relative flex h-[calc(100dvh-3.5rem)] lg:h-[calc(100dvh-4rem)] overflow-hidden bg-[#F7F8FC] dark:bg-[#151622]">
      {/* Desktop Collapsible Chat History Sidebar */}
      {desktopHistoryOpen && (
        <aside className="hidden lg:flex w-[272px] shrink-0 flex-col border-r border-[#E8E9F1] bg-white dark:border-[#2D3048] dark:bg-[#191B2B]">
          <ChatHistoryPanel
            signedIn={Boolean(user)}
            conversations={conversations}
            activeConversationId={activeConversationId}
            loading={loadingConversations}
            hasMore={hasMore}
            loadingMore={loadingMore}
            historyEnabled={historyEnabled}
            savingSetting={savingSetting}
            syncError={syncError}
            onSelectConversation={handleSelectConversation}
            onNewChat={handleNewChat}
            onLoadMore={() => void handleLoadMore()}
            onRename={handleRenameConversation}
            onTogglePin={handleTogglePin}
            onToggleArchive={handleToggleArchive}
            onDelete={handleDeleteConversation}
            onDeleteAll={handleDeleteAll}
            onToggleHistoryEnabled={handleToggleHistoryEnabled}
            onRequestSignIn={onOpenAuth ? () => onOpenAuth('signin') : undefined}
          />
        </aside>
      )}

      {/* Main Chat Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Compact Chat Toolbar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E8E9F1] bg-white px-3 py-2 sm:px-5 sm:py-2.5 dark:border-[#2D3048] dark:bg-[#191B2B]">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setDesktopHistoryOpen((v) => !v)}
              aria-label={desktopHistoryOpen ? 'Hide chat history sidebar' : 'Show chat history sidebar'}
              title={desktopHistoryOpen ? 'Hide chat history' : 'Show chat history'}
              className={`hidden lg:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                desktopHistoryOpen
                  ? 'border-[#6655E8]/40 bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#B9B0FC]'
                  : 'border-[#E8E9F1] bg-white text-[#4B5268] hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#C5C9DC]'
              }`}
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            <h1 className="min-w-0 flex-1 font-display text-sm sm:text-base font-bold text-[#20243A] dark:text-white truncate">
              {activeConversation?.title || 'AI Chat'}
            </h1>

            {effectiveContext && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#6655E8]/25 bg-[#F0EEFE] px-2.5 py-0.5 text-[11px] font-semibold text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#B9B0FC] max-w-[220px]">
                <FileText className="h-3 w-3 shrink-0" />
                <span className="truncate">{effectiveContext.title}</span>
                {!activeDoc && (
                  <button
                    type="button"
                    onClick={() => setPreloadedContext(null)}
                    aria-label="Clear context"
                    className="hover:opacity-70 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <label className="inline-flex h-8 sm:h-9 items-center gap-1 rounded-lg border border-[#E8E9F1] bg-[#F7F8FC] px-1.5 sm:px-2 text-xs dark:border-[#2D3048] dark:bg-[#202235]">
              <Globe2 className="h-3.5 w-3.5 shrink-0 text-[#6655E8] dark:text-[#A599FA]" />
              <select
                aria-label="Response language"
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="max-w-[66px] sm:max-w-none bg-transparent font-medium text-[#20243A] focus:outline-none dark:text-white"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-white dark:bg-[#202235]">
                    {l.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label="Open chat history"
              title="Chat history"
              className="lg:hidden inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-[#E8E9F1] bg-white text-xs font-semibold text-[#4B5268] hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#C5C9DC] cursor-pointer"
            >
              <History className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setPanelOpen((v) => !v)}
              aria-label="Toggle document context"
              className={`inline-flex h-8 w-8 sm:h-9 sm:w-auto items-center justify-center gap-1.5 rounded-lg border sm:px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                panelOpen
                  ? 'border-[#6655E8] bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#B9B0FC]'
                  : 'border-[#E8E9F1] bg-white text-[#4B5268] hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#C5C9DC]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Context</span>
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Start new chat"
              title="New chat"
              className="inline-flex h-8 w-8 sm:h-9 sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-[#E8E9F1] bg-white sm:px-2.5 text-xs font-semibold text-[#4B5268] hover:border-[#6655E8]/40 hover:text-[#20243A] dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#C5C9DC] dark:hover:text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New chat</span>
            </button>
          </div>
        </div>

        {/* Active Document Context Chip (mobile only) */}
        {effectiveContext && (
          <div className="flex sm:hidden shrink-0 items-center justify-between gap-2 border-b border-[#6655E8]/15 bg-[#F0EEFE]/70 px-3 py-1.5 text-[11px] font-semibold text-[#6655E8] dark:bg-[#6655E8]/15 dark:text-[#B9B0FC]">
            <span className="flex min-w-0 items-center gap-1.5">
              <FileText className="h-3 w-3 shrink-0" />
              <span className="truncate">{effectiveContext.title}</span>
            </span>
            {!activeDoc && (
              <button
                type="button"
                onClick={() => setPreloadedContext(null)}
                aria-label="Clear context"
                className="p-1 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Non-blocking notices */}
        {conversationNotice && (
          <div className="shrink-0 flex items-center justify-between gap-2 border-b border-amber-300/60 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/35 dark:text-amber-200">
            <span>{conversationNotice}</span>
            <button
              type="button"
              onClick={() => setConversationNotice('')}
              aria-label="Dismiss notice"
              className="p-1 hover:opacity-75 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {syncError && !desktopHistoryOpen && (
          <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#DC4545]/25 bg-[#DC4545]/8 px-4 py-2 text-xs text-[#B42323] dark:text-[#FCA5A5]">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError('')}
              aria-label="Dismiss sync notice"
              className="p-1 hover:opacity-75 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Collapsible Document Context Bar */}
        {panelOpen && (
          <div className="shrink-0 border-b border-[#E8E9F1] bg-white px-4 py-3 sm:px-6 dark:border-[#2D3048] dark:bg-[#1A1C2C]">
            <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[220px]">
                <label className="block text-[11px] font-semibold text-[#6B7280] dark:text-[#9EA3B8] mb-1">
                  Ground answers in a saved document (optional)
                </label>
                <select
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="form-field !py-1.5 !text-xs"
                >
                  <option value="">General conversation (no document)</option>
                  {savedDocs.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title}
                    </option>
                  ))}
                </select>
              </div>
              {activeConversation && (
                <button
                  type="button"
                  onClick={() => void handleDeleteConversation(activeConversation)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#DC4545] hover:bg-[#DC4545]/10 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete conversation
                </button>
              )}
            </div>
          </div>
        )}

        {/* Centered Messages Stream */}
        <div
          ref={scrollContainerRef}
          className="um-scroll flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 sm:py-6"
        >
          <div className="mx-auto max-w-3xl space-y-6">
            {loadingConversation ? (
              <div className="flex items-center justify-center gap-2 py-20 text-sm text-[#6B7280] dark:text-[#9EA3B8]">
                <Loader2 className="h-5 w-5 animate-spin text-[#6655E8]" />
                Loading conversation…
              </div>
            ) : messages.length === 0 && !loading ? (
              <div className="flex flex-col items-center justify-center py-10 sm:py-16 text-center space-y-6">
                <div className="space-y-2 max-w-lg">
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
                    {effectiveContext
                      ? `Ask about "${effectiveContext.title}"`
                      : 'What would you like to understand?'}
                  </h2>
                  <p className="text-sm text-[#6B7280] dark:text-[#9EA3B8]">
                    Get clear, structured explanations in {targetLanguage}.
                    {user
                      ? historyEnabled
                        ? ' Conversations save automatically and sync across your devices.'
                        : ' Saving new chats is currently paused in Chat History settings.'
                      : ' Sign in to save conversations and sync across devices.'}
                  </p>
                </div>

                <div className="grid w-full gap-2.5 sm:grid-cols-2">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-xl border border-[#E8E9F1] bg-white p-3.5 text-left text-xs sm:text-sm font-medium text-[#20243A] hover:border-[#6655E8]/45 hover:bg-[#F0EEFE]/40 dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#E2E4F0] dark:hover:border-[#8B7CF6]/50 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) =>
                m.role === 'user' ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[88%] sm:max-w-[82%] rounded-2xl rounded-br-md bg-[#6655E8] px-3.5 py-2.5 sm:px-4 sm:py-3 text-[14px] leading-relaxed text-white whitespace-pre-wrap break-words shadow-sm">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="space-y-2">
                    <div className="rounded-2xl border border-[#E8E9F1] bg-white px-4 py-3.5 sm:px-5 sm:py-4 text-[14px] leading-[1.7] text-[#20243A] whitespace-pre-wrap break-words dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#F3F4FA]">
                      {m.content}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 px-1">
                      {m.status === 'incomplete' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                          Incomplete response
                        </span>
                      )}
                      {m.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#DC4545]/10 px-2 py-0.5 text-[11px] font-medium text-[#B42323] dark:text-[#FCA5A5]">
                          Failed to complete
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopy(m.id, m.content)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#6B7280] hover:border-[#E8E9F1] hover:bg-white hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:border-[#2D3048] dark:hover:bg-[#202235] dark:hover:text-white cursor-pointer"
                      >
                        {copiedId === m.id ? (
                          <Check className="h-3.5 w-3.5 text-[#16A37A]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === m.id ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleListen(m)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#6B7280] hover:border-[#E8E9F1] hover:bg-white hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:border-[#2D3048] dark:hover:bg-[#202235] dark:hover:text-white cursor-pointer"
                      >
                        {speakingId === m.id ? (
                          <VolumeX className="h-3.5 w-3.5 text-[#6655E8]" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                        {speakingId === m.id ? 'Stop' : 'Listen'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegenerate(idx)}
                        disabled={loading}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#6B7280] hover:border-[#E8E9F1] hover:bg-white hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:border-[#2D3048] dark:hover:bg-[#202235] dark:hover:text-white cursor-pointer disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </button>
                      {user && (
                        <button
                          type="button"
                          onClick={() => void handleSaveReply(m)}
                          disabled={Boolean(savedIds[m.id])}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#6B7280] hover:border-[#E8E9F1] hover:bg-white hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:border-[#2D3048] dark:hover:bg-[#202235] dark:hover:text-white cursor-pointer disabled:opacity-70"
                        >
                          {savedIds[m.id] ? (
                            <Check className="h-3.5 w-3.5 text-[#16A37A]" />
                          ) : (
                            <Bookmark className="h-3.5 w-3.5" />
                          )}
                          {savedIds[m.id] ? 'Saved' : 'Save'}
                        </button>
                      )}
                    </div>
                  </div>
                ),
              )
            )}

            {loading && (
              <div className="space-y-2">
                {streamingReply ? (
                  <div className="min-w-0 rounded-2xl border border-[#E8E9F1] bg-white px-4 py-3.5 sm:px-5 sm:py-4 text-[14px] leading-[1.7] text-[#20243A] whitespace-pre-wrap break-words dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#F3F4FA]">
                    {streamingReply}
                    <span
                      aria-hidden="true"
                      className="ml-0.5 inline-block h-4 w-[2px] align-middle bg-[#6655E8] animate-pulse"
                    />
                  </div>
                ) : (
                  <div
                    role="status"
                    aria-label="Assistant is thinking"
                    className="inline-flex items-center gap-2 rounded-2xl border border-[#E8E9F1] bg-white px-4 py-3 text-xs font-medium text-[#6B7280] dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#9EA3B8]"
                  >
                    <span className="inline-flex gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#6655E8] animate-bounce [animation-delay:0ms]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#8B7CF6] animate-bounce [animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#6655E8] animate-bounce [animation-delay:300ms]" />
                    </span>
                    Thinking…
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DC4545]/25 bg-[#DC4545]/8 p-3.5 text-xs text-[#B42323] dark:text-[#FCA5A5]">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
                {lastFailedContext && !loading && (
                  <button
                    type="button"
                    onClick={() =>
                      void sendMessage(
                        lastFailedContext.question,
                        undefined,
                        lastFailedContext.earlierHistory,
                        { reuseUserMsg: lastFailedContext.userMsg },
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#DC4545] px-2.5 py-1.5 font-semibold text-white shrink-0 hover:opacity-90 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Fixed Bottom Composer (Safe-area aware for iOS & Android keyboards) */}
        <div className="shrink-0 border-t border-[#E8E9F1] bg-white px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3 dark:border-[#2D3048] dark:bg-[#191B2B]">
          <form
            onSubmit={handleSend}
            className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-[#E8E9F1] bg-[#F7F8FC] p-1.5 focus-within:border-[#6655E8] focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(102,85,232,0.12)] dark:border-[#2D3048] dark:bg-[#151622] dark:focus-within:bg-[#202235] transition-all"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask anything in ${targetLanguage}…`}
              maxLength={2500}
              className="min-w-0 flex-1 bg-transparent px-3 py-2 text-base sm:text-sm text-[#20243A] placeholder:text-[#6B7280] focus:outline-none dark:text-white dark:placeholder:text-[#9EA3B8]"
            />
            {loading ? (
              <button
                type="button"
                onClick={handleStop}
                className="btn-secondary !min-h-[42px] !py-2 !px-3.5 sm:!px-4 !text-xs shrink-0"
                aria-label="Stop generating"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="btn-primary !min-h-[42px] !py-2 !px-3.5 sm:!px-4 !text-xs shrink-0"
                aria-label="Send message"
              >
                <Send className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Mobile Chat History Slide-Over Drawer */}
      {mobileHistoryOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Chat history"
        >
          <div
            className="absolute inset-0 bg-[#151622]/55 backdrop-blur-[2px]"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <aside className="relative h-[100dvh] w-[310px] max-w-[90vw] border-l border-[#E8E9F1] bg-white shadow-2xl dark:border-[#2D3048] dark:bg-[#191B2B]">
            <ChatHistoryPanel
              signedIn={Boolean(user)}
              conversations={conversations}
              activeConversationId={activeConversationId}
              loading={loadingConversations}
              hasMore={hasMore}
              loadingMore={loadingMore}
              historyEnabled={historyEnabled}
              savingSetting={savingSetting}
              syncError={syncError}
              onSelectConversation={handleSelectConversation}
              onNewChat={handleNewChat}
              onLoadMore={() => void handleLoadMore()}
              onRename={handleRenameConversation}
              onTogglePin={handleTogglePin}
              onToggleArchive={handleToggleArchive}
              onDelete={handleDeleteConversation}
              onDeleteAll={handleDeleteAll}
              onToggleHistoryEnabled={handleToggleHistoryEnabled}
              onCloseMobile={() => setMobileHistoryOpen(false)}
              onRequestSignIn={onOpenAuth ? () => onOpenAuth('signin') : undefined}
              isMobileDrawer
            />
          </aside>
        </div>
      )}
    </div>
  );
}
