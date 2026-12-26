import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  FileSearch,
  FileText,
  Globe2,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Lock,
  MessageCircle,
  Presentation,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { FAQ_ITEMS, GENERATED_IMAGES, LANGUAGES } from '../lib/constants';
import { buildPlansFromConfig } from '../../shared/plans';
import { useAuth } from '../contexts/AuthContext';
import { routeToPath } from '../lib/routes';

const POPULAR_TOOLS = [
  {
    icon: FileText,
    title: 'Document Explainer',
    desc: 'Break down PDF, DOCX, and TXT files into clear, everyday explanations.',
    to: '/explainer',
  },
  {
    icon: FileSearch,
    title: 'Ask Your Document',
    desc: 'Ask direct questions about long documents with grounded page references.',
    to: '/ask-document',
  },
  {
    icon: ImageIcon,
    title: 'Image Explainer',
    desc: 'Upload photos, notes, charts, or forms to extract text and understand meaning.',
    to: '/image',
  },
  {
    icon: MessageCircle,
    title: 'AI Chat',
    desc: 'Fast multilingual Q&A with streaming replies and optional document context.',
    to: '/chat',
  },
  {
    icon: Sparkles,
    title: 'Smart Summary',
    desc: 'Choose 30-second, 1-minute, bullet-point, or detailed summary lengths.',
    to: '/smart-summary',
  },
  {
    icon: HelpCircle,
    title: 'Quiz Generator',
    desc: 'Turn any chapter or notes into practice MCQs and short-answer questions.',
    to: '/quiz',
  },
  {
    icon: BookOpen,
    title: 'AI Study Mode',
    desc: 'Generate structured study guides and revision notes for faster learning.',
    to: '/study-mode',
  },
  {
    icon: Presentation,
    title: 'Presentation Maker',
    desc: 'Create clean slide outlines and export ready-to-edit PowerPoint files.',
    to: '/presentation',
  },
] as const;

const CAPABILITIES = [
  {
    icon: FileText,
    title: 'Understand Complex Documents',
    desc: 'Contracts, textbooks, invoices, and manuals become short readable paragraphs with difficult terms explained alongside everyday examples.',
  },
  {
    icon: ImageIcon,
    title: 'Read Images, Notes & Charts',
    desc: 'Extract printed or handwritten text via OCR, inspect diagrams, and get structured summaries in your preferred language.',
  },
  {
    icon: Layers,
    title: 'Built for Learning & Work',
    desc: 'Move seamlessly from explaining a topic to flashcards, mock exams, mind maps, resumes, and clean PDF/DOCX exports.',
  },
  {
    icon: Lock,
    title: 'Privacy by Default',
    desc: 'Documents are processed for your explanation and are only saved to your personal library when you explicitly choose to save them.',
  },
] as const;

