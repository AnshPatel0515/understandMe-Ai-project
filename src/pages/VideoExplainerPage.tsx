import { useMemo, useState } from 'react';
import { AlertCircle, Clock, Loader2, Trash2, Upload, Video } from 'lucide-react';
import { fileToBase64 } from '../lib/api';
import { FIELD_LIMITS, formatBytes, LANGUAGES, MAX_FILE_SIZE_BYTES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { videoToExportDoc } from '../lib/exportUtils';
import { requestVideoExplanation, type VideoResult } from '../lib/toolsApi';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { useAuth } from '../contexts/AuthContext';

export function VideoExplainerPage() {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'transcript' | 'upload'>('transcript');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [transcript, setTranscript] = useState('');
  const [title, setTitle] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<VideoResult | null>(null);
  const [savedHistory, setSavedHistory] = useState(false);

  const exportDoc = useMemo(
    () => (result ? videoToExportDoc(result, targetLanguage) : null),
    [result, targetLanguage],
  );

  const persistVideo = async (res: VideoResult) => {
    if (!user) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'video',
        toolLabel: 'Video Explainer',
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

  const handleVideoPick = (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) {
      setError('Supported video formats: MP4, WEBM, or MOV.');
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError('Video exceeds 12 MB. For longer videos, paste the transcript instead.');
      return;
    }
    setVideoFile(file);
  };

  const handleExplain = async () => {
    if (loading) return;
    setError('');
    setSavedHistory(false);
    setLoading(true);
    try {
      if (mode === 'upload') {
        if (!videoFile) throw new Error('Please choose a short video file first.');
        const base64Data = await fileToBase64(videoFile);
        const res = await requestVideoExplanation({
          mode: 'upload',
          fileName: videoFile.name,
          mimeType: videoFile.type,
          base64Data,
          targetLanguage,
        });
        setResult(res);
        if (user) void persistVideo(res);
      } else {
        if (!transcript.trim()) throw new Error('Please paste a video transcript or notes.');
        const res = await requestVideoExplanation({
          mode: 'transcript',
          fileName: title.trim() || 'Video Transcript',
          transcript: transcript.slice(0, FIELD_LIMITS.PASTED_TEXT_MAX),
          targetLanguage,
        });
        setResult(res);
        if (user) void persistVideo(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to explain this video.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Video Explainer"
        title="Understand videos faster with clear takeaways."
        subtitle="Paste a video transcript or upload a short video clip (MP4, WEBM, MOV up to 12 MB) for a summary, key topics, and timestamps when available."
      />

      <section className="page-container py-10 lg:py-14 space-y-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7 saas-card p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-1 rounded-xl bg-[#F1F2F8] dark:bg-[#191B2B] p-1 w-fit">
              <button
                type="button"
                onClick={() => setMode('transcript')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === 'transcript'
                    ? 'bg-white dark:bg-[#2A2D45] text-[#20243A] dark:text-white shadow-sm'
                    : 'text-[#20243A]/62 dark:text-white/62'
                }`}
              >
                Paste Transcript
              </button>
              <button
                type="button"
                onClick={() => setMode('upload')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                  mode === 'upload'
                    ? 'bg-white dark:bg-[#2A2D45] text-[#20243A] dark:text-white shadow-sm'
                    : 'text-[#20243A]/62 dark:text-white/62'
                }`}
              >
                Upload Short Video
              </button>
            </div>

            {mode === 'transcript' ? (
              <div className="space-y-4">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Video title (optional)"
                  maxLength={200}
                  className="form-field"
                />
                <textarea
                  rows={8}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  maxLength={FIELD_LIMITS.PASTED_TEXT_MAX}
                  placeholder="Paste video transcript, captions, or timestamps here…"
                  className="form-field leading-relaxed"
                />
              </div>
            ) : !videoFile ? (
              <div className="rounded-2xl border-2 border-dashed border-[#20243A]/12 dark:border-white/15 bg-[#F7F8FC]/70 dark:bg-[#191B2B]/60 p-10 text-center">
                <Upload className="mx-auto h-6 w-6 text-[#6655E8] dark:text-[#A599FA]" />
                <p className="mt-3 font-display text-sm font-bold text-[#20243A] dark:text-white">
                  Choose a short video clip
                </p>
                <p className="mt-1 text-xs text-[#20243A]/58 dark:text-white/58">
                  MP4, WEBM, or MOV · Max 12 MB
                </p>
                <label className="btn-secondary mt-4 !py-2 !px-4 !text-xs cursor-pointer">
                  Select Video
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="sr-only"
                    onChange={(e) => handleVideoPick(e.target.files?.[0])}
                  />
                </label>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <Video className="h-5 w-5 shrink-0 text-[#6655E8]" />
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold text-[#20243A] dark:text-white">
                      {videoFile.name}
                    </p>
                    <p className="text-xs text-[#20243A]/56 dark:text-white/56 tabular-nums">
                      {formatBytes(videoFile.size)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setVideoFile(null)}
                  aria-label="Remove video"
                  className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/35 rounded-lg cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 saas-card p-6 sm:p-8 space-y-5 h-fit">
            <div>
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
                  onClick={handleExplain}
                  disabled={loading}
                  className="self-start rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60"
                >
                  Retry
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleExplain}
              disabled={loading}
              className="btn-primary w-full !py-3.5"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing video…
                </>
              ) : (
                <>
                  <Video className="h-4 w-4" />
                  Explain Video
                </>
              )}
            </button>
            <p className="text-xs text-[#20243A]/56 dark:text-white/56">
              For longer videos or YouTube links, copy the transcript and paste it above.
            </p>
          </div>
        </div>

        {result && exportDoc && (
          <div className="space-y-6">
            <div className="saas-card p-6 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
                  {result.title}
                </h2>
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  onSaveHistory={user ? () => persistVideo(result) : undefined}
                  isSaved={savedHistory}
                />
              </div>
              <p className="text-sm sm:text-base leading-relaxed text-[#20243A]/80 dark:text-white/80">
                {result.summary}
              </p>
            </div>

            <SmartSuggestions
              suggestions={[
                `Summarize the main lesson of "${result.title}" in 2 lines`,
                `Explain the key points in even simpler words`,
                `Create 3 quick review questions from this video`,
              ]}
              chatContext={{
                title: result.title,
                summary: result.summary,
                explanation: result.keyPoints.join('\n'),
              }}
            />

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="saas-card p-6 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Important Topics
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-sm text-[#20243A]/80 dark:text-white/80">
                  {result.topics.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
              <div className="saas-card p-6 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Key Points
                </h3>
                <ul className="list-disc pl-5 space-y-2 text-sm text-[#20243A]/80 dark:text-white/80">
                  {result.keyPoints.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            </div>

            {result.timestamps.length > 0 && (
              <div className="saas-card p-6 space-y-3">
                <h3 className="inline-flex items-center gap-2 font-display text-lg font-bold text-[#20243A] dark:text-white">
                  <Clock className="h-4 w-4 text-[#6655E8]" />
                  Timestamps
                </h3>
                <div className="divide-y divide-[#20243A]/8 dark:divide-white/10">
                  {result.timestamps.map((ts, i) => (
                    <div key={i} className="flex gap-4 py-2.5 text-sm">
                      <span className="font-mono font-semibold text-[#6655E8] dark:text-[#A599FA] tabular-nums shrink-0">
                        {ts.time}
                      </span>
                      <span className="text-[#20243A]/80 dark:text-white/80">{ts.topic}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
