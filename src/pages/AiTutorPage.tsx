import { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  GraduationCap,
  Loader2,
  RotateCcw,
  Send,
  StopCircle,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { notifyQuotaUpdated } from '../lib/api';
import { saveHistoryItem } from '../lib/db';
import { streamAiTutor } from '../lib/toolsApi';
import type { ExportDocument } from '../lib/exportUtils';

interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const LEVELS = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'school', label: 'School' },
  { id: 'college', label: 'College' },
  { id: 'professional', label: 'Professional' },
] as const;

const QUICK_PROMPTS = [
  'Explain this step by step',
  'Give me a real-life example',
  'Quiz me with 3 practice questions',
  'Simplify that further',
  'What mistake do learners usually make?',
];

export function AiTutorPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, profile } = useAuth();
  const [level, setLevel] = useState<'beginner' | 'school' | 'college' | 'professional'>('beginner');
  const [subject, setSubject] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const handleSend = async (raw?: string) => {
    const trimmed = (raw ?? input).trim();
    if (!trimmed || streaming) return;
    setError('');
    setInput('');
    setSaved(false);

    const userMsg: TutorMessage = { id: `u_${Date.now()}`, role: 'user', content: trimmed };
    const assistantId = `a_${Date.now() + 1}`;
    const historyPayload = messages.map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', content: '' }]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let acc = '';
      await streamAiTutor(
        {
          question: trimmed,
          targetLanguage,
          level,
          subject: subject.trim() || undefined,
          history: historyPayload,
        },
        (chunk) => {
          acc += chunk;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: acc } : m)),
          );
          endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
        },
        controller.signal,
      );
      notifyQuotaUpdated();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Tutor could not respond. Please retry.';
      setError(msg);
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId && !m.content ? { ...m, content: `Error: ${msg}` } : m)),
      );
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleCopy = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError('Could not copy message.');
    }
  };

  const handleSave = async () => {
    if (!user || messages.length === 0) return;
    setSaving(true);
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'ai-tutor',
        toolLabel: 'AI Tutor',
        title: subject.trim() ? `Tutor: ${subject.trim()}` : `AI Tutor Session (${level})`,
        summary: messages[0].content.slice(0, 220),
        language: targetLanguage,
        data: { level, subject, messages },
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save session.');
    } finally {
      setSaving(false);
    }
  };

  const exportDoc: ExportDocument = {
    title: subject.trim() ? `AI Tutor: ${subject.trim()}` : 'AI Tutor Session',
    subtitle: `Level: ${level} · ${targetLanguage}`,
    fileNameBase: 'ai-tutor-session',
    sections: messages.flatMap((m) => [
      { type: 'heading' as const, text: m.role === 'user' ? 'Student' : 'AI Tutor', level: 2 as const },
      { type: 'paragraph' as const, text: m.content },
    ]),
  };

  return (
    <div>
      <PageHeader
        eyebrow="LEARN · PERSONAL TEACHER"
        title="Personal AI Tutor"
        subtitle="Learn any subject patiently in English, Hindi, Gujarati, and more — matched to your level with examples, practice questions, and clear mistake explanations."
      />

      <div className="page-container py-10 sm:py-14">
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="lg:col-span-4 saas-card p-5 sm:p-6 space-y-5 h-fit">
            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-2">
                Learning Level
              </label>
              <div className="grid grid-cols-2 gap-2">
                {LEVELS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setLevel(l.id)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                      level === l.id
                        ? 'border-[#6655E8] bg-[#6655E8] text-white'
                        : 'border-[#20243A]/12 dark:border-white/14 text-[#20243A]/72 dark:text-white/72 hover:border-[#6655E8]/40'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                Subject / Topic (optional)
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Algebra, GST, Biology, Python"
                className="form-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                Teaching Language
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

            <div className="space-y-2 pt-2 border-t border-[#20243A]/8 dark:border-white/10">
              <p className="text-xs font-semibold text-[#20243A]/68 dark:text-white/68">
                Quick prompts
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    disabled={streaming}
                    onClick={() => void handleSend(qp)}
                    className="rounded-lg border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] px-2.5 py-1.5 text-[11px] font-medium text-[#20243A]/80 dark:text-white/80 hover:border-[#6655E8]/45 cursor-pointer disabled:opacity-50"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setMessages([]);
                  setSaved(false);
                }}
                className="btn-secondary w-full !py-2 !text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" /> New Lesson
              </button>
            )}
          </div>

          {/* Streaming Chat */}
          <div className="lg:col-span-8 saas-card flex flex-col overflow-hidden min-h-[540px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#20243A]/8 dark:border-white/10 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-[#6655E8]" />
                <p className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                  Lesson Chat ({level})
                </p>
              </div>
              {messages.length > 0 && (
                <ResultActionsBar
                  exportDoc={exportDoc}
                  language={targetLanguage}
                  onSaveHistory={handleSave}
                  isSaved={saved}
                  saving={saving}
                  canSave={Boolean(user)}
                  onRequireSignIn={() => onOpenAuth?.('signin')}
                />
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {messages.length === 0 ? (
                <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center px-4">
                  <GraduationCap className="h-10 w-10 text-[#6655E8]/55" />
                  <p className="mt-3 font-display text-base font-bold text-[#20243A] dark:text-white">
                    What would you like to learn today?
                  </p>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-[#20243A]/60 dark:text-white/60">
                    Type a topic, paste a confusing homework question, or ask your tutor to quiz you. Explanations adapt to your selected level and language.
                  </p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-[#6655E8] text-white'
                          : 'border border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] text-[#20243A] dark:text-white/92'
                      }`}
                    >
                      {m.role === 'assistant' ? (
                        m.content ? (
                          <>
                            <div>{m.content}</div>
                            <div className="mt-2 flex justify-end">
                              <button
                                type="button"
                                onClick={() => void handleCopy(m.id, m.content)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#20243A]/50 dark:text-white/50 hover:text-[#6655E8] cursor-pointer"
                              >
                                {copiedId === m.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-500" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-2 text-xs text-[#20243A]/55 dark:text-white/55">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6655E8]" />
                            Tutor is writing…
                          </span>
                        )
                      ) : (
                        m.content
                      )}
                    </div>
                  </div>
                ))
              )}
              <div ref={endRef} />
            </div>

            {error && (
              <div className="mx-5 mb-3 flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="border-t border-[#20243A]/8 dark:border-white/10 p-4 flex items-center gap-2.5"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask your tutor a question or share your answer…"
                className="form-field flex-1"
                disabled={streaming}
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort();
                    setStreaming(false);
                  }}
                  className="btn-secondary !py-2.5 !px-4 !text-xs shrink-0"
                >
                  <StopCircle className="h-4 w-4 text-red-500" />
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="btn-primary !py-2.5 !px-4 !text-xs shrink-0 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  Send
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
