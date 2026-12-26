import { useEffect, useState, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  FileText,
  Globe2,
  Image as ImageIcon,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import {
  fetchAiHealth,
  fileToBase64,
  requestExplanation,
} from '../lib/api';
import {
  ALLOWED_EXTENSIONS,
  EXPLANATION_STYLES,
  FIELD_LIMITS,
  formatBytes,
  LANGUAGES,
  MAX_FILE_SIZE_BYTES,
} from '../lib/constants';
import {
  createShareSnapshot,
  incrementUsageCounters,
  saveExplanationRecord,
  saveHistoryItem,
  toggleExplanationFavorite,
} from '../lib/db';
import { useAuth } from '../contexts/AuthContext';
import { BrandLogo } from '../components/BrandLogo';
import type {
  AiHealthStatus,
  ChatMessage,
  ExplanationResult,
  ExplanationStyleId,
  SavedExplanationDoc,
} from '../types';
import {
  ExplanationResultsView,
  type FontScaleId,
  type ResultsTabId,
} from '../components/ExplanationResultsView';

interface WorkspacePageProps {
  initialFile?: File | null;
  initialSavedDoc?: SavedExplanationDoc | null;
  onClearInitials: () => void;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onResultsActiveChange?: (active: boolean) => void;
}

function formatFileTypeLabel(mimeType: string, kind: 'document' | 'image' | 'text', fileName: string): string {
  const mime = (mimeType || '').toLowerCase();
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'DOCX';
  if (mime === 'application/msword') return 'DOC';
  if (mime === 'text/plain') return kind === 'text' ? 'Text' : 'TXT';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'JPG';
  if (mime === 'image/png') return 'PNG';
  if (mime === 'image/webp') return 'WEBP';
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toUpperCase() : '';
  if (ext && ext.length <= 5) return ext;
  if (kind === 'image') return 'Image';
  if (kind === 'text') return 'Text';
  return 'Document';
}

export function WorkspacePage({
  initialFile,
  initialSavedDoc,
  onClearInitials,
  onOpenAuth,
  onResultsActiveChange,
}: WorkspacePageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlLangParam = searchParams.get('lang') || undefined;
  const matchedUrlLang =
    urlLangParam && LANGUAGES.some((l) => l.code.toLowerCase() === urlLangParam.toLowerCase())
      ? LANGUAGES.find((l) => l.code.toLowerCase() === urlLangParam.toLowerCase())?.code
      : undefined;

  const { user, profile, refreshProfile } = useAuth();
  const [health, setHealth] = useState<AiHealthStatus | null>(null);
  const [inputMode, setInputMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [pastedText, setPastedText] = useState('');
  const [textTitle, setTextTitle] = useState('');
  const [userGoal, setUserGoal] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(
    matchedUrlLang || profile?.preferredLanguage || 'English',
  );
  const [style, setStyle] = useState<ExplanationStyleId>(
    profile?.preferredStyle || 'super_simple',
  );
  const [consentToSave, setConsentToSave] = useState(Boolean(profile?.saveConsentDefault));
  const [dragActive, setDragActive] = useState(false);

  const [loading, setLoading] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [error, setError] = useState('');

  const [result, setResult] = useState<ExplanationResult | null>(null);
  const [activeMeta, setActiveMeta] = useState<{
    kind: 'document' | 'image' | 'text';
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    targetLanguage: string;
    style: ExplanationStyleId;
  } | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);

  const [activeTab, setActiveTab] = useState<ResultsTabId>('summary');
  const [fontScale, setFontScale] = useState<FontScaleId>(() => {
    try {
      const saved = window.localStorage.getItem('understandme_font_scale');
      if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
    } catch {
      // ignore storage errors
    }
    return 'md';
  });

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLanguage, setChatLanguage] = useState(targetLanguage);
  const [headerTranslateLang, setHeaderTranslateLang] = useState(targetLanguage);

  useEffect(() => {
    fetchAiHealth().then(setHealth).catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    onResultsActiveChange?.(Boolean(result));
    return () => onResultsActiveChange?.(false);
  }, [result, onResultsActiveChange]);

  useEffect(() => {
    try {
      window.localStorage.setItem('understandme_font_scale', fontScale);
    } catch {
      // ignore storage errors
    }
  }, [fontScale]);

  useEffect(() => {
    if (profile && !matchedUrlLang) {
      setTargetLanguage(profile.preferredLanguage);
      setChatLanguage(profile.preferredLanguage);
      setStyle(profile.preferredStyle);
      setConsentToSave(profile.saveConsentDefault);
    }
  }, [profile, matchedUrlLang]);

  useEffect(() => {
    if (matchedUrlLang) {
      setTargetLanguage(matchedUrlLang);
      setChatLanguage(matchedUrlLang);
    }
  }, [matchedUrlLang]);

  useEffect(() => {
    if (initialFile) {
      attachFile(initialFile);
      onClearInitials();
    } else if (initialSavedDoc) {
      setResult(initialSavedDoc.result);
      setActiveMeta({
        kind: initialSavedDoc.kind,
        fileName: initialSavedDoc.fileName,
        mimeType: initialSavedDoc.mimeType,
        fileSizeBytes: initialSavedDoc.fileSizeBytes,
        targetLanguage: initialSavedDoc.targetLanguage,
        style: initialSavedDoc.style,
      });
      setSavedId(initialSavedDoc.id);
      setIsFavorite(initialSavedDoc.isFavorite);
      setTargetLanguage(initialSavedDoc.targetLanguage);
      setChatLanguage(initialSavedDoc.targetLanguage);
      setHeaderTranslateLang(initialSavedDoc.targetLanguage);
      setStyle(initialSavedDoc.style);
      setChatMessages([]);
      setActiveTab('summary');
      onClearInitials();
    }
  }, [initialFile, initialSavedDoc, onClearInitials]);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem('understandme_ocr_handoff');
      if (!raw) return;
      window.sessionStorage.removeItem('understandme_ocr_handoff');
      const parsed = JSON.parse(raw) as { text?: string; fileName?: string };
      if (parsed?.text && typeof parsed.text === 'string' && parsed.text.trim()) {
        setInputMode('text');
        setPastedText(parsed.text.trim().slice(0, FIELD_LIMITS.PASTED_TEXT_MAX));
        if (parsed.fileName && typeof parsed.fileName === 'string') {
          setTextTitle(`OCR: ${parsed.fileName.replace(/\.[^.]+$/, '')}`.slice(0, 120));
        }
      }
    } catch {
      // ignore invalid handoff payload
    }
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const attachFile = (next: File | undefined) => {
    if (!next) return;
    setError('');
    const ext = '.' + (next.name.split('.').pop()?.toLowerCase() ?? '');
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setError('Unsupported file type. Please upload PDF, DOCX, TXT, JPG, JPEG, PNG, or WEBP.');
      return;
    }
    if (next.size > MAX_FILE_SIZE_BYTES) {
      setError('This file is larger than 12 MB. Please choose a smaller document or image.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(next);
    setInputMode('file');
    if (next.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(next));
    } else {
      setPreviewUrl('');
    }
  };

  const removeFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setFile(null);
    setError('');
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    attachFile(e.dataTransfer.files?.[0]);
  };

  const inferMimeType = (f: File): string => {
    if (f.type) {
      if (f.type === 'image/jpg') return 'image/jpeg';
      return f.type;
    }
    const ext = f.name.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'pdf':
        return 'application/pdf';
      case 'docx':
        return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      case 'txt':
        return 'text/plain';
      case 'jpg':
      case 'jpeg':
        return 'image/jpeg';
      case 'png':
        return 'image/png';
      case 'webp':
        return 'image/webp';
      default:
        return 'application/octet-stream';
    }
  };

  const handleExplain = async () => {
    if (loading) return;
    setError('');
    if (inputMode === 'file' && !file) {
      setError('Please select a document or image first, or switch to Paste Text.');
      return;
    }
    if (inputMode === 'text' && !pastedText.trim()) {
      setError('Please paste some text to explain.');
      return;
    }

    setLoading(true);
    setProgressLabel(inputMode === 'file' ? 'Preparing file…' : 'Preparing text…');

    try {
      let kind: 'document' | 'image' | 'text' = 'text';
      let fileName = textTitle.trim() || 'Pasted Notes';
      let mimeType = 'text/plain';
      let fileSizeBytes = new Blob([pastedText]).size;
      let base64Data: string | undefined;
      let textContent: string | undefined;

      if (inputMode === 'file' && file) {
        mimeType = inferMimeType(file);
        kind = mimeType.startsWith('image/') ? 'image' : 'document';
        fileName = file.name;
        fileSizeBytes = file.size;
        base64Data = await fileToBase64(file);
      } else {
        textContent = pastedText.slice(0, FIELD_LIMITS.PASTED_TEXT_MAX);
      }

      setProgressLabel(
        kind === 'image'
          ? `Reading image and explaining in ${targetLanguage}…`
          : `Analyzing source and explaining in ${targetLanguage}…`,
      );

      const explanation = await requestExplanation({
        kind,
        fileName,
        mimeType,
        base64Data,
        textContent,
        targetLanguage,
        style,
        userGoal: userGoal.trim() || undefined,
      });

      setResult(explanation);
      setActiveMeta({
        kind,
        fileName,
        mimeType,
        fileSizeBytes,
        targetLanguage,
        style,
      });
      setChatLanguage(targetLanguage);
      setHeaderTranslateLang(targetLanguage);
      setChatMessages([]);
      setSavedId(null);
      setIsFavorite(false);
      setActiveTab('summary');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (user) {
        try {
          await incrementUsageCounters(user.uid);
          if (consentToSave) {
            const saved = await saveExplanationRecord({
              ownerId: user.uid,
              kind,
              fileName,
              mimeType,
              fileSizeBytes,
              targetLanguage,
              style,
              result: explanation,
              consentGiven: true,
            });
            setSavedId(saved.id);
            void saveHistoryItem({
              ownerId: user.uid,
              tool: kind === 'image' ? 'image' : 'explainer',
              toolLabel: kind === 'image' ? 'Image Explainer' : 'Document Explainer',
              title: explanation.title || fileName,
              summary: explanation.summary,
              language: targetLanguage,
              data: explanation,
            }).catch(() => {});
          }
          await refreshProfile();
        } catch (saveErr) {
          console.error('Optional save/usage sync failed:', saveErr);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to explain this content right now.');
    } finally {
      setLoading(false);
      setProgressLabel('');
    }
  };

  const handleManualSave = async () => {
    if (!user) {
      onOpenAuth('signin');
      return;
    }
    if (!result || !activeMeta) return;
    const saved = await saveExplanationRecord({
      ownerId: user.uid,
      kind: activeMeta.kind,
      fileName: activeMeta.fileName,
      mimeType: activeMeta.mimeType,
      fileSizeBytes: activeMeta.fileSizeBytes,
      targetLanguage: activeMeta.targetLanguage,
      style: activeMeta.style,
      result,
      consentGiven: true,
    });
    setSavedId(saved.id);
    void saveHistoryItem({
      ownerId: user.uid,
      tool: activeMeta.kind === 'image' ? 'image' : 'explainer',
      toolLabel: activeMeta.kind === 'image' ? 'Image Explainer' : 'Document Explainer',
      title: result.title || activeMeta.fileName,
      summary: result.summary,
      language: activeMeta.targetLanguage,
      data: result,
    }).catch(() => {});
  };

  const handleToggleFavorite = async () => {
    if (!user || !savedId) return;
    const next = !isFavorite;
    await toggleExplanationFavorite(user.uid, savedId, next);
    setIsFavorite(next);
  };

  const handleShare = async (): Promise<string | null> => {
    if (!user) {
      onOpenAuth('signin');
      return null;
    }
    if (!result || !activeMeta) return null;
    return createShareSnapshot({
      ownerId: user.uid,
      kind: activeMeta.kind,
      fileName: activeMeta.fileName,
      targetLanguage: activeMeta.targetLanguage,
      style: activeMeta.style,
      result,
    });
  };

  const handleStartNew = () => {
    setResult(null);
    setActiveMeta(null);
    setSavedId(null);
    setIsFavorite(false);
    setChatMessages([]);
    setError('');
    setActiveTab('summary');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleHeaderLanguageChange = (nextLang: string) => {
    setHeaderTranslateLang(nextLang);
    setChatLanguage(nextLang);
    if (nextLang !== activeMeta?.targetLanguage) {
      setActiveTab('translate');
    }
  };

  // ---------- BESPOKE CLEAN RESULTS DASHBOARD ----------
  if (result && activeMeta) {
    return (
      <div className="min-h-[100dvh]">
        {/* Clean Focused Top Header */}
        <header className="no-print sticky top-0 z-40 pt-safe border-b border-[#20243A]/8 dark:border-white/10 bg-white/92 dark:bg-[#151622]/92 backdrop-blur-md">
          <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                to="/"
                className="flex items-center gap-2 shrink-0"
                aria-label="UnderstandMe Home"
              >
                <BrandLogo className="h-7 w-7" />
                <span className="hidden sm:inline font-display text-base font-bold text-[#20243A] dark:text-white">
                  UnderstandMe
                </span>
              </Link>

              <span className="hidden md:inline text-[#20243A]/20 dark:text-white/20">/</span>

              <Link
                to="/"
                className="hidden md:inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#20243A]/68 dark:text-white/68 hover:bg-[#F7F8FC] dark:hover:bg-white/10 whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Home
              </Link>

              <span className="hidden lg:inline text-[#20243A]/20 dark:text-white/20">·</span>

              <p className="hidden lg:block max-w-[240px] truncate text-xs font-semibold text-[#20243A] dark:text-white">
                {activeMeta.fileName}
              </p>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {/* Font size accessibility control */}
              <div
                className="hidden sm:flex items-center rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#202235] p-0.5"
                role="group"
                aria-label="Text size"
              >
                {(
                  [
                    { id: 'sm', label: 'Small', short: 'A-' },
                    { id: 'md', label: 'Medium', short: 'A' },
                    { id: 'lg', label: 'Large', short: 'A+' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.label}
                    aria-label={`${opt.label} text`}
                    onClick={() => setFontScale(opt.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      fontScale === opt.id
                        ? 'bg-white dark:bg-[#6655E8] text-[#20243A] dark:text-white shadow-sm'
                        : 'text-[#20243A]/60 dark:text-white/60 hover:text-[#20243A] dark:hover:text-white'
                    }`}
                  >
                    {opt.short}
                  </button>
                ))}
              </div>

              {/* Language switcher */}
              <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#202235] px-2 sm:px-2.5 py-1.5 text-xs">
                <Globe2 className="h-3.5 w-3.5 text-[#6655E8] shrink-0" />
                <select
                  aria-label="Select output language"
                  value={headerTranslateLang}
                  onChange={(e) => handleHeaderLanguageChange(e.target.value)}
                  className="max-w-[92px] sm:max-w-[115px] bg-transparent font-medium text-[#20243A] dark:text-white focus:outline-none"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code} className="bg-white dark:bg-[#202235]">
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Profile / Account button */}
              <button
                type="button"
                onClick={() => (user ? navigate('/dashboard') : onOpenAuth('signin'))}
                aria-label={user ? 'Open Dashboard' : 'Sign In'}
                className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#202235] text-[#20243A] dark:text-white hover:bg-[#F0EEFE] dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <UserIcon className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleStartNew}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#20243A]/68 dark:text-white/68 hover:text-[#6655E8] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Upload another document
            </button>

            {/* Mobile font size control */}
            <div className="flex sm:hidden items-center gap-1 rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] p-0.5">
              {(
                [
                  { id: 'sm', label: 'Small' },
                  { id: 'md', label: 'Medium' },
                  { id: 'lg', label: 'Large' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFontScale(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    fontScale === opt.id
                      ? 'bg-[#6655E8] text-white'
                      : 'text-[#20243A]/60 dark:text-white/60'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <ExplanationResultsView
            result={result}
            fileName={activeMeta.fileName}
            fileTypeLabel={formatFileTypeLabel(activeMeta.mimeType, activeMeta.kind, activeMeta.fileName)}
            sourcePreviewUrl={activeMeta.kind === 'image' ? previewUrl : undefined}
            targetLanguage={activeMeta.targetLanguage}
            style={activeMeta.style}
            fontScale={fontScale}
            savedId={savedId}
            isFavorite={isFavorite}
            canSave={true}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            chatMessages={chatMessages}
            onChatMessagesChange={setChatMessages}
            chatLanguage={chatLanguage}
            onChatLanguageChange={setChatLanguage}
            onSave={handleManualSave}
            onToggleFavorite={handleToggleFavorite}
            onShare={handleShare}
            externalTranslateTarget={headerTranslateLang}
          />
        </div>
      </div>
    );
  }

  // ---------- CLEAN UPLOAD WORKSPACE ----------
  return (
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-12 lg:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#20243A] dark:text-white">
            Document Explainer
          </h1>
          <p className="mt-2.5 text-base text-[#20243A]/68 dark:text-white/68">
            Upload a PDF, DOCX, TXT, image, or paste text. We&apos;ll organize everything into a
            calm, easy-to-read breakdown.
          </p>
        </div>
        <Link
          to="/image"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline whitespace-nowrap"
        >
          <ImageIcon className="h-4 w-4" />
          Open Image Explainer
        </Link>
      </div>

      {health && !health.geminiConfigured && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-200">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Gemini API key required</p>
            <p className="mt-0.5 text-xs leading-relaxed">
              The server does not currently detect a configured <code>GEMINI_API_KEY</code>. Add it
              in <strong>Settings &gt; Secrets</strong> to generate live explanations.
            </p>
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Upload / Paste Column */}
        <div className="lg:col-span-7">
          <div className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] p-4 sm:p-8 shadow-[0_20px_50px_-32px_rgba(16,19,41,0.16)]">
            <div className="grid grid-cols-2 sm:flex sm:w-fit items-center gap-1 rounded-2xl bg-[#F7F8FC] dark:bg-[#191B2B] p-1">
              <button
                type="button"
                onClick={() => setInputMode('file')}
                className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  inputMode === 'file'
                    ? 'bg-white dark:bg-[#2A2D45] text-[#20243A] dark:text-white shadow-sm'
                    : 'text-[#20243A]/65 dark:text-white/65 hover:text-[#20243A] dark:hover:text-white'
                }`}
              >
                Upload File
              </button>
              <button
                type="button"
                onClick={() => setInputMode('text')}
                className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  inputMode === 'text'
                    ? 'bg-white dark:bg-[#2A2D45] text-[#20243A] dark:text-white shadow-sm'
                    : 'text-[#20243A]/65 dark:text-white/65 hover:text-[#20243A] dark:hover:text-white'
                }`}
              >
                Paste Text
              </button>
            </div>

            {inputMode === 'file' ? (
              <div className="mt-5 sm:mt-6">
                {!file ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDrop}
                    className={`rounded-3xl border-2 border-dashed p-6 sm:p-12 text-center transition-colors ${
                      dragActive
                        ? 'border-[#6655E8] bg-[#F0EEFE]/50 dark:bg-[#6655E8]/15'
                        : 'border-[#20243A]/12 dark:border-white/15 bg-[#F7F8FC]/70 dark:bg-[#191B2B]/60'
                    }`}
                  >
                    <div className="mx-auto flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6655E8]/15 to-[#8B7CF6]/15 text-[#6655E8]">
                      <Upload className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 font-display text-base sm:text-lg font-bold text-[#20243A] dark:text-white">
                      Drop your document or image here
                    </h2>
                    <p className="mt-1.5 text-xs sm:text-sm text-[#20243A]/62 dark:text-white/62">
                      PDF, DOCX, TXT, JPG, PNG, or WEBP · Max 12 MB
                    </p>
                    <label className="mt-5 sm:mt-6 inline-flex w-full sm:w-auto min-h-[44px] justify-center cursor-pointer items-center gap-2 rounded-2xl bg-[#6655E8] px-6 py-3 text-sm font-semibold text-white hover:bg-[#5544D6] transition-colors">
                      Choose File
                      <input
                        type="file"
                        accept={ALLOWED_EXTENSIONS.join(',')}
                        className="sr-only"
                        onChange={(e) => attachFile(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3 sm:gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFE] dark:bg-[#6655E8]/20 text-[#6655E8]">
                          {file.type.startsWith('image/') ? (
                            <ImageIcon className="h-5 w-5" />
                          ) : (
                            <FileText className="h-5 w-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-bold text-[#20243A] dark:text-white">
                            {file.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#20243A]/60 dark:text-white/60 tabular-nums">
                            {formatBytes(file.size)} · {inferMimeType(file)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={removeFile}
                        aria-label="Remove selected file"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {previewUrl && (
                      <div className="mt-4 overflow-hidden rounded-xl border border-[#20243A]/10 dark:border-white/10 bg-black/5">
                        <img
                          src={previewUrl}
                          alt={`Preview of ${file.name}`}
                          className="max-h-72 w-full object-contain"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                    Title (optional)
                  </label>
                  <input
                    type="text"
                    value={textTitle}
                    onChange={(e) => setTextTitle(e.target.value)}
                    placeholder="Give your text a short name"
                    maxLength={FIELD_LIMITS.TITLE_MAX}
                    className="w-full rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3 text-sm text-[#20243A] dark:text-white focus:border-[#6655E8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                    Paste your text
                  </label>
                  <textarea
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    rows={9}
                    maxLength={FIELD_LIMITS.PASTED_TEXT_MAX}
                    placeholder="Paste any paragraph, letter, form, policy, or article…"
                    className="w-full rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] p-4 text-sm leading-relaxed text-[#20243A] dark:text-white focus:border-[#6655E8] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="mt-6">
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                Anything specific you want to know? (optional)
              </label>
              <input
                type="text"
                value={userGoal}
                onChange={(e) => setUserGoal(e.target.value)}
                maxLength={400}
                placeholder="e.g., What are the deadlines or key requirements?"
                className="w-full rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3 text-sm text-[#20243A] dark:text-white focus:border-[#6655E8] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Options Column */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] p-6 sm:p-8 space-y-6 shadow-[0_20px_50px_-32px_rgba(16,19,41,0.16)]">
            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Output language
              </label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="w-full rounded-2xl border border-[#20243A]/12 dark:border-white/15 bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3 text-sm font-medium text-[#20243A] dark:text-white focus:border-[#6655E8] focus:outline-none"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} — {l.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Explanation style
              </label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value as ExplanationStyleId)}
                className="w-full rounded-2xl border border-[#20243A]/12 dark:border-white/15 bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3 text-sm font-medium text-[#20243A] dark:text-white focus:border-[#6655E8] focus:outline-none"
              >
                {EXPLANATION_STYLES.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs text-[#20243A]/60 dark:text-white/60">
                {EXPLANATION_STYLES.find((s) => s.id === style)?.shortDesc}
              </p>
            </div>

            <div className="rounded-2xl border border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] p-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentToSave}
                  onChange={(e) => setConsentToSave(e.target.checked)}
                  disabled={!user}
                  className="mt-0.5 h-4 w-4 rounded accent-[#6655E8]"
                />
                <div className="text-xs leading-relaxed text-[#20243A]/72 dark:text-white/72">
                  <span className="font-semibold text-[#20243A] dark:text-white">
                    Save explanation to my account
                  </span>
                  <p className="mt-0.5">
                    {user
                      ? 'Original files are not stored permanently. Only the summary is saved when checked.'
                      : 'Sign in to keep saved explanations in your dashboard.'}
                  </p>
                </div>
              </label>
            </div>

            {error && (
              <div
                role="alert"
                className="flex flex-col gap-2.5 rounded-2xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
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
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6655E8] px-6 py-4 text-sm font-semibold text-white hover:bg-[#5544D6] transition-colors shadow-lg shadow-[#6655E8]/25 cursor-pointer disabled:opacity-65"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{progressLabel || 'Analyzing…'}</span>
                </>
              ) : (
                <span>Explain My Document</span>
              )}
            </button>

            <p className="flex items-center justify-center gap-1.5 text-xs text-[#20243A]/55 dark:text-white/55">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#6655E8]" />
              Processed privately · Not retained by default
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
