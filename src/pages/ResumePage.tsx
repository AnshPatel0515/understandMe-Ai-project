import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUser, Loader2, MessageSquare } from 'lucide-react';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { resumeToExportDoc } from '../lib/exportUtils';
import {
  buildSourcePayload,
  requestResumeAnalysis,
  type ResumeAnalysis,
} from '../lib/toolsApi';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { useAuth } from '../contexts/AuthContext';

export function ResumePage() {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
  const [savedHistory, setSavedHistory] = useState(false);

  const resumeTitle = targetRole.trim() ? `Resume Review — ${targetRole.trim()}` : 'Resume Review';
  const exportDoc = useMemo(
    () => (analysis ? resumeToExportDoc(analysis, resumeTitle, targetLanguage) : null),
    [analysis, resumeTitle, targetLanguage],
  );

  const persistResume = async (res: ResumeAnalysis) => {
    if (!user) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'resume',
        toolLabel: 'Resume Helper',
        title: resumeTitle,
        summary: res.summary,
        language: targetLanguage,
        data: res,
      });
      setSavedHistory(true);
    } catch {
      // Optional history save
    }
  };

  const handleAnalyze = async () => {
    if (loading) return;
    setError('');
    setSavedHistory(false);
    setLoading(true);
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Resume',
      });
      const res = await requestResumeAnalysis({
        source,
        targetRole: targetRole.trim() || undefined,
        targetLanguage,
      });
      setAnalysis(res);
      if (user) void persistResume(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review resume.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Resume Helper"
        title="Understand and strengthen your resume."
        subtitle="Get a plain-language review, practical wording improvements, and tailored interview questions—without inventing qualifications."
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
              fileLabel="Upload resume (PDF, DOCX, TXT, or photo)"
              textPlaceholder="Paste your resume text here…"
              onError={setError}
            />
          </div>

          <div className="lg:col-span-5 saas-card p-6 sm:p-8 space-y-5 h-fit">
            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Target role (optional)
              </label>
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                maxLength={200}
                placeholder="e.g., Customer Support Lead, Software Intern"
                className="form-field"
              />
            </div>

            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Feedback language
              </label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="form-field"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} — {l.nativeLabel}
                  </option>
                ))}
              </select>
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
                  onClick={handleAnalyze}
                  disabled={loading}
                  className="self-start rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60"
                >
                  Retry
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading}
              className="btn-primary w-full !py-3.5"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Reviewing resume…
                </>
              ) : (
                <>
                  <FileUser className="h-4 w-4" />
                  Review Resume
                </>
              )}
            </button>
            <p className="text-xs text-[#20243A]/56 dark:text-white/56">
              We never invent experience, degrees, or metrics. Suggestions use placeholders where
              only you can provide real details.
            </p>
          </div>
        </div>

        {analysis && exportDoc && (
          <div className="space-y-6">
            <div className="saas-card p-6 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                  Resume Summary
                </h2>
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  onSaveHistory={user ? () => persistResume(analysis) : undefined}
                  isSaved={savedHistory}
                />
              </div>
              <p className="text-sm sm:text-base leading-relaxed text-[#20243A]/80 dark:text-white/80">
                {analysis.summary}
              </p>
            </div>

            <SmartSuggestions
              suggestions={[
                'How should I answer the top interview question?',
                'Which resume improvement should I prioritize first?',
                'Help me write a brief 2-sentence elevator pitch from this feedback',
              ]}
              chatContext={{
                title: resumeTitle,
                summary: analysis.summary,
                explanation: analysis.improvements
                  .map((i) => `${i.area}: ${i.suggestion}`)
                  .join('\n'),
              }}
            />

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="saas-card p-6 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Current Strengths
                </h3>
                <ul className="space-y-2.5 text-sm text-[#20243A]/80 dark:text-white/80">
                  {analysis.strengths.map((s, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="saas-card p-6 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Details Worth Adding (If Applicable)
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-sm text-[#20243A]/80 dark:text-white/80">
                  {analysis.missingDetailsToConsider.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="saas-card p-6 sm:p-8 space-y-4">
              <h3 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                Improvement Suggestions
              </h3>
              <div className="divide-y divide-[#20243A]/8 dark:divide-white/10">
                {analysis.improvements.map((imp, i) => (
                  <div key={i} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                    <p className="font-display text-sm font-bold text-[#6655E8] dark:text-[#A599FA]">
                      {imp.area}
                    </p>
                    <p className="text-sm text-[#20243A]/80 dark:text-white/80">{imp.suggestion}</p>
                    <p className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-2.5 text-xs text-[#20243A]/75 dark:text-white/75">
                      Suggested phrasing: {imp.exampleRewrite}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="saas-card p-6 sm:p-8 space-y-4">
              <h3 className="inline-flex items-center gap-2 font-display text-xl font-bold text-[#20243A] dark:text-white">
                <MessageSquare className="h-5 w-5 text-[#6655E8]" />
                Practice Interview Questions
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                {analysis.interviewQuestions.map((iq, i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-1"
                  >
                    <p className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                      {iq.question}
                    </p>
                    <p className="text-xs text-[#20243A]/62 dark:text-white/62">{iq.whyAsked}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
