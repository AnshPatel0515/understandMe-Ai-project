import { useState } from 'react';
import { AlertCircle, Check, Copy, Loader2, PenTool, Sparkles } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { requestWritingHelper, type WritingHelperResult } from '../lib/toolsApi';
import type { ExportDocument } from '../lib/exportUtils';

const TASKS = [
  { id: 'grammar', label: 'Fix Grammar & Spelling', desc: 'Correct errors without changing meaning' },
  { id: 'structure', label: 'Improve Structure', desc: 'Better flow, clarity, and organization' },
  { id: 'rewrite', label: 'Rewrite Professionally', desc: 'Polish tone for work or formal use' },
  { id: 'simplify', label: 'Simplify Language', desc: 'Easier words and shorter sentences' },
] as const;

const TONES = ['professional', 'friendly', 'formal', 'simple'] as const;

export function WritingHelperPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, profile } = useAuth();
  const [text, setText] = useState('');
  const [task, setTask] = useState<'grammar' | 'structure' | 'rewrite' | 'simplify'>('grammar');
  const [tone, setTone] = useState<'professional' | 'friendly' | 'formal' | 'simple'>('professional');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WritingHelperResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleImprove = async () => {
    if (!text.trim()) return;
    setError('');
    setLoading(true);
    setSaved(false);
    try {
      const res = await requestWritingHelper({
        text: text.trim(),
        task,
        tone,
        targetLanguage,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not improve your writing. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.improvedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy improved text.');
    }
  };

  const handleSave = async () => {
    if (!user || !result) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'writing-helper',
        toolLabel: 'Writing Helper',
        title: `Writing (${task} · ${tone})`,
        summary: result.summaryOfChanges,
        language: targetLanguage,
        data: { original: text, result },
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save result.');
    } finally {
      setSaving(false);
    }
  };

  const exportDoc: ExportDocument = result
    ? {
        title: 'Writing & Grammar Helper',
        subtitle: `Task: ${task} · Tone: ${tone} · ${targetLanguage}`,
        fileNameBase: 'writing-helper',
        sections: [
          { type: 'heading', text: 'Improved Text', level: 1 },
          { type: 'paragraph', text: result.improvedText },
          { type: 'heading', text: 'Summary of Changes', level: 2 },
          { type: 'paragraph', text: result.summaryOfChanges },
          ...(result.corrections.length > 0
            ? [
                { type: 'heading' as const, text: 'Key Corrections', level: 2 as const },
                {
                  type: 'bullets' as const,
                  items: result.corrections.map((c) => `"${c.original}" → "${c.corrected}" (${c.reason})`),
                },
              ]
            : []),
        ],
      }
    : { title: 'Writing Helper', fileNameBase: 'writing-helper', sections: [] };

  return (
    <div>
      <PageHeader
        eyebrow="CREATE · CLARITY & GRAMMAR"
        title="Writing & Grammar Helper"
        subtitle="Fix grammar and spelling, tighten structure, simplify language, or rewrite your draft in the right tone with clear explanations of key edits."
      />

      <div className="page-container py-10 sm:py-14 space-y-8">
        <div className="saas-card p-6 sm:p-8 space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {TASKS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTask(t.id)}
                className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                  task === t.id
                    ? 'border-[#6655E8] bg-[#F0EEFE]/60 dark:bg-[#6655E8]/18'
                    : 'border-[#20243A]/10 dark:border-white/12 hover:border-[#6655E8]/35'
                }`}
              >
                <p className="font-display text-sm font-bold text-[#20243A] dark:text-white">{t.label}</p>
                <p className="mt-1 text-xs text-[#20243A]/60 dark:text-white/60">{t.desc}</p>
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                Tone
              </label>
              <div className="flex flex-wrap gap-2">
                {TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTone(t)}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-semibold capitalize transition cursor-pointer ${
                      tone === t
                        ? 'border-[#6655E8] bg-[#6655E8] text-white'
                        : 'border-[#20243A]/12 dark:border-white/14 text-[#20243A]/72 dark:text-white/72 hover:border-[#6655E8]/40'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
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
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={7}
            placeholder="Paste your email, essay, message, report, or paragraph here…"
            className="form-field leading-relaxed"
          />

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleImprove}
            disabled={loading || !text.trim()}
            className="btn-primary !py-3 !px-6 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Polishing your text…</span>
              </>
            ) : (
              <>
                <PenTool className="h-4 w-4" />
                <span>Improve Writing</span>
              </>
            )}
          </button>
        </div>

        {result && (
          <div className="space-y-5">
            <div className="saas-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                    Improved Draft
                  </h2>
                  <p className="text-xs text-[#20243A]/60 dark:text-white/60 mt-0.5">
                    {result.summaryOfChanges}
                  </p>
                </div>
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  listenText={result.improvedText}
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

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 border border-[#20243A]/8 dark:border-white/10">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#20243A]/50 dark:text-white/50 mb-2">
                    Original
                  </p>
                  <p className="text-sm leading-relaxed text-[#20243A]/75 dark:text-white/75 whitespace-pre-wrap">
                    {text}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F0EEFE]/35 dark:bg-[#6655E8]/12 p-4 border border-[#6655E8]/25">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5544D6] dark:text-[#B9B0FC] mb-2">
                    Improved
                  </p>
                  <p className="text-sm leading-relaxed text-[#20243A] dark:text-white whitespace-pre-wrap">
                    {result.improvedText}
                  </p>
                </div>
              </div>
            </div>

            {result.corrections.length > 0 && (
              <div className="saas-card p-6 space-y-3">
                <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                  Key Corrections Explained
                </h3>
                <div className="space-y-2.5">
                  {result.corrections.map((c, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] p-3.5 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="line-through text-red-600 dark:text-red-400">{c.original}</span>
                        <span className="text-[#20243A]/45 dark:text-white/45">→</span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                          {c.corrected}
                        </span>
                      </div>
                      <p className="text-[#20243A]/68 dark:text-white/68">{c.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.readabilityTips.length > 0 && (
              <div className="saas-card p-6 space-y-2.5">
                <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[#6655E8]" />
                  Readability Tips
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-sm text-[#20243A]/75 dark:text-white/75">
                  {result.readabilityTips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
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
