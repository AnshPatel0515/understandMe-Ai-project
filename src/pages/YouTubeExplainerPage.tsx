import { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, PlaySquare, RefreshCw } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { requestYouTubeExplain, type YouTubeExplainerResult } from '../lib/toolsApi';

export function YouTubeExplainerPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user } = useAuth();
  const [url, setUrl] = useState('');
  const [manualTranscript, setManualTranscript] = useState('');
  const [language, setLanguage] = useState('English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<YouTubeExplainerResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setError('Please enter a valid YouTube video URL.');
      return;
    }
    setLoading(true);
    setError('');
    setSaved(false);
    try {
      const data = await requestYouTubeExplain({
        url: url.trim(),
        targetLanguage: language,
        manualTranscript: manualTranscript.trim() || undefined,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to explain this YouTube video.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    if (!result || !result.transcriptAvailable) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'youtube-explainer',
        toolLabel: 'YouTube Explainer',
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

  const exportDoc = result
    ? {
        title: result.title,
        subtitle: result.url,
        fileNameBase: 'youtube-explanation',
        sections: [
          { type: 'heading' as const, text: 'Summary' },
          { type: 'paragraph' as const, text: result.summary },
          { type: 'heading' as const, text: 'Key Topics' },
          { type: 'bullets' as const, items: result.keyTopics },
          { type: 'heading' as const, text: 'Revision Notes' },
          { type: 'bullets' as const, items: result.revisionNotes },
          { type: 'heading' as const, text: 'Study Questions' },
          {
            type: 'bullets' as const,
            items: result.studyQuestions.map((q) => `Q: ${q.question}\nA: ${q.answer}`),
          },
        ],
      }
    : null;

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="YOUTUBE EXPLAINER"
        title="Understand Any YouTube Video"
        subtitle="Paste a YouTube link to summarize accessible captions, or paste the video transcript directly if automatic captions are unavailable."
      />

      <div className="page-container mt-8 max-w-4xl space-y-6">
        <form onSubmit={handleSubmit} className="saas-card p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">YouTube Video URL</label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="form-field"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Output Language</label>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="form-field">
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.label}>
                    {l.label} ({l.nativeLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">
              Optional Transcript Fallback (if the video disables public captions)
            </label>
            <textarea
              value={manualTranscript}
              onChange={(e) => setManualTranscript(e.target.value)}
              rows={4}
              placeholder="Paste the video transcript or subtitles here if automatic fetch is unavailable…"
              className="form-field resize-y"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary inline-flex items-center gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlaySquare className="h-4 w-4" />}
            {loading ? 'Analyzing Video…' : 'Explain Video'}
          </button>
        </form>

        {result && !result.transcriptAvailable && (
          <div className="saas-card p-6 border-amber-500/40 bg-amber-500/5 space-y-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Automatic Transcript Unavailable
                </h2>
                <p className="text-sm text-[#20243A]/75 dark:text-white/75 leading-relaxed">
                  {result.limitationNote}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setResult(null)}
              className="btn-secondary !text-xs !py-2 !px-3 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try pasting transcript above
            </button>
          </div>
        )}

        {result && result.transcriptAvailable && exportDoc && (
          <div className="space-y-5">
            <ResultActionsBar
              exportDoc={exportDoc}
              language={language}
              listenText={`${result.title}. ${result.summary}`}
              onSaveHistory={handleSave}
              isSaved={saved}
              saving={saving}
              onRequireSignIn={() => onOpenAuth?.('signin')}
            />

            <div className="saas-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
                  {result.title}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Source: {result.transcriptSource === 'manual' ? 'Provided transcript' : 'Public captions'}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[#20243A]/82 dark:text-white/82">
                {result.summary}
              </p>

              <div className="grid gap-5 md:grid-cols-2">
                <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-2">
                  <h3 className="font-display text-sm font-bold text-[#6655E8]">Key Topics</h3>
                  <ul className="space-y-1.5 text-sm list-disc list-inside text-[#20243A]/80 dark:text-white/80">
                    {result.keyTopics.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 space-y-2">
                  <h3 className="font-display text-sm font-bold text-[#6655E8]">Revision Notes</h3>
                  <ul className="space-y-1.5 text-sm list-disc list-inside text-[#20243A]/80 dark:text-white/80">
                    {result.revisionNotes.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-base font-bold">Study Questions</h3>
                {result.studyQuestions.map((q, idx) => (
                  <div key={idx} className="rounded-xl border border-[#20243A]/10 dark:border-white/10 p-4 space-y-1">
                    <p className="text-sm font-semibold">{q.question}</p>
                    <p className="text-sm text-[#20243A]/72 dark:text-white/72">{q.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