export function HomePage() {
  const { pricingConfig } = useAuth();
  const navigate = useNavigate();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [promptInput, setPromptInput] = useState('');
  const [heroImgError, setHeroImgError] = useState(false);
  const [howImgError, setHowImgError] = useState(false);
  const [visionImgError, setVisionImgError] = useState(false);
  const [globalImgError, setGlobalImgError] = useState(false);

  const handleQuickAsk = (e: FormEvent) => {
    e.preventDefault();
    const q = promptInput.trim();
    if (!q) {
      navigate('/explainer');
      return;
    }
    navigate('/chat', { state: { question: q } });
  };

  return (
    <div className="w-full">
      {/* 1. Minimal Premium AI Workspace Hero */}
      <section className="hero-ambient-surface border-b border-[#E8E9F1] dark:border-[#2D3048]">
        <div className="page-container py-9 sm:py-16 lg:py-22">
          <div className="grid items-center gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-6 space-y-5 sm:space-y-6">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#6655E8] dark:text-[#A599FA]">
                UnderstandMe
              </p>
              <h1
                className="font-display font-extrabold tracking-[-0.03em] text-[#20243A] dark:text-white text-balance"
                style={{ fontSize: 'clamp(1.95rem, 5.2vw, 3.6rem)', lineHeight: 1.09 }}
              >
                Don&apos;t Just Read It. Understand It.
              </h1>
              <p className="max-w-xl text-[15px] sm:text-[17px] leading-relaxed text-[#6B7280] dark:text-[#A8ADC2]">
                Your Personal AI for Understanding, Learning and Creating. Turn documents, images,
                websites, and complex topics into simple explanations in your own language.
              </p>

              {/* Interactive Ask / Upload Entry Bar */}
              <form
                onSubmit={handleQuickAsk}
                className="rounded-2xl border border-[#E8E9F1] bg-white p-2 shadow-[0_12px_36px_-18px_rgba(32,36,58,0.12)] dark:border-[#2E314A] dark:bg-[#202235]"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder="Ask anything or upload a file…"
                    aria-label="Ask a question to UnderstandMe AI"
                    className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-base sm:text-sm text-[#20243A] placeholder:text-[#6B7280] focus:outline-none dark:text-white dark:placeholder:text-[#9EA3B8]"
                  />
                  <button
                    type="submit"
                    className="btn-primary !min-h-[44px] !py-2.5 !px-3.5 sm:!px-4 !text-sm shrink-0"
                  >
                    <Send className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    <span className="hidden sm:inline">Ask AI</span>
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:gap-2 border-t border-[#E8E9F1] px-1 pt-2 pb-0.5 dark:border-[#2D3048]">
                  <Link
                    to="/explainer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#4B5268] hover:bg-[#F7F8FC] hover:text-[#6655E8] dark:text-[#C5C9DC] dark:hover:bg-[#2A2D45] dark:hover:text-white transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    Upload Document
                  </Link>
                  <Link
                    to="/image"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#4B5268] hover:bg-[#F7F8FC] hover:text-[#6655E8] dark:text-[#C5C9DC] dark:hover:bg-[#2A2D45] dark:hover:text-white transition-colors"
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                    Explain Image
                  </Link>
                  <Link
                    to="/translator"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#4B5268] hover:bg-[#F7F8FC] hover:text-[#6655E8] dark:text-[#C5C9DC] dark:hover:bg-[#2A2D45] dark:hover:text-white transition-colors"
                  >
                    <Globe2 className="h-3.5 w-3.5 shrink-0" />
                    Translate
                  </Link>
                </div>
              </form>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 pt-1">
                <Link to="/explainer" className="btn-primary w-full sm:w-auto !py-3 !px-5">
                  Start Understanding
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link to="/features" className="btn-secondary w-full sm:w-auto !py-3 !px-5">
                  Explore AI Tools
                </Link>
              </div>
            </div>

            {/* Clean Visual Focal Carrier */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-[#E8E9F1] bg-[#F7F8FC] shadow-[0_24px_64px_-28px_rgba(102,85,232,0.22)] dark:border-[#2E314A] dark:bg-[#202235]">
                {!heroImgError ? (
                  <img
                    src={GENERATED_IMAGES.heroWorkspace}
                    alt="Layered translucent document cards representing UnderstandMe AI workspace"
                    onError={() => setHeroImgError(true)}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : (
                  <div className="aspect-[16/9] w-full bg-gradient-to-br from-[#F0EEFE] via-[#F7F8FC] to-white dark:from-[#262348] dark:via-[#202235] dark:to-[#151622] flex items-center justify-center p-8">
                    <div className="space-y-3 text-center">
                      <Sparkles className="mx-auto h-10 w-10 text-[#6655E8]" />
                      <p className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                        Document → Explanation → Language
                      </p>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-3 divide-x divide-[#E8E9F1] border-t border-[#E8E9F1] bg-white px-1 py-2.5 sm:px-2 sm:py-3 text-center dark:divide-[#2D3048] dark:border-[#2D3048] dark:bg-[#191B2B]">
                  <div className="px-1.5 sm:px-2">
                    <p className="text-[11px] font-bold text-[#20243A] dark:text-white truncate">1. Upload</p>
                    <p className="text-[10px] sm:text-[11px] text-[#6B7280] dark:text-[#9EA3B8] truncate">PDF, DOCX, Img</p>
                  </div>
                  <div className="px-1.5 sm:px-2">
                    <p className="text-[11px] font-bold text-[#6655E8] dark:text-[#A599FA] truncate">2. Simplify</p>
                    <p className="text-[10px] sm:text-[11px] text-[#6B7280] dark:text-[#9EA3B8] truncate">Clear AI guide</p>
                  </div>
                  <div className="px-1.5 sm:px-2">
                    <p className="text-[11px] font-bold text-[#20243A] dark:text-white truncate">3. Translate</p>
                    <p className="text-[10px] sm:text-[11px] text-[#6B7280] dark:text-[#9EA3B8] truncate">EN · HI · GU</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Popular AI Tools */}
      <section className="page-container py-16 lg:py-20">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
              Popular AI Tools
            </h2>
            <p className="mt-1.5 text-sm sm:text-[15px] text-[#6B7280] dark:text-[#9EA3B8]">
              Focused workspaces designed to read, learn, write, and analyze faster.
            </p>
          </div>
          <Link
            to="/features"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline whitespace-nowrap"
          >
            Browse all tools
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {POPULAR_TOOLS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="saas-card saas-card-interactive group flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#A599FA]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-display text-[15px] font-bold text-[#20243A] dark:text-white group-hover:text-[#6655E8] dark:group-hover:text-[#A599FA] transition-colors">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                    {item.desc}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#6655E8] dark:text-[#A599FA]">
                  Open tool
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. How It Works (Image FIRST on Mobile, Side-by-Side on Desktop) */}
      <section className="border-y border-[#E8E9F1] bg-white py-12 sm:py-16 lg:py-20 dark:border-[#2D3048] dark:bg-[#191B2B]">
        <div className="page-container">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
            {/* Illustration FIRST on mobile, right column on desktop */}
            <div className="order-1 lg:order-2 lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-[#E8E9F1] bg-[#F7F8FC] shadow-[0_18px_48px_-24px_rgba(102,85,232,0.18)] dark:border-[#2E314A] dark:bg-[#202235]">
                {!howImgError ? (
                  <img
                    src={GENERATED_IMAGES.docClarity}
                    alt="Illustration showing dense documents transformed into clear, simple summaries"
                    onError={() => setHowImgError(true)}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="aspect-[4/3] w-full object-cover"
                  />
                ) : (
                  <div className="aspect-[4/3] w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F0EEFE] via-[#F7F8FC] to-white p-8 text-center dark:from-[#262348] dark:via-[#202235] dark:to-[#151622]">
                    <FileText className="h-10 w-10 text-[#6655E8] dark:text-[#A599FA]" />
                    <p className="mt-3 font-display text-base font-bold text-[#20243A] dark:text-white">
                      Upload · Choose Language · Understand
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Heading + 3 Clear Steps */}
            <div className="order-2 lg:order-1 lg:col-span-6">
              <div className="max-w-xl">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
                  How It Works
                </h2>
                <p className="mt-1.5 text-sm sm:text-[15px] leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                  Go from dense content to plain-language clarity in three simple steps.
                </p>
              </div>

              <div className="mt-7 divide-y divide-[#E8E9F1] border-t border-[#E8E9F1] dark:divide-[#2D3048] dark:border-[#2D3048]">
                {[
                  {
                    num: '01',
                    title: 'Upload, paste, or link your source',
                    desc: 'Drop a PDF, DOCX, TXT, photo, or transcript—or paste text directly into any tool.',
                  },
                  {
                    num: '02',
                    title: 'Select language and explanation style',
                    desc: 'Choose English, Hindi, Gujarati, or 9 more languages with your preferred reading depth.',
                  },
                  {
                    num: '03',
                    title: 'Read, listen, ask, or export',
                    desc: 'Review structured summaries, ask follow-up questions, listen aloud, or export to PDF, DOCX, or TXT.',
                  },
                ].map((step) => (
                  <div key={step.num} className="py-4 sm:py-5 space-y-1.5">
                    <span className="font-mono text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] tabular-nums">
                      {step.num}
                    </span>
                    <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                      {step.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                      {step.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Feature Overview (Image-First Visual Cards + Capabilities) */}
      <section className="page-container py-12 sm:py-16 lg:py-20">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
            Designed for Real Clarity
          </h2>
          <p className="mt-1.5 text-sm sm:text-[15px] text-[#6B7280] dark:text-[#9EA3B8]">
            One calm workspace built for students, teachers, professionals, and everyday readers.
          </p>
        </div>

        {/* Image-first feature highlight cards */}
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-[#E8E9F1] bg-white dark:border-[#2D3048] dark:bg-[#202235]">
            {!visionImgError ? (
              <img
                src={GENERATED_IMAGES.imageVision}
                alt="Visual AI scanning photos, handwritten notes, charts, and diagrams"
                onError={() => setVisionImgError(true)}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] w-full object-cover"
              />
            ) : (
              <div className="aspect-[4/3] w-full flex items-center justify-center bg-[#F0EEFE]/70 dark:bg-[#262348]">
                <ImageIcon className="h-10 w-10 text-[#6655E8] dark:text-[#A599FA]" />
              </div>
            )}
            <div className="p-5 sm:p-6">
              <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                Read Images, Notes &amp; Charts
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                Snap photos of textbooks, handwritten pages, receipts, or forms to extract text and get clear explanations right away.
              </p>
              <Link
                to="/image"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline"
              >
                Open Image Explainer
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E8E9F1] bg-white dark:border-[#2D3048] dark:bg-[#202235]">
            {!globalImgError ? (
              <img
                src={GENERATED_IMAGES.multilingualGlobal}
                alt="Multilingual AI workspace connecting English, Hindi, Gujarati, and global languages"
                onError={() => setGlobalImgError(true)}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] w-full object-cover"
              />
            ) : (
              <div className="aspect-[4/3] w-full flex items-center justify-center bg-[#F0EEFE]/70 dark:bg-[#262348]">
                <Globe2 className="h-10 w-10 text-[#6655E8] dark:text-[#A599FA]" />
              </div>
            )}
            <div className="p-5 sm:p-6">
              <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                Learn in Your Own Language
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                Every explanation, summary, and quiz adapts naturally across English, Hindi, Gujarati, and 9 more supported languages.
              </p>
              <Link
                to="/languages"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline"
              >
                Explore Supported Languages
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:gap-5 md:grid-cols-2">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.title}
                className="flex items-start gap-3.5 sm:gap-4 rounded-2xl border border-[#E8E9F1] bg-white p-5 sm:p-6 dark:border-[#2D3048] dark:bg-[#202235]"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#A599FA]">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                    {cap.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                    {cap.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Supported Languages */}
      <section className="border-y border-[#E8E9F1] bg-white py-16 lg:py-20 dark:border-[#2D3048] dark:bg-[#191B2B]">
        <div className="page-container">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
                Supported Languages
              </h2>
              <p className="mt-1.5 text-sm sm:text-[15px] text-[#6B7280] dark:text-[#9EA3B8]">
                Every explanation adapts naturally to your selected language, including English,
                Hindi, and Gujarati.
              </p>
            </div>
            <Link
              to="/languages"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline whitespace-nowrap"
            >
              View all languages
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {LANGUAGES.map((lang) => (
              <Link
                key={lang.code}
                to={routeToPath('explainer', { lang: lang.code })}
                className="flex items-center gap-2 sm:gap-2.5 rounded-xl border border-[#E8E9F1] bg-[#F7F8FC] px-2.5 sm:px-3.5 py-2.5 sm:py-3 hover:border-[#6655E8]/45 hover:bg-white dark:border-[#2D3048] dark:bg-[#202235] dark:hover:border-[#8B7CF6]/55 transition-colors"
              >
                <Globe2 className="h-4 w-4 shrink-0 text-[#6655E8] dark:text-[#A599FA]" />
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold text-[#20243A] dark:text-white">
                    {lang.nativeLabel}
                  </p>
                  <p className="truncate text-[11px] text-[#6B7280] dark:text-[#9EA3B8]">
                    {lang.label}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Pricing Preview */}
      <section className="page-container py-16 lg:py-20">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
              Simple, Transparent Pricing
            </h2>
            <p className="mt-1.5 text-sm sm:text-[15px] text-[#6B7280] dark:text-[#9EA3B8]">
              Start with a free trial—no payment details required. Upgrade whenever you need more.
            </p>
          </div>
          <Link
            to="/pricing"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline whitespace-nowrap"
          >
            Full comparison
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {buildPlansFromConfig(pricingConfig).map((plan) => {
            const isHighlighted = plan.id === 'pro';
            return (
              <div
                key={plan.id}
                className={`rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
                  isHighlighted
                    ? 'border-[#6655E8] bg-white shadow-[0_16px_40px_-20px_rgba(102,85,232,0.28)] ring-1 ring-[#6655E8]/25 dark:border-[#8B7CF6] dark:bg-[#202235]'
                    : 'border-[#E8E9F1] bg-white dark:border-[#2D3048] dark:bg-[#202235]'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                      {plan.name}
                    </h3>
                    <span className="font-display text-2xl font-bold text-[#20243A] dark:text-white tabular-nums">
                      {plan.priceLabel}
                      <span className="ml-1 text-xs font-medium text-[#6B7280] dark:text-[#9EA3B8]">
                        {plan.shortCadence}
                      </span>
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#6B7280] dark:text-[#9EA3B8]">{plan.audience}</p>
                  <ul className="mt-4 space-y-2 text-xs text-[#4B5268] dark:text-[#C5C9DC]">
                    {plan.limits.slice(0, 3).map((lim) => (
                      <li key={lim} className="flex items-start gap-2">
                        <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#16A37A]" />
                        <span>{lim}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {plan.availableNow ? (
                  <Link to="/explainer" className="btn-primary mt-6 w-full !py-2.5">
                    Start Free Trial
                  </Link>
                ) : (
                  <Link to="/pricing" className="btn-secondary mt-6 w-full !py-2.5">
                    View Plan
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. FAQ Section */}
      <section className="border-t border-[#E8E9F1] bg-white py-16 lg:py-20 dark:border-[#2D3048] dark:bg-[#191B2B]">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
            Frequently Asked Questions
          </h2>
          <div className="mt-7 divide-y divide-[#E8E9F1] dark:divide-[#2D3048]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <span className="font-display text-[15px] font-semibold text-[#20243A] dark:text-white">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#6655E8] dark:text-[#A599FA] transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
