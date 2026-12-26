import { useEffect, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  FileText,
  GitBranch,
  Globe2,
  Image as ImageIcon,
  Loader2,
  Monitor,
  ShieldCheck,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import { fetchAiHealth, fileToBase64, requestExplanation } from '../lib/api';
import {
  EXPLANATION_STYLES,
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
import { PageHeader } from '../components/PageHeader';
import {
  ExplanationResultsView,
  type FontScaleId,
  type ResultsTabId,
} from '../components/ExplanationResultsView';
import type {
  AiHealthStatus,
  ChatMessage,
  ExplanationResult,
  ExplanationStyleId,
} from '../types';

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

const IMAGE_CATEGORIES = [
  {
    id: 'documents',
    label: 'Documents',
    icon: FileText,
    goal: 'Explain this photographed document clearly, highlighting key dates, names, and required actions.',
    desc: 'Letters, certificates, notices & printed pages',
  },
  {
    id: 'screenshots',
    label: 'Screenshots',
    icon: Monitor,
    goal: 'Explain what is shown in this screenshot, including any messages, settings, or errors.',
    desc: 'App screens, emails, error messages & web pages',
  },
  {
    id: 'diagrams',
    label: 'Diagrams',
    icon: GitBranch,
    goal: 'Walk through this diagram or chart step by step in simple terms.',
    desc: 'Charts, flowcharts, graphs & study visuals',
  },
  {
    id: 'forms',
    label: 'Forms',
    icon: ClipboardList,
    goal: 'Explain each field or section in this form and what information it asks for.',
    desc: 'Applications, invoices, receipts & medical forms',
  },
  {
    id: 'instructions',
    label: 'Instructions',
    icon: ImageIcon,
    goal: 'Summarize these instructions in clear, easy-to-follow steps.',
    desc: 'Labels, manuals, signs & assembly guides',
  },
] as const;

interface ImageExplainerPageProps {
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onResultsActiveChange?: (active: boolean) => void;
}

export function ImageExplainerPage({
  onOpenAuth,
  onResultsActiveChange,
}: ImageExplainerPageProps) {
  const { user, profile, refreshProfile } = useAuth();
  const [health, setHealth] = useState<AiHealthStatus | null>(null);
  const [category, setCategory] = useState<(typeof IMAGE_CATEGORIES)[number]['id']>('documents');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [style, setStyle] = useState<ExplanationStyleId>(
    profile?.preferredStyle || 'super_simple',
  );
  const [userGoal, setUserGoal] = useState('');
  const [consentToSave, setConsentToSave] = useState(Boolean(profile?.saveConsentDefault));
  const [dragActive, setDragActive] = useState(false);

  const [loading, setLoading] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [error, setError] = useState('');

  const [result, setResult] = useState<ExplanationResult | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [activeTab, setActiveTab] = useState<ResultsTabId>('summary');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLanguage, setChatLanguage] = useState(targetLanguage);
  const [headerTranslateLang, setHeaderTranslateLang] = useState(targetLanguage);
  const [fontScale, setFontScale] = useState<FontScaleId>(() => {
    try {
      const saved = window.localStorage.getItem('understandme_font_scale');
      if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
    } catch {
      // ignore storage errors
    }
    return 'md';
  });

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
    if (profile) {
      setTargetLanguage(profile.preferredLanguage);
      setChatLanguage(profile.preferredLanguage);
      setStyle(profile.preferredStyle);
      setConsentToSave(profile.saveConsentDefault);
    }
  }, [profile]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const attachImage = (next: File | undefined) => {
    if (!next) return;
    setError('');
    const ext = '.' + (next.name.split('.').pop()?.toLowerCase() ?? '');
    if (!IMAGE_EXTENSIONS.includes(ext) && !next.type.startsWith('image/')) {
      setError('Please upload an image file (JPG, JPEG, PNG, or WEBP).');
      return;
    }
    if (next.size > MAX_FILE_SIZE_BYTES) {
      setError('This image is larger than 12 MB. Please choose a smaller file.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(next);
    setPreviewUrl(URL.createObjectURL(next));
  };

  const removeImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setFile(null);
    setError('');
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    attachImage(e.dataTransfer.files?.[0]);
  };

  const inferImageMime = (f: File): string => {
    if (f.type === 'image/jpg') return 'image/jpeg';
    if (['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return f.type;
    const ext = f.name.split('.').pop()?.toLowerCase();
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    return 'image/jpeg';
  };

  const handleAnalyze = async () => {
    if (loading) return;
    setError('');
    if (!file) {
      setError('Please upload an image first.');
      return;
    }

    const catMeta = IMAGE_CATEGORIES.find((c) => c.id === category);
    const effectiveGoal = userGoal.trim() || catMeta?.goal || undefined;
    const mimeType = inferImageMime(file);

    setLoading(true);
    setProgressLabel('Preparing image…');

    try {
      const base64Data = await fileToBase64(file);
      setProgressLabel(`Reading image and explaining in ${targetLanguage}…`);

      const explanation = await requestExplanation({
        kind: 'image',
        fileName: file.name,
        mimeType,
        base64Data,
        targetLanguage,
        style,
        userGoal: effectiveGoal,
      });

      setResult(explanation);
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
              kind: 'image',
              fileName: file.name,
              mimeType,
              fileSizeBytes: file.size,
              targetLanguage,
              style,
              result: explanation,
              consentGiven: true,
            });
            setSavedId(saved.id);
            void saveHistoryItem({
              ownerId: user.uid,
              tool: 'image',
              toolLabel: 'Image Explainer',
              title: explanation.title || file.name,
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
      setError(err instanceof Error ? err.message : 'Unable to analyze this image right now.');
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
    if (!result || !file) return;
    const saved = await saveExplanationRecord({
      ownerId: user.uid,
      kind: 'image',
      fileName: file.name,
      mimeType: inferImageMime(file),
      fileSizeBytes: file.size,
      targetLanguage,
      style,
      result,
      consentGiven: true,
    });
    setSavedId(saved.id);
    void saveHistoryItem({
      ownerId: user.uid,
      tool: 'image',
      toolLabel: 'Image Explainer',
      title: result.title || file.name,
      summary: result.summary,
      language: targetLanguage,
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
    if (!result || !file) return null;
    return createShareSnapshot({
      ownerId: user.uid,
      kind: 'image',
      fileName: file.name,
      targetLanguage,
      style,
      result,
    });
  };

  const handleStartNew = () => {
    setResult(null);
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
    if (nextLang !== targetLanguage) setActiveTab('translate');
  };

  if (result && file) {
    const ext = file.name.includes('.') ? file.name.split('.').pop()?.toUpperCase() : 'IMAGE';
    return (
      <div className="min-h-[100dvh]">
        <header className="no-print sticky top-0 z-40 pt-safe border-b border-[#20243A]/8 dark:border-white/10 bg-white/92 dark:bg-[#151622]/92 backdrop-blur-md">
          <div className="page-container flex h-14 sm:h-16 items-center justify-between gap-2 sm:gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link to="/" className="flex items-center gap-2 shrink-0" aria-label="UnderstandMe Home">
                <BrandLogo className="h-7 w-7" />
                <span className="hidden sm:inline font-display text-base font-bold text-[#20243A] dark:text-white">
                  UnderstandMe
                </span>
              </Link>
              <span className="hidden md:inline text-[#20243A]/20 dark:text-white/20">/</span>
              <Link
                to="/image"
                onClick={handleStartNew}
                className="hidden md:inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#20243A]/68 dark:text-white/68 hover:bg-[#F7F8FC] dark:hover:bg-white/10 whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Image Explainer
              </Link>
              <span className="hidden lg:inline text-[#20243A]/20 dark:text-white/20">·</span>
              <p className="hidden lg:block max-w-[220px] truncate text-xs font-semibold text-[#20243A] dark:text-white">
                {file.name}
              </p>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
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
                    onClick={() => setFontScale(opt.id)}
                    aria-label={`${opt.label} text`}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      fontScale === opt.id
                        ? 'bg-white dark:bg-[#6655E8] text-[#20243A] dark:text-white shadow-sm'
                        : 'text-[#20243A]/60 dark:text-white/60'
                    }`}
                  >
                    {opt.short}
                  </button>
                ))}
              </div>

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

              {user ? (
                <Link
                  to="/dashboard"
                  aria-label="Open Dashboard"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#202235] text-[#20243A] dark:text-white hover:bg-[#F0EEFE] dark:hover:bg-white/10"
                >
                  <UserIcon className="h-4 w-4" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenAuth('signin')}
                  aria-label="Sign In"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#202235] text-[#20243A] dark:text-white hover:bg-[#F0EEFE] dark:hover:bg-white/10 cursor-pointer"
                >
                  <UserIcon className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <div className="no-print mb-5">
            <button
              type="button"
              onClick={handleStartNew}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#20243A]/68 dark:text-white/68 hover:text-[#6655E8] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Analyze another image
            </button>
          </div>
          <ExplanationResultsView
            result={result}
            fileName={file.name}
            fileTypeLabel={ext === 'JPEG' ? 'JPG' : ext}
            sourcePreviewUrl={previewUrl}
            targetLanguage={targetLanguage}
            style={style}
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

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Image Understanding"
        title="Understand any photo, screenshot, or diagram."
        subtitle="Upload an image of a document, form, chart, or instruction label and get clear plain-language explanations in your own language."
        actions={
          <Link to="/explainer" className="btn-secondary">
            Switch to Document Explainer
            <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      <section className="page-container py-12 lg:py-16 space-y-8">
        {health && !health.geminiConfigured && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-200">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Gemini API key required</p>
              <p className="mt-0.5 text-xs leading-relaxed">
                The server does not detect a configured <code>GEMINI_API_KEY</code>. Add it in{' '}
                <strong>Settings &gt; Secrets</strong> to run live image understanding.
              </p>
            </div>
          </div>
        )}

        {/* Image category selector */}
        <div>
          <h2 className="font-display text-sm font-bold text-[#20243A] dark:text-white mb-3">
            What kind of image are you uploading?
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {IMAGE_CATEGORIES.map((item) => {
              const Icon = item.icon;
              const selected = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-[#6655E8] bg-[#F0EEFE]/70 dark:bg-[#6655E8]/20 shadow-sm'
                      : 'border-[#20243A]/10 dark:border-white/10 bg-white dark:bg-[#202235] hover:border-[#6655E8]/40'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${
                      selected ? 'text-[#6655E8] dark:text-[#A599FA]' : 'text-[#20243A]/55 dark:text-white/55'
                    }`}
                  />
                  <p className="mt-2.5 font-display text-sm font-bold text-[#20243A] dark:text-white">
                    {item.label}
                  </p>
                  <p className="mt-1 text-xs leading-snug text-[#20243A]/60 dark:text-white/60">
                    {item.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-12">
          {/* Upload + Preview */}
          <div className="lg:col-span-7">
            <div className="saas-card p-6 sm:p-8 space-y-6">
              {!file ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`rounded-3xl border-2 border-dashed p-12 text-center transition-colors ${
                    dragActive
                      ? 'border-[#6655E8] bg-[#F0EEFE]/50 dark:bg-[#6655E8]/15'
                      : 'border-[#20243A]/14 dark:border-white/16 bg-[#F7F8FC]/70 dark:bg-[#191B2B]/60'
                  }`}
                >
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6655E8]/18 to-[#8B7CF6]/18 text-[#6655E8] dark:text-[#A599FA]">
                    <Upload className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-[#20243A] dark:text-white">
                    Drop your image here
                  </h3>
                  <p className="mt-1.5 text-sm text-[#20243A]/62 dark:text-white/62">
                    JPG, JPEG, PNG, or WEBP · Up to 12 MB
                  </p>
                  <label className="btn-primary mt-6 cursor-pointer">
                    Choose Image
                    <input
                      type="file"
                      accept={IMAGE_EXTENSIONS.join(',')}
                      className="sr-only"
                      onChange={(e) => attachImage(e.target.files?.[0])}
                    />
                  </label>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] p-5 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFE] dark:bg-[#6655E8]/22 text-[#6655E8]">
                        <ImageIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-[#20243A] dark:text-white">
                          {file.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#20243A]/60 dark:text-white/60 tabular-nums">
                          {formatBytes(file.size)} · {inferImageMime(file)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={removeImage}
                      aria-label="Remove image"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {previewUrl && (
                    <div className="overflow-hidden rounded-xl border border-[#20243A]/10 dark:border-white/10 bg-black/5">
                      <img
                        src={previewUrl}
                        alt={`Preview of ${file.name}`}
                        className="max-h-96 w-full object-contain"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                  Optional focus question
                </label>
                <input
                  type="text"
                  value={userGoal}
                  onChange={(e) => setUserGoal(e.target.value)}
                  maxLength={400}
                  placeholder="e.g., What does this error mean or which box do I sign?"
                  className="form-field"
                />
              </div>
            </div>
          </div>

          {/* Options Column */}
          <div className="lg:col-span-5">
            <div className="saas-card p-6 sm:p-8 space-y-6">
              <div>
                <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                  Output language
                </label>
                <select
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="form-field font-medium"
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
                  className="form-field font-medium"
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
                        ? 'Images are processed transiently and never permanently stored.'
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
                    onClick={handleAnalyze}
                    disabled={loading}
                    className="self-start rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    Retry
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleAnalyze}
                disabled={loading}
                className="btn-primary w-full !py-4"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{progressLabel || 'Reading image…'}</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="h-4 w-4" />
                    <span>Explain This Image</span>
                  </>
                )}
              </button>

              <div className="flex items-start gap-2.5 text-xs text-[#20243A]/58 dark:text-white/58">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#6655E8] mt-0.5" />
                <p>
                  Processed securely on the server with <code>store: false</code>. Unclear or blurry
                  regions are explicitly noted instead of guessed.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
