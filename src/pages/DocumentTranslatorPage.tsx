import { useState } from 'react';
import { AlertCircle, ArrowRightLeft, Check, Copy, Languages, Loader2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import {
  buildSourcePayload,
  requestDocumentTranslation,
  type DocumentTranslationResult,
} from '../lib/toolsApi';
import type { ExportDocument } from '../lib/exportUtils';

export function DocumentTranslatorPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState('Auto-detect');
  const [targetLanguage, setTargetLanguage] = useState(
    profile?.preferredLanguage === 'English' ? 'Gujarati' : profile?.preferredLanguage || 'Hindi',
  );
  const [viewMode, setViewMode] = useState<'side-by-side' | 'sections'>('side-by-side');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<DocumentTranslationResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleTranslate = async () => {
    setError('');
    setLoading(true);
    setSaved(false);
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Document to Translate',
      });
      const res = await requestDocumentTranslation({
        source,
        sourceLanguage,
        targetLanguage,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.translatedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy translated text.');
    }
  };

  const handleSave = async () => {
    if (!user || !result) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'translator',
        toolLabel: 'Document Translator',
        title: result.title,
        summary: `${result.detectedSourceLanguage} → ${result.targetLanguage}`,
        language: result.targetLanguage,
        data: result,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save translation.');
    } finally {
      setSaving(false);
    }
  };

  const exportDoc: ExportDocument = result
    ? {
        title: result.title,
        subtitle: `${result.detectedSourceLanguage} → ${result.targetLanguage}`,
        fileNameBase: `${result.title}-${result.targetLanguage}`,
        sections:
          result.sections.length > 0
            ? result.sections.flatMap((s) => [
                { type: 'heading' as const, text: s.heading, level: 2 as const },
                { type: 'paragraph' as const, text: s.translated },
              ])
            : [{ type: 'paragraph', text: result.translatedText }],
      }
    : { title: 'Document Translation', fileNameBase: 'translation', sections: [] };

  return (
    <div>
      <PageHeader
        eyebrow="UNDERSTAND · MULTILINGUAL TRANSLATION"
        title="Document Translator"
        subtitle="Translate full documents or pasted text between English, Hindi, Gujarati, and more while preserving headings, structure, and every section."
      />

      <div className="page-container py-10 sm:py-14 space-y-8">
        <div className="saas-card p-6 sm:p-8 space-y-6">
          <SourceInputPanel
            mode={mode}
            onModeChange={setMode}
            file={file}
            onFileChange={setFile}
            text={text}
            onTextChange={setText}
            fileLabel="Upload a PDF, DOCX, TXT, or image to translate"
            textPlaceholder="Paste text to translate…"
            onError={setError}
          />

          <div className="grid gap-4 sm:grid-cols-2 items-end">
            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                Source Language
              </label>
              <select
                value={sourceLanguage}
                onChange={(e) => setSourceLanguage(e.target.value)}
                className="form-field"
              >
                <option value="Auto-detect">Auto-detect</option>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.nativeLabel})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                Target Language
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

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleTranslate}
            disabled={loading || (mode === 'file' ? !file : !text.trim())}
            className="btn-primary !py-3 !px-6 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Translating document…</span>
              </>
            ) : (
              <>
                <Languages className="h-4 w-4" />
                <span>Translate Document</span>
              </>
            )}
          </button>
        </div>

        {result && (
          <div className="space-y-5">
            <div className="saas-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  {result.title}
                </h2>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-[#20243A]/60 dark:text-white/60">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-[#6655E8]" />
                  {result.detectedSourceLanguage} → {result.targetLanguage}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {result.sections.length > 0 && (
                  <div className="flex rounded-xl bg-[#F1F2F8] dark:bg-[#191B2B] p-1">
                    <button
                      type="button"
                      onClick={() => setViewMode('side-by-side')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        viewMode === 'side-by-side'
                          ? 'bg-white dark:bg-[#2A2D45] text-[#20243A] dark:text-white shadow-sm'
                          : 'text-[#20243A]/60 dark:text-white/60'
                      }`}
                    >
                      Side by Side
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('sections')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        viewMode === 'sections'
                          ? 'bg-white dark:bg-[#2A2D45] text-[#20243A] dark:text-white shadow-sm'
                          : 'text-[#20243A]/60 dark:text-white/60'
                      }`}
                    >
                      Sections
                    </button>
                  </div>
                )}

                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={result.targetLanguage}
                  listenText={result.translatedText}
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
            </div>

            {result.notes && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200">
                <strong>Translation note:</strong> {result.notes}
              </div>
            )}

            {viewMode === 'sections' && result.sections.length > 0 ? (
              <div className="space-y-4">
                {result.sections.map((sec, idx) => (
                  <div key={idx} className="saas-card overflow-hidden">
                    <div className="border-b border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] px-5 py-3">
                      <h3 className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                        {sec.heading}
                      </h3>
                    </div>
                    <div className="grid divide-y md:grid-cols-2 md:divide-y-0 md:divide-x divide-[#20243A]/8 dark:divide-white/10">
                      <div className="p-5 text-sm leading-relaxed text-[#20243A]/75 dark:text-white/75 whitespace-pre-wrap">
                        {sec.original}
                      </div>
                      <div className="p-5 text-sm leading-relaxed text-[#20243A] dark:text-white whitespace-pre-wrap">
                        {sec.translated}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="saas-card p-6 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#20243A]/55 dark:text-white/55">
                    Original ({result.detectedSourceLanguage})
                  </p>
                  <div className="text-sm leading-relaxed text-[#20243A]/82 dark:text-white/82 whitespace-pre-wrap max-h-[600px] overflow-y-auto">
                    {result.originalText}
                  </div>
                </div>
                <div className="saas-card p-6 space-y-3 border-[#6655E8]/25">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#5544D6] dark:text-[#B9B0FC]">
                    Translated ({result.targetLanguage})
                  </p>
                  <div className="text-sm leading-relaxed text-[#20243A] dark:text-white whitespace-pre-wrap max-h-[600px] overflow-y-auto">
                    {result.translatedText}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
