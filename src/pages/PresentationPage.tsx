import { useMemo, useState } from 'react';
import PptxGenJS from 'pptxgenjs';
import { AlertCircle, Download, Loader2, Presentation } from 'lucide-react';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { presentationToExportDoc } from '../lib/exportUtils';
import {
  buildSourcePayload,
  requestPresentation,
  type PresentationDeck,
} from '../lib/toolsApi';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { useAuth } from '../contexts/AuthContext';

export function PresentationPage() {
  const { user, profile } = useAuth();
  const [inputType, setInputType] = useState<'topic' | 'document'>('topic');
  const [topic, setTopic] = useState('');
  const [docMode, setDocMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [slideCount, setSlideCount] = useState(6);
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [deck, setDeck] = useState<PresentationDeck | null>(null);
  const [savedHistory, setSavedHistory] = useState(false);

  const exportDoc = useMemo(
    () => (deck ? presentationToExportDoc(deck, targetLanguage) : null),
    [deck, targetLanguage],
  );

  const persistDeck = async (generated: PresentationDeck) => {
    if (!user) return;
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'presentation',
        toolLabel: 'Presentation Maker',
        title: generated.deckTitle,
        summary: generated.subtitle || `${generated.slides.length} slides`,
        language: targetLanguage,
        data: generated,
      });
      setSavedHistory(true);
    } catch {
      // Optional history save must not block results
    }
  };

  const handleGenerate = async () => {
    if (loading) return;
    setError('');
    setSavedHistory(false);
    if (inputType === 'topic' && !topic.trim()) {
      setError('Please enter a presentation topic.');
      return;
    }
    setLoading(true);
    try {
      const payload =
        inputType === 'topic'
          ? { topic: topic.trim(), targetLanguage, slideCount }
          : {
              source: await buildSourcePayload({
                mode: docMode,
                file,
                text,
                fallbackTitle: 'Presentation Source',
              }),
              targetLanguage,
              slideCount,
            };

      const generated = await requestPresentation(payload);
      setDeck(generated);
      if (user) void persistDeck(generated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate presentation.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPptx = async () => {
    if (!deck) return;
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';
    pptx.title = deck.deckTitle;

    // Title slide
    const titleSlide = pptx.addSlide();
    titleSlide.background = { color: '101329' };
    titleSlide.addText(deck.deckTitle, {
      x: 0.7,
      y: 1.8,
      w: 8.6,
      h: 1.5,
      fontSize: 34,
      bold: true,
      color: 'FFFFFF',
      fontFace: 'Arial',
    });
    titleSlide.addText(deck.subtitle, {
      x: 0.7,
      y: 3.35,
      w: 8.6,
      h: 0.9,
      fontSize: 18,
      color: 'C4B5FD',
      fontFace: 'Arial',
    });

    // Content slides
    for (const s of deck.slides) {
      const slide = pptx.addSlide();
      slide.background = { color: 'F7F8FF' };
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.14,
        fill: { color: '7957FF' },
      });
      slide.addText(`${s.slideNumber}. ${s.title}`, {
        x: 0.65,
        y: 0.45,
        w: 8.7,
        h: 0.75,
        fontSize: 24,
        bold: true,
        color: '101329',
        fontFace: 'Arial',
      });
      slide.addText(
        s.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        {
          x: 0.75,
          y: 1.4,
          w: 8.5,
          h: 3.6,
          fontSize: 16,
          color: '1E244E',
          lineSpacingMultiple: 1.35,
          fontFace: 'Arial',
        },
      );
      if (s.speakerNotes) {
        slide.addNotes(s.speakerNotes);
      }
    }

    const safeFile = deck.deckTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50) || 'presentation';
    await pptx.writeFile({ fileName: `${safeFile}.pptx` });
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Presentation Maker"
        title="Turn ideas or documents into slide decks."
        subtitle="Choose a topic or upload a document, select your slide count and language, review the outline, and download a ready-to-edit PowerPoint (.pptx)."
      />

      <section className="page-container py-10 lg:py-14 space-y-10">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7 saas-card p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-1 rounded-xl bg-[#F1F2F8] dark:bg-[#191B2B] p-1 w-fit">
              <button
                type="button"
                onClick={() => setInputType('topic')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                  inputType === 'topic'
                    ? 'bg-white dark:bg-[#2A2D45] text-[#20243A] dark:text-white shadow-sm'
                    : 'text-[#20243A]/62 dark:text-white/62'
                }`}
              >
                From Topic
              </button>
              <button
                type="button"
                onClick={() => setInputType('document')}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                  inputType === 'document'
                    ? 'bg-white dark:bg-[#2A2D45] text-[#20243A] dark:text-white shadow-sm'
                    : 'text-[#20243A]/62 dark:text-white/62'
                }`}
              >
                From Document
              </button>
            </div>

            {inputType === 'topic' ? (
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                  Presentation topic
                </label>
                <textarea
                  rows={5}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  maxLength={1000}
                  placeholder="Describe your presentation topic, audience, and key goals…"
                  className="form-field"
                />
              </div>
            ) : (
              <SourceInputPanel
                mode={docMode}
                onModeChange={setDocMode}
                file={file}
                onFileChange={setFile}
                text={text}
                onTextChange={setText}
                fileLabel="Upload source document"
                onError={setError}
              />
            )}
          </div>

          <div className="lg:col-span-5 saas-card p-6 sm:p-8 space-y-5 h-fit">
            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Slide count
              </label>
              <select
                value={slideCount}
                onChange={(e) => setSlideCount(Number(e.target.value))}
                className="form-field tabular-nums"
              >
                {[4, 5, 6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    {n} slides
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Language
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
                  onClick={handleGenerate}
                  disabled={loading}
                  className="self-start rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-60"
                >
                  Retry
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="btn-primary w-full !py-3.5"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Building outline…
                </>
              ) : (
                <>
                  <Presentation className="h-4 w-4" />
                  Generate Presentation
                </>
              )}
            </button>
          </div>
        </div>

        {deck && exportDoc && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#20243A] dark:text-white">
                  {deck.deckTitle}
                </h2>
                <p className="mt-1 text-sm text-[#20243A]/65 dark:text-white/65">
                  {deck.subtitle}
                </p>
              </div>
              <ResultActionsBar
                exportDoc={exportDoc}
                language={targetLanguage}
                onSaveHistory={user ? () => persistDeck(deck) : undefined}
                isSaved={savedHistory}
              >
                <button
                  type="button"
                  onClick={handleDownloadPptx}
                  className="btn-primary !py-2 !px-4 !text-xs !rounded-xl"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PPTX
                </button>
              </ResultActionsBar>
            </div>

            <SmartSuggestions
              suggestions={[
                `Write a short opening script for "${deck.deckTitle}"`,
                `What questions might the audience ask after these slides?`,
                `Summarize this presentation in 3 sentences`,
              ]}
              chatContext={{
                title: deck.deckTitle,
                summary: deck.subtitle,
                explanation: deck.slides
                  .map((s) => `Slide ${s.slideNumber} - ${s.title}: ${s.bullets.join('; ')}`)
                  .join('\n'),
              }}
            />

            <div className="grid gap-5 md:grid-cols-2">
              {deck.slides.map((s) => (
                <div key={s.slideNumber} className="saas-card p-6 space-y-3">
                  <p className="font-mono text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] tabular-nums">
                    Slide {s.slideNumber}
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                    {s.title}
                  </h3>
                  <ul className="list-disc pl-5 space-y-1.5 text-sm text-[#20243A]/80 dark:text-white/80">
                    {s.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                  {s.speakerNotes && (
                    <p className="pt-2 border-t border-[#20243A]/8 dark:border-white/10 text-xs leading-relaxed text-[#20243A]/58 dark:text-white/58">
                      Speaker notes: {s.speakerNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
