import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  Edit3,
  Link2,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatRelativeActivity,
  groupConversationsByDate,
} from '../lib/chatHistory';
import type { ConversationDoc } from '../types';

interface ChatHistoryPanelProps {
  signedIn: boolean;
  conversations: ConversationDoc[];
  activeConversationId: string | null;
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  historyEnabled: boolean;
  savingSetting: boolean;
  syncError: string;
  onSelectConversation: (conv: ConversationDoc) => void;
  onNewChat: () => void;
  onLoadMore: () => void;
  onRename: (conv: ConversationDoc, nextTitle: string) => Promise<void>;
  onTogglePin: (conv: ConversationDoc) => Promise<void>;
  onToggleArchive: (conv: ConversationDoc) => Promise<void>;
  onDelete: (conv: ConversationDoc) => Promise<void>;
  onDeleteAll: () => Promise<void>;
  onToggleHistoryEnabled: (enabled: boolean) => Promise<void>;
  onCloseMobile?: () => void;
  onRequestSignIn?: () => void;
  isMobileDrawer?: boolean;
}

export function ChatHistoryPanel({
  signedIn,
  conversations,
  activeConversationId,
  loading,
  hasMore,
  loadingMore,
  historyEnabled,
  savingSetting,
  syncError,
  onSelectConversation,
  onNewChat,
  onLoadMore,
  onRename,
  onTogglePin,
  onToggleArchive,
  onDelete,
  onDeleteAll,
  onToggleHistoryEnabled,
  onCloseMobile,
  onRequestSignIn,
  isMobileDrawer = false,
}: ChatHistoryPanelProps) {
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  const [renameTarget, setRenameTarget] = useState<ConversationDoc | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ConversationDoc | null>(null);
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    if (openMenuId) {
      document.addEventListener('mousedown', onPointerDown);
    }
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [openMenuId]);

  const archivedCount = useMemo(
    () => conversations.filter((c) => c.archived).length,
    [conversations],
  );

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (view === 'archived' ? !c.archived : c.archived) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q) ||
        (c.searchText || '').toLowerCase().includes(q) ||
        (c.documentContextTitle || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, view, search]);

  const grouped = useMemo(
    () => groupConversationsByDate(filteredConversations),
    [filteredConversations],
  );

  const handleCopyPrivateLink = async (conv: ConversationDoc) => {
    const url = `${window.location.origin}/chat/${conv.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLinkId(conv.id);
      window.setTimeout(() => setCopiedLinkId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
    setOpenMenuId(null);
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameDraft.trim()) return;
    setBusyId(renameTarget.id);
    try {
      await onRename(renameTarget, renameDraft.trim());
      setRenameTarget(null);
      setRenameDraft('');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await onDelete(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteAll = async () => {
    setDeletingAll(true);
    try {
      await onDeleteAll();
      setConfirmDeleteAllOpen(false);
      setSettingsOpen(false);
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <div
      className={`flex h-full flex-col bg-white dark:bg-[#191B2B] ${
        isMobileDrawer ? 'pt-safe pb-safe' : ''
      }`}
    >
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#E8E9F1] px-3.5 dark:border-[#2D3048]">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="h-4 w-4 text-[#6655E8] dark:text-[#A599FA] shrink-0" />
          <span className="font-display text-sm font-bold text-[#20243A] dark:text-white truncate">
            Chat History
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {signedIn && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Chat history settings"
              title="Chat history settings"
              className={`flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4FA] hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:bg-[#272A40] dark:hover:text-white cursor-pointer ${
                isMobileDrawer ? 'h-10 w-10' : 'h-8 w-8'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close chat history"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4FA] dark:text-[#9EA3B8] dark:hover:bg-[#272A40] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* New Chat & Search */}
      <div className="shrink-0 space-y-2.5 p-3 border-b border-[#E8E9F1] dark:border-[#2D3048]">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile?.();
          }}
          className="btn-primary w-full min-h-[40px] justify-center !py-2 !text-xs"
        >
          <Plus className="h-4 w-4" />
          New Chat
        </button>

        {signedIn && (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280] dark:text-[#9EA3B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search titles & messages…"
                aria-label="Search chat history"
                className="w-full min-h-[38px] rounded-lg border border-[#E8E9F1] bg-[#F7F8FC] py-1.5 pl-8 pr-2.5 text-base sm:text-xs text-[#20243A] placeholder:text-[#6B7280] focus:border-[#6655E8] focus:bg-white focus:outline-none dark:border-[#2D3048] dark:bg-[#151622] dark:text-[#F3F4FA] dark:placeholder:text-[#9EA3B8] dark:focus:bg-[#202235]"
              />
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F7F8FC] p-0.5 dark:bg-[#151622]">
              <button
                type="button"
                onClick={() => setView('active')}
                className={`min-h-[32px] rounded-md px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  view === 'active'
                    ? 'bg-white text-[#20243A] shadow-xs dark:bg-[#24273C] dark:text-white'
                    : 'text-[#6B7280] hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:text-white'
                }`}
              >
                Chats
              </button>
              <button
                type="button"
                onClick={() => setView('archived')}
                className={`min-h-[32px] rounded-md px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  view === 'archived'
                    ? 'bg-white text-[#20243A] shadow-xs dark:bg-[#24273C] dark:text-white'
                    : 'text-[#6B7280] hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:text-white'
                }`}
              >
                Archived{archivedCount > 0 ? ` (${archivedCount})` : ''}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Syncing paused notice */}
      {signedIn && !historyEnabled && (
        <div className="shrink-0 mx-3 mt-2.5 rounded-lg border border-amber-300/60 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/35 dark:text-amber-200">
          Saving new chats is paused. Existing chats stay saved and synced.
        </div>
      )}

      {syncError && (
        <div className="shrink-0 mx-3 mt-2.5 rounded-lg border border-[#DC4545]/25 bg-[#DC4545]/8 px-2.5 py-2 text-[11px] text-[#B42323] dark:text-[#FCA5A5]">
          {syncError}
        </div>
      )}

      {/* Conversations List */}
      <div className="um-scroll flex-1 overflow-y-auto px-2.5 py-2 space-y-4">
        {!signedIn ? (
          <div className="px-3 py-8 text-center space-y-3">
            <ShieldCheck className="mx-auto h-7 w-7 text-[#6655E8] dark:text-[#A599FA]" />
            <p className="text-xs leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
              Sign in to automatically save conversations, search past messages, and sync across
              your phone and laptop.
            </p>
            {onRequestSignIn && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile?.();
                  onRequestSignIn();
                }}
                className="btn-secondary !min-h-[38px] !py-1.5 !px-4 !text-xs"
              >
                Sign In
              </button>
            )}
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
            <Loader2 className="h-4 w-4 animate-spin text-[#6655E8]" />
            Syncing chats…
          </div>
        ) : grouped.length === 0 ? (
          <div className="px-3 py-10 text-center space-y-1.5">
            <p className="text-xs font-semibold text-[#20243A] dark:text-white">
              {search.trim()
                ? 'No matching conversations'
                : view === 'archived'
                  ? 'No archived chats'
                  : 'No saved conversations yet'}
            </p>
            <p className="text-[11px] text-[#6B7280] dark:text-[#9EA3B8]">
              {search.trim()
                ? 'Try a different word or clear search.'
                : view === 'archived'
                  ? 'Archived chats remain recoverable here.'
                  : 'Send a message and it will save automatically.'}
            </p>
          </div>
        ) : (
          grouped.map(({ bucket, items }) => (
            <div key={bucket} className="space-y-1">
              <p className="px-2 text-[10px] font-bold uppercase tracking-[0.1em] text-[#6B7280] dark:text-[#8E94AC]">
                {bucket}
              </p>
              <div className="space-y-0.5">
                {items.map((conv) => {
                  const isActive = activeConversationId === conv.id;
                  const menuOpen = openMenuId === conv.id;
                  return (
                    <div
                      key={conv.id}
                      ref={menuOpen ? menuContainerRef : undefined}
                      className={`group relative rounded-xl transition-colors ${
                        isActive
                          ? 'bg-[#F0EEFE] dark:bg-[#6655E8]/22'
                          : 'hover:bg-[#F3F4FA] dark:hover:bg-[#24273C]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv);
                          onCloseMobile?.();
                        }}
                        className={`flex w-full items-start gap-2 rounded-xl pr-10 text-left cursor-pointer ${
                          isMobileDrawer ? 'min-h-[52px] px-3 py-2.5' : 'px-2.5 py-2'
                        }`}
                      >
                        {conv.pinned && !conv.archived && (
                          <Pin className="mt-0.5 h-3 w-3 shrink-0 text-[#6655E8] dark:text-[#A599FA]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-xs sm:text-[13px] ${
                              isActive
                                ? 'font-semibold text-[#6655E8] dark:text-[#C4BCFE]'
                                : 'font-medium text-[#20243A] dark:text-[#E2E4F0]'
                            }`}
                          >
                            {conv.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-[#6B7280] dark:text-[#9EA3B8]">
                            {formatRelativeActivity(conv.updatedAt)}
                            {conv.documentContextTitle ? ` · ${conv.documentContextTitle}` : ''}
                          </p>
                        </div>
                      </button>

                      {/* Options button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(menuOpen ? null : conv.id);
                        }}
                        aria-label={`Options for ${conv.title}`}
                        className={`absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-black/5 hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer transition-opacity ${
                          isMobileDrawer
                            ? 'h-9 w-9 opacity-100'
                            : menuOpen || isActive
                              ? 'h-7 w-7 opacity-100'
                              : 'h-7 w-7 opacity-0 group-hover:opacity-100 focus:opacity-100'
                        }`}
                      >
                        {busyId === conv.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MoreHorizontal className="h-4 w-4" />
                        )}
                      </button>

                      {/* Row Actions Menu */}
                      {menuOpen && (
                        <div
                          role="menu"
                          className="absolute right-1 top-full z-40 mt-1 w-48 rounded-xl border border-[#E8E9F1] bg-white p-1.5 shadow-xl dark:border-[#2D3048] dark:bg-[#202235]"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setRenameTarget(conv);
                              setRenameDraft(conv.title);
                            }}
                            className="flex w-full min-h-[36px] items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#20243A] hover:bg-[#F3F4FA] dark:text-[#E2E4F0] dark:hover:bg-[#2A2D45] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Rename
                          </button>
                          {!conv.archived && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={async () => {
                                setOpenMenuId(null);
                                setBusyId(conv.id);
                                try {
                                  await onTogglePin(conv);
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="flex w-full min-h-[36px] items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#20243A] hover:bg-[#F3F4FA] dark:text-[#E2E4F0] dark:hover:bg-[#2A2D45] cursor-pointer"
                            >
                              {conv.pinned ? (
                                <>
                                  <PinOff className="h-3.5 w-3.5" /> Unpin
                                </>
                              ) : (
                                <>
                                  <Pin className="h-3.5 w-3.5" /> Pin to top
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            onClick={async () => {
                              setOpenMenuId(null);
                              setBusyId(conv.id);
                              try {
                                await onToggleArchive(conv);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="flex w-full min-h-[36px] items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#20243A] hover:bg-[#F3F4FA] dark:text-[#E2E4F0] dark:hover:bg-[#2A2D45] cursor-pointer"
                          >
                            {conv.archived ? (
                              <>
                                <ArchiveRestore className="h-3.5 w-3.5" /> Restore
                              </>
                            ) : (
                              <>
                                <Archive className="h-3.5 w-3.5" /> Archive
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => void handleCopyPrivateLink(conv)}
                            className="flex w-full min-h-[36px] items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#20243A] hover:bg-[#F3F4FA] dark:text-[#E2E4F0] dark:hover:bg-[#2A2D45] cursor-pointer"
                          >
                            {copiedLinkId === conv.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#16A37A]" /> Link copied
                              </>
                            ) : (
                              <>
                                <Link2 className="h-3.5 w-3.5" /> Copy private link
                              </>
                            )}
                          </button>
                          <div className="my-1 h-px bg-[#E8E9F1] dark:bg-[#2D3048]" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeleteTarget(conv);
                            }}
                            className="flex w-full min-h-[36px] items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#DC4545] hover:bg-[#DC4545]/10 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}

        {signedIn && hasMore && !search.trim() && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="w-full min-h-[38px] rounded-lg border border-[#E8E9F1] bg-[#F7F8FC] py-2 text-xs font-semibold text-[#4B5268] hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#C5C9DC] cursor-pointer disabled:opacity-60"
          >
            {loadingMore ? 'Loading older chats…' : 'Load older chats'}
          </button>
        )}
      </div>

      {/* Rename Modal */}
      {renameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rename conversation"
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#151622]/60 p-0 sm:p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleConfirmRename}
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-[#E8E9F1] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl space-y-4 dark:border-[#2D3048] dark:bg-[#202235]"
          >
            <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
              Rename conversation
            </h3>
            <input
              type="text"
              autoFocus
              maxLength={120}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              placeholder="Enter a clear title"
              className="form-field text-base sm:text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="btn-secondary !min-h-[40px] !py-2 !px-4 !text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!renameDraft.trim() || busyId === renameTarget.id}
                className="btn-primary !min-h-[40px] !py-2 !px-4 !text-xs disabled:opacity-60"
              >
                Save Title
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Single Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete conversation"
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#151622]/60 p-0 sm:p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-[#E8E9F1] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl space-y-4 dark:border-[#2D3048] dark:bg-[#202235]">
            <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
              Delete this conversation?
            </h3>
            <p className="text-xs leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
              &ldquo;{deleteTarget.title}&rdquo; and all of its saved messages will be permanently
              removed from your account across all devices.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => setDeleteTarget(null)}
                className="btn-secondary !min-h-[40px] !py-2 !px-4 !text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#DC4545] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-60"
              >
                {busyId === deleteTarget.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chat History Settings Modal */}
      {settingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chat history settings"
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#151622]/60 p-0 sm:p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto um-scroll rounded-t-2xl sm:rounded-2xl border border-[#E8E9F1] bg-white p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl space-y-5 dark:border-[#2D3048] dark:bg-[#202235]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Chat History Settings
                </h3>
                <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                  Manage how your AI Chat conversations are saved and synced.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4FA] dark:text-[#9EA3B8] dark:hover:bg-[#272A40] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-4 space-y-2.5 dark:border-[#2D3048] dark:bg-[#191B2B]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#20243A] dark:text-white">
                    Save new chat history
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                    Automatically sync new conversations to your account across devices.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={historyEnabled}
                  disabled={savingSetting}
                  onClick={() => void onToggleHistoryEnabled(!historyEnabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                    historyEnabled ? 'bg-[#6655E8]' : 'bg-[#CBD5E1] dark:bg-[#3A3E58]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      historyEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
              {!historyEnabled && (
                <p className="rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/35 dark:text-amber-200">
                  While turned off, new conversations will not appear in your synced history on
                  other devices. Existing saved conversations are kept safe and are not deleted.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E8E9F1] p-4 dark:border-[#2D3048]">
              <div>
                <p className="text-sm font-semibold text-[#20243A] dark:text-white">
                  Archived conversations
                </p>
                <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                  {archivedCount} archived chat{archivedCount === 1 ? '' : 's'} kept recoverable.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setView('archived');
                  setSettingsOpen(false);
                }}
                className="btn-secondary !min-h-[38px] !py-1.5 !px-3 !text-xs shrink-0"
              >
                View Archived
              </button>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-[#F0EEFE]/70 p-3.5 text-xs leading-relaxed text-[#4338A6] dark:bg-[#6655E8]/15 dark:text-[#C4BCFE]">
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
              <p>
                Your conversations are stored privately under your authenticated UnderstandMe
                account. Other users and Admin accounts cannot read your private chat history, and
                links never expose chats publicly.
              </p>
            </div>

            <div className="border-t border-[#E8E9F1] pt-4 dark:border-[#2D3048] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#DC4545]">Danger Zone</p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9EA3B8]">
                  Remove all saved conversations and messages.
                </p>
              </div>
              <button
                type="button"
                disabled={conversations.length === 0}
                onClick={() => setConfirmDeleteAllOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DC4545]/35 px-3.5 py-1.5 text-xs font-semibold text-[#DC4545] hover:bg-[#DC4545]/10 cursor-pointer disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete All History
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete ALL Confirmation Modal */}
      {confirmDeleteAllOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete all chat history"
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#151622]/70 p-0 sm:p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-[#E8E9F1] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl space-y-4 dark:border-[#2D3048] dark:bg-[#202235]">
            <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
              Delete all chat history?
            </h3>
            <p className="text-xs leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
              This will permanently delete all {conversations.length} saved conversation
              {conversations.length === 1 ? '' : 's'} (including archived chats) and every message
              across all your devices. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setConfirmDeleteAllOpen(false)}
                className="btn-secondary !min-h-[40px] !py-2 !px-4 !text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => void handleConfirmDeleteAll()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#DC4545] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-60"
              >
                {deletingAll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
