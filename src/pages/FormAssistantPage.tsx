import { useMemo, useState } from 'react';
import { AlertCircle, ClipboardList, Loader2, ShieldCheck } from 'lucide-react';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { formGuideToExportDoc } from '../lib/exportUtils';
import {
  buildSourcePayload,
  requestFormAnalysis,
  type FormGuideResult,
} from '../lib/toolsApi';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { useAuth } from '../contexts/AuthContext';

export function FormAssistantPage() {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [guide, setGuide] = useState<FormGuideResult | null>(null);
  const [savedHistory, setSavedHistory] = useState(false);

  const exportDoc = useMemo(
    () => (guide ? formGuideToExportDoc(guide, targetLanguage) : null),
    [guide, targetLanguage],
  );

  const persistGuide = async (res: FormGuideResult) => {
    if (!user) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'form-assistant',
        toolLabel: 'Smart Form Assistant',
        title: res.formTitle,
        summary: res.purpose,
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
        fallbackTitle: 'Form',
      });
      const res = await requestFormAnalysis({ source, targetLanguage });
      setGuide(res);
      if (user) void persistGuide(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze this form.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Smart Form Assistant"
        title="Understand every field before you fill it out."
        subtitle="Upload a PDF, photo, DOCX, or paste form text to see what each field asks for, whether it looks required, and helpful tips. Forms are never submitted automatically."
      />

      <section className="page-container py-10 lg:py-14 space-y-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7 saas-card p-6 sm:p-8">
            <SourceInputPanel
              mode={mode}
              onModeChange={setMode}
              file={file}
              onFileChange={setFile}
              text={text}
              onTextChange={setText}
              fileLabel="Upload a form PDF, image, DOCX, or TXT"
              textPlaceholder="Paste form questions or field labels here…"
              onError={setError}
            />
          </div>

          <div className="lg:col-span-5 saas-card p-6 sm:p-8 space-y-5 h-fit">
            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Explanation language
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
                  Reading form…
                </>
              ) : (
                <>
                  <ClipboardList className="h-4 w-4" />
                  Explain Form Fields
                </>
              )}
            </button>

            <div className="flex items-start gap-2 text-xs text-[#20243A]/58 dark:text-white/58">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#6655E8] mt-0.5" />
              <p>
                Guidance only. UnderstandMe never collects your answers or submits any form on your
                behalf.
              </p>
            </div>
          </div>
        </div>

        {guide && exportDoc && (
          <div className="space-y-6">
            <div className="saas-card p-6 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
                  {guide.formTitle}
                </h2>
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  onSaveHistory={user ? () => persistGuide(guide) : undefined}
                  isSaved={savedHistory}
                />
              </div>
              <p className="text-sm sm:text-base text-[#20243A]/78 dark:text-white/78 leading-relaxed">
                {guide.purpose}
              </p>
            </div>

            <SmartSuggestions
              suggestions={[
                `Make a quick checklist of what I need before filling out this form`,
                `Which fields are most likely to cause mistakes?`,
                `Explain any confusing terms in "${guide.formTitle}"`,
              ]}
              chatContext={{
                title: guide.formTitle,
                summary: guide.purpose,
                explanation: guide.fields
                  .map((f) => `${f.label} (${f.required}): ${f.whatToEnter}`)
                  .join('\n'),
              }}
            />

            <div className="grid gap-4 md:grid-cols-2">
              {guide.fields.map((field, i) => (
                <div key={i} className="saas-card p-5 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                      {field.label}
                    </h3>
                    <span className="text-xs text-[#6655E8] dark:text-[#A599FA] capitalize shrink-0">
                      {field.required}
                    </span>
                  </div>
                  <p className="text-sm text-[#20243A]/80 dark:text-white/80 leading-relaxed">
                    {field.whatToEnter}
                  </p>
                  {field.tip && (
                    <p className="text-xs text-[#20243A]/58 dark:text-white/58">
                      Tip: {field.tip}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              {guide.documentsYouMayNeed.length > 0 && (
                <div className="saas-card p-6 space-y-3">
                  <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                    Documents You May Need
                  </h3>
                  <ul className="list-disc pl-5 space-y-1.5 text-sm text-[#20243A]/80 dark:text-white/80">
                    {guide.documentsYouMayNeed.map((doc, i) => (
                      <li key={i}>{doc}</li>
                    ))}
                  </ul>
                </div>
              )}

              {guide.generalTips.length > 0 && (
                <div className="saas-card p-6 space-y-3">
                  <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                    Helpful Tips
                  </h3>
                  <ul className="list-disc pl-5 space-y-1.5 text-sm text-[#20243A]/80 dark:text-white/80">
                    {guide.generalTips.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
