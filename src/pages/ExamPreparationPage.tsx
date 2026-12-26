import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { deleteExamResult, listExamResults, saveExamResult, saveHistoryItem } from '../lib/db';
import {
  buildSourcePayload,
  requestExamPaper,
  requestGradeShortAnswers,
  type ExamPaperResponse,
} from '../lib/toolsApi';
import type { ExportDocument } from '../lib/exportUtils';
import type { ExamQuestionResult, ExamResultDoc } from '../types';

export function ExamPreparationPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('text');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [questionCount, setQuestionCount] = useState(6);
  const [includeTypes, setIncludeTypes] = useState<Array<'mcq' | 'true_false' | 'short'>>([
    'mcq',
    'true_false',
    'short',
  ]);

  const [generating, setGenerating] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState('');

  const [exam, setExam] = useState<ExamPaperResponse | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [gradedResults, setGradedResults] = useState<ExamQuestionResult[] | null>(null);
  const [savedExam, setSavedExam] = useState(false);
  const [savingExam, setSavingExam] = useState(false);

  const [pastExams, setPastExams] = useState<ExamResultDoc[]>([]);

  const loadPastExams = useCallback(async () => {
    if (!user) {
      setPastExams([]);
      return;
    }
    try {
      const list = await listExamResults(user.uid);
      setPastExams(list);
    } catch {
      // non-blocking
    }
  }, [user]);

  useEffect(() => {
    void loadPastExams();
  }, [loadPastExams]);

  const toggleType = (t: 'mcq' | 'true_false' | 'short') => {
    setIncludeTypes((prev) => {
      if (prev.includes(t)) {
        return prev.length > 1 ? prev.filter((x) => x !== t) : prev;
      }
      return [...prev, t];
    });
  };

  const handleGenerate = async () => {
    setError('');
    setGenerating(true);
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Exam Study Notes',
      });
      const res = await requestExamPaper({
        source,
        targetLanguage,
        questionCount,
        difficulty,
        includeTypes,
      });
      setExam(res);
      setAnswers({});
      setGradedResults(null);
      setSavedExam(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate exam paper.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitExam = async () => {
    if (!exam) return;
    setError('');
    setGrading(true);
    try {
      const shortItems = exam.questions
        .filter((q) => q.type === 'short')
        .map((q) => ({
          id: q.id,
          question: q.question,
          correctAnswer: q.correctAnswer,
          userAnswer: (answers[q.id] || '').trim(),
        }));

      let shortGradesMap = new Map<number, { isCorrect: boolean; feedback: string }>();
      if (shortItems.length > 0) {
        const grades = await requestGradeShortAnswers({ targetLanguage, items: shortItems });
        shortGradesMap = new Map(grades.map((g) => [g.id, { isCorrect: g.isCorrect, feedback: g.feedback }]));
      }

      const evaluated: ExamQuestionResult[] = exam.questions.map((q) => {
        const userAns = (answers[q.id] || '').trim();
        if (q.type === 'short') {
          const grade = shortGradesMap.get(q.id);
          return {
            id: q.id,
            type: q.type,
            question: q.question,
            options: q.options || [],
            correctAnswer: q.correctAnswer,
            userAnswer: userAns || '(No answer)',
            isCorrect: Boolean(grade?.isCorrect),
            explanation: grade?.feedback || q.explanation,
          };
        }
        const isCorrect =
          userAns.toLowerCase() === String(q.correctAnswer || '').trim().toLowerCase();
        return {
          id: q.id,
          type: q.type,
          question: q.question,
          options: q.options || [],
          correctAnswer: q.correctAnswer,
          userAnswer: userAns || '(No answer)',
          isCorrect,
          explanation: q.explanation,
        };
      });

      setGradedResults(evaluated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not grade your answers. Please retry.');
    } finally {
      setGrading(false);
    }
  };

  const handleSaveResult = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    if (!exam || !gradedResults) return;
    setSavingExam(true);
    setError('');
    try {
      const saved = await saveExamResult({
        ownerId: user.uid,
        title: exam.title,
        difficulty: exam.difficulty,
        language: targetLanguage,
        questions: gradedResults,
      });
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'exam-preparation',
        toolLabel: 'Exam Preparation',
        title: saved.title,
        summary: `Score: ${saved.correctCount}/${saved.totalQuestions} (${saved.scorePercent}%)`,
        language: targetLanguage,
        data: saved,
      }).catch(() => {});
      setSavedExam(true);
      await loadPastExams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save exam result.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleDeletePast = async (id: string) => {
    if (!user) return;
    try {
      await deleteExamResult(user.uid, id);
      setPastExams((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete exam result.');
    }
  };

  const correctCount = gradedResults ? gradedResults.filter((r) => r.isCorrect).length : 0;
  const scorePercent =
    gradedResults && gradedResults.length > 0
      ? Math.round((correctCount / gradedResults.length) * 100)
      : 0;

  const exportDoc: ExportDocument = {
    title: exam?.title || 'Exam Preparation Paper',
    subtitle: `${difficulty.toUpperCase()} · ${targetLanguage}`,
    fileNameBase: exam?.title || 'exam-prep',
    sections: gradedResults
      ? [
          {
            type: 'paragraph',
            text: `Final Score: ${correctCount} / ${gradedResults.length} (${scorePercent}%)`,
          },
          ...gradedResults.flatMap((q, i) => [
            { type: 'heading' as const, text: `Q${i + 1}. ${q.question}`, level: 2 as const },
            {
              type: 'paragraph' as const,
              text: `Your Answer: ${q.userAnswer}\nCorrect Answer: ${q.correctAnswer}\nResult: ${
                q.isCorrect ? 'Correct' : 'Needs Review'
              }\nExplanation: ${q.explanation}`,
            },
          ]),
        ]
      : [],
  };

  return (
    <div>
      <PageHeader
        eyebrow="LEARN · PRACTICE EXAMS"
        title="Exam Preparation Mode"
        subtitle="Generate mixed MCQ, True/False, and Short Answer practice exams with AI grading and detailed explanations for every mistake."
      />

      <div className="page-container py-10 sm:py-14 space-y-10">
        {!exam ? (
          <div className="mx-auto max-w-3xl saas-card p-6 sm:p-8 space-y-6">
            <SourceInputPanel
              mode={mode}
              onModeChange={setMode}
              file={file}
              onFileChange={setFile}
              text={text}
              onTextChange={setText}
              fileLabel="Upload syllabus, textbook chapter, or notes"
              textPlaceholder="Paste study material to create a practice exam…"
              onError={setError}
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                  Language
                </label>
                <select
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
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
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                  className="form-field"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                  Questions ({questionCount})
                </label>
                <input
                  type="range"
                  min={3}
                  max={20}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full accent-[#6655E8] mt-2.5"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-2">
                Question Types
              </label>
              <div className="flex flex-wrap gap-2">
                {([
                  ['mcq', 'Multiple Choice'],
                  ['true_false', 'True / False'],
                  ['short', 'Short Answer'],
                ] as const).map(([key, label]) => {
                  const active = includeTypes.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleType(key)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'border-[#6655E8] bg-[#F0EEFE] dark:bg-[#6655E8]/22 text-[#5544D6] dark:text-[#B9B0FC]'
                          : 'border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#191B2B] text-[#20243A]/70 dark:text-white/70'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || (mode === 'file' ? !file : !text.trim())}
              className="btn-primary !py-3 !px-6 disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generating exam…</span>
                </>
              ) : (
                <>
                  <ClipboardCheck className="h-4 w-4" />
                  <span>Start Practice Exam</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-6">
            <div className="saas-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                  {exam.title}
                </h2>
                <p className="text-xs text-[#20243A]/60 dark:text-white/60 mt-0.5">
                  {exam.questions.length} questions · {exam.difficulty.toUpperCase()} · {targetLanguage}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {gradedResults && (
                  <ResultActionsBar
                    exportDoc={exportDoc}
                    language={targetLanguage}
                    onSaveHistory={handleSaveResult}
                    isSaved={savedExam}
                    saving={savingExam}
                    canSave={Boolean(user)}
                    onRequireSignIn={() => onOpenAuth?.('signin')}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setExam(null);
                    setGradedResults(null);
                    setAnswers({});
                    setSavedExam(false);
                  }}
                  className="btn-secondary !py-2 !px-3.5 !text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> New Exam
                </button>
              </div>
            </div>

            {gradedResults && (
              <div className="saas-card p-6 border-[#6655E8]/30 bg-[#F0EEFE]/35 dark:bg-[#6655E8]/12 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#5544D6] dark:text-[#B9B0FC]">
                    Exam Score
                  </p>
                  <p className="mt-1 font-display text-3xl font-bold text-[#20243A] dark:text-white tabular-nums">
                    {correctCount} / {gradedResults.length} ({scorePercent}%)
                  </p>
                </div>
                <p className="text-sm text-[#20243A]/72 dark:text-white/72 max-w-md">
                  Review each question below to see the correct answer and explanation for anything you missed.
                </p>
              </div>
            )}

            <div className="space-y-4">
              {exam.questions.map((q, idx) => {
                const evaluated = gradedResults?.find((r) => r.id === q.id);
                return (
                  <div key={q.id} className="saas-card p-5 sm:p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-display text-base font-bold text-[#20243A] dark:text-white">
                        {idx + 1}. {q.question}
                      </p>
                      <span className="shrink-0 rounded-md bg-[#F1F2F8] dark:bg-white/10 px-2 py-0.5 text-[11px] font-semibold uppercase text-[#20243A]/65 dark:text-white/65">
                        {q.type === 'true_false' ? 'T / F' : q.type}
                      </span>
                    </div>

                    {q.type === 'short' ? (
                      <textarea
                        rows={3}
                        disabled={Boolean(gradedResults)}
                        value={answers[q.id] || ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Write your short answer here…"
                        className="form-field"
                      />
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {(q.type === 'true_false' && (!q.options || q.options.length === 0)
                          ? ['True', 'False']
                          : q.options
                        ).map((opt) => {
                          const selected = answers[q.id] === opt;
                          const isRightOpt =
                            evaluated &&
                            opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={Boolean(gradedResults)}
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                              className={`rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition cursor-pointer ${
                                evaluated
                                  ? isRightOpt
                                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200'
                                    : selected
                                      ? 'border-red-400 bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-300'
                                      : 'border-[#20243A]/10 dark:border-white/10 opacity-70'
                                  : selected
                                    ? 'border-[#6655E8] bg-[#F0EEFE] dark:bg-[#6655E8]/22 text-[#5544D6] dark:text-white'
                                    : 'border-[#20243A]/10 dark:border-white/12 hover:border-[#6655E8]/40'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {evaluated && (
                      <div
                        className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                          evaluated.isCorrect
                            ? 'border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
                            : 'border-red-200 dark:border-red-800/50 bg-red-50/70 dark:bg-red-950/25 text-red-900 dark:text-red-200'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          {evaluated.isCorrect ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <XCircle className="h-4 w-4 text-red-600" />
                          )}
                          <span>{evaluated.isCorrect ? 'Correct' : 'Incorrect'}</span>
                        </div>
                        {!evaluated.isCorrect && (
                          <p>
                            <strong>Correct answer:</strong> {evaluated.correctAnswer}
                          </p>
                        )}
                        <p className="leading-relaxed opacity-90">{evaluated.explanation}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {!gradedResults && (
              <button
                type="button"
                onClick={handleSubmitExam}
                disabled={grading}
                className="btn-primary !py-3 !px-6 disabled:opacity-60"
              >
                {grading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Grading exam…</span>
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="h-4 w-4" />
                    <span>Submit &amp; Grade Exam</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {user && pastExams.length > 0 && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
              Past Exam Results
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pastExams.map((r) => (
                <div key={r.id} className="saas-card p-5 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-sm font-bold text-[#20243A] dark:text-white line-clamp-1">
                      {r.title}
                    </p>
                    <p className="mt-1 text-xs text-[#20243A]/60 dark:text-white/60 tabular-nums">
                      {r.correctCount}/{r.totalQuestions} ({r.scorePercent}%) · {r.difficulty} · {r.language}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeletePast(r.id)}
                    aria-label="Delete exam result"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
