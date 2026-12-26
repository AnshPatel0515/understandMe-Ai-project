import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  Crown,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ToolIcon } from './ToolIcon';
import { useAuth } from '../contexts/AuthContext';
import { listRecentConversations } from '../lib/chatHistory';
import type { ConversationDoc } from '../types';

export interface SidebarGroup {
  id: 'understand' | 'create' | 'learn' | 'productivity' | 'personal';
  title: string;
  items: Array<{ label: string; to: string }>;
}

// Organized strictly from existing implemented routes in src/App.tsx
export const WORKSPACE_SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    id: 'understand',
    title: 'UNDERSTAND',
    items: [
      { label: 'Document Explainer', to: '/explainer' },
      { label: 'Ask Your Document', to: '/ask-document' },
      { label: 'Image Explainer', to: '/image' },
      { label: 'OCR Scanner', to: '/ocr-scanner' },
      { label: 'Smart Summary', to: '/smart-summary' },
      { label: 'Document Translator', to: '/translator' },
      { label: 'Document Comparison', to: '/compare' },
      { label: 'YouTube Explainer', to: '/youtube-explainer' },
      { label: 'URL Explainer', to: '/url-explainer' },
      { label: 'Website Explainer', to: '/website-explainer' },
      { label: 'Video Explainer', to: '/video' },
      { label: 'AI Fact Checker', to: '/fact-checker' },
    ],
  },
  {
    id: 'create',
    title: 'CREATE',
    items: [
      { label: 'AI Chat', to: '/chat' },
      { label: 'Voice AI Assistant', to: '/voice-assistant' },
      { label: 'Presentation Maker', to: '/presentation' },
      { label: 'Email & Letter Writer', to: '/email-writer' },
      { label: 'Writing Helper', to: '/writing-helper' },
      { label: 'Mind Map', to: '/mindmap' },
      { label: 'Knowledge Graph', to: '/knowledge-graph' },
    ],
  },
  {
    id: 'learn',
    title: 'LEARN',
    items: [
      { label: 'AI Tutor', to: '/ai-tutor' },
      { label: 'Study Mode', to: '/study-mode' },
      { label: 'Math Solver', to: '/math-solver' },
      { label: 'Code Explainer', to: '/code-explainer' },
      { label: 'AI Notes Generator', to: '/notes-generator' },
      { label: 'Flashcards', to: '/flashcards' },
      { label: 'Quiz Generator', to: '/quiz' },
      { label: 'Exam Preparation', to: '/exam-preparation' },
      { label: 'Language Practice', to: '/language-practice' },
    ],
  },
  {
    id: 'productivity',
    title: 'PRODUCTIVITY',
    items: [
      { label: 'Business Analyzer', to: '/business-analyzer' },
      { label: 'Resume Helper', to: '/resume' },
      { label: 'Interview Prep', to: '/interview-preparation' },
      { label: 'Smart Form Assistant', to: '/form-assistant' },
      { label: 'AI Study Planner', to: '/study-planner' },
      { label: 'PDF Notes', to: '/pdf-notes' },
      { label: 'Shared Workspace', to: '/study-workspace' },
    ],
  },
  {
    id: 'personal',
    title: 'PERSONAL',
    items: [
      { label: 'Dashboard', to: '/dashboard' },
      { label: 'My Library', to: '/library' },
      { label: 'AI History', to: '/history' },
      { label: 'Learning Progress', to: '/progress' },
      { label: 'AI Personalization', to: '/ai-personalization' },
    ],
  },
];

interface WorkspaceSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function WorkspaceSidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: WorkspaceSidebarProps) {
  const location = useLocation();
  const { user, isOwner, subscription } = useAuth();
  const showOwnerLink = Boolean(user && isOwner && subscription?.isOwner === true);

