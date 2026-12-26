import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileText,
  Highlighter,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Send,
  Settings,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  deleteAllUserExplanations,
  deleteExplanationRecord,
  listExamResults,
  listFlashcardDecks,
  listInterviewSessions,
  listPdfNotes,
  listStudyNotes,
  listStudyPlans,
  listUserExplanations,
  listUserHistory,
  toggleExplanationFavorite,
  updateUserPreferences,
} from '../lib/db';
import { getFavoriteTools, getRecentTools } from '../lib/toolActivity';
import { routeToPath } from '../lib/routes';
import { TOOL_LABELS } from '../../shared/plans';
import { EXPLANATION_STYLES, getStyleLabel, LANGUAGES } from '../lib/constants';
import { ToolIcon } from '../components/ToolIcon';
import { formatRelativeActivity, listRecentConversations } from '../lib/chatHistory';
import type {
  ConversationDoc,
  ExamResultDoc,
  ExplanationStyleId,
  FlashcardDeckDoc,
  HistoryItemDoc,
  HistoryToolKey,
  PdfNoteAnnotationDoc,
  SavedExplanationDoc,
} from '../types';

interface DashboardPageProps {
  onOpenSavedDoc: (doc: SavedExplanationDoc) => void;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
}

export function DashboardPage({ onOpenSavedDoc, onOpenAuth }: DashboardPageProps) {
  const navigate = useNavigate();
  const { user, profile, subscription, authReady, signOut, refreshProfile, refreshSubscription } =
    useAuth();
  const { theme, setTheme } = useTheme();
  const [section, setSection] = useState<'overview' | 'history' | 'settings' | 'subscription'>(
    'overview',
  );
  const [askInput, setAskInput] = useState('');
  const [items, setItems] = useState<SavedExplanationDoc[]>([]);
  const [recentHistory, setRecentHistory] = useState<HistoryItemDoc[]>([]);
  const [examResults, setExamResults] = useState<ExamResultDoc[]>([]);
  const [flashcardDecks, setFlashcardDecks] = useState<FlashcardDeckDoc[]>([]);
  const [pdfNotes, setPdfNotes] = useState<PdfNoteAnnotationDoc[]>([]);
  const [studyPlansCount, setStudyPlansCount] = useState(0);
  const [studyNotesCount, setStudyNotesCount] = useState(0);
  const [interviewsCount, setInterviewsCount] = useState(0);
  const [recentChats, setRecentChats] = useState<ConversationDoc[]>([]);
  const [favoriteTools, setFavoriteTools] = useState<HistoryToolKey[]>(() => getFavoriteTools());
  const [recentTools, setRecentTools] = useState<HistoryToolKey[]>(() => getRecentTools());
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'favorites' | 'document' | 'image'>('all');

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [prefLang, setPrefLang] = useState(profile?.preferredLanguage ?? 'English');
  const [prefStyle, setPrefStyle] = useState<ExplanationStyleId>(
    profile?.preferredStyle ?? 'super_simple',
  );
  const [saveConsentDefault, setSaveConsentDefault] = useState(
    Boolean(profile?.saveConsentDefault),
  );
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setPrefLang(profile.preferredLanguage);
      setPrefStyle(profile.preferredStyle);
      setSaveConsentDefault(profile.saveConsentDefault);
    }
  }, [profile]);

  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setLoading(true);
    setFavoriteTools(getFavoriteTools());
    setRecentTools(getRecentTools());
    Promise.all([
      listUserExplanations(user.uid).catch(() => []),
      listUserHistory(user.uid).catch(() => []),
      listExamResults(user.uid).catch(() => []),
      listFlashcardDecks(user.uid).catch(() => []),
      listPdfNotes(user.uid).catch(() => []),
      listStudyPlans(user.uid).catch(() => []),
      listStudyNotes(user.uid).catch(() => []),
      listInterviewSessions(user.uid).catch(() => []),
      listRecentConversations(user.uid, 6).catch(() => []),
    ])
      .then(([docs, hist, exams, decks, notes, plans, sNotes, interviews, chats]) => {
        if (cancelled) return;
        setItems(docs);
        setRecentHistory(hist);
        setExamResults(exams);
        setFlashcardDecks(decks);
        setPdfNotes(notes);
        setStudyPlansCount(plans.length);
        setStudyNotesCount(sNotes.length);
        setInterviewsCount(interviews.length);
        setRecentChats(chats.filter((c) => !c.archived).slice(0, 5));
      })
      .catch((err) => {
        console.error('Failed to load dashboard data:', err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filterMode === 'favorites' && !item.isFavorite) return false;
      if (filterMode === 'document' && item.kind !== 'document' && item.kind !== 'text')
        return false;
      if (filterMode === 'image' && item.kind !== 'image') return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.targetLanguage.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [items, filterMode, searchQuery]);

  const favoritesCount = useMemo(() => items.filter((i) => i.isFavorite).length, [items]);

  const handleQuickPrompt = (e: FormEvent) => {
    e.preventDefault();
    const q = askInput.trim();
    if (!q) {
      navigate('/explainer');
      return;
    }
    navigate('/chat', { state: { question: q } });
  };

  if (!authReady) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#6655E8]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <div className="rounded-2xl border border-[#E8E9F1] bg-white p-10 shadow-sm dark:border-[#2D3048] dark:bg-[#202235]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#A599FA]">
            <LayoutDashboard className="h-6 w-6" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold text-[#20243A] dark:text-white">
            Sign in to view your dashboard
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
            Your saved documents, favorites, learning progress, and plan usage are kept private to
            your account.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="btn-primary !px-6"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => navigate('/explainer')}
              className="btn-secondary !px-5"
            >
              Try Document Explainer
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleToggleFav = async (item: SavedExplanationDoc) => {
    const next = !item.isFavorite;
    await toggleExplanationFavorite(user.uid, item.id, next);
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isFavorite: next } : x)));
  };

  const handleDelete = async (id: string) => {
    await deleteExplanationRecord(user.uid, id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const handleSavePreferences = async () => {
    setSavingPrefs(true);
    setPrefsNotice('');
    try {
      await updateUserPreferences(user.uid, {
        displayName,
        preferredLanguage: prefLang,
        preferredStyle: prefStyle,
        themePreference: theme,
        saveConsentDefault,
      });
      await refreshProfile();
      setPrefsNotice('Preferences updated.');
    } catch (err) {
      setPrefsNotice(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleClearAll = async () => {
    await deleteAllUserExplanations(user.uid);
    setItems([]);
    setConfirmClearAll(false);
  };

  const tabItems = [
    { id: 'overview' as const, label: 'Overview', icon: LayoutDashboard },
    { id: 'history' as const, label: 'Saved Results', icon: Clock },
    { id: 'subscription' as const, label: 'Plan & Usage', icon: CreditCard },
    { id: 'settings' as const, label: 'Settings', icon: Settings },
  ];

  const remainingLabel = subscription
    ? subscription.dailyLimit === null
      ? 'Unlimited'
      : `${subscription.dailyRemaining ?? 0} left`
    : '—';

  const usedPct =
    subscription && subscription.dailyLimit !== null && subscription.dailyLimit > 0
      ? Math.min(100, Math.round((subscription.dailyUsed / subscription.dailyLimit) * 100))
      : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Top Section Header + Tab Switcher */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#E8E9F1] pb-5 dark:border-[#2D3048]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
            Welcome back, {profile?.displayName || user.displayName || 'Reader'}!
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#9EA3B8]">
            {user.email} · Language: {profile?.preferredLanguage || 'English'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => navigate('/explainer')}
            className="btn-primary flex-1 sm:flex-initial !py-2 !px-4 !text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            New Explanation
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/');
            }}
            className="btn-secondary !min-w-[44px] !py-2 !px-3 !text-xs"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Horizontal Workspace Sub-tabs (scrollable single row on mobile) */}
      <div className="mobile-scroll-x -mx-1 px-1">
        <div
          role="tablist"
          aria-label="Dashboard sections"
          className="inline-flex min-w-max items-center gap-1 rounded-xl border border-[#E8E9F1] bg-white p-1 dark:border-[#2D3048] dark:bg-[#202235]"
        >
          {tabItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(item.id)}
                className={`inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6655E8] text-white'
                    : 'text-[#4B5268] hover:bg-[#F7F8FC] hover:text-[#20243A] dark:text-[#B4B8CC] dark:hover:bg-[#272A40] dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-6">
          {/* Primary AI Input Box */}
          <form
            onSubmit={handleQuickPrompt}
            className="rounded-2xl border border-[#E8E9F1] bg-white p-3 shadow-sm dark:border-[#2D3048] dark:bg-[#202235]"
          >
            <label
              htmlFor="dashboard-ask-input"
              className="block px-2 pt-1 text-xs font-semibold text-[#6655E8] dark:text-[#A599FA]"
            >
              What would you like to understand today?
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="dashboard-ask-input"
                type="text"
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder="Ask a question or paste a paragraph…"
                className="min-w-0 flex-1 bg-transparent px-2 py-2.5 text-base sm:text-sm text-[#20243A] placeholder:text-[#6B7280] focus:outline-none dark:text-white dark:placeholder:text-[#9EA3B8]"
              />
              <button type="submit" className="btn-primary !min-h-[44px] !py-2.5 !px-3.5 sm:!px-4 !text-sm shrink-0">
                <Send className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                <span className="hidden sm:inline">Ask AI</span>
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:gap-2 border-t border-[#E8E9F1] px-1 pt-2.5 dark:border-[#2D3048]">
              <Link
                to="/explainer"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B5268] hover:bg-[#F7F8FC] hover:text-[#6655E8] dark:text-[#C5C9DC] dark:hover:bg-[#272A40] transition-colors"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" />
                Upload Document
              </Link>
              <Link
                to="/image"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B5268] hover:bg-[#F7F8FC] hover:text-[#6655E8] dark:text-[#C5C9DC] dark:hover:bg-[#272A40] transition-colors"
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                Explain Image
              </Link>
              <Link
                to="/smart-summary"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B5268] hover:bg-[#F7F8FC] hover:text-[#6655E8] dark:text-[#C5C9DC] dark:hover:bg-[#272A40] transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                Smart Summary
              </Link>
              <Link
                to="/quiz"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B5268] hover:bg-[#F7F8FC] hover:text-[#6655E8] dark:text-[#C5C9DC] dark:hover:bg-[#272A40] transition-colors"
              >
                <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
                Quiz Generator
              </Link>
            </div>
          </form>

          {/* Key Plan & Usage Stats */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E8E9F1] bg-white p-3.5 sm:p-5 dark:border-[#2D3048] dark:bg-[#202235]">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#9EA3B8]">Current Plan</p>
              <p className="mt-1.5 font-display text-lg font-bold text-[#6655E8] dark:text-[#A599FA]">
                {subscription?.planLabel || 'Free Trial'}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                {subscription?.isOwner
                  ? 'Never expires'
                  : subscription?.isTrialActive
                    ? `${subscription.remainingTrialDays} day${subscription.remainingTrialDays === 1 ? '' : 's'} remaining`
                    : subscription?.isTrialExpired
                      ? 'Trial expired'
                      : 'Active subscription'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E8E9F1] bg-white p-3.5 sm:p-5 dark:border-[#2D3048] dark:bg-[#202235]">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#9EA3B8]">
                Remaining Usage Today
              </p>
              <p className="mt-1.5 font-display text-xl font-bold text-[#20243A] dark:text-white tabular-nums">
                {remainingLabel}
              </p>
              {subscription && subscription.dailyLimit !== null ? (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E8E9F1] dark:bg-[#2E314A]">
                  <div
                    className={`h-full rounded-full ${
                      subscription.dailyRemaining === 0 ? 'bg-[#DC4545]' : 'bg-[#6655E8]'
                    }`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
              ) : (
                <p className="mt-1 text-xs text-[#16A37A]">No daily cap</p>
              )}
            </div>

            <div className="rounded-2xl border border-[#E8E9F1] bg-white p-3.5 sm:p-5 dark:border-[#2D3048] dark:bg-[#202235]">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#9EA3B8]">
                Saved Documents
              </p>
              <p className="mt-1.5 font-display text-2xl font-bold text-[#20243A] dark:text-white tabular-nums">
                {items.length}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9EA3B8]">In My Library</p>
            </div>

            <div className="rounded-2xl border border-[#E8E9F1] bg-white p-3.5 sm:p-5 dark:border-[#2D3048] dark:bg-[#202235]">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#9EA3B8]">Favorites</p>
              <p className="mt-1.5 font-display text-2xl font-bold text-[#6655E8] dark:text-[#A599FA] tabular-nums">
                {favoritesCount}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9EA3B8]">Starred results</p>
            </div>
          </div>

          {/* Recently Used & Favorite Tools */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E8E9F1] bg-white p-5 space-y-3 dark:border-[#2D3048] dark:bg-[#202235]">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#20243A] dark:text-white flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#6655E8] dark:text-[#A599FA]" />
                  Recently Used Tools
                </h2>
                <Link
                  to="/features"
                  className="text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline"
                >
                  All tools
                </Link>
              </div>
              {recentTools.length === 0 ? (
                <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8] py-3">
                  Tools you open will appear here for quick access.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {recentTools.map((key) => {
                    const to = routeToPath(key);
                    return (
                      <Link
                        key={key}
                        to={to}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#E8E9F1] bg-[#F7F8FC] px-3 py-1.5 text-xs font-semibold text-[#20243A] hover:border-[#6655E8]/45 hover:text-[#6655E8] dark:border-[#2D3048] dark:bg-[#151622] dark:text-[#E2E4F0] transition-colors"
                      >
                        <ToolIcon path={to} className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
                        {TOOL_LABELS[key] || key}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#E8E9F1] bg-white p-5 space-y-3 dark:border-[#2D3048] dark:bg-[#202235]">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#20243A] dark:text-white flex items-center gap-2">
                  <Star className="h-4 w-4 text-amber-500" />
                  Favorite Tools
                </h2>
                <Link
                  to="/features"
                  className="text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline"
                >
                  Manage
                </Link>
              </div>
              {favoriteTools.length === 0 ? (
                <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8] py-3">
                  Star any tool on the Features page to pin it here.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {favoriteTools.map((key) => {
                    const to = routeToPath(key);
                    return (
                      <Link
                        key={key}
                        to={to}
                        className="inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-1.5 text-xs font-semibold text-[#20243A] hover:border-amber-500 dark:text-white transition-colors"
                      >
                        <ToolIcon path={to} className="h-3.5 w-3.5 text-amber-500" />
                        {TOOL_LABELS[key] || key}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Recent Chat History */}
          <div className="rounded-2xl border border-[#E8E9F1] bg-white p-5 sm:p-6 space-y-3 dark:border-[#2D3048] dark:bg-[#202235]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#20243A] dark:text-white flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#6655E8] dark:text-[#A599FA]" />
                Recent Chat History
              </h2>
              <Link
                to="/chat"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline"
              >
                Open AI Chat
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {recentChats.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#E8E9F1] px-4 py-4 dark:border-[#2D3048]">
                <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                  Your saved AI Chat conversations will appear here and sync across all your devices.
                </p>
                <Link to="/chat" className="btn-secondary !py-1.5 !px-3.5 !text-xs">
                  Start New Chat
                </Link>
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {recentChats.map((chat) => (
                  <Link
                    key={chat.id}
                    to={`/chat/${chat.id}`}
                    className="group flex flex-col justify-between rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-3.5 transition-colors hover:border-[#6655E8]/45 hover:bg-[#F0EEFE]/45 dark:border-[#2D3048] dark:bg-[#151622] dark:hover:border-[#8B7CF6]/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#20243A] group-hover:text-[#6655E8] dark:text-white dark:group-hover:text-[#C4BCFE]">
                        {chat.title}
                      </p>
                      {chat.lastMessagePreview && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                          {chat.lastMessagePreview}
                        </p>
                      )}
                    </div>
                    <p className="mt-2 text-[11px] text-[#6B7280] dark:text-[#9EA3B8]">
                      {formatRelativeActivity(chat.updatedAt)}
                      {chat.language ? ` · ${chat.language}` : ''}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Learning Progress */}
          <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 space-y-4 dark:border-[#2D3048] dark:bg-[#202235]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#20243A] dark:text-white flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#6655E8] dark:text-[#A599FA]" />
                Learning Progress
              </h2>
              <Link
                to="/progress"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline"
              >
                Full analytics
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Link
                to="/exam-preparation"
                className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-3.5 hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#151622] transition-colors"
              >
                <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9EA3B8] flex items-center gap-1">
                  <ClipboardCheck className="h-3 w-3 text-[#16A37A]" />
                  Exams
                </p>
                <p className="mt-1 font-display text-xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {examResults.length}
                </p>
                <p className="text-[10px] text-[#6B7280] dark:text-[#9EA3B8] tabular-nums">
                  {examResults.length > 0
                    ? `Avg ${Math.round(
                        examResults.reduce((s, e) => s + e.scorePercent, 0) / examResults.length,
                      )}%`
                    : 'No exams yet'}
                </p>
              </Link>
              <Link
                to="/flashcards"
                className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-3.5 hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#151622] transition-colors"
              >
                <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9EA3B8] flex items-center gap-1">
                  <Layers className="h-3 w-3 text-[#6655E8] dark:text-[#A599FA]" />
                  Flashcards
                </p>
                <p className="mt-1 font-display text-xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {flashcardDecks.reduce((s, d) => s + (d.learnedCount || 0), 0)}
                </p>
                <p className="text-[10px] text-[#6B7280] dark:text-[#9EA3B8]">
                  {flashcardDecks.length} {flashcardDecks.length === 1 ? 'deck' : 'decks'}
                </p>
              </Link>
              <Link
                to="/pdf-notes"
                className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-3.5 hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#151622] transition-colors"
              >
                <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9EA3B8] flex items-center gap-1">
                  <Highlighter className="h-3 w-3 text-amber-500" />
                  PDF Notes
                </p>
                <p className="mt-1 font-display text-xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {pdfNotes.length}
                </p>
                <p className="text-[10px] text-[#6B7280] dark:text-[#9EA3B8]">Highlights</p>
              </Link>
              <Link
                to="/study-planner"
                className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-3.5 hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#151622] transition-colors"
              >
                <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9EA3B8]">
                  Study Plans
                </p>
                <p className="mt-1 font-display text-xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {studyPlansCount}
                </p>
                <p className="text-[10px] text-[#6B7280] dark:text-[#9EA3B8]">Schedules</p>
              </Link>
              <Link
                to="/notes-generator"
                className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-3.5 hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#151622] transition-colors"
              >
                <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9EA3B8]">
                  Saved Notes
                </p>
                <p className="mt-1 font-display text-xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {studyNotesCount}
                </p>
                <p className="text-[10px] text-[#6B7280] dark:text-[#9EA3B8]">Revision</p>
              </Link>
              <Link
                to="/interview-preparation"
                className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-3.5 hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#151622] transition-colors"
              >
                <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#9EA3B8]">
                  Interviews
                </p>
                <p className="mt-1 font-display text-xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {interviewsCount}
                </p>
                <p className="text-[10px] text-[#6B7280] dark:text-[#9EA3B8]">Mock prep</p>
              </Link>
            </div>
          </div>

          {/* Two-column: Recent Documents & Recent AI Activity */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 dark:border-[#2D3048] dark:bg-[#202235]">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                  Recent Documents
                </h2>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSection('history')}
                    className="text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                )}
              </div>

              {loading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#6655E8]" />
                </div>
              ) : items.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                    No saved documents yet. Turn on save consent in the explainer to keep results here.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/explainer')}
                    className="btn-secondary !py-2 !px-4 !text-xs"
                  >
                    Open Document Explainer
                  </button>
                </div>
              ) : (
                <div className="mt-3 divide-y divide-[#E8E9F1] dark:divide-[#2D3048]">
                  {items.slice(0, 5).map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 py-3">
                      <button
                        type="button"
                        onClick={() => onOpenSavedDoc(item)}
                        className="min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <p className="truncate text-sm font-semibold text-[#20243A] dark:text-white group-hover:text-[#6655E8] dark:group-hover:text-[#A599FA]">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9EA3B8] truncate">
                          {item.fileName} · {item.targetLanguage}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleFav(item)}
                        aria-label={item.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg cursor-pointer ${
                          item.isFavorite
                            ? 'text-[#6655E8] bg-[#F0EEFE] dark:bg-[#6655E8]/22 dark:text-[#A599FA]'
                            : 'text-[#6B7280] hover:bg-[#F7F8FC] dark:text-[#9EA3B8] dark:hover:bg-[#272A40]'
                        }`}
                      >
                        <Bookmark className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 dark:border-[#2D3048] dark:bg-[#202235]">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                  Recent AI Activity
                </h2>
                <Link
                  to="/history"
                  className="text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline"
                >
                  View history
                </Link>
              </div>

              {loading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#6655E8]" />
                </div>
              ) : recentHistory.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                    Your recent quizzes, summaries, study notes, and tool outputs will show up here.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/chat')}
                    className="btn-secondary !py-2 !px-4 !text-xs"
                  >
                    Start AI Chat
                  </button>
                </div>
              ) : (
                <div className="mt-3 divide-y divide-[#E8E9F1] dark:divide-[#2D3048]">
                  {recentHistory.slice(0, 5).map((h) => (
                    <div key={h.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#20243A] dark:text-white">
                          {h.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                          {h.toolLabel} · {h.language}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SAVED HISTORY */}
      {section === 'history' && (
        <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 space-y-5 dark:border-[#2D3048] dark:bg-[#202235]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
              Saved Results
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or language…"
                className="form-field !pl-9 !py-2"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1 rounded-xl bg-[#F7F8FC] p-1 w-fit dark:bg-[#151622]">
            {(['all', 'favorites', 'document', 'image'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterMode(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                  filterMode === tab
                    ? 'bg-white text-[#20243A] shadow-sm dark:bg-[#202235] dark:text-white'
                    : 'text-[#6B7280] dark:text-[#9EA3B8]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#6B7280] dark:text-[#9EA3B8]">
              No matching saved explanations found.
            </p>
          ) : (
            <div className="divide-y divide-[#E8E9F1] dark:divide-[#2D3048]">
              {filteredItems.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-4 py-4">
                  <button
                    type="button"
                    onClick={() => onOpenSavedDoc(item)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left cursor-pointer group"
                  >
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#A599FA]">
                      {item.kind === 'image' ? (
                        <ImageIcon className="h-4 w-4" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#20243A] dark:text-white group-hover:text-[#6655E8]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                        {item.fileName} · {item.targetLanguage} · {getStyleLabel(item.style)}
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs text-[#4B5268] dark:text-[#B4B8CC]">
                        {item.summary}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleFav(item)}
                      aria-label="Toggle favorite"
                      className={`flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer ${
                        item.isFavorite
                          ? 'text-[#6655E8] bg-[#F0EEFE] dark:bg-[#6655E8]/20 dark:text-[#A599FA]'
                          : 'text-[#6B7280] hover:bg-[#F7F8FC] dark:text-[#9EA3B8] dark:hover:bg-[#272A40]'
                      }`}
                    >
                      <Bookmark className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      aria-label="Delete saved explanation"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[#DC4545] hover:bg-[#DC4545]/10 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBSCRIPTION & USAGE */}
      {section === 'subscription' && (
        <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 sm:p-8 space-y-6 dark:border-[#2D3048] dark:bg-[#202235]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
              Current Plan &amp; Daily Usage
            </h2>
            <button
              type="button"
              onClick={() => void refreshSubscription()}
              className="btn-secondary !py-1.5 !px-3.5 !text-xs"
            >
              Refresh Status
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-5 dark:border-[#2D3048] dark:bg-[#151622]">
              <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">Plan</p>
              <p className="mt-1 font-display text-xl font-bold text-[#6655E8] dark:text-[#A599FA]">
                {subscription?.planLabel || 'Free Trial'}
              </p>
              <p className="mt-1 text-xs capitalize text-[#6B7280] dark:text-[#9EA3B8]">
                Status: {subscription?.subscriptionStatus || 'trialing'}
              </p>
            </div>

            <div className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-5 dark:border-[#2D3048] dark:bg-[#151622]">
              <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">Daily AI Requests</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#20243A] dark:text-white tabular-nums">
                {subscription
                  ? subscription.dailyLimit === null
                    ? `${subscription.dailyUsed} / Unlimited`
                    : `${subscription.dailyUsed} / ${subscription.dailyLimit}`
                  : '—'}
              </p>
              {subscription && subscription.dailyLimit !== null && (
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#E8E9F1] dark:bg-[#2E314A]">
                  <div
                    className={`h-full rounded-full ${
                      subscription.dailyRemaining === 0 ? 'bg-[#DC4545]' : 'bg-[#6655E8]'
                    }`}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-[#6B7280] dark:text-[#9EA3B8]">
                {subscription?.dailyLimit === null
                  ? 'No daily request cap'
                  : `Resets daily (${subscription?.localDate || 'today'})`}
              </p>
            </div>

            <div className="rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] p-5 dark:border-[#2D3048] dark:bg-[#151622]">
              <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                {subscription?.isOwner ? 'Account Role' : 'Trial Status'}
              </p>
              <p className="mt-1 font-display text-xl font-bold text-[#20243A] dark:text-white tabular-nums">
                {subscription?.isOwner
                  ? 'Permanent Owner'
                  : subscription?.freeAccessGranted
                    ? 'Free Access'
                    : subscription?.isTrialActive
                      ? `${subscription.remainingTrialDays} day${subscription.remainingTrialDays === 1 ? '' : 's'} left`
                      : subscription?.isTrialExpired
                        ? 'Expired'
                        : 'Active Plan'}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                {subscription?.isOwner
                  ? 'Never expires · Never billed'
                  : subscription?.freeAccessGranted
                    ? 'No trial expiration'
                    : `Expires: ${
                        subscription?.trialEndDate
                          ? new Date(subscription.trialEndDate).toLocaleDateString(undefined, {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'
                      }`}
              </p>
            </div>
          </div>

          {subscription?.upgradeMessage && (
            <div className="rounded-xl border border-[#6655E8]/25 bg-[#F0EEFE] px-4 py-3 text-sm text-[#20243A] dark:bg-[#6655E8]/15 dark:text-[#E2E4F0]">
              {subscription.upgradeMessage}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => navigate('/pricing')} className="btn-primary">
              View Pricing Plans
            </button>
            {subscription?.isOwner && (
              <button type="button" onClick={() => navigate('/admin')} className="btn-secondary">
                Open Owner Admin Dashboard
              </button>
            )}
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {section === 'settings' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 sm:p-8 space-y-5 dark:border-[#2D3048] dark:bg-[#202235]">
            <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
              Account Preferences
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#4B5268] dark:text-[#C5C9DC] mb-1.5">
                  Display name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="form-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5268] dark:text-[#C5C9DC] mb-1.5">
                  Default language
                </label>
                <select
                  value={prefLang}
                  onChange={(e) => setPrefLang(e.target.value)}
                  className="form-field"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label} ({l.nativeLabel})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5268] dark:text-[#C5C9DC] mb-1.5">
                  Default explanation style
                </label>
                <select
                  value={prefStyle}
                  onChange={(e) => setPrefStyle(e.target.value as ExplanationStyleId)}
                  className="form-field"
                >
                  {EXPLANATION_STYLES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4B5268] dark:text-[#C5C9DC] mb-1.5">
                  Appearance theme
                </label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value === 'dark' ? 'dark' : 'light')}
                  className="form-field"
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>
            </div>

            <label className="flex items-start gap-3 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={saveConsentDefault}
                onChange={(e) => setSaveConsentDefault(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#6655E8]"
              />
              <span className="text-[#4B5268] dark:text-[#C5C9DC]">
                Enable save-to-history consent checkbox by default in the workspace
              </span>
            </label>

            {prefsNotice && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16A37A]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {prefsNotice}
              </p>
            )}

            <div>
              <button
                type="button"
                onClick={handleSavePreferences}
                disabled={savingPrefs}
                className="btn-primary"
              >
                {savingPrefs && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Preferences
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#DC4545]/25 bg-white p-6 dark:bg-[#202235]">
            <h3 className="font-display text-base font-bold text-[#DC4545]">Data Deletion</h3>
            <p className="mt-1 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
              Permanently remove all saved explanation records from your account history.
            </p>
            {!confirmClearAll ? (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                disabled={items.length === 0}
                className="mt-4 rounded-xl border border-[#DC4545]/35 px-4 py-2 text-xs font-semibold text-[#DC4545] hover:bg-[#DC4545]/8 cursor-pointer disabled:opacity-40"
              >
                Delete All Saved Explanations
              </button>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleClearAll()}
                  className="rounded-xl bg-[#DC4545] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  Yes, Delete Everything
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="btn-secondary !py-2 !px-4 !text-xs"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
