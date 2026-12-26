import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  RotateCw,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import {
  deleteFlashcardDeck,
  listFlashcardDecks,
  saveFlashcardDeck,
  saveHistoryItem,
  updateFlashcardDeckProgress,
} from '../lib/db';
import { buildSourcePayload, requestFlashcards } from '../lib/toolsApi';
import type { ExportDocument } from '../lib/exportUtils';
import type { FlashcardDeckDoc, FlashcardItem } from '../types';

export function FlashcardsPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('text');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [cardCount, setCardCount] = useState(8);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [deckTitle, setDeckTitle] = useState('');
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [savingDeck, setSavingDeck] = useState(false);
  const [savedDeck, setSavedDeck] = useState(false);

  const [savedDecks, setSavedDecks] = useState<FlashcardDeckDoc[]>([]);
  const [loadingDecks, setLoadingDecks] = useState(false);

  const loadDecks = useCallback(async () => {
    if (!user) {
      setSavedDecks([]);
      return;
    }
    setLoadingDecks(true);
    try {
      const list = await listFlashcardDecks(user.uid);
      setSavedDecks(list);
    } catch {
      // non-blocking
    } finally {
      setLoadingDecks(false);
    }
  }, [user]);

  useEffect(() => {
    void loadDecks();
  }, [loadDecks]);

  const handleGenerate = async () => {
    setError('');
    setLoading(true);
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Study Notes',
      });
      const deck = await requestFlashcards({ source, targetLanguage, cardCount });
      setDeckTitle(deck.title);
      setCards(deck.cards.map((c) => ({ ...c, learned: false })));
      setActiveDeckId(null);
      setSavedDeck(false);
      setIndex(0);
      setFlipped(false);
      setShowHint(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate flashcards. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleShuffle = () => {
    const next = [...cards];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setCards(next);
    setIndex(0);
    setFlipped(false);
    setShowHint(false);
  };

  const handleToggleLearned = async () => {
    const updated = cards.map((c, idx) => (idx === index ? { ...c, learned: !c.learned } : c));
    setCards(updated);
    if (user && activeDeckId) {
      try {
        await updateFlashcardDeckProgress(user.uid, activeDeckId, updated);
        setSavedDecks((prev) =>
          prev.map((d) =>
            d.id === activeDeckId
              ? { ...d, cards: updated, learnedCount: updated.filter((c) => c.learned).length }
              : d,
          ),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update progress.');
      }
    }
  };

  const handleSaveDeck = async () => {
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    if (cards.length === 0) return;
    setSavingDeck(true);
    setError('');
    try {
      const saved = await saveFlashcardDeck({
        ownerId: user.uid,
        title: deckTitle || 'Flashcard Deck',
        language: targetLanguage,
        cards,
      });
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'flashcards',
        toolLabel: 'Flashcards',
        title: saved.title,
        summary: `${saved.cardCount} flashcards (${saved.learnedCount} learned)`,
        language: targetLanguage,
        data: saved,
      }).catch(() => {});
      setActiveDeckId(saved.id);
      setSavedDeck(true);
      await loadDecks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save flashcard deck.');
    } finally {
      setSavingDeck(false);
    }
  };

  const handleOpenDeck = (deck: FlashcardDeckDoc) => {
    setDeckTitle(deck.title);
    setTargetLanguage(deck.language);
    setCards(deck.cards);
    setActiveDeckId(deck.id);
    setSavedDeck(true);
    setIndex(0);
    setFlipped(false);
    setShowHint(false);
  };

  const handleDeleteDeck = async (deckId: string) => {
    if (!user) return;
    try {
      await deleteFlashcardDeck(user.uid, deckId);
      setSavedDecks((prev) => prev.filter((d) => d.id !== deckId));
      if (activeDeckId === deckId) {
        setActiveDeckId(null);
        setSavedDeck(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete deck.');
    }
  };

  const currentCard = cards[index];
  const learnedCount = cards.filter((c) => c.learned).length;
  const progressPct = cards.length > 0 ? Math.round((learnedCount / cards.length) * 100) : 0;

  const exportDoc: ExportDocument = {
    title: deckTitle || 'AI Flashcards',
    subtitle: `${cards.length} cards · ${targetLanguage}`,
    fileNameBase: deckTitle || 'flashcards',
    sections: cards.flatMap((c, i) => [
      { type: 'heading' as const, text: `Card ${i + 1}: ${c.question}`, level: 2 as const },
      { type: 'paragraph' as const, text: `Answer: ${c.answer}${c.hint ? `\nHint: ${c.hint}` : ''}` },
    ]),
  };

  return (
    <div>
      <PageHeader
        eyebrow="LEARN · ACTIVE RECALL"
        title="AI Flashcard Generator"
        subtitle="Turn documents, chapters, or notes into interactive flip cards. Shuffle, mark cards learned, and save decks to review later."
      />

      <div className="page-container py-10 sm:py-14 space-y-10">
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Input Panel */}
          <div className="lg:col-span-5 saas-card p-6 space-y-5 h-fit">
            <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
              Create a new deck
            </h2>

            <SourceInputPanel
              mode={mode}
              onModeChange={setMode}
              file={file}
              onFileChange={setFile}
              text={text}
              onTextChange={setText}
              fileLabel="Upload notes, PDF, DOCX, or image"
              textPlaceholder="Paste a chapter, definitions, or topic notes to generate flashcards…"
              onError={setError}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                  Language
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
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                  Number of cards: {cardCount}
                </label>
                <input
                  type="range"
                  min={4}
                  max={24}
                  value={cardCount}
                  onChange={(e) => setCardCount(Number(e.target.value))}
                  className="w-full accent-[#6655E8] mt-2"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading || (mode === 'file' ? !file : !text.trim())}
              className="btn-primary w-full !py-3 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generating flashcards…</span>
                </>
              ) : (
                <>
                  <Layers className="h-4 w-4" />
                  <span>Generate Flashcards</span>
                </>
              )}
            </button>
          </div>

          {/* Interactive Flashcard Deck Viewer */}
          <div className="lg:col-span-7 space-y-5">
            {cards.length === 0 ? (
              <div className="saas-card flex min-h-[380px] flex-col items-center justify-center p-8 text-center">
                <Layers className="h-10 w-10 text-[#6655E8]/55" />
                <p className="mt-4 font-display text-lg font-bold text-[#20243A] dark:text-white">
                  No active deck yet
                </p>
                <p className="mt-1 max-w-sm text-sm text-[#20243A]/60 dark:text-white/60">
                  Generate flashcards from any source or open one of your saved decks below.
                </p>
              </div>
            ) : (
              <div className="saas-card p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                      {deckTitle}
                    </h3>
                    <p className="text-xs text-[#20243A]/58 dark:text-white/58 tabular-nums">
                      Card {index + 1} of {cards.length} · {learnedCount} learned ({progressPct}%)
                    </p>
                  </div>
                  <ResultActionsBar
                    exportDoc={exportDoc}
                    language={targetLanguage}
                  >
                    <button
                      type="button"
                      onClick={handleSaveDeck}
                      disabled={savingDeck || (savedDeck && Boolean(activeDeckId))}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-sm transition cursor-pointer ${
                        savedDeck && activeDeckId
                          ? 'border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#202235] text-[#20243A] dark:text-white hover:bg-[#F7F8FC]'
                      }`}
                    >
                      {savingDeck ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6655E8]" />
                      ) : savedDeck && activeDeckId ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5 text-[#6655E8]" />
                      )}
                      <span>{savedDeck && activeDeckId ? 'Deck Saved' : 'Save Deck'}</span>
                    </button>
                  </ResultActionsBar>
                </div>

                {/* Progress Bar */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F2F8] dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#6655E8] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Flip Card */}
                {currentCard && (
                  <button
                    type="button"
                    onClick={() => setFlipped((f) => !f)}
                    className={`w-full min-h-[240px] rounded-2xl border p-8 text-left flex flex-col justify-between transition-all cursor-pointer ${
                      flipped
                        ? 'border-[#6655E8]/40 bg-[#F0EEFE]/50 dark:bg-[#6655E8]/18'
                        : 'border-[#20243A]/12 dark:border-white/14 bg-[#F7F8FC] dark:bg-[#191B2B] hover:border-[#6655E8]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide">
                      <span className={flipped ? 'text-[#5544D6] dark:text-[#B9B0FC]' : 'text-[#20243A]/50 dark:text-white/50'}>
                        {flipped ? 'Answer' : 'Question'}
                      </span>
                      {currentCard.learned && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                          <Check className="h-3 w-3" /> Learned
                        </span>
                      )}
                    </div>

                    <p className="my-6 font-display text-lg sm:text-xl font-bold leading-snug text-[#20243A] dark:text-white whitespace-pre-wrap">
                      {flipped ? currentCard.answer : currentCard.question}
                    </p>

                    <div className="flex items-center justify-between text-xs text-[#20243A]/55 dark:text-white/55">
                      <span className="inline-flex items-center gap-1.5">
                        <RotateCw className="h-3.5 w-3.5" />
                        Click card to flip
                      </span>
                      {!flipped && currentCard.hint && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowHint((h) => !h);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.stopPropagation();
                              setShowHint((h) => !h);
                            }
                          }}
                          className="font-semibold text-[#6655E8] hover:underline"
                        >
                          {showHint ? `Hint: ${currentCard.hint}` : 'Show hint'}
                        </span>
                      )}
                    </div>
                  </button>
                )}

                {/* Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIndex((i) => Math.max(0, i - 1));
                        setFlipped(false);
                        setShowHint(false);
                      }}
                      disabled={index === 0}
                      className="btn-secondary !py-2 !px-3.5 !text-xs disabled:opacity-45"
                    >
                      <ChevronLeft className="h-4 w-4" /> Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIndex((i) => Math.min(cards.length - 1, i + 1));
                        setFlipped(false);
                        setShowHint(false);
                      }}
                      disabled={index === cards.length - 1}
                      className="btn-secondary !py-2 !px-3.5 !text-xs disabled:opacity-45"
                    >
                      Next <ChevronRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleShuffle}
                      className="btn-secondary !py-2 !px-3.5 !text-xs"
                    >
                      <Shuffle className="h-3.5 w-3.5" /> Shuffle
                    </button>
                  </div>

                  {currentCard && (
                    <button
                      type="button"
                      onClick={handleToggleLearned}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                        currentCard.learned
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-[#20243A] dark:bg-white text-white dark:text-[#20243A] hover:opacity-90'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {currentCard.learned ? 'Learned' : 'Mark Learned'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Saved Decks */}
        {user && (
          <div className="space-y-4">
            <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
              Your Saved Flashcard Decks
            </h2>
            {loadingDecks ? (
              <div className="flex items-center gap-2 text-sm text-[#20243A]/60 dark:text-white/60">
                <Loader2 className="h-4 w-4 animate-spin text-[#6655E8]" /> Loading saved decks…
              </div>
            ) : savedDecks.length === 0 ? (
              <div className="saas-card p-6 text-sm text-[#20243A]/60 dark:text-white/60">
                No saved flashcard decks yet. Generate a deck and click <strong>Save Deck</strong> to keep it in your library.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {savedDecks.map((deck) => (
                  <div key={deck.id} className="saas-card p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="font-display text-base font-bold text-[#20243A] dark:text-white line-clamp-1">
                        {deck.title}
                      </p>
                      <p className="mt-1 text-xs text-[#20243A]/58 dark:text-white/58 tabular-nums">
                        {deck.learnedCount} / {deck.cardCount} learned · {deck.language}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenDeck(deck)}
                        className="btn-secondary flex-1 !py-2 !text-xs"
                      >
                        Study Deck
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDeck(deck.id)}
                        aria-label="Delete deck"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
