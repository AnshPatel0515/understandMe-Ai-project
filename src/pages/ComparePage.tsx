import { useMemo, useState } from 'react';
import { AlertCircle, Check, GitCompare, Loader2 } from 'lucide-react';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { comparisonToExportDoc } from '../lib/exportUtils';
import {
  buildSourcePayload,
  requestDocumentComparison,
  type ComparisonResult,
} from '../lib/toolsApi';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { useAuth } from '../contexts/AuthContext';

export function ComparePage() {
  const { user, profile } = useAuth();
  const [modeA, setModeA] = useState<'file' | 'text'>('file');
  const [fileA, setFileA] = useState<File | null>(null);
  const [textA, setTextA] = useState('');

  const [modeB, setModeB] = useState<'file' | 'text'>('file');
  const [fileB, setFileB] = useState<File | null>(null);
  const [textB, setTextB] = useState('');

  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [savedHistory, setSavedHistory] = useState(false);

  const compTitle =
    fileA && fileB ? `${fileA.name} vs ${fileB.name}` : 'Document Comparison';
  const exportDoc = useMemo(
    () => (result ? comparisonToExportDoc(result, compTitle, targetLanguage) : null),
    [result, compTitle, targetLanguage],
  );

  const persistComparison = async (comparison: ComparisonResult) => {
    if (!user) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'compare',
        toolLabel: 'Document Comparison',
        title: compTitle,
        summary: comparison.overview,
        language: targetLanguage,
        data: comparison,
      });
      setSavedHistory(true);
    } catch {
      // Optional history save
    }
  };

  const handleCompare = async () => {
    if (loading) return;
    setError('');
    setSavedHistory(false);
    setLoading(true);
    try {
      const [docA, docB] = await Promise.all([
        buildSourcePayload({ mode: modeA, file: fileA, text: textA, fallbackTitle: 'Document A' }),
        buildSourcePayload({ mode: modeB, file: fileB, text: textB, fallbackTitle: 'Document B' }),
      ]);
      const comparison = await requestDocumentComparison({ docA, docB, targetLanguage });
      setResult(comparison);
      if (user) void persistComparison(comparison);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare documents.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Document Comparison"
        title="Compare two documents side by side."
        subtitle="Upload or paste two versions of a contract, policy, letter, or draft to quickly spot common points, differences, and important changes."
      />

      <section className="page-container py-7 sm:py-10 lg:py-14 space-y-6 sm:space-y-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="saas-card p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
              Document A
            </h2>
            <SourceInputPanel
              mode={modeA}
              onModeChange={setModeA}
              file={fileA}
              onFileChange={setFileA}
              text={textA}
              onTextChange={setTextA}
              fileLabel="Upload original or first document"
              onError={setError}
            />
          </div>

          <div className="saas-card p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
              Document B
            </h2>
            <SourceInputPanel
              mode={modeB}
              onModeChange={setModeB}
              file={fileB}
              onFileChange={setFileB}
              text={textB}
              onTextChange={setTextB}
              fileLabel="Upload updated or second document"
              onError={setError}
            />
          </div>
        </div>

        <div className="saas-card p-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:w-72">
            <label className="block font-display text-xs font-bold text-[#20243A]/75 dark:text-white/75 mb-1.5">
              Output language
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

          <button
            type="button"
            onClick={handleCompare}
            disabled={loading}
            className="btn-primary w-full sm:w-auto min-h-[44px] !py-3.5 !px-7"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Comparing…
              </>
            ) : (
              <>
                <GitCompare className="h-4 w-4" />
                Compare Documents
              </>
            )}
          </button>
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
              onClick={handleCompare}
              disabled={loading}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60"
            >
              Retry
            </button>
          </div>
        )}

        {result && exportDoc && (
          <div className="space-y-6">
            <div className="saas-card p-6 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                  Comparison Overview
                </h2>
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  onSaveHistory={user ? () => persistComparison(result) : undefined}
                  isSaved={savedHistory}
                />
              </div>
              <p className="text-sm sm:text-base leading-relaxed text-[#20243A]/80 dark:text-white/80">
                {result.overview}
              </p>
            </div>

            <SmartSuggestions
              suggestions={[
                'Which difference matters most to pay attention to?',
                'Summarize what stayed the same in simple terms',
                'What questions should I ask about these changes?',
              ]}
              chatContext={{
                title: compTitle,
                summary: result.overview,
                explanation: result.differences
                  .map((d) => `${d.topic}: A="${d.documentA}" | B="${d.documentB}"`)
                  .join('\n'),
              }}
            />

            {result.importantChanges.length > 0 && (
              <div className="saas-card p-6 space-y-3 border-amber-300/70 dark:border-amber-700/50">
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Important Changes to Review
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-sm text-[#20243A]/82 dark:text-white/82">
                  {result.importantChanges.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="saas-card p-6 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Common Information
                </h3>
                <ul className="space-y-2 text-sm text-[#20243A]/80 dark:text-white/80">
                  {result.commonPoints.map((pt, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="saas-card p-6 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Changed Sections
                </h3>
                <div className="space-y-3">
                  {result.changedSections.map((sec, i) => (
                    <div
                      key={i}
                      className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-3.5 text-sm space-y-0.5"
                    >
                      <p className="font-display font-bold text-[#6655E8] dark:text-[#A599FA]">
                        {sec.section}
                      </p>
                      <p className="text-[#20243A]/78 dark:text-white/78">{sec.changeSummary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {result.differences.length > 0 && (
              <div className="saas-card overflow-hidden">
                <div className="border-b border-[#20243A]/8 dark:border-white/10 px-4 sm:px-6 py-4">
                  <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                    Side-by-Side Differences
                  </h3>
                </div>
                <div className="md:hidden divide-y divide-[#20243A]/8 dark:divide-white/10">
                  {result.differences.map((d, i) => (
                    <div key={i} className="p-4 space-y-3 text-sm">
                      <p className="font-display font-bold text-[#20243A] dark:text-white">
                        {d.topic}
                      </p>
                      <div className="space-y-2">
                        <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6655E8] dark:text-[#A599FA] mb-1">
                            Document A
                          </p>
                          <p className="text-[#20243A]/80 dark:text-white/80 leading-relaxed">
                            {d.documentA}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#16A37A] dark:text-emerald-400 mb-1">
                            Document B
                          </p>
                          <p className="text-[#20243A]/80 dark:text-white/80 leading-relaxed">
                            {d.documentB}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="bg-[#F7F8FC] dark:bg-[#191B2B] border-b border-[#20243A]/8 dark:border-white/10">
                        <th className="px-6 py-3 font-display font-semibold">Topic</th>
                        <th className="px-6 py-3 font-display font-semibold">Document A</th>
                        <th className="px-6 py-3 font-display font-semibold">Document B</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#20243A]/8 dark:divide-white/10">
                      {result.differences.map((d, i) => (
                        <tr key={i}>
                          <td className="px-6 py-3.5 font-semibold text-[#20243A] dark:text-white">
                            {d.topic}
                          </td>
                          <td className="px-6 py-3.5 text-[#20243A]/75 dark:text-white/75">
                            {d.documentA}
                          </td>
                          <td className="px-6 py-3.5 text-[#20243A]/75 dark:text-white/75">
                            {d.documentB}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
