import { useEffect, useState } from 'react';
import { AlertCircle, Briefcase, Loader2, MessageSquare, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ListenToAnswer } from '../components/ListenToAnswer';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { deleteInterviewSession, listInterviewSessions, saveInterviewSession } from '../lib/db';
import {
  requestInterviewEvaluation,
  requestInterviewQuestions,
  type InterviewEvaluationResult,
  type InterviewPrepResult,
} from '../lib/toolsApi';
import type { InterviewSessionDoc } from '../types';

export function InterviewPrepPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [role, setRole] = useState('');
  const [level, setLevel] = useState<'fresher' | 'mid' | 'senior' | 'executive'>('fresher');
  const [focus, setFocus] = useState<'mixed' | 'behavioral' | 'technical' | 'hr'>('mixed');
  const [count, setCount] = useState(5);
  const [language, setLanguage] = useState('English');
  const [jobDescription, setJobDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [prep, setPrep] = useState<InterviewPrepResult | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [userAnswer, setUserAnswer] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<InterviewEvaluationResult | null>(null);
  const [history, setHistory] = useState<InterviewSessionDoc[]>([]);

  useEffect(() => {
    if (!user) {
      setHistory([]);
      return;
    }
    listInterviewSessions(user.uid).then(setHistory).catch(() => {});
  }, [user]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role.trim()) {
      setError('Please enter a target job role.');
      return;
    }
    setLoading(true);
    setError('');
    setEvaluation(null);
    setUserAnswer('');
    try {
      const res = await requestInterviewQuestions({
        role: role.trim(),
        level,
        focus,
        count,
        jobDescription: jobDescription.trim() || undefined,
        targetLanguage: language,
      });
      setPrep(res);
      setActiveIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate interview questions.');
    } finally {
      setLoading(false);
    }
  };

  const activeQuestion = prep?.questions[activeIdx];

  const handleEvaluate = async () => {
    if (!activeQuestion || !userAnswer.trim()) return;
    setEvaluating(true);
    setError('');
    try {
      const ev = await requestInterviewEvaluation({
        role: role.trim(),
        level,
        question: activeQuestion.question,
        userAnswer: userAnswer.trim(),
        targetLanguage: language,
      });
      setEvaluation(ev);
      if (user) {
        const saved = await saveInterviewSession({
          ownerId: user.uid,
          role: role.trim(),
          level,
          language,
          question: activeQuestion.question,
          userAnswer: userAnswer.trim(),
          score: ev.score,
          feedback: ev.verdict,
          sampleAnswer: ev.sampleAnswer,
        });
        setHistory((prev) => [saved, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not evaluate your answer.');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="INTERVIEW PREPARATION"
        title="Practice Role-Specific Interviews"
        subtitle="Generate tailored interview questions, submit your answers for honest AI feedback, and save your mock interview practice history."
      />

      <div className="page-container mt-8 max-w-5xl space-y-6">
        <form onSubmit={handleGenerate} className="saas-card p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">Target Role</label>
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g., Frontend Developer, Sales Executive, Accountant"
                className="form-field"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Level</label>
              <select value={level} onChange={(e) => setLevel(e.target.value as typeof level)} className="form-field">
                <option value="fresher">Fresher / Entry</option>
                <option value="mid">Mid-Level</option>
                <option value="senior">Senior</option>
                <option value="executive">Lead / Executive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Focus</label>
              <select value={focus} onChange={(e) => setFocus(e.target.value as typeof focus)} className="form-field">
                <option value="mixed">Mixed</option>
                <option value="technical">Technical</option>
                <option value="behavioral">Behavioral</option>
                <option value="hr">HR / General</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">Optional Job Description</label>
              <input
                type="text"
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste key skills or requirements…"
                className="form-field"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Questions</label>
                <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="form-field">
                  <option value={4}>4</option>
                  <option value={5}>5</option>
                  <option value={8}>8</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Language</label>
                <select value={language} onChange={(e) => setLanguage(e.target.value)} className="form-field">
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.label}>{l.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Briefcase className="h-4 w-4" />}
            {loading ? 'Preparing Questions…' : 'Start Mock Interview'}
          </button>
        </form>

        {prep && activeQuestion && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-4 space-y-2">
              {prep.questions.map((q, idx) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setActiveIdx(idx);
                    setUserAnswer('');
                    setEvaluation(null);
                  }}
                  className={`w-full text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                    idx === activeIdx
                      ? 'border-[#6655E8] bg-[#6655E8]/10'
                      : 'border-[#20243A]/10 dark:border-white/10 bg-white dark:bg-[#202235]'
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#6655E8]">
                    Q{idx + 1} · {q.category}
                  </p>
                  <p className="text-xs font-medium mt-1 line-clamp-2">{q.question}</p>
                </button>
              ))}
            </div>

            <div className="lg:col-span-8 saas-card p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#6655E8]">
                    {activeQuestion.category}
                  </span>
                  <h2 className="font-display text-xl font-bold mt-1">{activeQuestion.question}</h2>
                </div>
                <ListenToAnswer text={activeQuestion.question} language={language} compact label="Hear Q" />
              </div>

              <p className="text-xs text-[#20243A]/68 dark:text-white/68 bg-[#F7F8FC] dark:bg-[#191B2B] rounded-xl p-3">
                What interviewers check: {activeQuestion.whatInterviewerChecks}
              </p>

              <div className="space-y-2">
                <label className="block text-xs font-semibold">Your Answer</label>
                <textarea
                  value={userAnswer}
                  onChange={(e) => setUserAnswer(e.target.value)}
                  rows={5}
                  placeholder="Write your answer as you would speak it in an interview…"
                  className="form-field resize-y"
                />
                <button
                  type="button"
                  disabled={evaluating || !userAnswer.trim()}
                  onClick={() => void handleEvaluate()}
                  className="btn-primary inline-flex items-center gap-2"
                >
                  {evaluating ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquare className="h-4 w-4" />}
                  {evaluating ? 'Reviewing Answer…' : 'Get AI Feedback'}
                </button>
              </div>

              {evaluation && (
                <div className="rounded-2xl border border-[#6655E8]/25 bg-[#6655E8]/5 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-base font-bold">Feedback Summary</p>
                    <span className="font-display text-lg font-bold text-[#6655E8]">
                      {evaluation.score}/10
                    </span>
                  </div>
                  <p className="text-sm text-[#20243A]/82 dark:text-white/82">{evaluation.verdict}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-bold text-emerald-600 mb-1">Strengths</p>
                      <ul className="list-disc list-inside text-xs space-y-0.5">
                        {evaluation.strengths.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-amber-600 mb-1">How to Improve</p>
                      <ul className="list-disc list-inside text-xs space-y-0.5">
                        {evaluation.improvements.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-[#202235] p-3.5 text-xs leading-relaxed">
                    <p className="font-bold text-[#6655E8] mb-1">Stronger Sample Answer</p>
                    <p>{evaluation.sampleAnswer}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className="saas-card p-6 space-y-3">
            <h3 className="font-display text-base font-bold">Saved Practice History</h3>
            <div className="space-y-2.5">
              {history.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#6655E8]">
                      {item.role} · Score {item.score}/10
                    </p>
                    <p className="text-sm font-medium mt-0.5">{item.question}</p>
                    <p className="text-xs opacity-70 mt-1">{item.feedback}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user) return;
                      await deleteInterviewSession(user.uid, item.id);
                      setHistory((prev) => prev.filter((x) => x.id !== item.id));
                    }}
                    className="p-1.5 rounded-lg hover:bg-red-500/15 hover:text-red-500"
                    aria-label="Delete session"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {!user && (
          <p className="text-center text-xs text-[#20243A]/60 dark:text-white/60">
            <button type="button" onClick={() => onOpenAuth?.('signin')} className="text-[#6655E8] font-semibold hover:underline cursor-pointer">
              Sign in
            </button>{' '}
            to save your mock interview scores and feedback history.
          </p>
        )}
      </div>
    </div>
  );
}
