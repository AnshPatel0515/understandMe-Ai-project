import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  GraduationCap,
  Lightbulb,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { SmartSuggestions } from '../components/SmartSuggestions';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { saveHistoryItem } from '../lib/db';
import { studyGuideToExportDoc } from '../lib/exportUtils';
import {
  buildSourcePayload,
  requestStudyGuide,
  streamStandaloneChat,
  type StudyGuideResult,
} from '../lib/toolsApi';

interface StudyModePageProps {
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
}

interface FollowUpMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function StudyModePage({ onOpenAuth }: StudyModePageProps) {
  const { user, profile } = useAuth();
  const [inputType, setInputType] = useState<'topic' | 'material'>('topic');
  const [topic, setTopic] = useState('');
  const [sourceMode, setSourceMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [guide, setGuide] = useState<StudyGuideResult | null>(null);
  const [savedToHistory, setSavedToHistory] = useState(false);
  const [savingHistory, setSavingHistory] = useState(false);

  // Follow-up streaming chat inside Study Mode
  const [chatMessages, setChatMessages] = useState<FollowUpMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const chatSectionRef = useRef<HTMLDivElement | null>(null);

  const exportDoc = useMemo(
    () => (guide ? studyGuideToExportDoc(guide, targetLanguage) : null),
    [guide, targetLanguage],
  );

  const persistGuide = async (generated: StudyGuideResult) => {
    if (!user) return;
    setSavingHistory(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'study-mode',
        toolLabel: 'AI Study Mode',
        title: generated.title,
        summary: generated.quickSummary || generated.overview,
        language: targetLanguage,
        data: generated,
      });
      setSavedToHistory(true);
    } catch {
      // Saving history is optional and must never block the generated guide
    } finally {
      setSavingHistory(false);
    }
  };

  const handleGenerate = async () => {
    if (loading) return;
    setError('');
    setSavedToHistory(false);
    setLoading(true);
    abortRef.current?.abort();
    try {
      let generated: StudyGuideResult;
      if (inputType === 'topic') {
        const cleanTopic = topic.trim();
        if (!cleanTopic) {
          throw new Error('Please enter a topic to study.');
        }
        generated = await requestStudyGuide({
          topic: cleanTopic,
          targetLanguage,
        });
      } else {
        const source = await buildSourcePayload({
          mode: sourceMode,
          file,
          text,
          fallbackTitle: 'Study Material',
        });
        generated = await requestStudyGuide({
          source,
          targetLanguage,
        });
      }
      setGuide(generated);
      setChatMessages([]);
      setChatError('');
      if (user) {
        void persistGuide(generated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate study guide.');
    } finally {
      setLoading(false);
    }
  };

  const sendFollowUp = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || !guide || chatLoading) return;

    chatSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setChatError('');
    setChatInput('');
    setChatLoading(true);

    const userMsg: FollowUpMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: clean,
    };
    const assistantId = `a_${Date.now() + 1}`;
    const historySnapshot = chatMessages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setChatMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', content: '' }]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const fullExplanation = [
        guide.overview,
        ...guide.sections.map((s) => `${s.heading}: ${s.explanation} ${s.keyPoints.join(' ')}`),
        ...guide.keyConcepts.map((c) => `${c.term}: ${c.definition}`),
      ].join('\n');

      await streamStandaloneChat(
        {
          question: clean,
          targetLanguage,
          documentContext: {
            title: guide.title,
            summary: guide.quickSummary || guide.overview,
            explanation: fullExplanation,
          },
          history: historySnapshot,
        },
        (chunk) => {
          setChatMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
          );
        },
        controller.signal,
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setChatError(err instanceof Error ? err.message : 'Failed to answer follow-up question.');
        setChatMessages((prev) =>
          prev.filter((m) => !(m.id === assistantId && !m.content.trim())),
        );
      }
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="AI Study Mode"
        title="Learn any topic or document step by step."
        subtitle="Enter a topic or upload study material to get a plain-language explanation, organized sections, highlighted key concepts, revision notes, and instant follow-up chat."
      />

      <section className="page-container py-10 lg:py-14 space-y-10">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7 saas-card p-6 sm:p-8 space-y-5">
            <div className="inline-flex rounded-xl bg-[#F7F8FC] dark:bg-white/6 p-1">
              <button
                type="button"
                onClick={() => setInputType('topic')}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                  inputType === 'topic'
                    ? 'bg-white dark:bg-[#202235] text-[#6655E8] dark:text-[#A599FA] shadow-sm'
                    : 'text-[#20243A]/65 dark:text-white/65'
                }`}
              >
                Study a Topic
              </button>
              <button
                type="button"
                onClick={() => setInputType('material')}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                  inputType === 'material'
                    ? 'bg-white dark:bg-[#202235] text-[#6655E8] dark:text-[#A599FA] shadow-sm'
                    : 'text-[#20243A]/65 dark:text-white/65'
                }`}
              >
                Upload or Paste Material
              </button>
            </div>

            {inputType === 'topic' ? (
              <div className="space-y-3">
                <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white">
                  What would you like to understand?
                </label>
                <textarea
                  rows={5}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  disabled={loading}
                  placeholder="For example: How photosynthesis works, basics of compound interest, Newton's laws of motion, or World War II causes…"
                  className="form-field resize-none disabled:opacity-60"
                />
              </div>
            ) : (
              <SourceInputPanel
                mode={sourceMode}
                onModeChange={setSourceMode}
                file={file}
                onFileChange={setFile}
                text={text}
                onTextChange={setText}
                fileLabel="Upload textbook pages, PDF, DOCX, TXT, or image"
                textPlaceholder="Paste lecture notes, chapter text, or study material here…"
                onError={setError}
              />
            )}
          </div>

          <div className="lg:col-span-5 saas-card p-6 sm:p-8 space-y-5 h-fit">
            <div>
              <label className="block font-display text-sm font-bold text-[#20243A] dark:text-white mb-2">
                Study language
              </label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                disabled={loading}
                className="form-field disabled:opacity-60"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} — {l.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-[#F7F8FC] dark:bg-white/5 p-4 text-xs leading-relaxed text-[#20243A]/70 dark:text-white/70 space-y-1.5">
              <p className="font-semibold text-[#20243A] dark:text-white flex items-center gap-1.5">
                <GraduationCap className="h-4 w-4 text-[#6655E8] dark:text-[#A599FA]" />
                What you will get
              </p>
              <p>• Clear plain-language overview</p>
              <p>• Organized learning sections with bullet highlights</p>
              <p>• Key concepts &amp; definitions</p>
              <p>• Quick revision notes &amp; interactive follow-up chat</p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex flex-col gap-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/50 p-3.5 text-xs text-red-700 dark:text-red-300"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={loading}
                  className="self-start rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition cursor-pointer disabled:opacity-60"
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
                  Building study guide…
                </>
              ) : (
                <>
                  <BookOpen className="h-4 w-4" />
                  Start Study Mode
                </>
              )}
            </button>
          </div>
        </div>

        {guide && exportDoc && (
          <div className="space-y-8">
            {/* Guide Header + Action Bar */}
            <div className="saas-card p-6 sm:p-8 space-y-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-2 max-w-3xl">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#6655E8] dark:text-[#A599FA]">
                    Study Guide · {targetLanguage}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#20243A] dark:text-white">
                    {guide.title}
                  </h2>
                  <p className="text-sm sm:text-base leading-relaxed text-[#20243A]/78 dark:text-white/78">
                    {guide.overview}
                  </p>
                </div>
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  onSaveHistory={() => persistGuide(guide)}
                  isSaved={savedToHistory}
                  saving={savingHistory}
                  canSave={Boolean(user)}
                  onRequireSignIn={() => onOpenAuth?.('signin')}
                />
              </div>

              {guide.quickSummary && (
                <div className="rounded-xl border border-[#6655E8]/18 dark:border-[#6655E8]/30 bg-[#F0EEFE]/45 dark:bg-[#6655E8]/15 p-4 text-sm text-[#20243A]/85 dark:text-white/90">
                  <span className="font-semibold text-[#6655E8] dark:text-[#A599FA]">
                    Quick Recap:{' '}
                  </span>
                  {guide.quickSummary}
                </div>
              )}
            </div>

            {/* Organized Study Sections */}
            <div className="grid gap-5 md:grid-cols-2">
              {guide.sections.map((sec, idx) => (
                <div key={idx} className="saas-card p-6 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#6655E8] dark:text-[#A599FA]">
                    Section {idx + 1}
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                    {sec.heading}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#20243A]/78 dark:text-white/78">
                    {sec.explanation}
                  </p>
                  {sec.keyPoints.length > 0 && (
                    <ul className="space-y-1.5 pt-2 border-t border-[#20243A]/8 dark:border-white/8 text-sm text-[#20243A]/82 dark:text-white/82 list-disc pl-5">
                      {sec.keyPoints.map((pt, pIdx) => (
                        <li key={pIdx} className="leading-relaxed">
                          {pt}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>

            {/* Highlighted Important Concepts */}
            {guide.keyConcepts.length > 0 && (
              <div className="saas-card p-6 sm:p-8 space-y-4">
                <div className="flex items-center gap-2">
                  <Lightbulb className="h-5 w-5 text-amber-500" />
                  <h3 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                    Important Concepts
                  </h3>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {guide.keyConcepts.map((concept, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#20243A]/10 dark:border-white/10 bg-[#F7F8FC] dark:bg-white/5 p-4 space-y-1"
                    >
                      <p className="font-display text-sm font-bold text-[#6655E8] dark:text-[#A599FA]">
                        {concept.term}
                      </p>
                      <p className="text-xs sm:text-sm leading-relaxed text-[#20243A]/78 dark:text-white/78">
                        {concept.definition}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Structured Study Notes */}
            {guide.studyNotes.length > 0 && (
              <div className="saas-card p-6 sm:p-8 space-y-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-[#6655E8] dark:text-[#A599FA]" />
                  <h3 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                    Quick Revision Notes
                  </h3>
                </div>
                <ul className="grid gap-2.5 sm:grid-cols-2">
                  {guide.studyNotes.map((note, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 rounded-xl border border-[#20243A]/8 dark:border-white/8 bg-[#F7F8FC]/70 dark:bg-white/4 px-4 py-3 text-sm text-[#20243A]/82 dark:text-white/82"
                    >
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#6655E8] dark:bg-[#8B7CF6]" />
                      <span className="leading-relaxed">{note}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Smart Follow-Up Suggestions */}
            <SmartSuggestions
              suggestions={guide.followUpSuggestions}
              title="Ask a Follow-Up Question About This Topic"
              disabled={chatLoading}
              onSelect={(q) => void sendFollowUp(q)}
            />

            {/* Follow-up Streaming Chat */}
            <div ref={chatSectionRef} className="saas-card p-6 sm:p-8 space-y-4">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-[#6655E8] dark:text-[#A599FA]" />
                <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  Study Mode Chat
                </h3>
              </div>

              {chatMessages.length > 0 && (
                <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                  {chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'ml-auto max-w-[85%] bg-[#6655E8] text-white'
                          : 'mr-auto max-w-[90%] bg-[#F7F8FC] dark:bg-white/6 text-[#20243A] dark:text-white/90 border border-[#20243A]/8 dark:border-white/10'
                      }`}
                    >
                      {msg.content || (
                        <span className="inline-flex items-center gap-1 py-0.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#6655E8] animate-bounce [animation-delay:-0.3s]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#6655E8] animate-bounce [animation-delay:-0.15s]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#6655E8] animate-bounce" />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {chatError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{chatError}</p>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendFollowUp(chatInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={chatLoading}
                  placeholder="Ask anything about this study guide…"
                  className="form-field flex-1 disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim()}
                  className="btn-primary !px-4 !rounded-xl shrink-0"
                >
                  {chatLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </form>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
