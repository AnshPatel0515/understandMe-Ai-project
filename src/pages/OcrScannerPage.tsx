import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Loader2,
  ScanText,
  Upload,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { formatBytes, LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import {
  buildSourcePayload,
  requestOcrScan,
  validateToolFile,
  type OcrScanResult,
} from '../lib/toolsApi';
import type { ExportDocument } from '../lib/exportUtils';

const CONFIDENCE_STYLES = {
  high: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  medium: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  low: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
} as const;

export function OcrScannerPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<OcrScanResult | null>(null);
  const [editedText, setEditedText] = useState('');
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleFilePick = (next?: File) => {
    if (!next) return;
    const err = validateToolFile(next);
    if (err) {
      setError(err);
      return;
    }
    const isImageOrPdf = next.type.startsWith('image/') || next.type === 'application/pdf' || /\.pdf$/i.test(next.name);
    if (!isImageOrPdf) {
      setError('Upload an image (JPG, PNG, WEBP) or a scanned PDF file.');
      return;
    }
    setError('');
    setFile(next);
    setResult(null);
    setSaved(false);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(next.type.startsWith('image/') ? URL.createObjectURL(next) : '');
  };

  const handleScan = async () => {
    if (!file) return;
    setError('');
    setLoading(true);
    setSaved(false);
    try {
      const source = await buildSourcePayload({
        mode: 'file',
        file,
        text: '',
        fallbackTitle: file.name,
      });
      const res = await requestOcrScan({ source, targetLanguage });
      setResult(res);
      setEditedText(res.extractedText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OCR scan failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendToExplainer = () => {
    if (!editedText.trim()) return;
    try {
      window.sessionStorage.setItem(
        'understandme_ocr_handoff',
        JSON.stringify({ text: editedText.trim(), fileName: file?.name || 'Scanned Text' }),
      );
      navigate('/explainer');
    } catch {
      setError('Could not pass text to Document Explainer. Please copy and paste it instead.');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(editedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy extracted text.');
    }
  };

  const handleSave = async () => {
    if (!user || !result) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'ocr-scanner',
        toolLabel: 'OCR Scanner',
        title: file?.name || 'Scanned Document',
        summary: `${result.contentType} · ${result.detectedScriptOrLanguage} (${result.confidenceLevel} confidence)`,
        language: result.detectedScriptOrLanguage || targetLanguage,
        data: { ...result, extractedText: editedText },
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save OCR result.');
    } finally {
      setSaving(false);
    }
  };

  const exportDoc: ExportDocument = {
    title: file ? `OCR: ${file.name}` : 'OCR Scan Result',
    subtitle: result ? `${result.detectedScriptOrLanguage} · Confidence: ${result.confidenceLevel}` : '',
    fileNameBase: file ? `ocr-${file.name.replace(/\.[^.]+$/, '')}` : 'ocr-scan',
    sections: [
      { type: 'heading', text: 'Extracted Text', level: 1 },
      { type: 'paragraph', text: editedText },
      ...(result && result.uncertainSegments.length > 0
        ? [
            { type: 'heading' as const, text: 'Uncertain Segments to Verify', level: 2 as const },
            {
              type: 'bullets' as const,
              items: result.uncertainSegments.map((s) => `"${s.excerpt}" — ${s.reason}`),
            },
          ]
        : []),
    ],
  };

  return (
    <div>
      <PageHeader
        eyebrow="UNDERSTAND · PRINTED & HANDWRITTEN OCR"
        title="OCR Scanner"
        subtitle="Extract printed or handwritten text from photos, screenshots, and scanned PDFs. Review uncertain words, edit the text, and send it straight to the Document Explainer."
      />

      <div className="page-container py-10 sm:py-14 space-y-8">
        <div className="saas-card p-6 sm:p-8 space-y-6">
          {!file ? (
            <label className="block rounded-2xl border-2 border-dashed border-[#20243A]/12 dark:border-white/15 bg-[#F7F8FC]/70 dark:bg-[#191B2B]/60 p-10 text-center cursor-pointer hover:border-[#6655E8]/45 transition">
              <Upload className="mx-auto h-7 w-7 text-[#6655E8] dark:text-[#A599FA]" />
              <p className="mt-3 font-display text-sm font-bold text-[#20243A] dark:text-white">
                Upload a photo, screenshot, or scanned PDF
              </p>
              <p className="mt-1 text-xs text-[#20243A]/56 dark:text-white/56">
                JPG, PNG, WEBP, or PDF · Max 12 MB
              </p>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                className="sr-only"
                onChange={(e) => handleFilePick(e.target.files?.[0])}
              />
            </label>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] p-4">
              <div className="flex items-center gap-3 min-w-0">
                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt="Uploaded scan preview"
                    className="h-16 w-16 rounded-xl object-cover border border-[#20243A]/10 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold text-[#20243A] dark:text-white">
                    {file.name}
                  </p>
                  <p className="text-xs text-[#20243A]/56 dark:text-white/56 tabular-nums">
                    {formatBytes(file.size)}
                  </p>
                </div>
              </div>
              <label className="btn-secondary !py-2 !px-4 !text-xs cursor-pointer shrink-0">
                Replace File
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  className="sr-only"
                  onChange={(e) => handleFilePick(e.target.files?.[0])}
                />
              </label>
            </div>
          )}

          <div className="max-w-xs">
            <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
              Notes Language (optional hint)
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
            onClick={handleScan}
            disabled={loading || !file}
            className="btn-primary !py-3 !px-6 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Scanning text…</span>
              </>
            ) : (
              <>
                <ScanText className="h-4 w-4" />
                <span>Extract Text</span>
              </>
            )}
          </button>
        </div>

        {result && (
          <div className="saas-card p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                    Extracted Text (Editable)
                  </h2>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                      CONFIDENCE_STYLES[result.confidenceLevel]
                    }`}
                  >
                    {result.confidenceLevel} confidence
                  </span>
                </div>
                <p className="text-xs text-[#20243A]/60 dark:text-white/60">
                  {result.contentType} · {result.detectedScriptOrLanguage}
                  {result.confidenceNote ? ` · ${result.confidenceNote}` : ''}
                </p>
              </div>

              <ResultActionsBar
                exportDoc={exportDoc}
                language={targetLanguage}
                listenText={editedText}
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

            {result.uncertainSegments.length > 0 && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Uncertain handwriting or blurry segments — please verify
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-amber-900/85 dark:text-amber-200/85">
                  {result.uncertainSegments.map((seg, idx) => (
                    <li key={idx}>
                      <strong>&ldquo;{seg.excerpt}&rdquo;</strong> — {seg.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <textarea
              value={editedText}
              onChange={(e) => {
                setEditedText(e.target.value);
                setSaved(false);
              }}
              rows={12}
              className="form-field font-mono text-xs sm:text-sm leading-relaxed"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[#20243A]/55 dark:text-white/55 tabular-nums">
                {editedText.trim().split(/\s+/).filter(Boolean).length} words
              </p>
              <button
                type="button"
                onClick={handleSendToExplainer}
                disabled={!editedText.trim()}
                className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-50"
              >
                <span>Send to Document Explainer</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
