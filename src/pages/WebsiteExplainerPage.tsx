import { useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, ExternalLink, Globe, Loader2 } from 'lucide-react';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { websiteToExportDoc } from '../lib/exportUtils';
import { requestWebsiteExplanation, type WebsiteResult } from '../lib/toolsApi';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { useAuth } from '../contexts/AuthContext';

export function WebsiteExplainerPage() {
  const { user, profile } = useAuth();
  const [url, setUrl] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WebsiteResult | null>(null);
  const [savedHistory, setSavedHistory] = useState(false);

  const exportDoc = useMemo(
    () => (result ? websiteToExportDoc(result, targetLanguage) : null),
    [result, targetLanguage],
  );

  const persistWebsite = async (res: WebsiteResult) => {
    if (!user) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'website-explainer',
        toolLabel: 'Website Explainer',
        title: res.title,
        summary: res.summary,
        language: targetLanguage,
        data: res,
      });
      setSavedHistory(true);
    } catch {
      // Optional history save
    }
  };

  const runExplain = async () => {
    if (loading) return;
    setError('');
    setResult(null);
    setSavedHistory(false);
    if (!url.trim()) {
      setError('Please enter a public website URL.');
      return;
    }
    setLoading(true);
    try {
      const res = await requestWebsiteExplanation({ url: url.trim(), targetLanguage });
      setResult(res);
      if (user) void persistWebsite(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'This website could not be accessed or explained right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runExplain();
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Website Explainer"
        title="Explain any public webpage simply."
        subtitle="Paste a public article, guide, or policy URL to read its accessible content in clear, everyday language."
      />

      <section className="page-container py-10 lg:py-14 space-y-8">
        <form onSubmit={handleSubmit} className="saas-card p-6 sm:p-8 space-y-5 max-w-4xl">
          <div className="grid gap-4 md:grid-cols-12">
            <div className="md:col-span-8">
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Public website URL
              </label>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/article"
                className="form-field"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Output language
              </label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="form-field"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/50 p-4 text-sm text-red-700 dark:text-red-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={runExplain}
                disabled={loading}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60"
              >
                Retry
              </button>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary !py-3 !px-6">
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Reading webpage…
              </>
            ) : (
              <>
                <Globe className="h-4 w-4" />
                Explain Website
              </>
            )}
          </button>
          <p className="text-xs text-[#20243A]/56 dark:text-white/56">
            Only publicly accessible web pages can be read. Pages behind sign-in walls or strict
            bot protection will show an error message.
          </p>
        </form>

        {result && exportDoc && (
          <div className="space-y-6 max-w-4xl">
            <div className="saas-card p-6 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <a
                    href={result.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6655E8] dark:text-[#A599FA] hover:underline break-all"
                  >
                    {result.url}
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                  <h2 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
                    {result.title}
                  </h2>
                </div>
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  onSaveHistory={user ? () => persistWebsite(result) : undefined}
                  isSaved={savedHistory}
                />
              </div>
              <p className="text-sm sm:text-base leading-relaxed text-[#20243A]/82 dark:text-white/82">
                {result.summary}
              </p>
            </div>

            <SmartSuggestions
              suggestions={[
                `Give me the key takeaways from "${result.title}" as bullets`,
                `Explain the most difficult term from this page simply`,
                `What should I double-check or watch out for on this page?`,
              ]}
              chatContext={{
                title: result.title,
                summary: result.summary,
                explanation: result.explanation,
              }}
            />

            <div className="saas-card p-6 sm:p-8 space-y-3">
              <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                Plain-Language Explanation
              </h3>
              <p className="text-sm sm:text-base leading-relaxed text-[#20243A]/80 dark:text-white/80 whitespace-pre-wrap">
                {result.explanation}
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div className="saas-card p-6 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Key Points
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-sm text-[#20243A]/80 dark:text-white/80">
                  {result.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>

              {result.difficultTerms.length > 0 && (
                <div className="saas-card p-6 space-y-3">
                  <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                    Difficult Terms
                  </h3>
                  <div className="space-y-2.5 text-sm">
                    {result.difficultTerms.map((dt, i) => (
                      <div key={i}>
                        <span className="font-semibold text-[#20243A] dark:text-white">
                          {dt.term}:{' '}
                        </span>
                        <span className="text-[#20243A]/75 dark:text-white/75">{dt.meaning}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {result.uncertaintyNotes && (
              <div className="rounded-2xl border border-amber-300/70 dark:border-amber-700/50 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                Note: {result.uncertaintyNotes}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
