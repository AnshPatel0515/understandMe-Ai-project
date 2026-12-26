import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Clock,
  ExternalLink,
  Loader2,
  Lock,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { clearUserHistory, deleteHistoryItem, listUserHistory } from '../lib/db';
import {
  comparisonToExportDoc,
  explanationToExportDoc,
  formGuideToExportDoc,
  mindMapToExportDoc,
  presentationToExportDoc,
  quizToExportDoc,
  resumeToExportDoc,
  studyGuideToExportDoc,
  videoToExportDoc,
  websiteToExportDoc,
  type ExportDocument,
} from '../lib/exportUtils';
import type { ExplanationResult, HistoryItemDoc, HistoryToolKey } from '../types';
import type {
  ComparisonResult,
  FormGuideResult,
  MindMapData,
  PresentationDeck,
  QuizResponse,
  ResumeAnalysis,
  StudyGuideResult,
  VideoResult,
  WebsiteResult,
} from '../lib/toolsApi';

interface HistoryPageProps {
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
}

const TOOL_FILTERS: Array<{ key: 'all' | HistoryToolKey; label: string }> = [
  { key: 'all', label: 'All Tools' },
  { key: 'study-mode', label: 'Study Mode' },
  { key: 'explainer', label: 'Document Explainer' },
  { key: 'image', label: 'Image Explainer' },
  { key: 'quiz', label: 'Quiz Generator' },
  { key: 'presentation', label: 'Presentation' },
  { key: 'resume', label: 'Resume Helper' },
  { key: 'compare', label: 'Comparison' },
  { key: 'mindmap', label: 'Mind Map' },
  { key: 'video', label: 'Video Explainer' },
  { key: 'website-explainer', label: 'Website Explainer' },
  { key: 'form-assistant', label: 'Form Assistant' },
];