  const [search, setSearch] = useState('');
  const [recentChats, setRecentChats] = useState<ConversationDoc[]>([]);
  const [recentChatsOpen, setRecentChatsOpen] = useState(true);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    understand: true,
    create: true,
    learn: true,
    productivity: false,
    personal: true,
  });

  // One-time bounded fetch of recent chats for quick access from non-chat workspace pages
  useEffect(() => {
    if (!user || location.pathname.startsWith('/chat')) return;
    let cancelled = false;
    listRecentConversations(user.uid, 6)
      .then((list) => {
        if (!cancelled) {
          setRecentChats(list.filter((c) => !c.archived).slice(0, 5));
        }
      })
      .catch(() => {
        if (!cancelled) setRecentChats([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user, location.pathname]);

  // Always expand the group that contains the active route
  const activeGroupId = useMemo(() => {
    if (location.pathname.startsWith('/chat')) return 'create';
    for (const g of WORKSPACE_SIDEBAR_GROUPS) {
      if (g.items.some((i) => i.to === location.pathname)) return g.id;
    }
    return null;
  }, [location.pathname]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return WORKSPACE_SIDEBAR_GROUPS;
    return WORKSPACE_SIDEBAR_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((i) => i.label.toLowerCase().includes(q)),
    })).filter((g) => g.items.length > 0);
  }, [search]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderSidebarContent = (isMobile: boolean) => {
    const isNarrow = !isMobile && collapsed;

    return (
      <div className={`flex h-full flex-col bg-white dark:bg-[#191B2B] ${isMobile ? 'pt-safe pb-safe' : ''}`}>
        {/* Brand + Collapse Header */}
        <div
          className={`flex h-14 lg:h-16 shrink-0 items-center border-b border-[#E8E9F1] px-3.5 dark:border-[#2D3048] ${
            isNarrow ? 'justify-center' : 'justify-between'
          }`}
        >
          {!isNarrow && (
            <Link
              to="/"
              onClick={isMobile ? onCloseMobile : undefined}
              className="flex min-w-0 items-center gap-2.5 rounded-lg"
            >
              <BrandLogo className="h-7 w-7 shrink-0" />
              <span className="truncate font-display text-[15px] font-bold tracking-tight text-[#20243A] dark:text-white">
                UnderstandMe
              </span>
            </Link>
          )}
          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4FA] dark:text-[#9EA3B8] dark:hover:bg-[#272A40] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4FA] hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:bg-[#272A40] dark:hover:text-white cursor-pointer"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* Search input inside sidebar */}
        {!isNarrow && (
          <div className="px-3 pt-3 pb-2 shrink-0">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280] dark:text-[#9EA3B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter tools…"
                aria-label="Filter sidebar tools"
                className="w-full rounded-lg border border-[#E8E9F1] bg-[#F7F8FC] py-1.5 pl-8 pr-2.5 text-xs text-[#20243A] placeholder:text-[#6B7280] focus:border-[#6655E8] focus:bg-white focus:outline-none dark:border-[#2D3048] dark:bg-[#151622] dark:text-[#F3F4FA] dark:placeholder:text-[#9EA3B8] dark:focus:bg-[#202235]"
              />
            </div>
          </div>
        )}

        {/* Navigation Groups */}
        <nav
          aria-label="Workspace navigation"
          className="um-scroll flex-1 overflow-y-auto px-2.5 py-2 space-y-3"
        >
          {filteredGroups.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[#6B7280] dark:text-[#9EA3B8]">
              No matching tools
            </p>
          ) : (
            filteredGroups.map((group) => {
              const isExpanded =
                isNarrow ||
                Boolean(search.trim()) ||
                Boolean(openGroups[group.id]) ||
                activeGroupId === group.id;

              return (
                <div key={group.id} className="space-y-0.5">
                  {!isNarrow ? (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-expanded={isExpanded}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[10px] font-bold tracking-[0.12em] text-[#6B7280] hover:text-[#20243A] dark:text-[#8E94AC] dark:hover:text-white cursor-pointer"
                    >
                      <span>{group.title}</span>
                      <ChevronDown
                        className={`h-3 w-3 transition-transform duration-150 ${
                          isExpanded ? 'rotate-0' : '-rotate-90'
                        }`}
                      />
                    </button>
                  ) : (
                    <div className="mx-2 my-1 h-px bg-[#E8E9F1] dark:bg-[#2D3048]" />
                  )}

                  {isExpanded && (
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const active =
                          item.to === '/chat'
                            ? location.pathname === '/chat' || location.pathname.startsWith('/chat/')
                            : location.pathname === item.to;
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            title={isNarrow ? item.label : undefined}
                            onClick={isMobile ? onCloseMobile : undefined}
                            className={`flex items-center gap-2.5 rounded-lg transition-colors ${
                              isNarrow
                                ? 'justify-center p-2'
                                : isMobile
                                  ? 'min-h-[42px] px-3 py-2 text-sm'
                                  : 'px-2.5 py-1.5 text-[13px]'
                            } ${
                              active
                                ? 'bg-[#F0EEFE] font-semibold text-[#6655E8] dark:bg-[#6655E8]/22 dark:text-[#B9B0FC]'
                                : 'font-medium text-[#4B5268] hover:bg-[#F3F4FA] hover:text-[#20243A] dark:text-[#B4B8CC] dark:hover:bg-[#24273C] dark:hover:text-white'
                            }`}
                          >
                            <ToolIcon
                              path={item.to}
                              className={`h-4 w-4 shrink-0 ${
                                active
                                  ? 'text-[#6655E8] dark:text-[#A599FA]'
                                  : 'text-[#6B7280] dark:text-[#8E94AC]'
                              }`}
                            />
                            {!isNarrow && <span className="truncate">{item.label}</span>}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Compact Recent Chats quick access when signed in */}
          {!isNarrow && user && recentChats.length > 0 && !search.trim() && (
            <div className="border-t border-[#E8E9F1] pt-3 dark:border-[#2D3048] space-y-1">
              <button
                type="button"
                onClick={() => setRecentChatsOpen((v) => !v)}
                aria-expanded={recentChatsOpen}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[10px] font-bold tracking-[0.12em] text-[#6B7280] hover:text-[#20243A] dark:text-[#8E94AC] dark:hover:text-white cursor-pointer"
              >
                <span>RECENT CHATS</span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform duration-150 ${
                    recentChatsOpen ? 'rotate-0' : '-rotate-90'
                  }`}
                />
              </button>
              {recentChatsOpen && (
                <div className="space-y-0.5">
                  {recentChats.map((chat) => {
                    const chatActive = location.pathname === `/chat/${chat.id}`;
                    return (
                      <Link
                        key={chat.id}
                        to={`/chat/${chat.id}`}
                        onClick={isMobile ? onCloseMobile : undefined}
                        className={`flex items-center gap-2 rounded-lg transition-colors ${
                          isMobile ? 'min-h-[40px] px-3 py-2 text-sm' : 'px-2.5 py-1.5 text-[12.5px]'
                        } ${
                          chatActive
                            ? 'bg-[#F0EEFE] font-semibold text-[#6655E8] dark:bg-[#6655E8]/22 dark:text-[#B9B0FC]'
                            : 'font-medium text-[#4B5268] hover:bg-[#F3F4FA] hover:text-[#20243A] dark:text-[#B4B8CC] dark:hover:bg-[#24273C] dark:hover:text-white'
                        }`}
                      >
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#6B7280] dark:text-[#8E94AC]" />
                        <span className="truncate">{chat.title}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Strictly Owner-Only Admin Link */}
          {showOwnerLink && (
            <div className="border-t border-[#E8E9F1] pt-3 dark:border-[#2D3048]">
              <Link
                to="/admin"
                title={isNarrow ? 'Owner Admin' : undefined}
                onClick={isMobile ? onCloseMobile : undefined}
                className={`flex items-center gap-2.5 rounded-lg text-[13px] font-semibold transition-colors ${
                  isNarrow ? 'justify-center p-2' : 'px-2.5 py-2'
                } ${
                  location.pathname.startsWith('/admin')
                    ? 'bg-[#6655E8] text-white'
                    : 'bg-[#F0EEFE] text-[#6655E8] hover:bg-[#E4E0FD] dark:bg-[#6655E8]/20 dark:text-[#C4BCFE]'
                }`}
              >
                <Crown className="h-4 w-4 shrink-0" />
                {!isNarrow && <span className="truncate">Owner Admin</span>}
              </Link>
            </div>
          )}
        </nav>

        {/* Bottom quick link */}
        {!isNarrow && (
          <div className="border-t border-[#E8E9F1] p-3 shrink-0 dark:border-[#2D3048]">
            <Link
              to="/pricing"
              onClick={isMobile ? onCloseMobile : undefined}
              className="flex items-center justify-between rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] px-3 py-2 text-xs transition-colors hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#202235]"
            >
              <span className="font-semibold text-[#20243A] dark:text-white">
                {subscription?.planLabel || 'View Plans'}
              </span>
              <span className="font-medium text-[#6655E8] dark:text-[#A599FA]">
                {subscription?.isOwner ? 'Unlimited' : 'Plans'}
              </span>
            </Link>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-[#E8E9F1] dark:border-[#2D3048] transition-[width] duration-200 ease-out sticky top-0 h-[100dvh] z-30 ${
          collapsed ? 'w-[64px]' : 'w-[256px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="absolute inset-0 bg-[#151622]/55 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="relative h-[100dvh] w-[288px] max-w-[86vw] border-r border-[#E8E9F1] shadow-2xl dark:border-[#2D3048]">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
