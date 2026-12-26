import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Globe2,
  Info,
  Languages,
  ListOrdered,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Printer,
  Share2,
  User,
  Volume2,
  Award,
  Hash,
  FileBadge,
} from 'lucide-react';
import { formatExplanationAsText, requestTranslation } from '../lib/api';
import { getLanguageMeta, getStyleLabel, LANGUAGES } from '../lib/constants';
import {
  explanationToExportDoc,
  exportToDocx,
  exportToPdf,
  exportToTxt,
} from '../lib/exportUtils';
import type { ChatMessage, ExplanationResult, ExplanationStyleId } from '../types';
import { VoicePlayer } from './VoicePlayer';
import { ChatAssistant } from './ChatAssistant';
import { SuccessDocument3D } from './SuccessDocument3D';

export type ResultsTabId = 'summary' | 'steps' | 'translate' | 'chat';
export type FontScaleId = 'sm' | 'md' | 'lg';

interface ExplanationResultsViewProps {
  result: ExplanationResult;
  fileName: string;
  fileTypeLabel?: string;
  sourcePreviewUrl?: string;
  targetLanguage: string;
  style: ExplanationStyleId;
  fontScale?: FontScaleId;
  savedId?: string | null;
  isFavorite?: boolean;
  canSave?: boolean;
  activeTab: ResultsTabId;
  onTabChange: (tab: ResultsTabId) => void;
  chatMessages: ChatMessage[];
  onChatMessagesChange: (next: ChatMessage[]) => void;
  chatLanguage: string;
  onChatLanguageChange: (lang: string) => void;
  onSave?: () => Promise<void>;
  onToggleFavorite?: () => Promise<void>;
  onShare?: () => Promise<string | null>;
  externalTranslateTarget?: string;
}

const FONT_SCALE_BODY: Record<FontScaleId, string> = {
  sm: 'text-[14px] leading-[1.65]',
  md: 'text-[16px] leading-[1.72]',
  lg: 'text-[18px] leading-[1.78]',
};

const FONT_SCALE_CHAT: Record<FontScaleId, string> = {
  sm: 'text-[13.5px]',
  md: 'text-[15px]',
  lg: 'text-[17px]',
};

function splitIntoShortParagraphs(text: string): string[] {
  const raw = text.trim();
  if (!raw) return [];
  const blocks = raw.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const refined: string[] = [];

  for (const block of blocks) {
    if (block.length <= 290) {
      refined.push(block);
      continue;
    }
    const sentences = block.match(/[^.!?।。]+[.!?।。]+|[^.!?।。]+$/g) ?? [block];
    let current = '';
    for (const s of sentences) {
      const piece = s.trim();
      if (!piece) continue;
      if ((current + ' ' + piece).trim().length > 270 && current) {
        refined.push(current.trim());
        current = piece;
      } else {
        current = (current + ' ' + piece).trim();
      }
    }
    if (current.trim()) refined.push(current.trim());
  }
  return refined;
}

function getFactIcon(label: string) {
  const l = label.toLowerCase();
  if (l.includes('date') || l.includes('year') || l.includes('deadline') || l.includes('valid')) {
    return Calendar;
  }
  if (l.includes('location') || l.includes('address') || l.includes('city') || l.includes('place')) {
    return MapPin;
  }
  if (l.includes('person') || l.includes('name') || l.includes('author') || l.includes('organization') || l.includes('issued')) {
    return User;
  }
  if (l.includes('title') || l.includes('document')) {
    return FileBadge;
  }
  if (l.includes('award') || l.includes('achievement') || l.includes('grade') || l.includes('score')) {
    return Award;
  }
  if (l.includes('number') || l.includes('id') || l.includes('amount') || l.includes('reference')) {
    return Hash;
  }
  return Info;
}

