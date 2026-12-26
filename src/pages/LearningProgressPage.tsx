import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Highlighter,
  Layers,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import {
  listExamResults,
  listFlashcardDecks,
  listPdfNotes,
  listUserExplanations,
  listUserHistory,
} from '../lib/db';
import type {
  ExamResultDoc,
  FlashcardDeckDoc,
  HistoryItemDoc,
  PdfNoteAnnotationDoc,
  SavedExplanationDoc,
} from '../types';

function formatShortDate(ts: unknown): string {
  try {
    if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      return (ts as { toDate: () => Date }).toDate().toLocaleDateString();
    }
    if (typeof ts === 'string' || typeof ts === 'number') {
      const d = new Date(ts);
      if (!Number.isNaN(d.getTime())) return d.toLocaleDateString();
    }
  } catch {
    // ignore
  }
  return 'Recent';
}

export function LearningProgressPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, authReady } = useAuth();
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<HistoryItemDoc[]>([]);
  const [exams, setExams] = useState<ExamResultDoc[]>([]);
  const [decks, setDecks] = useState<FlashcardDeckDoc[]>([]);
  const [notes, setNotes] = useState<PdfNoteAnnotationDoc[]>([]);
  const [explanations, setExplanations] = useState<SavedExplanationDoc[]>([]);

  useEffect(() => {
    if (!user) {
      setHistory([]);
      setExams([]);
      setDecks([]);
      setNotes([]);
      setExplanations([]);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([
      listUserHistory(user.uid).catch(() => []),
      listExamResults(user.uid).catch(() => []),
      listFlashcardDecks(user.uid).catch(() => []),
      listPdfNotes(user.uid).catch(() => []),
      listUserExplanations(user.uid).catch(() => []),
    ])
      .then(([h, e, d, n, ex]) => {
        if (!active) return;
        setHistory(h);
        setExams(e);
        setDecks(d);
        setNotes(n);
        setExplanations(ex);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const totalCardsLearned = decks.reduce((sum, d) => sum + (d.learnedCount || 0), 0);
  const totalCards = decks.reduce((sum, d) => sum + (d.cardCount || 0), 0);
  const avgExamScore =
    exams.length > 0
      ? Math.round(exams.reduce((sum, e) => sum + (e.scorePercent || 0), 0) / exams.length)
      : null;

  const toolCountsMap = new Map<string, number>();
  history.forEach((item) => {
    const label = item.toolLabel || item.tool;
    toolCountsMap.set(label, (toolCountsMap.get(label) || 0) + 1);
  });
  const toolActivityData = Array.from(toolCountsMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const examTrendData = [...exams]
    .reverse()
    .map((e, i) => ({
      attempt: e.title.length > 14 ? `${e.title.slice(0, 14)}…` : e.title || `Exam ${i + 1}`,
      score: e.scorePercent,
    }));

  const hasAnyData =
    history.length > 0 || exams.length > 0 || decks.length > 0 || notes.length > 0 || explanations.length > 0;

  return (
    <div>
      <PageHeader
        eyebrow="LEARN · REAL ACTIVITY ANALYTICS"
        title="Learning Progress Tracker"
        subtitle="Track your real saved study activities, exam scores, mastered flashcards, and PDF annotations from your account."
      />

      <div className="page-container py-10 sm:py-14 space-y-8">
        {!authReady || loading ? (
          <div className="flex min-h-[260px] items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#6655E8]" />
          </div>
        ) : !user ? (
          <div className="mx-auto max-w-md saas-card p-8 text-center space-y-4">
            <BarChart3 className="mx-auto h-9 w-9 text-[#6655E8]" />
            <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
              Sign in to view your progress
            </h2>
            <p className="text-sm text-[#20243A]/65 dark:text-white/65">
              Your learning metrics are calculated strictly from your real saved exams, flashcards, PDF notes, and tool history.
            </p>
            <button
              type="button"
              onClick={() => onOpenAuth?.('signin')}
              className="btn-primary !py-2.5 !px-5 !text-sm"
            >
              Sign In
            </button>
          </div>
        ) : (
          <>
            {/* KPI Summary Cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="saas-card p-5">
                <div className="flex items-center justify-between text-xs font-semibold text-[#20243A]/60 dark:text-white/60">
                  <span>Saved Activities</span>
                  <Sparkles className="h-4 w-4 text-[#6655E8]" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {history.length + explanations.length}
                </p>
                <p className="mt-1 text-xs text-[#20243A]/55 dark:text-white/55">
                  {explanations.length} library explanations · {history.length} tool saves
                </p>
              </div>

              <div className="saas-card p-5">
                <div className="flex items-center justify-between text-xs font-semibold text-[#20243A]/60 dark:text-white/60">
                  <span>Average Exam Score</span>
                  <ClipboardCheck className="h-4 w-4 text-emerald-500" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {avgExamScore !== null ? `${avgExamScore}%` : '—'}
                </p>
                <p className="mt-1 text-xs text-[#20243A]/55 dark:text-white/55">
                  {exams.length} completed {exams.length === 1 ? 'exam' : 'exams'}
                </p>
              </div>

              <div className="saas-card p-5">
                <div className="flex items-center justify-between text-xs font-semibold text-[#20243A]/60 dark:text-white/60">
                  <span>Flashcards Mastered</span>
                  <Layers className="h-4 w-4 text-sky-500" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {totalCardsLearned}
                </p>
                <p className="mt-1 text-xs text-[#20243A]/55 dark:text-white/55">
                  of {totalCards} cards across {decks.length} {decks.length === 1 ? 'deck' : 'decks'}
                </p>
              </div>

              <div className="saas-card p-5">
                <div className="flex items-center justify-between text-xs font-semibold text-[#20243A]/60 dark:text-white/60">
                  <span>PDF Highlights &amp; Notes</span>
                  <Highlighter className="h-4 w-4 text-amber-500" />
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-[#20243A] dark:text-white tabular-nums">
                  {notes.length}
                </p>
                <p className="mt-1 text-xs text-[#20243A]/55 dark:text-white/55">
                  Saved annotations
                </p>
              </div>
            </div>

            {!hasAnyData ? (
              <div className="saas-card p-10 text-center space-y-4">
                <BookOpen className="mx-auto h-9 w-9 text-[#6655E8]/60" />
                <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  No saved learning activity yet
                </h2>
                <p className="mx-auto max-w-md text-sm text-[#20243A]/65 dark:text-white/65">
                  Save results in Flashcards, Exam Preparation, PDF Notes, or any AI tool to see your real progress charts here.
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-1">
                  <Link to="/flashcards" className="btn-primary !py-2 !px-4 !text-xs">
                    Try Flashcards
                  </Link>
                  <Link to="/exam-preparation" className="btn-secondary !py-2 !px-4 !text-xs">
                    Start Practice Exam
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="saas-card p-6 space-y-4">
                  <h2 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                    Saved Activity by Tool
                  </h2>
                  {toolActivityData.length === 0 ? (
                    <p className="text-xs text-[#20243A]/58 dark:text-white/58 py-12 text-center">
                      Save results from any AI tool to see your breakdown.
                    </p>
                  ) : (
                    <div className="h-[260px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={toolActivityData} margin={{ top: 8, right: 12, left: -16, bottom: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-18} textAnchor="end" interval={0} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="count" fill="#6655E8" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="saas-card p-6 space-y-4">
                  <h2 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                    Practice Exam Score Trend (%)
                  </h2>
                  {examTrendData.length === 0 ? (
                    <p className="text-xs text-[#20243A]/58 dark:text-white/58 py-12 text-center">
                      Complete and save an exam in Exam Preparation Mode to track scores over time.
                    </p>
                  ) : (
                    <div className="h-[260px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={examTrendData} margin={{ top: 8, right: 16, left: -16, bottom: 16 }}>
                          <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                          <XAxis dataKey="attempt" tick={{ fontSize: 11 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Line type="monotone" dataKey="score" stroke="#8B7CF6" strokeWidth={2.5} dot={{ r: 4 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Recent Activity List */}
            {history.length > 0 && (
              <div className="saas-card p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                    Recent Saved Activity
                  </h2>
                  <Link to="/history" className="text-xs font-semibold text-[#6655E8] hover:underline">
                    View all history
                  </Link>
                </div>
                <div className="divide-y divide-[#20243A]/8 dark:divide-white/10">
                  {history.slice(0, 8).map((item) => (
                    <div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-[#20243A] dark:text-white">
                          {item.title}
                        </p>
                        <p className="text-xs text-[#20243A]/58 dark:text-white/58">
                          {item.toolLabel} · {item.language}
                        </p>
                      </div>
                      <span className="text-xs text-[#20243A]/50 dark:text-white/50 tabular-nums">
                        {formatShortDate(item.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
