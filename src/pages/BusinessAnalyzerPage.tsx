import { useState } from 'react';
import { AlertCircle, AlertTriangle, Building2, CheckCircle2, Loader2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import {
  buildSourcePayload,
  requestBusinessAnalysis,
  type BusinessAnalysisResult,
} from '../lib/toolsApi';

export function BusinessAnalyzerPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [docCategory, setDocCategory] = useState<
    'auto' | 'invoice' | 'contract' | 'financial_report' | 'proposal' | 'policy'
  >('auto');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState<BusinessAnalysisResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaved(false);
    setLoading(true);
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Business document',
      });
      const data = await requestBusinessAnalysis({
        source,
        docCategory,
        targetLanguage: language,
      });
      setAnalysis(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze business document.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    if (!analysis) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'business-analyzer',
        toolLabel: 'Business Document Analyzer',
        title: analysis.title,
        summary: analysis.executiveSummary,
        language,
        data: analysis,
      });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="BUSINESS DOCUMENT ANALYZER"
        title="Analyze Invoices, Contracts & Reports"
        subtitle="Extract confirmed facts separately from AI interpretations, and flag missing or unusual items before you sign or pay."
      />

      <div className="page-container mt-8 max-w-5xl space-y-6">
        <form onSubmit={handleAnalyze} className="saas-card p-6 space-y-5">
          <SourceInputPanel
            mode={mode}
            onModeChange={setMode}
            file={file}
            onFileChange={setFile}
            text={text}
            onTextChange={setText}
            fileLabel="Upload PDF, DOCX, TXT, or photo of invoice / report"
            textPlaceholder="Paste your invoice, contract, financial summary, or proposal text…"
            onError={setError}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Document Category</label>
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as typeof docCategory)}
                className="form-field"
              >
                <option value="auto">Auto-detect</option>
                <option value="invoice">Invoice / Receipt</option>
                <option value="contract">Contract / Agreement</option>
                <option value="financial_report">Financial Report</option>
                <option value="proposal">Business Proposal</option>
                <option value="policy">Company Policy</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Language</label>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="form-field">
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.label}>
                    {l.label} ({l.nativeLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
            {loading ? 'Analyzing Document…' : 'Analyze Document'}
          </button>
        </form>

        {analysis && (
          <div className="space-y-5">
            <ResultActionsBar
              exportDoc={{
                title: analysis.title,
                subtitle: analysis.documentType,
                fileNameBase: 'business-analysis',
                sections: [
                  { type: 'heading', text: 'Executive Summary' },
                  { type: 'paragraph', text: analysis.executiveSummary },
                  { type: 'heading', text: 'Extracted Facts (From Document)' },
                  {
                    type: 'bullets',
                    items: analysis.extractedFacts.map((f) => `${f.label}: ${f.value} (${f.sourceLocation})`),
                  },
                  { type: 'heading', text: 'AI Interpretations' },
                  {
                    type: 'bullets',
                    items: analysis.aiInterpretations.map((i) => `${i.point} — ${i.reasoning}`),
                  },
                  { type: 'heading', text: 'Unusual or Missing Items' },
                  {
                    type: 'bullets',
                    items: analysis.unusualOrMissingInfo.map((u) => `[${u.severity.toUpperCase()}] ${u.item}: ${u.whyItMatters}`),
                  },
                  { type: 'heading', text: 'Suggested Next Actions' },
                  { type: 'bullets', items: analysis.suggestedNextActions },
                ],
              }}
              language={language}
              listenText={`${analysis.title}. ${analysis.executiveSummary}`}
              onSaveHistory={handleSave}
              isSaved={saved}
              saving={saving}
              onRequireSignIn={() => onOpenAuth?.('signin')}
            />

            <div className="saas-card p-6 space-y-6">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#6655E8]">
                  {analysis.documentType}
                </span>
                <h2 className="font-display text-2xl font-bold mt-1">{analysis.title}</h2>
                <p className="text-sm leading-relaxed text-[#20243A]/82 dark:text-white/82 mt-2">
                  {analysis.executiveSummary}
                </p>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    Extracted Facts (Explicitly Stated)
                  </h3>
                  <div className="space-y-2">
                    {analysis.extractedFacts.map((f, i) => (
                      <div key={i} className="rounded-xl bg-white dark:bg-[#202235] p-3 text-xs">
                        <p className="font-bold">{f.label}: <span className="font-normal">{f.value}</span></p>
                        <p className="text-[11px] opacity-60 mt-0.5">Source: {f.sourceLocation}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-[#6655E8]/25 bg-[#6655E8]/5 p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold text-[#6655E8]">
                    AI Interpretations (Analysis)
                  </h3>
                  <div className="space-y-2">
                    {analysis.aiInterpretations.map((item, i) => (
                      <div key={i} className="rounded-xl bg-white dark:bg-[#202235] p-3 text-xs space-y-1">
                        <p className="font-bold">{item.point}</p>
                        <p className="opacity-75">{item.reasoning}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {analysis.unusualOrMissingInfo.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="font-display text-base font-bold inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    Unusual or Missing Information
                  </h3>
                  {analysis.unusualOrMissingInfo.map((u, i) => (
                    <div key={i} className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-sm">
                      <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                        {u.severity} attention
                      </span>
                      <p className="font-semibold">{u.item}</p>
                      <p className="text-xs opacity-75 mt-0.5">{u.whyItMatters}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-[#20243A]/10 dark:border-white/10 pt-3 text-xs text-[#20243A]/60 dark:text-white/60">
                {analysis.disclaimer}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
