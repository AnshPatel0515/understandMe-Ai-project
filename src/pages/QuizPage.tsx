import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, HelpCircle } from 'lucide-react';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { quizToExportDoc } from '../lib/exportUtils';
import { buildSourcePayload, requestQuiz, type QuizResponse } from '../lib/toolsApi';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { useAuth } from '../contexts/AuthContext';

export function QuizPage() {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [questionCount, setQuestionCount] = useState(6);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [quiz, setQuiz] = useState<QuizResponse | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [revealAll, setRevealAll] = useState(false);
  const [savedHistory, setSavedHistory] = useState(false);

  const exportDoc = useMemo(
    () => (quiz ? quizToExportDoc(quiz, targetLanguage) : null),
    [quiz, targetLanguage],
  );

  const persistQuiz = async (generated: QuizResponse) => {
    if (!user) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'quiz',
        toolLabel: 'Quiz Generator',
        title: generated.title,
        summary: `${generated.questions.length} ${difficulty} questions`,
        language: targetLanguage,
        data: generated,
      });
      setSavedHistory(true);
    } catch {
      // Optional history save must not block results
    }
  };

  const handleGenerate = async () => {
    if (loading) return;
    setError('');
    setSavedHistory(false);
    setLoading(true);
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Study Notes',
      });
      const generated = await requestQuiz({
        source,
        targetLanguage,
        questionCount,
        difficulty,
      });
      setQuiz(generated);
      setAnswers({});
      setRevealed({});
      setRevealAll(false);
      if (user) void persistQuiz(generated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate quiz.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Quiz Generator"
        title="Turn any document into a practice quiz."
        subtitle="Generate multiple-choice, true/false, and short-answer questions with grounded answers and clear explanations."
      />

      <section className="page-container py-10 lg:py-14 space-y-10">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7 saas-card p-6 sm:p-8">
            <SourceInputPanel
              mode={mode}
              onModeChange={setMode}
              file={file}
              onFileChange={setFile}
              text={text}
              onTextChange={setText}
              fileLabel="Upload study notes, PDF, DOCX, or image"
              textPlaceholder="Paste lecture notes, a chapter excerpt, or policy text…"
              onError={setError}
            />
          </div>

          <div className="lg:col-span-5 saas-card p-6 sm:p-8 space-y-5 h-fit">
            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Quiz language
              </label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                disabled={loading}
                className="form-field disabled:opacity-60"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} — {l.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                  Questions
                </label>
                <select
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  disabled={loading}
                  className="form-field tabular-nums disabled:opacity-60"
                >
                  {[4, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n} questions
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                  disabled={loading}
                  className="form-field disabled:opacity-60"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex flex-col gap-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/50 p-3.5 text-xs text-red-700 dark:text-red-300"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={loading}
                  className="self-start rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60"
                >
                  Retry
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="btn-primary w-full !py-3.5"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating quiz…
                </>
              ) : (
                <>
                  <HelpCircle className="h-4 w-4" />
                  Generate Quiz
                </>
              )}
            </button>
          </div>
        </div>

        {quiz && exportDoc && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
                  {quiz.title}
                </h2>
                <p className="text-sm text-[#20243A]/62 dark:text-white/62 tabular-nums">
                  {quiz.questions.length} questions generated from your source
                </p>
              </div>
              <ResultActionsBar
                exportDoc={exportDoc}
                language={targetLanguage}
                onSaveHistory={user ? () => persistQuiz(quiz) : undefined}
                isSaved={savedHistory}
              >
                <button
                  type="button"
                  onClick={() => setRevealAll((v) => !v)}
                  className="btn-secondary !py-2 !px-4 !text-xs"
                >
                  {revealAll ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {revealAll ? 'Hide all answers' : 'Reveal all answers'}
                </button>
              </ResultActionsBar>
            </div>

            <SmartSuggestions
              suggestions={[
                `Explain the hardest concepts from "${quiz.title}"`,
                `Give me a quick study summary for this quiz`,
                `What mistakes do students usually make on this topic?`,
              ]}
              chatContext={{
                title: quiz.title,
                summary: `${quiz.questions.length} quiz questions`,
                explanation: quiz.questions
                  .map((q) => `Q: ${q.question} | A: ${q.correctAnswer} — ${q.explanation}`)
                  .join('\n'),
              }}
            />

            <div className="space-y-4">
              {quiz.questions.map((q, idx) => {
                const isShown = revealAll || revealed[q.id];
                const typeLabel =
                  q.type === 'mcq'
                    ? 'Multiple Choice'
                    : q.type === 'true_false'
                      ? 'True or False'
                      : 'Short Answer';

                return (
                  <div key={q.id} className="saas-card p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-medium text-[#6655E8] dark:text-[#A599FA] tabular-nums">
                        Question {idx + 1} · {typeLabel}
                      </p>
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-bold text-[#20243A] dark:text-white">
                      {q.question}
                    </h3>

                    {q.type === 'short' ? (
                      <input
                        type="text"
                        value={answers[q.id] ?? ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Type your answer…"
                        className="form-field"
                      />
                    ) : (
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {q.options.map((opt, optIdx) => {
                          const picked = answers[q.id] === opt;
                          const isCorrect = opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
                          return (
                            <button
                              key={`${q.id}_${optIdx}`}
                              type="button"
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                              className={`rounded-xl border px-4 py-3 text-left text-sm transition-colors cursor-pointer ${
                                isShown && isCorrect
                                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 font-semibold'
                                  : picked
                                    ? 'border-[#6655E8] bg-[#F0EEFE]/70 dark:bg-[#6655E8]/22 text-[#20243A] dark:text-white font-medium'
                                    : 'border-[#20243A]/10 dark:border-white/12 hover:border-[#6655E8]/40'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setRevealed((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                        className="text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline cursor-pointer"
                      >
                        {isShown ? 'Hide answer' : 'Show answer & explanation'}
                      </button>

                      {isShown && (
                        <div className="mt-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-1.5 text-sm">
                          <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            Answer: {q.correctAnswer}
                          </p>
                          <p className="text-[#20243A]/78 dark:text-white/78 leading-relaxed">
                            {q.explanation}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
