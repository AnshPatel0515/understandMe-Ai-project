import { useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  FileSearch,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  StopCircle,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { SourceInputPanel } from '../components/SourceInputPanel';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useAuth } from '../contexts/AuthContext';
import { LANGUAGES } from '../lib/constants';
import { notifyQuotaUpdated } from '../lib/api';
import { saveHistoryItem } from '../lib/db';
import {
  buildSourcePayload,
  requestAskDocIngest,
  streamAskDocument,
  type AskDocIngestResult,
} from '../lib/toolsApi';
import type { ExportDocument } from '../lib/exportUtils';

interface DocChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

function renderWithCitations(text: string) {
  const parts = text.split(/(\[(?:Page|Section|Part)[^\]]+\])/gi);
  return parts.map((part, idx) =>
    /^\[(?:Page|Section|Part)[^\]]+\]$/i.test(part) ? (
      <span
        key={idx}
        className="mx-0.5 inline-flex items-center rounded-md bg-[#F0EEFE] dark:bg-[#6655E8]/25 px-1.5 py-0.5 text-[11px] font-semibold text-[#5544D6] dark:text-[#B9B0FC]"
      >
        {part.slice(1, -1)}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

export function AskDocumentPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, profile } = useAuth();
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(profile?.preferredLanguage || 'English');

  const [ingesting, setIngesting] = useState(false);
  const [doc, setDoc] = useState<AskDocIngestResult | null>(null);
  const [error, setError] = useState('');

  const [messages, setMessages] = useState<DocChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const [ingestStage, setIngestStage] = useState('');

  const handleIngest = async () => {
    setError('');
    setIngesting(true);
    setIngestStage(mode === 'file' ? 'Reading file…' : 'Preparing text…');
    try {
      const source = await buildSourcePayload({
        mode,
        file,
        text,
        fallbackTitle: 'Pasted Document',
      });
      setIngestStage('Extracting text & building overview…');
      const result = await requestAskDocIngest({ source, targetLanguage });
      setDoc(result);
      setMessages([]);
      setSaved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare this document. Please try again.');
    } finally {
      setIngesting(false);
      setIngestStage('');
    }
  };

  const handleAsk = async (rawQuestion?: string) => {
    const trimmed = (rawQuestion ?? question).trim();
    if (!doc || !trimmed || streaming) return;
    setError('');
    setQuestion('');

    const userMsg: DocChatMessage = { id: `u_${Date.now()}`, role: 'user', content: trimmed };
    const assistantId = `a_${Date.now() + 1}`;
    const historyPayload = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', content: '' }]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let acc = '';
      await streamAskDocument(
        {
          question: trimmed,
          targetLanguage,
          documentId: doc.documentId,
          documentTitle: doc.title,
          documentText: doc.documentId ? undefined : doc.fullText,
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
      setSaved(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Could not get an answer. Please try again.';
      setError(msg);
      setQuestion(trimmed);
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId && !m.content ? { ...m, content: `Error: ${msg}` } : m)),
      );
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const handleCopy = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError('Could not copy to clipboard.');
    }
  };

  const handleResetDocument = () => {
    abortRef.current?.abort();
    setDoc(null);
    setMessages([]);
    setQuestion('');
    setError('');
    setSaved(false);
  };

  const handleSave = async () => {
    if (!user || !doc) return;
    setSaving(true);
    setError('');
    try {
      await saveHistoryItem({
        ownerId: user.uid,
        tool: 'ask-document',
        toolLabel: 'Ask Your Document',
        title: doc.title,
        summary: doc.summary,
        language: targetLanguage,
        data: { document: doc, messages },
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save to history.');
    } finally {
      setSaving(false);
    }
  };

  const exportDoc: ExportDocument = {
    title: doc ? `Ask Your Document: ${doc.title}` : 'Ask Your Document',
    subtitle: `${targetLanguage} · ${doc?.pageCountLabel || ''}`,
    fileNameBase: doc?.title || 'ask-document',
    sections: doc
      ? [
          { type: 'heading', text: 'Document Summary', level: 1 },
          { type: 'paragraph', text: doc.summary },
          ...messages.flatMap((m) => [
            {
              type: 'heading' as const,
              text: m.role === 'user' ? 'Question' : 'Answer',
              level: 2 as const,
            },
            { type: 'paragraph' as const, text: m.content },
          ]),
        ]
      : [],
  };

  return (
    <div>
      <PageHeader
        eyebrow="UNDERSTAND · CITATION-GROUNDED Q&A"
        title="Ask Your Document"
        subtitle="Upload a PDF, DOCX, TXT, or image and ask questions grounded directly in the source with page and section citations."
      />

      <div className="page-container py-10 sm:py-14">
        {!doc ? (
          <div className="mx-auto max-w-3xl saas-card p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                1. Add your document
              </h2>
              <p className="mt-1 text-sm text-[#20243A]/62 dark:text-white/62">
                Answers only use facts present in your document and will tell you clearly if something is not mentioned.
              </p>
            </div>

            <SourceInputPanel
              mode={mode}
              onModeChange={setMode}
              file={file}
              onFileChange={setFile}
              text={text}
              onTextChange={setText}
              fileLabel="Upload a PDF, DOCX, TXT, or image"
              textPlaceholder="Paste an article, contract, textbook chapter, or notes here…"
              onError={setError}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                  Answer Language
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
              <div className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3.5 text-sm text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleIngest}
              disabled={ingesting || (mode === 'file' ? !file : !text.trim())}
              className="btn-primary !py-3 !px-6 w-full sm:w-auto disabled:opacity-60"
            >
              {ingesting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{ingestStage || 'Preparing document…'}</span>
                </>
              ) : (
                <>
                  <FileSearch className="h-4 w-4" />
                  <span>Load Document &amp; Start Q&amp;A</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left Document Summary Sidebar */}
            <div className="lg:col-span-4 space-y-4">
              <div className="saas-card p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFE] dark:bg-[#6655E8]/22 text-[#6655E8]">
                      <BookOpen className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-sm font-bold text-[#20243A] dark:text-white">
                        {doc.title}
                      </h2>
                      <p className="text-xs text-[#20243A]/55 dark:text-white/55">
                        {doc.detectedLanguage} · {doc.pageCountLabel}
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-[#20243A]/75 dark:text-white/75">
                  {doc.summary}
                </p>

                <div className="pt-2 border-t border-[#20243A]/8 dark:border-white/10">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#20243A]/50 dark:text-white/50 mb-1.5">
                    Response Language
                  </label>
                  <select
                    value={targetLanguage}
                    onChange={(e) => setTargetLanguage(e.target.value)}
                    className="form-field !py-2 !text-xs"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.nativeLabel})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleResetDocument}
                  className="btn-secondary w-full !py-2 !text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Change Document</span>
                </button>
              </div>

              {doc.suggestedQuestions.length > 0 && (
                <div className="saas-card p-5 space-y-2.5">
                  <p className="text-xs font-semibold text-[#20243A]/70 dark:text-white/70 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#6655E8]" />
                    Suggested questions
                  </p>
                  <div className="space-y-1.5">
                    {doc.suggestedQuestions.map((sq, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={streaming}
                        onClick={() => void handleAsk(sq)}
                        className="w-full rounded-xl border border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] px-3 py-2 text-left text-xs font-medium text-[#20243A]/85 dark:text-white/85 hover:border-[#6655E8]/40 hover:bg-[#F0EEFE]/50 dark:hover:bg-[#6655E8]/15 transition cursor-pointer disabled:opacity-50"
                      >
                        {sq}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Conversation Area */}
            <div className="lg:col-span-8 flex flex-col saas-card overflow-hidden min-h-[540px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#20243A]/8 dark:border-white/10 px-5 py-3.5">
                <p className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                  Document Conversation
                </p>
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
                  <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center px-4">
                    <FileSearch className="h-9 w-9 text-[#6655E8]/60" />
                    <p className="mt-3 font-display text-base font-bold text-[#20243A] dark:text-white">
                      Your document is ready
                    </p>
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-[#20243A]/60 dark:text-white/60">
                      Ask any question below or click a suggested question on the left. Every answer cites the matching page or section.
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
                              <div>{renderWithCitations(m.content)}</div>
                              <div className="mt-2 flex items-center justify-end">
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
                              Checking the document…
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
                  void handleAsk();
                }}
                className="border-t border-[#20243A]/8 dark:border-white/10 p-4 flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask a question about this document…"
                  className="form-field flex-1"
                  disabled={streaming}
                />
                {streaming ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="btn-secondary !py-2.5 !px-4 !text-xs shrink-0"
                  >
                    <StopCircle className="h-4 w-4 text-red-500" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!question.trim()}
                    className="btn-primary !py-2.5 !px-4 !text-xs shrink-0 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    Ask
                  </button>
                )}
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
