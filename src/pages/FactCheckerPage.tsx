import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { requestFactCheck, type FactCheckResult } from '../lib/toolsApi';

export function FactCheckerPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FactCheckResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 10) {
      setError('Please enter at least one complete statement or claim to verify.');
      return;
    }
    setLoading(true);
    setError('');
    setSaved(false);
    try {
      const data = await requestFactCheck({ text: text.trim(), targetLanguage: language });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run fact check.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    if (!result) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'fact-checker',
        toolLabel: 'AI Fact Checker',
        title: `Fact Check (${result.claims.length} claims)`,
        summary: result.overallSummary,
        language,
        data: result,
      });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  const badgeFor = (verdict: 'verified' | 'disputed' | 'unverified') => {
    if (verdict === 'verified') {
      return {
        label: 'Verified',
        cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      };
    }
    if (verdict === 'disputed') {
      return {
        label: 'Disputed',
        cls: 'bg-red-500/12 text-red-700 dark:text-red-300',
        icon: <AlertTriangle className="h-3.5 w-3.5" />,
      };
    }
    return {
      label: 'Unverified',
      cls: 'bg-amber-500/12 text-amber-800 dark:text-amber-300',
      icon: <HelpCircle className="h-3.5 w-3.5" />,
    };
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="AI FACT CHECKER"
        title="Verify Claims With Honest Citations"
        subtitle="Extract factual claims from any text and cross-check them against live web citations when available. Unverified claims are never guessed."
      />

      <div className="page-container mt-8 max-w-4xl space-y-6">
        <form onSubmit={handleCheck} className="saas-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="text-xs font-semibold">Paste Text, News Excerpt, or Claims</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="form-field !w-auto !py-1.5 !text-xs"
            >
              {LANGUAGES.map((l) => <option key={l.code} value={l.label}>{l.label}</option>)}
            </select>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            placeholder="Paste one or more statements to check (e.g., historical dates, statistics, science claims, or forwarded messages)…"
            className="form-field resize-y"
            required
          />

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            {loading ? 'Checking Claims…' : 'Verify Claims'}
          </button>
        </form>

        {result && (
          <div className="space-y-5">
            <ResultActionsBar
              exportDoc={{
                title: 'Fact-Check Report',
                subtitle: result.webSearchUsed ? 'Web-grounded citations attached' : 'Unverified (web search unavailable)',
                fileNameBase: 'fact-check-report',
                sections: [
                  { type: 'heading', text: 'Overall Summary' },
                  { type: 'paragraph', text: result.overallSummary },
                  { type: 'heading', text: 'Claims Breakdown' },
                  {
                    type: 'bullets',
                    items: result.claims.map((c) => `[${c.verdict.toUpperCase()}] ${c.claim} — ${c.explanation}`),
                  },
                  { type: 'heading', text: 'Sources' },
                  {
                    type: 'bullets',
                    items: result.sources.map((s) => `${s.title || s.url}: ${s.url}`),
                  },
                  { type: 'heading', text: 'Limitations' },
                  { type: 'paragraph', text: result.limitationNote },
                ],
              }}
              language={language}
              listenText={result.overallSummary}
              onSaveHistory={handleSave}
              isSaved={saved}
              saving={saving}
              onRequireSignIn={() => onOpenAuth?.('signin')}
            />

            {!result.webSearchUsed && (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{result.limitationNote}</span>
              </div>
            )}

            <div className="saas-card p-6 space-y-5">
              <p className="text-sm leading-relaxed text-[#20243A]/85 dark:text-white/85">
                {result.overallSummary}
              </p>

              <div className="space-y-3">
                {result.claims.map((claim, idx) => {
                  const badge = badgeFor(claim.verdict);
                  return (
                    <div key={idx} className="rounded-2xl border border-[#20243A]/10 dark:border-white/10 p-4 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="font-semibold text-sm flex-1">{claim.claim}</p>
                        <span className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${badge.cls}`}>
                          {badge.icon}
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-sm text-[#20243A]/78 dark:text-white/78">{claim.explanation}</p>
                      <p className="text-xs opacity-65">{claim.evidenceNote}</p>
                    </div>
                  );
                })}
              </div>

              {result.sources.length > 0 && (
                <div className="border-t border-[#20243A]/10 dark:border-white/10 pt-4 space-y-2">
                  <h3 className="font-display text-sm font-bold">Sources Referenced</h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {result.sources.map((src, i) => (
                      <a
                        key={i}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] px-3 py-2 text-xs font-medium text-[#6655E8] hover:underline"
                      >
                        <span className="truncate">{src.title || src.url}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