function formatDate(createdAt: unknown): string {
  if (!createdAt) return 'Just now';
  if (typeof createdAt === 'object' && createdAt !== null && 'toDate' in createdAt) {
    const fn = (createdAt as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      return fn().toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }
  }
  if (typeof createdAt === 'number') {
    return new Date(createdAt).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  return 'Saved';
}

function parseItemData(item: HistoryItemDoc): unknown {
  try {
    return JSON.parse(item.dataJson);
  } catch {
    return null;
  }
}

function buildExportDocForHistory(item: HistoryItemDoc): ExportDocument {
  const data = parseItemData(item);
  if (!data || typeof data !== 'object') {
    return {
      title: item.title,
      subtitle: `${item.toolLabel} · ${item.language}`,
      fileNameBase: item.title,
      sections: [{ type: 'paragraph', text: item.summary }],
    };
  }
  switch (item.tool) {
    case 'explainer':
    case 'image':
      return explanationToExportDoc(data as ExplanationResult, item.language);
    case 'quiz':
      return quizToExportDoc(data as QuizResponse, item.language);
    case 'presentation':
      return presentationToExportDoc(data as PresentationDeck, item.language);
    case 'resume':
      return resumeToExportDoc(data as ResumeAnalysis, item.title, item.language);
    case 'compare':
      return comparisonToExportDoc(data as ComparisonResult, item.title, item.language);
    case 'mindmap':
      return mindMapToExportDoc(data as MindMapData, item.language);
    case 'video':
      return videoToExportDoc(data as VideoResult, item.language);
    case 'website-explainer':
      return websiteToExportDoc(data as WebsiteResult, item.language);
    case 'form-assistant':
      return formGuideToExportDoc(data as FormGuideResult, item.language);
    case 'study-mode':
      return studyGuideToExportDoc(data as StudyGuideResult, item.language);
    default:
      return {
        title: item.title,
        subtitle: `${item.toolLabel} · ${item.language}`,
        fileNameBase: item.title,
        sections: [{ type: 'paragraph', text: item.summary }],
      };
  }
}

function SavedResultContent({ item }: { item: HistoryItemDoc }) {
  const doc = useMemo(() => buildExportDocForHistory(item), [item]);

  return (
    <div className="space-y-6">
      {doc.sections.map((section, idx) => {
        if (section.type === 'heading') {
          return section.level === 1 ? (
            <h3
              key={idx}
              className="font-display text-lg font-bold text-[#20243A] dark:text-white pt-2 border-b border-[#20243A]/8 dark:border-white/10 pb-1.5"
            >
              {section.text}
            </h3>
          ) : (
            <h4
              key={idx}
              className="font-display text-sm font-bold text-[#6655E8] dark:text-[#A599FA] pt-1"
            >
              {section.text}
            </h4>
          );
        }
        if (section.type === 'paragraph') {
          return (
            <p
              key={idx}
              className="text-sm leading-relaxed text-[#20243A]/80 dark:text-white/80 whitespace-pre-line"
            >
              {section.text}
            </p>
          );
        }
        if (section.type === 'bullets') {
          return (
            <ul key={idx} className="space-y-1.5 pl-5 list-disc text-sm text-[#20243A]/80 dark:text-white/80">
              {section.items.map((pt, i) => (
                <li key={i} className="leading-relaxed">
                  {pt}
                </li>
              ))}
            </ul>
          );
        }
        if (section.type === 'numbered') {
          return (
            <ol key={idx} className="space-y-1.5 pl-5 list-decimal text-sm text-[#20243A]/80 dark:text-white/80">
              {section.items.map((pt, i) => (
                <li key={i} className="leading-relaxed">
                  {pt}
                </li>
              ))}
            </ol>
          );
        }
        if (section.type === 'table') {
          return (
            <div key={idx} className="overflow-x-auto rounded-xl border border-[#20243A]/10 dark:border-white/12">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#F7F8FC] dark:bg-white/6">
                  <tr>
                    {section.headers.map((h, i) => (
                      <th
                        key={i}
                        className="px-3.5 py-2.5 font-display font-bold text-[#20243A] dark:text-white"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#20243A]/8 dark:divide-white/8">
                  {section.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-3.5 py-2.5 align-top text-[#20243A]/78 dark:text-white/78"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

export function HistoryPage({ onOpenAuth }: HistoryPageProps) {
  const { user, authReady } = useAuth();
  const [items, setItems] = useState<HistoryItemDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [toolFilter, setToolFilter] = useState<'all' | HistoryToolKey>('all');
  const [selected, setSelected] = useState<HistoryItemDoc | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingAll, setClearingAll] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const list = await listUserHistory(user.uid);
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your AI history.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadHistory();
    } else {
      setItems([]);
      setSelected(null);
    }
  }, [user, loadHistory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (toolFilter !== 'all' && item.tool !== toolFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.toolLabel.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q)
      );
    });
  }, [items, search, toolFilter]);

  const handleDelete = async (id: string) => {
    if (!user || deletingId) return;
    setDeletingId(id);
    setError('');
    try {
      await deleteHistoryItem(user.uid, id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (selected?.id === id) setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete saved result.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAll = async () => {
    if (!user || clearingAll || items.length === 0) return;
    setClearingAll(true);
    setError('');
    try {
      await clearUserHistory(user.uid);
      setItems([]);
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear history.');
    } finally {
      setClearingAll(false);
    }
  };

  const selectedExportDoc = useMemo(
    () => (selected ? buildExportDocForHistory(selected) : null),
    [selected],
  );

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="AI History"
        title="Your private history of saved AI results."
        subtitle="Reopen, listen to, download, or manage results saved across every UnderstandMe AI tool. Only you can access your account history."
      />

      <section className="page-container py-10 lg:py-14 space-y-6">
        {authReady && !user ? (
          <div className="saas-card mx-auto max-w-lg p-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F0EEFE] dark:bg-[#6655E8]/25 text-[#6655E8] dark:text-[#A599FA]">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
              Sign in to view your private history
            </h2>
            <p className="text-sm text-[#20243A]/65 dark:text-white/65 leading-relaxed">
              Your saved quizzes, study guides, comparisons, explanations, and summaries are kept
              private inside your personal account.
            </p>
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="btn-primary !px-6 !py-3"
            >
              Sign In to Continue
            </button>
          </div>
        ) : (
          <>
            {/* Search & Filter Toolbar */}
            <div className="saas-card p-5 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#20243A]/40 dark:text-white/40" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search saved titles, summaries, or tools…"
                    className="form-field !pl-10"
                  />
                </div>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    disabled={clearingAll}
                    className="btn-secondary !py-2 !px-3.5 !text-xs text-rose-600 dark:text-rose-400 self-start sm:self-auto"
                  >
                    {clearingAll ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Clear All History
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {TOOL_FILTERS.map((filter) => (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={() => setToolFilter(filter.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      toolFilter === filter.key
                        ? 'bg-[#6655E8] text-white'
                        : 'bg-[#F7F8FC] dark:bg-white/6 text-[#20243A]/72 dark:text-white/72 hover:bg-[#F0EEFE] dark:hover:bg-white/12'
                    }`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-950/35 p-4 text-sm text-red-700 dark:text-red-300"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center py-16 text-sm text-[#20243A]/60 dark:text-white/60 gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-[#6655E8]" />
                <span>Loading your saved AI results…</span>
              </div>
            ) : filtered.length === 0 ? (
              <div className="saas-card p-12 text-center space-y-3">
                <BookOpen className="mx-auto h-9 w-9 text-[#6655E8]/60" />
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  {items.length === 0 ? 'No saved results yet' : 'No matching saved results'}
                </h3>
                <p className="text-sm text-[#20243A]/60 dark:text-white/60 max-w-md mx-auto">
                  {items.length === 0
                    ? 'When you generate results using AI Study Mode, Quiz Generator, Resume Helper, or other tools while signed in, they will appear here.'
                    : 'Try clearing your search text or selecting a different tool filter.'}
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    className="saas-card flex flex-col justify-between p-5 gap-4 transition hover:border-[#6655E8]/40"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#6655E8] dark:text-[#A599FA]">
                          {item.toolLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#20243A]/50 dark:text-white/50">
                          <Clock className="h-3 w-3" />
                          {formatDate(item.createdAt)}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white line-clamp-2">
                        {item.title}
                      </h3>
                      {item.summary && (
                        <p className="text-xs leading-relaxed text-[#20243A]/68 dark:text-white/68 line-clamp-3">
                          {item.summary}
                        </p>
                      )}
                      <p className="text-[11px] font-medium text-[#20243A]/48 dark:text-white/48">
                        Language: {item.language}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#20243A]/8 dark:border-white/8">
                      <button
                        type="button"
                        onClick={() => setSelected(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#F0EEFE]/75 dark:bg-[#6655E8]/22 px-3 py-1.5 text-xs font-semibold text-[#6655E8] dark:text-white hover:bg-[#F0EEFE] dark:hover:bg-[#6655E8]/35 transition cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Result
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        disabled={deletingId === item.id}
                        aria-label={`Delete ${item.title}`}
                        className="inline-flex items-center justify-center rounded-lg p-2 text-[#20243A]/45 dark:text-white/45 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition cursor-pointer"
                      >
                        {deletingId === item.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Saved Result Reader Modal */}
      {selected && selectedExportDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={selected.title}
        >
          <div className="relative flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#20243A] shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#20243A]/10 dark:border-white/10 p-5 sm:p-6">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#6655E8] dark:text-[#A599FA]">
                  {selected.toolLabel} · {selected.language} · {formatDate(selected.createdAt)}
                </p>
                <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                  {selected.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close saved result"
                className="rounded-lg p-1.5 text-[#20243A]/55 dark:text-white/55 hover:bg-[#20243A]/8 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-[#20243A]/8 dark:border-white/8 bg-[#F7F8FC]/70 dark:bg-white/4 px-5 py-3 sm:px-6">
              <ResultActionsBar exportDoc={selectedExportDoc} language={selected.language}>
                <button
                  type="button"
                  onClick={() => void handleDelete(selected.id)}
                  disabled={deletingId === selected.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-800/50 bg-white dark:bg-[#202235] px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/35 transition cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </ResultActionsBar>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              <SavedResultContent item={selected} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