export function ExplanationResultsView({
  result,
  fileName,
  fileTypeLabel,
  sourcePreviewUrl,
  targetLanguage,
  style,
  fontScale = 'md',
  savedId,
  isFavorite = false,
  canSave = false,
  activeTab,
  onTabChange,
  chatMessages,
  onChatMessagesChange,
  chatLanguage,
  onChatLanguageChange,
  onSave,
  onToggleFavorite,
  onShare,
  externalTranslateTarget,
}: ExplanationResultsViewProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);
  const [showVoice, setShowVoice] = useState(false);
  const [voicePayload, setVoicePayload] = useState<{ text: string; lang: string } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const [shareUrl, setShareUrl] = useState('');
  const [sharing, setSharing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showShareConfirm, setShowShareConfirm] = useState(false);
  const [actionError, setActionError] = useState('');

  // Progressive disclosure states (collapsed by default!)
  const [fullExplanationOpen, setFullExplanationOpen] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>({});
  const [wordsSectionOpen, setWordsSectionOpen] = useState(false);
  const [expandedWords, setExpandedWords] = useState<Record<number, boolean>>({});
  const [qaSectionOpen, setQaSectionOpen] = useState(false);
  const [sourceSectionOpen, setSourceSectionOpen] = useState(false);

  // Translate tab state
  const [translateTarget, setTranslateTarget] = useState(
    externalTranslateTarget || (targetLanguage === 'English' ? 'Gujarati' : 'English'),
  );
  const [translatedBlock, setTranslatedBlock] = useState<{
    lang: string;
    summary: string;
    explanation: string;
  } | null>(null);
  const [translating, setTranslating] = useState(false);

  useEffect(() => {
    if (externalTranslateTarget && externalTranslateTarget !== translateTarget) {
      setTranslateTarget(externalTranslateTarget);
    }
  }, [externalTranslateTarget]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [exportMenuOpen]);

  const langMeta = getLanguageMeta(targetLanguage);
  const styleLabel = getStyleLabel(style);
  const bodySizeClass = FONT_SCALE_BODY[fontScale];

  const exportText = useMemo(
    () => formatExplanationAsText(result, { fileName, targetLanguage, styleLabel }),
    [result, fileName, targetLanguage, styleLabel],
  );

  const summaryParagraphs = useMemo(
    () => splitIntoShortParagraphs(result.summary),
    [result.summary],
  );
  const explanationParagraphs = useMemo(
    () => splitIntoShortParagraphs(result.explanation),
    [result.explanation],
  );

  const inferredFileType = useMemo(() => {
    if (fileTypeLabel) return fileTypeLabel;
    const ext = fileName.includes('.') ? fileName.split('.').pop()?.toUpperCase() : 'TEXT';
    return ext || 'DOCUMENT';
  }, [fileName, fileTypeLabel]);

  const handleSelectCard = (tab: ResultsTabId) => {
    onTabChange(tab);
    window.setTimeout(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleCopyAll = async () => {
    setMoreOpen(false);
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError('Clipboard copy was blocked by your browser.');
    }
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(`${result.title}\n\n${result.summary}`);
      setSummaryCopied(true);
      window.setTimeout(() => setSummaryCopied(false), 2000);
    } catch {
      setActionError('Clipboard copy was blocked by your browser.');
    }
  };

  const exportDoc = useMemo(
    () => explanationToExportDoc(result, targetLanguage),
    [result, targetLanguage],
  );

  const handleExportFormat = async (format: 'pdf' | 'docx' | 'txt') => {
    setMoreOpen(false);
    setExportMenuOpen(false);
    setActionError('');
    try {
      if (format === 'txt') {
        exportToTxt(exportDoc);
      } else if (format === 'pdf') {
        exportToPdf(exportDoc);
      } else {
        await exportToDocx(exportDoc);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to export file.');
    }
  };

  const handlePrint = () => {
    setMoreOpen(false);
    window.print();
  };

  const openVoice = (text: string, lang: string) => {
    setVoicePayload({ text, lang });
    setShowVoice(true);
  };

  const handleSave = async () => {
    setMoreOpen(false);
    if (!onSave) return;
    setActionError('');
    setSaving(true);
    try {
      await onSave();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save explanation.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmShare = async () => {
    if (!onShare) return;
    setActionError('');
    setSharing(true);
    try {
      const shareId = await onShare();
      if (shareId) {
        const url = `${window.location.origin}/share/${shareId}`;
        setShareUrl(url);
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          // user can copy from banner
        }
      }
      setShowShareConfirm(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to create share link.');
    } finally {
      setSharing(false);
    }
  };

  const handleTranslate = async (overrideLang?: string) => {
    const lang = overrideLang || translateTarget;
    if (overrideLang) setTranslateTarget(overrideLang);
    setActionError('');
    setTranslating(true);
    try {
      const [tSummary, tExplanation] = await Promise.all([
        requestTranslation(result.summary, lang),
        requestTranslation(result.explanation, lang),
      ]);
      setTranslatedBlock({ lang, summary: tSummary, explanation: tExplanation });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslating(false);
    }
  };

  const toggleStep = (idx: number) => {
    setExpandedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const toggleWord = (idx: number) => {
    setExpandedWords((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const actionCards: Array<{
    id: ResultsTabId;
    title: string;
    description: string;
    icon: typeof FileText;
    accent: string;
  }> = [
    {
      id: 'summary',
      title: 'Quick Summary',
      description: 'Understand your document in 30 seconds.',
      icon: FileText,
      accent: 'from-[#6655E8] to-[#5B7CFA]',
    },
    {
      id: 'steps',
      title: 'Explain Step by Step',
      description: 'Understand every important part.',
      icon: ListOrdered,
      accent: 'from-[#5B7CFA] to-[#8B7CF6]',
    },
    {
      id: 'translate',
      title: 'Translate',
      description: 'Read and understand in your language.',
      icon: Languages,
      accent: 'from-[#6655E8] to-[#A599FA]',
    },
    {
      id: 'chat',
      title: 'Ask AI',
      description: 'Ask anything about your document.',
      icon: MessageCircle,
      accent: 'from-[#0EA5E9] to-[#6655E8]',
    },
  ];

  const keyFacts = (result.keyFacts ?? []).filter((f) => f.label && f.value);

  return (
    <div className="space-y-8" dir={langMeta.dir ?? 'ltr'}>
      {/* 1. Calm Success Hero + Document Preview Card */}
      <section className="relative overflow-hidden rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-gradient-to-br from-white via-[#F9F8FF] to-[#EEF4FF] dark:from-[#171C3D] dark:via-[#202235] dark:to-[#101730] p-6 sm:p-9 shadow-[0_24px_60px_-32px_rgba(121,87,255,0.22)]">
        <div className="grid items-center gap-8 md:grid-cols-12">
          <div className="md:col-span-8 space-y-5">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#20243A] dark:text-white text-balance">
                Your document is ready! 🎉
              </h1>
              <p className="mt-2 max-w-xl text-sm sm:text-base text-[#20243A]/68 dark:text-white/68">
                Choose one option below to explore it calmly, one step at a time.
              </p>
            </div>

            {/* Compact Document Preview Card */}
            <div className="rounded-2xl border border-[#20243A]/8 dark:border-white/10 bg-white/85 dark:bg-[#191B2B]/75 p-4 sm:p-5 backdrop-blur-sm">
              <p className="truncate font-display text-sm sm:text-base font-bold text-[#20243A] dark:text-white">
                {fileName}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#20243A]/65 dark:text-white/65">
                <span>Type: {inferredFileType}</span>
                <span aria-hidden="true">·</span>
                <span>Detected: {result.detectedSourceLanguage}</span>
                <span aria-hidden="true">·</span>
                <span>Output: {targetLanguage}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <Check className="h-3.5 w-3.5" />
                  Ready
                </span>
              </div>
            </div>
          </div>

          <div className="md:col-span-4 flex justify-center md:justify-end">
            <SuccessDocument3D />
          </div>
        </div>

        {/* Quick Action Toolbar */}
        <div className="no-print mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[#20243A]/6 dark:border-white/10 pt-5">
          {/* Primary desktop actions */}
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] px-3.5 py-2 text-xs font-semibold text-[#20243A] dark:text-white hover:bg-[#F0EEFE]/50 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] px-3.5 py-2 text-xs font-semibold text-[#20243A] dark:text-white hover:bg-[#F0EEFE]/50 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </button>
              {exportMenuOpen && (
                <div className="absolute left-0 z-30 mt-1.5 w-48 overflow-hidden rounded-xl border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#202235] py-1 shadow-xl">
                  <button
                    type="button"
                    onClick={() => void handleExportFormat('pdf')}
                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10 cursor-pointer"
                  >
                    Download as PDF (.pdf)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportFormat('docx')}
                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10 cursor-pointer"
                  >
                    Download as Word (.docx)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportFormat('txt')}
                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10 cursor-pointer"
                  >
                    Download as Text (.txt)
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] px-3.5 py-2 text-xs font-semibold text-[#20243A] dark:text-white hover:bg-[#F0EEFE]/50 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            {savedId && onToggleFavorite ? (
              <button
                type="button"
                onClick={() => void onToggleFavorite()}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  isFavorite
                    ? 'border-[#6655E8] bg-[#6655E8] text-white'
                    : 'border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] text-[#20243A] dark:text-white hover:bg-[#F0EEFE]/50 dark:hover:bg-white/10'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
                {isFavorite ? 'Favorited' : 'Save to Favorites'}
              </button>
            ) : canSave && onSave ? (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] px-3.5 py-2 text-xs font-semibold text-[#20243A] dark:text-white hover:bg-[#F0EEFE]/50 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bookmark className="h-3.5 w-3.5" />}
                Save to Favorites
              </button>
            ) : null}
            {onShare && (
              <button
                type="button"
                onClick={() => setShowShareConfirm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] px-3.5 py-2 text-xs font-semibold text-[#20243A] dark:text-white hover:bg-[#F0EEFE]/50 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
            )}
          </div>

          {/* Mobile compact actions + More menu */}
          <div className="relative flex w-full items-center justify-between gap-2 sm:hidden">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openVoice(`${result.title}. ${result.summary}`, targetLanguage)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#6655E8] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Listen
              </button>
              <button
                type="button"
                onClick={handleCopyAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#202235] px-3.5 py-2 text-xs font-semibold text-[#20243A] dark:text-white cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMoreOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#202235] px-3 py-2 text-xs font-semibold text-[#20243A] dark:text-white cursor-pointer"
            >
              <MoreHorizontal className="h-4 w-4" />
              More
            </button>

            {moreOpen && (
              <div className="absolute right-0 top-12 z-20 w-48 rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => void handleExportFormat('pdf')}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportFormat('docx')}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" /> Download DOCX
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportFormat('txt')}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" /> Download TXT
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
                {savedId && onToggleFavorite ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      void onToggleFavorite();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10"
                  >
                    <Bookmark className="h-3.5 w-3.5" /> {isFavorite ? 'Remove Favorite' : 'Save to Favorites'}
                  </button>
                ) : canSave && onSave ? (
                  <button
                    type="button"
                    onClick={handleSave}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10"
                  >
                    <Bookmark className="h-3.5 w-3.5" /> Save to Favorites
                  </button>
                ) : null}
                {onShare && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setShowShareConfirm(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (showVoice) {
                setShowVoice(false);
              } else {
                openVoice(`${result.title}. ${result.summary}. ${result.explanation}`, targetLanguage);
              }
            }}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#6655E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5544D6] transition-colors cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" />
            {showVoice ? 'Hide Audio' : 'Listen'}
          </button>
        </div>

        {/* Share confirmation */}
        {showShareConfirm && (
          <div className="no-print mt-4 rounded-2xl border border-[#6655E8]/30 bg-white dark:bg-[#191B2B] p-4 text-sm">
            <p className="font-semibold text-[#20243A] dark:text-white">Create a shareable link?</p>
            <p className="mt-1 text-xs text-[#20243A]/70 dark:text-white/70">
              Only share explanations you are comfortable making readable to anyone with the link.
            </p>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmShare}
                disabled={sharing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#6655E8] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {sharing && <Loader2 className="h-3 w-3 animate-spin" />}
                Confirm &amp; Create Link
              </button>
              <button
                type="button"
                onClick={() => setShowShareConfirm(false)}
                className="rounded-xl px-3 py-1.5 text-xs font-medium text-[#20243A]/70 dark:text-white/70 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {shareUrl && (
          <div className="no-print mt-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 break-all">
            Share link ready: <span className="font-mono">{shareUrl}</span>
          </div>
        )}

        {actionError && (
          <div className="no-print mt-4 rounded-2xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs text-red-700 dark:text-red-300">
            {actionError}
          </div>
        )}

        {/* Inline expandable Voice Player */}
        <AnimatePresence initial={false}>
          {showVoice && voicePayload && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="no-print overflow-hidden"
            >
              <div className="pt-5">
                <VoicePlayer text={voicePayload.text} targetLanguage={voicePayload.lang} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 2. Four Main Action Cards */}
      <section aria-label="Choose how to explore your document">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {actionCards.map((card) => {
            const Icon = card.icon;
            const active = activeTab === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleSelectCard(card.id)}
                className={`group relative flex flex-col items-start rounded-3xl border p-6 text-left transition-all duration-200 cursor-pointer ${
                  active
                    ? 'border-[#6655E8] bg-white dark:bg-[#191F45] shadow-[0_20px_44px_-22px_rgba(121,87,255,0.45)] -translate-y-0.5'
                    : 'border-[#20243A]/8 dark:border-white/10 bg-white/85 dark:bg-[#202235] hover:border-[#6655E8]/35 hover:-translate-y-0.5 hover:shadow-md'
                }`}
              >
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${card.accent} text-white shadow-sm`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-5 font-display text-lg font-bold text-[#20243A] dark:text-white">
                  {card.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#20243A]/65 dark:text-white/65">
                  {card.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Active Focused Content Panel (Progressive Disclosure) */}
      <div ref={panelRef} className="scroll-mt-24">
        <AnimatePresence mode="wait">
          {/* ---------- TAB 1: QUICK SUMMARY ---------- */}
          {activeTab === 'summary' && (
            <motion.div
              key="tab-summary"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="space-y-6"
            >
              {/* Neutral Medical/Legal/Financial Disclaimer */}
              {result.professionalAdviceNotice && (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/35 p-4 text-sm text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{result.professionalAdviceNotice}</span>
                </div>
              )}

              {/* Readable Summary Card */}
              <section className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] p-6 sm:p-10 shadow-[0_20px_50px_-30px_rgba(16,19,41,0.16)]">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl">
                    <p className="text-xs font-semibold text-[#6655E8]">Quick Summary</p>
                    <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white text-balance">
                      {result.title}
                    </h2>
                  </div>

                  <div className="no-print flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#20243A]/10 dark:border-white/12 px-3 py-2 text-xs font-semibold text-[#20243A] dark:text-white hover:bg-[#F7F8FC] dark:hover:bg-white/10 cursor-pointer"
                    >
                      {summaryCopied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      {summaryCopied ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openVoice(`${result.title}. ${result.summary}`, targetLanguage)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F0EEFE] dark:bg-[#6655E8]/20 px-3 py-2 text-xs font-semibold text-[#6655E8] hover:bg-[#E2DCFF] dark:hover:bg-[#6655E8]/30 cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Listen
                    </button>
                  </div>
                </div>

                <div className={`mt-6 max-w-3xl space-y-4 text-[#20243A]/85 dark:text-white/85 ${bodySizeClass}`}>
                  {summaryParagraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                </div>

                {/* Key Highlights */}
                {result.importantPoints.length > 0 && (
                  <div className="mt-8 border-t border-[#20243A]/6 dark:border-white/10 pt-6">
                    <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                      Key Takeaways
                    </h3>
                    <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                      {result.importantPoints.slice(0, 6).map((pt, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-3 rounded-2xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 text-sm leading-relaxed text-[#20243A]/84 dark:text-white/84"
                        >
                          <Check className="h-4 w-4 mt-0.5 shrink-0 text-[#6655E8]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {/* Important Information (Dynamic 2-Column Grid — only actual extracted source facts) */}
              {keyFacts.length > 0 && (
                <section className="space-y-4">
                  <h3 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                    Important Information
                  </h3>
                  <div className="grid gap-4 md:grid-cols-2">
                    {keyFacts.map((fact, idx) => {
                      const FactIcon = getFactIcon(fact.label);
                      return (
                        <div
                          key={idx}
                          className="flex items-start gap-4 rounded-2xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] p-5"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFE]/70 dark:bg-[#6655E8]/18 text-[#6655E8]">
                            <FactIcon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#20243A]/55 dark:text-white/55">
                              {fact.label}
                            </p>
                            <p className={`mt-1 font-display font-semibold text-[#20243A] dark:text-white break-words ${bodySizeClass}`}>
                              {fact.value}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Collapsible Full Detailed Explanation */}
              <section className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] overflow-hidden">
                <button
                  type="button"
                  aria-expanded={fullExplanationOpen}
                  onClick={() => setFullExplanationOpen((o) => !o)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 sm:px-8 text-left cursor-pointer hover:bg-[#F7F8FC]/60 dark:hover:bg-white/5 transition-colors"
                >
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                      Read Complete Explanation
                    </h3>
                    <p className="mt-0.5 text-xs text-[#20243A]/60 dark:text-white/60">
                      Style: {styleLabel} · Broken into short easy paragraphs
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-[#6655E8] transition-transform ${
                      fullExplanationOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {fullExplanationOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-[#20243A]/6 dark:border-white/10 px-6 py-6 sm:px-8 space-y-4 max-w-3xl">
                        {explanationParagraphs.map((p, idx) => (
                          <p key={idx} className={`text-[#20243A]/84 dark:text-white/84 ${bodySizeClass}`}>
                            {p}
                          </p>
                        ))}
                        {result.examples.length > 0 && (
                          <div className="pt-4 border-t border-[#20243A]/6 dark:border-white/10 space-y-2.5">
                            <p className="text-xs font-semibold text-[#6655E8]">Helpful Examples</p>
                            {result.examples.map((ex, i) => (
                              <p
                                key={i}
                                className="rounded-2xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 text-sm leading-relaxed text-[#20243A]/82 dark:text-white/82"
                              >
                                {ex}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </section>

              {/* Collapsible: Understand Difficult Words (collapsed initially) */}
              {result.terminology.length > 0 && (
                <section className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={wordsSectionOpen}
                    onClick={() => setWordsSectionOpen((o) => !o)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 sm:px-8 text-left cursor-pointer hover:bg-[#F7F8FC]/60 dark:hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFE] dark:bg-[#6655E8]/20 text-[#6655E8]">
                        <BookOpen className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                          Understand Difficult Words
                        </h3>
                        <p className="mt-0.5 text-xs text-[#20243A]/60 dark:text-white/60 tabular-nums">
                          {result.terminology.length} terms explained with everyday examples
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#6655E8] transition-transform ${
                        wordsSectionOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {wordsSectionOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="border-t border-[#20243A]/6 dark:border-white/10 p-6 sm:p-8 grid gap-3 sm:grid-cols-2">
                          {result.terminology.map((item, idx) => {
                            const open = Boolean(expandedWords[idx]);
                            return (
                              <div
                                key={idx}
                                className="rounded-2xl border border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC]/80 dark:bg-[#191B2B] overflow-hidden"
                              >
                                <button
                                  type="button"
                                  aria-expanded={open}
                                  onClick={() => toggleWord(idx)}
                                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left cursor-pointer"
                                >
                                  <span className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                                    {item.term}
                                  </span>
                                  <ChevronDown
                                    className={`h-4 w-4 shrink-0 text-[#6655E8] transition-transform ${
                                      open ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                {open && (
                                  <div className="border-t border-[#20243A]/6 dark:border-white/10 px-4 py-3 space-y-2 text-sm text-[#20243A]/82 dark:text-white/82">
                                    <p>{item.meaning}</p>
                                    {item.example && (
                                      <p className="text-xs text-[#20243A]/60 dark:text-white/60">
                                        Everyday example: {item.example}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              )}

              {/* Collapsible: View Original Document Information (never first thing shown!) */}
              <section className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] overflow-hidden">
                <button
                  type="button"
                  aria-expanded={sourceSectionOpen}
                  onClick={() => setSourceSectionOpen((o) => !o)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 sm:px-8 text-left cursor-pointer hover:bg-[#F7F8FC]/60 dark:hover:bg-white/5 transition-colors"
                >
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                      View Original Document Information
                    </h3>
                    <p className="mt-0.5 text-xs text-[#20243A]/60 dark:text-white/60">
                      Extracted text, source references, page numbers, and uncertainty notes
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-[#6655E8] transition-transform ${
                      sourceSectionOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {sourceSectionOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-[#20243A]/6 dark:border-white/10 px-6 py-6 sm:px-8 space-y-6">
                        {sourcePreviewUrl && (
                          <div>
                            <p className="mb-2 text-xs font-semibold text-[#20243A]/65 dark:text-white/65">
                              Original Image Preview
                            </p>
                            <div className="overflow-hidden rounded-2xl border border-[#20243A]/10 dark:border-white/10 bg-black/5">
                              <img
                                src={sourcePreviewUrl}
                                alt={`Preview of ${fileName}`}
                                className="max-h-96 w-full object-contain"
                              />
                            </div>
                          </div>
                        )}

                        {result.sourceReferences.length > 0 && (
                          <div>
                            <p className="mb-2.5 text-xs font-semibold text-[#20243A]/65 dark:text-white/65">
                              Source References &amp; Page Numbers
                            </p>
                            <ul className="space-y-2 text-sm text-[#20243A]/82 dark:text-white/82">
                              {result.sourceReferences.map((r, i) => (
                                <li
                                  key={i}
                                  className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3"
                                >
                                  <span className="font-semibold text-[#20243A] dark:text-white">
                                    {r.section}:
                                  </span>{' '}
                                  {r.note}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {result.extractedText && (
                          <div>
                            <p className="mb-2.5 text-xs font-semibold text-[#20243A]/65 dark:text-white/65">
                              Extracted Text
                            </p>
                            <pre className="max-h-80 overflow-y-auto rounded-2xl bg-[#F7F8FC] dark:bg-[#191B2B] p-4 font-mono text-xs leading-relaxed text-[#20243A]/85 dark:text-white/85 whitespace-pre-wrap">
                              {result.extractedText}
                            </pre>
                          </div>
                        )}

                        {result.uncertaintyNotes && (
                          <div className="flex items-start gap-2.5 rounded-2xl border border-[#8B7CF6]/30 bg-[#8B7CF6]/10 p-4 text-sm text-[#20243A]/85 dark:text-white/85">
                            <Info className="h-4 w-4 mt-0.5 shrink-0 text-[#6655E8] dark:text-[#A599FA]" />
                            <div>
                              <p className="font-semibold text-[#20243A] dark:text-white">
                                Uncertainty Notes
                              </p>
                              <p className="mt-1">{result.uncertaintyNotes}</p>
                            </div>
                          </div>
                        )}

                        {!sourcePreviewUrl &&
                          !result.extractedText &&
                          result.sourceReferences.length === 0 &&
                          !result.uncertaintyNotes && (
                            <p className="text-sm text-[#20243A]/60 dark:text-white/60">
                              No separate extracted text or page citations were returned for this source.
                            </p>
                          )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </section>
            </motion.div>
          )}

          {/* ---------- TAB 2: STEP-BY-STEP EXPLANATION ---------- */}
          {activeTab === 'steps' && (
            <motion.div
              key="tab-steps"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="space-y-6"
            >
              <section className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] p-6 sm:p-10">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#6655E8]">Step-by-Step Timeline</p>
                    <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#20243A] dark:text-white">
                      Understand every important part
                    </h2>
                    <p className="mt-1.5 text-sm text-[#20243A]/65 dark:text-white/65">
                      Tap any step below to expand its simple explanation.
                    </p>
                  </div>
                </div>

                {result.stepByStep.length === 0 ? (
                  <p className="mt-8 text-sm text-[#20243A]/65 dark:text-white/65">
                    No step-by-step sequence was extracted for this document.
                  </p>
                ) : (
                  <div className="relative mt-8 space-y-4">
                    {/* Vertical timeline connector */}
                    <div
                      className="pointer-events-none absolute bottom-6 left-5 top-6 w-px bg-[#6655E8]/22"
                      aria-hidden="true"
                    />

                    {result.stepByStep.map((st, idx) => {
                      const open = Boolean(expandedSteps[idx]);
                      const matchingRef =
                        st.sourceRef || result.sourceReferences[idx]?.section || '';
                      return (
                        <div key={idx} className="relative flex gap-4 sm:gap-5">
                          <div
                            className={`z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl font-mono text-sm font-semibold tabular-nums transition-colors ${
                              open
                                ? 'bg-[#6655E8] text-white shadow-md shadow-[#6655E8]/30'
                                : 'border border-[#6655E8]/30 bg-[#F0EEFE] dark:bg-[#2A2D45] text-[#6655E8]'
                            }`}
                          >
                            {st.step}
                          </div>

                          <div className="flex-1 rounded-2xl border border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC]/70 dark:bg-[#191B2B] overflow-hidden">
                            <button
                              type="button"
                              aria-expanded={open}
                              onClick={() => toggleStep(idx)}
                              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer hover:bg-[#F0EEFE]/35 dark:hover:bg-white/5 transition-colors"
                            >
                              <div className="min-w-0">
                                <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                                  {st.title}
                                </h3>
                                {matchingRef && (
                                  <p className="mt-0.5 text-xs text-[#20243A]/55 dark:text-white/55">
                                    Reference: {matchingRef}
                                  </p>
                                )}
                              </div>
                              <ChevronDown
                                className={`h-4 w-4 shrink-0 text-[#6655E8] transition-transform ${
                                  open ? 'rotate-180' : ''
                                }`}
                              />
                            </button>

                            <AnimatePresence initial={false}>
                              {open && (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  className="overflow-hidden"
                                >
                                  <div className={`border-t border-[#20243A]/6 dark:border-white/10 px-5 py-4 text-[#20243A]/84 dark:text-white/84 ${bodySizeClass}`}>
                                    {st.detail}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Optional Q&A Accordion */}
              {result.qa.length > 0 && (
                <section className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={qaSectionOpen}
                    onClick={() => setQaSectionOpen((o) => !o)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 sm:px-8 text-left cursor-pointer hover:bg-[#F7F8FC]/60 dark:hover:bg-white/5"
                  >
                    <div>
                      <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                        Common Questions &amp; Answers
                      </h3>
                      <p className="mt-0.5 text-xs text-[#20243A]/60 dark:text-white/60 tabular-nums">
                        {result.qa.length} helpful questions answered from the source
                      </p>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#6655E8] transition-transform ${
                        qaSectionOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {qaSectionOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="border-t border-[#20243A]/6 dark:border-white/10 divide-y divide-[#20243A]/6 dark:divide-white/10 px-6 sm:px-8">
                          {result.qa.map((item, idx) => (
                            <div key={idx} className="py-5">
                              <h4 className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                                {item.question}
                              </h4>
                              <p className={`mt-2 text-[#20243A]/82 dark:text-white/82 ${bodySizeClass}`}>
                                {item.answer}
                              </p>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              )}
            </motion.div>
          )}

          {/* ---------- TAB 3: TRANSLATE ---------- */}
          {activeTab === 'translate' && (
            <motion.div
              key="tab-translate"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
            >
              <section className="rounded-3xl border border-[#20243A]/8 dark:border-white/10 bg-white dark:bg-[#202235] p-6 sm:p-10 space-y-6">
                <div>
                  <p className="text-xs font-semibold text-[#6655E8]">Multilingual Translation</p>
                  <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#20243A] dark:text-white">
                    Read in your own language
                  </h2>
                  <p className="mt-1.5 text-sm text-[#20243A]/65 dark:text-white/65">
                    Pick a language below to translate the summary and full explanation plainly.
                  </p>
                </div>

                {/* Popular quick-pick language chips */}
                <div className="flex flex-wrap gap-2">
                  {LANGUAGES.slice(0, 6).map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => setTranslateTarget(l.code)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        translateTarget === l.code
                          ? 'border-[#6655E8] bg-[#6655E8] text-white'
                          : 'border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] text-[#20243A] dark:text-white hover:border-[#6655E8]/40'
                      }`}
                    >
                      {l.nativeLabel} · {l.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[#20243A]/12 dark:border-white/15 bg-[#F7F8FC] dark:bg-[#191B2B] px-3.5 py-2.5">
                    <Globe2 className="h-4 w-4 text-[#6655E8]" />
                    <select
                      aria-label="Select translation language"
                      value={translateTarget}
                      onChange={(e) => setTranslateTarget(e.target.value)}
                      className="bg-transparent text-sm font-medium text-[#20243A] dark:text-white focus:outline-none"
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code} className="bg-white dark:bg-[#202235]">
                          {l.label} ({l.nativeLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleTranslate()}
                    disabled={translating}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#6655E8] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#5544D6] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {translating && <Loader2 className="h-4 w-4 animate-spin" />}
                    {translating ? 'Translating…' : `Translate to ${translateTarget}`}
                  </button>
                </div>

                {translatedBlock && (
                  <div
                    className="rounded-2xl border border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] p-6 sm:p-8 space-y-5"
                    dir={getLanguageMeta(translatedBlock.lang).dir ?? 'ltr'}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="font-display text-sm font-bold text-[#6655E8]">
                        {translatedBlock.lang}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          openVoice(
                            `${translatedBlock.summary}. ${translatedBlock.explanation}`,
                            translatedBlock.lang,
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-[#202235] border border-[#20243A]/10 dark:border-white/12 px-3 py-1.5 text-xs font-semibold text-[#20243A] dark:text-white cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-[#6655E8]" />
                        Listen in {translatedBlock.lang}
                      </button>
                    </div>

                    <div className="space-y-3">
                      <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                        Summary
                      </h3>
                      {splitIntoShortParagraphs(translatedBlock.summary).map((p, i) => (
                        <p key={i} className={`text-[#20243A]/85 dark:text-white/85 ${bodySizeClass}`}>
                          {p}
                        </p>
                      ))}
                    </div>

                    <div className="h-px bg-[#20243A]/8 dark:bg-white/10" />

                    <div className="space-y-3">
                      <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                        Full Explanation
                      </h3>
                      {splitIntoShortParagraphs(translatedBlock.explanation).map((p, i) => (
                        <p key={i} className={`text-[#20243A]/85 dark:text-white/85 ${bodySizeClass}`}>
                          {p}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </motion.div>
          )}

          {/* ---------- TAB 4: ASK AI ---------- */}
          {activeTab === 'chat' && (
            <motion.div
              key="tab-chat"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
            >
              <ChatAssistant
                result={result}
                targetLanguage={chatLanguage}
                onLanguageChange={onChatLanguageChange}
                messages={chatMessages}
                onMessagesChange={onChatMessagesChange}
                textSizeClass={FONT_SCALE_CHAT[fontScale]}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
