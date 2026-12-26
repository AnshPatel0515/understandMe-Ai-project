import { useState } from 'react';
import { AlertCircle, CheckCircle2, Languages, Loader2, Sparkles } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ListenToAnswer } from '../components/ListenToAnswer';
import { LANGUAGES } from '../lib/constants';
import {
  requestLanguageCheck,
  requestLanguagePractice,
  type LanguageCheckResult,
  type LanguagePracticeResult,
} from '../lib/toolsApi';

export function LanguagePracticePage(_props: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const [practiceLanguage, setPracticeLanguage] = useState('English');
  const [supportLanguage, setSupportLanguage] = useState('Gujarati');
  const [mode, setMode] = useState<'vocabulary' | 'grammar' | 'conversation'>('conversation');
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [topic, setTopic] = useState('Daily Conversation');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [practice, setPractice] = useState<LanguagePracticeResult | null>(null);
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});

  const [sentence, setSentence] = useState('');
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<LanguageCheckResult | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setRevealed({});
    try {
      const res = await requestLanguagePractice({
        practiceLanguage,
        supportLanguage,
        mode,
        level,
        topic: topic.trim() || 'Daily Conversation',
      });
      setPractice(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load practice lesson.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckSentence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sentence.trim()) return;
    setChecking(true);
    setError('');
    try {
      const fb = await requestLanguageCheck({
        practiceLanguage,
        supportLanguage,
        userSentence: sentence.trim(),
      });
      setFeedback(fb);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check your sentence.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="LANGUAGE PRACTICE"
        title="Practice Speaking, Grammar & Vocab"
        subtitle="Build fluency in English, Gujarati, Hindi, and more with audio pronunciation playback, dialogues, exercises, and sentence feedback."
      />

      <div className="page-container mt-8 max-w-5xl space-y-6">
        <form onSubmit={handleGenerate} className="saas-card p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Language to Practice</label>
              <select value={practiceLanguage} onChange={(e) => setPracticeLanguage(e.target.value)} className="form-field">
                {LANGUAGES.map((l) => <option key={l.code} value={l.label}>{l.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Explain In</label>
              <select value={supportLanguage} onChange={(e) => setSupportLanguage(e.target.value)} className="form-field">
                {LANGUAGES.map((l) => <option key={l.code} value={l.label}>{l.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Focus</label>
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="form-field">
                <option value="conversation">Conversation</option>
                <option value="vocabulary">Vocabulary</option>
                <option value="grammar">Grammar</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Level</label>
              <select value={level} onChange={(e) => setLevel(e.target.value as typeof level)} className="form-field">
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Topic: Job interview, ordering food, travel, office emails…"
              className="form-field flex-1"
            />
            <button type="submit" disabled={loading} className="btn-primary inline-flex items-center justify-center gap-2 shrink-0">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Languages className="h-4 w-4" />}
              {loading ? 'Loading Lesson…' : 'Start Practice'}
            </button>
          </div>
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </form>

        {/* Live Sentence Checker */}
        <form onSubmit={handleCheckSentence} className="saas-card p-6 space-y-3">
          <h2 className="font-display text-base font-bold inline-flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#6655E8]" />
            Quick Sentence Correction
          </h2>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              placeholder={`Write a ${practiceLanguage} sentence to check grammar & natural phrasing…`}
              className="form-field flex-1"
            />
            <button type="submit" disabled={checking || !sentence.trim()} className="btn-secondary shrink-0 inline-flex items-center justify-center gap-2">
              {checking && <Loader2 className="h-4 w-4 animate-spin" />}
              Check Sentence
            </button>
          </div>

          {feedback && (
            <div className="rounded-2xl border border-[#6655E8]/25 bg-[#6655E8]/5 p-4 space-y-2.5 mt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold inline-flex items-center gap-1.5">
                  <CheckCircle2 className={`h-4 w-4 ${feedback.isNatural ? 'text-emerald-500' : 'text-amber-500'}`} />
                  {feedback.correctedSentence}
                </p>
                <ListenToAnswer text={feedback.correctedSentence} language={practiceLanguage} compact label="Listen" />
              </div>
              <p className="text-xs text-[#20243A]/78 dark:text-white/78">{feedback.explanation}</p>
              {feedback.mistakes.length > 0 && (
                <div className="space-y-1">
                  {feedback.mistakes.map((m, i) => (
                    <p key={i} className="text-xs">
                      <span className="line-through text-red-500">{m.original}</span> →{' '}
                      <span className="font-semibold text-emerald-600">{m.correction}</span> ({m.reason})
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>

        {practice && (
          <div className="saas-card p-6 space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold">{practice.title}</h2>
              <p className="text-sm text-[#20243A]/78 dark:text-white/78 mt-1">{practice.overview}</p>
            </div>

            {practice.vocabulary.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold">Vocabulary & Pronunciation</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {practice.vocabulary.map((v, i) => (
                    <div key={i} className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-sm text-[#6655E8]">{v.word}</p>
                        <ListenToAnswer text={v.word} language={practiceLanguage} compact label="Hear" />
                      </div>
                      <p className="text-[11px] opacity-65">Pronunciation: {v.pronunciationHint}</p>
                      <p className="text-xs font-medium">{v.meaning}</p>
                      <p className="text-xs opacity-75 italic">"{v.example}"</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {practice.dialogueLines.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold">Conversation Practice</h3>
                <div className="space-y-2">
                  {practice.dialogueLines.map((d, i) => (
                    <div key={i} className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-3.5 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#6655E8]">{d.speaker}</p>
                        <p className="text-sm font-medium">{d.line}</p>
                        <p className="text-xs opacity-70 mt-0.5">{d.translation}</p>
                      </div>
                      <ListenToAnswer text={d.line} language={practiceLanguage} compact label="Speak" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {practice.exercises.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold">Practice Exercises</h3>
                {practice.exercises.map((ex, i) => (
                  <div key={i} className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-2">
                    <p className="text-sm font-semibold">{ex.prompt}</p>
                    <p className="text-xs opacity-70">Hint: {ex.hint}</p>
                    <button
                      type="button"
                      onClick={() => setRevealed((prev) => ({ ...prev, [i]: !prev[i] }))}
                      className="text-xs font-semibold text-[#6655E8] hover:underline cursor-pointer"
                    >
                      {revealed[i] ? 'Hide Answer' : 'Show Answer & Explanation'}
                    </button>
                    {revealed[i] && (
                      <div className="pt-1 text-xs space-y-0.5 text-emerald-700 dark:text-emerald-300">
                        <p className="font-bold">Answer: {ex.answer}</p>
                        <p className="text-[#20243A]/75 dark:text-white/75">{ex.explanation}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
