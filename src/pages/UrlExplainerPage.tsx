import { useState } from 'react';
import { AlertCircle, ExternalLink, Globe, Loader2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { requestUrlExplain, type UrlExplainerResult } from '../lib/toolsApi';

export function UrlExplainerPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [url, setUrl] = useState('');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<UrlExplainerResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSaved(false);
    try {
      const data = await requestUrlExplain({ url: url.trim(), targetLanguage: language });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch or explain that webpage.');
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
        tool: 'url-explainer',
        toolLabel: 'URL Explainer',
        title: result.title,
        summary: result.summary,
        language,
        data: result,
      });
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="URL EXPLAINER"
        title="Summarize Any Public Webpage"
        subtitle="Paste a public article, documentation page, or guide URL to get a plain-language summary and breakdown of difficult sections."
      />

      <div className="page-container mt-8 max-w-4xl space-y-6">
        <form onSubmit={handleSubmit} className="saas-card p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">Public Webpage URL</label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/article"
                className="form-field"
                required
              />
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
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
            {loading ? 'Reading Webpage…' : 'Explain URL'}
          </button>
        </form>

        {result && (
          <div className="space-y-5">
            <ResultActionsBar
              exportDoc={{
                title: result.title,
                subtitle: result.url,
                fileNameBase: 'url-explanation',
                sections: [
                  { type: 'heading', text: 'Summary' },
                  { type: 'paragraph', text: result.summary },
                  { type: 'heading', text: 'Difficult Sections Explained' },
                  {
                    type: 'bullets',
                    items: result.difficultSections.map((s) => `${s.section}: ${s.simpleExplanation}`),
                  },
                  { type: 'heading', text: 'Key Takeaways' },
                  { type: 'bullets', items: result.keyTakeaways },
                  { type: 'heading', text: 'Action Points' },
                  { type: 'bullets', items: result.actionPoints },
                ],
              }}
              language={language}
              listenText={`${result.title}. ${result.summary}`}
              onSaveHistory={handleSave}
              isSaved={saved}
              saving={saving}
              onRequireSignIn={() => onOpenAuth?.('signin')}
            />

            <div className="saas-card p-6 space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-bold">{result.title}</h2>
                <a
                  href={result.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#6655E8] hover:underline"
                >
                  {result.url}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <p className="text-sm leading-relaxed text-[#20243A]/82 dark:text-white/82">{result.summary}</p>

              {result.difficultSections.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-display text-base font-bold">Difficult Sections Explained</h3>
                  {result.difficultSections.map((s, idx) => (
                    <div key={idx} className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-1">
                      <p className="text-sm font-semibold text-[#6655E8]">{s.section}</p>
                      <p className="text-sm text-[#20243A]/80 dark:text-white/80">{s.simpleExplanation}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-4 space-y-2">
                  <h3 className="font-display text-sm font-bold">Key Takeaways</h3>
                  <ul className="space-y-1 text-sm list-disc list-inside text-[#20243A]/80 dark:text-white/80">
                    {result.keyTakeaways.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-4 space-y-2">
                  <h3 className="font-display text-sm font-bold">Action Points</h3>
                  <ul className="space-y-1 text-sm list-disc list-inside text-[#20243A]/80 dark:text-white/80">
                    {result.actionPoints.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {result.uncertaintyNotes && (
                <p className="text-xs text-[#20243A]/60 dark:text-white/60 border-t border-[#20243A]/10 dark:border-white/10 pt-3">
                  Note: {result.uncertaintyNotes}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
