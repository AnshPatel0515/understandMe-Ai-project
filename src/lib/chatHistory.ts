import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getUserPreferences, saveUserPreferences } from './db';
import type {
  ChatMessage,
  ChatMessageStatus,
  ConversationDoc,
  ConversationMessageDoc,
} from '../types';

export const CONVERSATION_PAGE_SIZE = 25;
export const CONVERSATION_LIVE_LIMIT = 30;
export const MESSAGE_LOAD_LIMIT = 120;

export function makeSafeChatId(prefix: 'conv' | 'msg'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}

export function timestampToMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'object' && 'seconds' in value && typeof (value as { seconds: number }).seconds === 'number') {
    return (value as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function formatRelativeActivity(value: unknown): string {
  const ms = timestampToMillis(value);
  if (!ms) return 'Just now';
  const diffMs = Date.now() - ms;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export type DateBucket = 'Pinned' | 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Previous 30 Days' | 'Older';

export const DATE_BUCKET_ORDER: DateBucket[] = [
  'Pinned',
  'Today',
  'Yesterday',
  'Previous 7 Days',
  'Previous 30 Days',
  'Older',
];

export function getConversationBucket(conv: ConversationDoc): DateBucket {
  if (conv.pinned && !conv.archived) return 'Pinned';
  const ms = timestampToMillis(conv.updatedAt) || timestampToMillis(conv.createdAt);
  if (!ms) return 'Today';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const sevenDaysAgo = startOfToday - 7 * 86400000;
  const thirtyDaysAgo = startOfToday - 30 * 86400000;

  if (ms >= startOfToday) return 'Today';
  if (ms >= startOfYesterday) return 'Yesterday';
  if (ms >= sevenDaysAgo) return 'Previous 7 Days';
  if (ms >= thirtyDaysAgo) return 'Previous 30 Days';
  return 'Older';
}

export function groupConversationsByDate(
  conversations: ConversationDoc[],
): Array<{ bucket: DateBucket; items: ConversationDoc[] }> {
  const map = new Map<DateBucket, ConversationDoc[]>();
  DATE_BUCKET_ORDER.forEach((b) => map.set(b, []));

  conversations.forEach((c) => {
    const bucket = getConversationBucket(c);
    map.get(bucket)?.push(c);
  });

  return DATE_BUCKET_ORDER.map((bucket) => ({
    bucket,
    items: map.get(bucket) || [],
  })).filter((g) => g.items.length > 0);
}

/**
 * Generates a short, meaningful chat title from the user's first prompt.
 * Works across English, Hindi, Gujarati, and other Unicode scripts.
 */
export function generateConversationTitle(firstMessage: string, contextTitle?: string): string {
  const raw = firstMessage.replace(/\s+/g, ' ').trim();
  if (!raw) {
    return contextTitle ? contextTitle.slice(0, 48).trim() : 'New Conversation';
  }

  let cleaned = raw
    .replace(/^(can you please|could you please|please|can you|could you|help me|tell me about|i want to|how do i|what is|explain to me|explain)\s+/i, '')
    .replace(/[.?!,:;]+$/g, '')
    .trim();

  if (!cleaned || cleaned.length < 3) {
    cleaned = raw.replace(/[.?!,:;]+$/g, '').trim();
  }

  const words = cleaned.split(' ').filter(Boolean);
  let title = words.slice(0, 6).join(' ');
  if (title.length > 52) {
    title = title.slice(0, 52).trim();
    const lastSpace = title.lastIndexOf(' ');
    if (lastSpace > 20) title = title.slice(0, lastSpace);
  }

  // Apply gentle Title Case only to pure ASCII words so Gujarati/Hindi stay exact
  if (/^[\x00-\x7F]+$/.test(title)) {
    const minor = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'for', 'on', 'with', 'at', 'by']);
    title = title
      .split(' ')
      .map((w, i) => {
        if (w === w.toUpperCase() && w.length >= 2 && w.length <= 5) return w; // preserve acronyms like PDF, AI, ML
        const lower = w.toLowerCase();
        if (i > 0 && minor.has(lower)) return lower;
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(' ');
  }

  return title.slice(0, 120) || 'Conversation';
}

export function appendSearchText(existingText: string, addition: string, title?: string): string {
  const cleanAdd = addition.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 320);
  const base = existingText.trim().toLowerCase();
  const parts: string[] = [];
  if (title) parts.push(title.trim().toLowerCase());
  if (cleanAdd && !base.includes(cleanAdd)) parts.push(cleanAdd);
  if (base) parts.push(base);
  return parts.join(' ').slice(0, 2000);
}

// ---------- Chat History Preference ----------

export async function getChatHistoryEnabled(ownerId: string): Promise<boolean> {
  try {
    const prefs = await getUserPreferences(ownerId);
    return prefs?.chatHistoryEnabled !== false;
  } catch {
    return true;
  }
}

export async function setChatHistoryEnabled(ownerId: string, enabled: boolean): Promise<void> {
  const existing = await getUserPreferences(ownerId).catch(() => null);
  await saveUserPreferences(ownerId, {
    personalizationEnabled: existing?.personalizationEnabled ?? true,
    preferredComplexity: existing?.preferredComplexity ?? 'simple',
    learningGoal: existing?.learningGoal ?? '',
    favoriteTools: existing?.favoriteTools ?? [],
    recentTools: existing?.recentTools ?? [],
    chatHistoryEnabled: enabled,
  });
}

// ---------- Conversation CRUD & Live Sync ----------

export async function createConversation(params: {
  ownerId: string;
  title: string;
  language: string;
  documentContextTitle?: string;
  firstMessagePreview: string;
  conversationId?: string;
}): Promise<ConversationDoc> {
  const id = params.conversationId || makeSafeChatId('conv');
  const path = `users/${params.ownerId}/conversations/${id}`;
  const cleanTitle = (params.title.trim() || 'New Conversation').slice(0, 120);
  const preview = params.firstMessagePreview.replace(/\s+/g, ' ').trim().slice(0, 240);
  const searchText = appendSearchText('', preview, cleanTitle);

  const payload = {
    id,
    ownerId: params.ownerId,
    title: cleanTitle,
    lastMessagePreview: preview,
    searchText,
    language: (params.language.trim() || 'English').slice(0, 60),
    documentContextTitle: (params.documentContextTitle || '').trim().slice(0, 240),
    pinned: false,
    archived: false,
    messageCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.ownerId, 'conversations', id), payload);
    return { ...payload, createdAt: Date.now(), updatedAt: Date.now() } as ConversationDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getConversation(
  ownerId: string,
  conversationId: string,
): Promise<ConversationDoc | null> {
  const path = `users/${ownerId}/conversations/${conversationId}`;
  try {
    const snap = await getDoc(doc(db, 'users', ownerId, 'conversations', conversationId));
    return snap.exists() ? (snap.data() as ConversationDoc) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeConversations(
  ownerId: string,
  onChange: (conversations: ConversationDoc[], lastCursor: QueryDocumentSnapshot<DocumentData> | null, hasMore: boolean) => void,
  onError?: (err: unknown) => void,
  maxItems = CONVERSATION_LIVE_LIMIT,
): () => void {
  const path = `users/${ownerId}/conversations`;
  const q = query(
    collection(db, 'users', ownerId, 'conversations'),
    where('ownerId', '==', ownerId),
    orderBy('updatedAt', 'desc'),
    limit(maxItems),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ConversationDoc);
      const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
      onChange(list, lastDoc, snap.docs.length === maxItems);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // surfaced through onError callback so UI stays usable
      }
    },
  );
}

export async function loadMoreConversations(
  ownerId: string,
  afterDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize = CONVERSATION_PAGE_SIZE,
): Promise<{
  items: ConversationDoc[];
  lastCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const path = `users/${ownerId}/conversations`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'conversations'),
      where('ownerId', '==', ownerId),
      orderBy('updatedAt', 'desc'),
      startAfter(afterDoc),
      limit(pageSize),
    );
    const snap = await getDocs(q);
    return {
      items: snap.docs.map((d) => d.data() as ConversationDoc),
      lastCursor: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listRecentConversations(ownerId: string, maxItems = 6): Promise<ConversationDoc[]> {
  const path = `users/${ownerId}/conversations`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'conversations'),
      where('ownerId', '==', ownerId),
      orderBy('updatedAt', 'desc'),
      limit(maxItems),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ConversationDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateConversationProgress(params: {
  ownerId: string;
  conversationId: string;
  title: string;
  lastMessagePreview: string;
  searchText: string;
  language: string;
  documentContextTitle?: string;
  messageCount: number;
}): Promise<void> {
  const path = `users/${params.ownerId}/conversations/${params.conversationId}`;
  try {
    await updateDoc(doc(db, 'users', params.ownerId, 'conversations', params.conversationId), {
      title: (params.title.trim() || 'Conversation').slice(0, 120),
      lastMessagePreview: params.lastMessagePreview.replace(/\s+/g, ' ').trim().slice(0, 240),
      searchText: params.searchText.slice(0, 2000),
      language: (params.language.trim() || 'English').slice(0, 60),
      documentContextTitle: (params.documentContextTitle || '').trim().slice(0, 240),
      messageCount: Math.max(0, Math.min(10000, params.messageCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renameConversation(
  ownerId: string,
  conversationId: string,
  nextTitle: string,
  existingSearchText = '',
): Promise<void> {
  const path = `users/${ownerId}/conversations/${conversationId}`;
  const cleanTitle = nextTitle.trim().slice(0, 120);
  if (!cleanTitle) return;
  try {
    await updateDoc(doc(db, 'users', ownerId, 'conversations', conversationId), {
      title: cleanTitle,
      searchText: appendSearchText(existingSearchText, '', cleanTitle),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setConversationPinned(
  ownerId: string,
  conversationId: string,
  pinned: boolean,
): Promise<void> {
  const path = `users/${ownerId}/conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'users', ownerId, 'conversations', conversationId), {
      pinned: Boolean(pinned),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Always pass explicit boolean for pinned so Firestore never receives undefined
export async function toggleConversationArchive(
  ownerId: string,
  conversationId: string,
  archived: boolean,
  currentPinned: boolean,
): Promise<void> {
  const path = `users/${ownerId}/conversations/${conversationId}`;
  try {
    await updateDoc(doc(db, 'users', ownerId, 'conversations', conversationId), {
      archived: Boolean(archived),
      pinned: archived ? false : currentPinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteConversationWithMessages(
  ownerId: string,
  conversationId: string,
): Promise<void> {
  const basePath = `users/${ownerId}/conversations/${conversationId}`;
  try {
    const msgsRef = collection(db, 'users', ownerId, 'conversations', conversationId, 'messages');
    const q = query(msgsRef, where('ownerId', '==', ownerId), limit(400));
    const snap = await getDocs(q);

    // Delete in batches of 400 (Firestore max 500 per batch)
    let remaining = snap.docs;
    while (remaining.length > 0) {
      const batch = writeBatch(db);
      const chunk = remaining.slice(0, 400);
      chunk.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      if (chunk.length === 400) {
        const nextSnap = await getDocs(q);
        remaining = nextSnap.docs;
      } else {
        remaining = [];
      }
    }

    await deleteDoc(doc(db, 'users', ownerId, 'conversations', conversationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, basePath);
  }
}

export async function deleteAllConversations(ownerId: string): Promise<number> {
  const colRef = collection(db, 'users', ownerId, 'conversations');
  let deletedCount = 0;
  while (true) {
    const snap = await getDocs(query(colRef, where('ownerId', '==', ownerId), limit(50)));
    if (snap.empty) break;
    for (const d of snap.docs) {
      await deleteConversationWithMessages(ownerId, d.id);
      deletedCount += 1;
    }
    if (snap.docs.length < 50) break;
  }
  return deletedCount;
}

// ---------- Conversation Messages Subcollection ----------

export async function saveConversationMessage(params: {
  ownerId: string;
  conversationId: string;
  messageId: string;
  role: 'user' | 'assistant';
  content: string;
  language: string;
  status: ChatMessageStatus;
  orderIndex: number;
}): Promise<void> {
  const path = `users/${params.ownerId}/conversations/${params.conversationId}/messages/${params.messageId}`;
  const cleanContent = params.content.slice(0, 40000);
  try {
    await setDoc(
      doc(db, 'users', params.ownerId, 'conversations', params.conversationId, 'messages', params.messageId),
      {
        id: params.messageId,
        conversationId: params.conversationId,
        ownerId: params.ownerId,
        role: params.role,
        content: cleanContent,
        language: (params.language.trim() || 'English').slice(0, 60),
        status: params.status,
        orderIndex: Math.max(0, Math.min(100000, params.orderIndex)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateConversationMessage(params: {
  ownerId: string;
  conversationId: string;
  messageId: string;
  content: string;
  status: ChatMessageStatus;
  language: string;
}): Promise<void> {
  const path = `users/${params.ownerId}/conversations/${params.conversationId}/messages/${params.messageId}`;
  try {
    await updateDoc(
      doc(db, 'users', params.ownerId, 'conversations', params.conversationId, 'messages', params.messageId),
      {
        content: params.content.slice(0, 40000),
        status: params.status,
        language: (params.language.trim() || 'English').slice(0, 60),
        updatedAt: serverTimestamp(),
      },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeConversationMessages(
  ownerId: string,
  conversationId: string,
  onChange: (messages: ChatMessage[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = `users/${ownerId}/conversations/${conversationId}/messages`;
  const q = query(
    collection(db, 'users', ownerId, 'conversations', conversationId, 'messages'),
    where('ownerId', '==', ownerId),
    orderBy('orderIndex', 'asc'),
    limit(MESSAGE_LOAD_LIMIT),
  );
  return onSnapshot(
    q,
    (snap) => {
      const msgs: ChatMessage[] = snap.docs.map((d) => {
        const data = d.data() as ConversationMessageDoc;
        return {
          id: data.id,
          role: data.role,
          content: data.content,
          language: data.language,
          status: data.status,
          orderIndex: data.orderIndex,
          timestamp: timestampToMillis(data.createdAt) || Date.now(),
        };
      });
      onChange(msgs);
    },
    (error) => {
      if (onError) onError(error);
    },
  );
}

export async function loadConversationMessages(
  ownerId: string,
  conversationId: string,
): Promise<ChatMessage[]> {
  const path = `users/${ownerId}/conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'users', ownerId, 'conversations', conversationId, 'messages'),
      where('ownerId', '==', ownerId),
      orderBy('orderIndex', 'asc'),
      limit(MESSAGE_LOAD_LIMIT),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as ConversationMessageDoc;
      return {
        id: data.id,
        role: data.role,
        content: data.content,
        language: data.language,
        status: data.status,
        orderIndex: data.orderIndex,
        timestamp: timestampToMillis(data.createdAt) || Date.now(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
