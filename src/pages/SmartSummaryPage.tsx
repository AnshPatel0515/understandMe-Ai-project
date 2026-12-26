import { useState } from 'react';
import { AlertCircle, Check, Clock, Copy, FileText, Loader2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import {
  buildSourcePayload,
  requestSmartSummary,
  type SmartSummaryMode,
  type SmartSummaryResult,
} from '../lib/toolsApi';
import type { ExportDocument } from '../lib/exportUtils';

const SUMMARY_MODES: Array<{ id: SmartSummaryMode; label: string; desc: string }> = [
  { id: '30_sec', label: '30-Second Summary', desc: 'Ultra-concise snapshot (~60 words)' },
  { id: '1_min', label: '1-Minute Summary', desc: 'Focused overview (~150 words)' },
  { id: 'short', label: 'Short Summary', desc: 'Balanced 2–3 short paragraphs' },
  { id: 'detailed', label: 'Detailed Summary', desc: 'Thorough coverage of every key point' },
  { id: 'bullet_points', label: 'Bullet Points', desc: 'Clean scannable takeaways' },
  { id: 'beginner', label: 'Beginner-Friendly', desc: 'Plain everyday words, zero jargon' },
];

export function SmartSummaryPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('text');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [summaryMode, setSummaryMode] = useState<SmartSummaryMode>('1_min');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SmartSummaryResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSummarize = async () => {
    setError('');
    setLoading(true);
    setSaved(false);
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Text to Summarize',
      });
      const res = await requestSmartSummary({ source, mode: summaryMode, targetLanguage });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not summarize this source.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy summary.');
    }
  };

  const handleSave = async () => {
    if (!user || !result) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'smart-summary',
        toolLabel: 'Smart Summary',
        title: result.title,
        summary: result.summaryText.slice(0, 260),
        language: targetLanguage,
        data: { mode: summaryMode, ...result },
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save summary.');
    } finally {
      setSaving(false);
    }
  };

  const exportDoc: ExportDocument = result
    ? {
        title: result.title,
        subtitle: `${result.estimatedReadTime} · ${targetLanguage}`,
        fileNameBase: result.title,
        sections: [
          { type: 'heading', text: 'Summary', level: 1 },
          { type: 'paragraph', text: result.summaryText },
          ...(result.keyTakeaways.length > 0
            ? [
                { type: 'heading' as const, text: 'Key Takeaways', level: 2 as const },
                { type: 'bullets' as const, items: result.keyTakeaways },
              ]
            : []),
        ],
      }
    : { title: 'Smart Summary', fileNameBase: 'smart-summary', sections: [] };

  const wordCount = result ? result.summaryText.trim().split(/\s+/).filter(Boolean).length : 0;

  return (
    <div>
      <PageHeader
        eyebrow="UNDERSTAND · TAILORED LENGTH"
        title="Smart Summary Length"
        subtitle="Summarize any document, article, or notes at the exact depth you need — from a 30-second scan to a thorough breakdown."
      />

      <div className="page-container py-10 sm:py-14 space-y-8">
        <div className="saas-card p-6 sm:p-8 space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SUMMARY_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSummaryMode(m.id)}
                className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                  summaryMode === m.id
                    ? 'border-[#6655E8] bg-[#F0EEFE]/60 dark:bg-[#6655E8]/18'
                    : 'border-[#20243A]/10 dark:border-white/12 hover:border-[#6655E8]/35'
                }`}
              >
                <p className="font-display text-sm font-bold text-[#20243A] dark:text-white">{m.label}</p>
                <p className="mt-1 text-xs text-[#20243A]/60 dark:text-white/60">{m.desc}</p>
              </button>
            ))}
          </div>

          <SourceInputPanel
            mode={mode}
            onModeChange={setMode}
            file={file}
            onFileChange={setFile}
            text={text}
            onTextChange={setText}
            fileLabel="Upload a document or image to summarize"
            textPlaceholder="Paste an article, report, transcript, or notes here…"
            onError={setError}
          />

          <div className="max-w-xs">
            <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
              Output Language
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

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleSummarize}
            disabled={loading || (mode === 'file' ? !file : !text.trim())}
            className="btn-primary !py-3 !px-6 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating summary…</span>
              </>
            ) : (
              <>
                <FileText className="h-4 w-4" />
                <span>Generate Summary</span>
              </>
            )}
          </button>
        </div>

        {result && (
          <div className="saas-card p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                  {result.title}
                </h2>
                <p className="mt-1 inline-flex items-center gap-3 text-xs text-[#20243A]/60 dark:text-white/60 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#6655E8]" />
                    {result.estimatedReadTime}
                  </span>
                  <span>{wordCount} words</span>
                </p>
              </div>

              <ResultActionsBar
                exportDoc={exportDoc}
                language={targetLanguage}
                listenText={result.summaryText}
                onSaveHistory={handleSave}
                isSaved={saved}
                saving={saving}
                canSave={Boolean(user)}
                onRequireSignIn={() => onOpenAuth?.('signin')}
              >
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#202235] px-3 py-2 text-xs font-semibold text-[#20243A] dark:text-white shadow-sm cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5 text-[#6655E8]" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </ResultActionsBar>
            </div>

            <div className="rounded-2xl bg-[#F7F8FC] dark:bg-[#191B2B] border border-[#20243A]/8 dark:border-white/10 p-5 text-sm leading-relaxed text-[#20243A] dark:text-white/92 whitespace-pre-wrap">
              {result.summaryText}
            </div>

            {result.keyTakeaways.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                  Key Takeaways
                </h3>
                <ul className="space-y-2">
                  {result.keyTakeaways.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-sm text-[#20243A]/80 dark:text-white/80"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#6655E8]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
