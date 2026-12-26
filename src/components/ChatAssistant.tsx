import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, MessageCircle, AlertCircle, Globe2 } from 'lucide-react';
import { streamChatReply } from '../lib/api';
import { LANGUAGES } from '../lib/constants';
import type { ChatMessage, ExplanationResult } from '../types';

interface ChatAssistantProps {
  result: ExplanationResult;
  targetLanguage: string;
  onLanguageChange: (lang: string) => void;
  messages: ChatMessage[];
  onMessagesChange: (next: ChatMessage[]) => void;
  textSizeClass?: string;
}

export function ChatAssistant({
  result,
  targetLanguage,
  onLanguageChange,
  messages,
  onMessagesChange,
  textSizeClass = 'text-[15px]',
}: ChatAssistantProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingReply, setStreamingReply] = useState('');
  const [error, setError] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, streamingReply, loading]);

  const quickPrompts =
    result.followUpSuggestions.length > 0
      ? result.followUpSuggestions.slice(0, 4)
      : [
          'Explain this in even simpler words',
          'Give me a real-life example',
          'What are the most important dates or rules?',
          'Is there anything I should double-check?',
        ];

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;
    setError('');
    setInput('');
    setStreamingReply('');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      language: targetLanguage,
      timestamp: Date.now(),
    };
    const nextWithUser = [...messages, userMsg];
    onMessagesChange(nextWithUser);
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';

    try {
      await streamChatReply(
        {
          question: trimmed,
          targetLanguage,
          documentContext: {
            title: result.title,
            summary: result.summary,
            explanation: result.explanation,
            extractedText: result.extractedText,
            importantPoints: result.importantPoints,
            sourceReferences: result.sourceReferences,
          },
          history: messages,
        },
        (chunk) => {
          accumulated += chunk;
          setStreamingReply(accumulated);
        },
        controller.signal,
      );

      if (!controller.signal.aborted && accumulated.trim()) {
        const assistantMsg: ChatMessage = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: accumulated,
          language: targetLanguage,
          timestamp: Date.now(),
        };
        onMessagesChange([...nextWithUser, assistantMsg]);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (accumulated.trim()) {
        onMessagesChange([
          ...nextWithUser,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: accumulated,
            language: targetLanguage,
            timestamp: Date.now(),
          },
        ]);
      }
      setError(err instanceof Error ? err.message : 'Unable to reply right now.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setStreamingReply('');
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E9F1] dark:border-[#2D3048] px-6 py-5 sm:px-7">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0EEFE] dark:bg-[#6655E8]/20 text-[#6655E8] dark:text-[#A599FA]">
            <MessageCircle className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold tracking-tight text-[#20243A] dark:text-white">
              Still have questions?
            </h3>
            <p className="mt-0.5 text-sm text-[#6B7280] dark:text-[#9EA3B8]">
              Ask anything about your document. I&apos;ll explain it simply.
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] px-3 py-2 text-xs text-[#20243A] dark:text-[#D5D8E6]">
          <Globe2 className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
          <select
            aria-label="Chat reply language"
            value={targetLanguage}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="bg-transparent font-medium text-[#20243A] dark:text-white focus:outline-none"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} className="bg-white dark:bg-[#202235]">
                {l.label} ({l.nativeLabel})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Chat Messages */}
      <div
        ref={scrollContainerRef}
        className="min-h-[280px] max-h-[500px] flex-1 overflow-y-auto px-6 py-6 sm:px-7 space-y-4 um-scroll"
      >
        {messages.length === 0 && !loading ? (
          <div className="space-y-5 py-2">
            <p className="max-w-xl text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
              Every answer stays grounded in your uploaded document. If a detail is not in the
              source, I will clearly tell you instead of guessing.
            </p>
            <div>
              <p className="mb-2.5 text-xs font-semibold text-[#6B7280] dark:text-[#9EA3B8]">
                Suggested questions
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    className="rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3 text-left text-sm font-medium text-[#20243A] dark:text-white transition-all hover:border-[#6655E8]/45 hover:bg-[#F0EEFE]/70 dark:hover:bg-[#6655E8]/15 cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3.5 leading-relaxed whitespace-pre-wrap ${textSizeClass} ${
                  m.role === 'user'
                    ? 'bg-[#6655E8] text-white shadow-xs'
                    : 'bg-[#F7F8FC] dark:bg-[#191B2B] text-[#20243A] dark:text-[#F3F4FA] border border-[#E8E9F1] dark:border-[#2D3048]'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex justify-start">
            {streamingReply ? (
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3.5 leading-relaxed whitespace-pre-wrap ${textSizeClass} bg-[#F7F8FC] dark:bg-[#191B2B] text-[#20243A] dark:text-[#F3F4FA] border border-[#E8E9F1] dark:border-[#2D3048]`}
              >
                {streamingReply}
                <span
                  aria-hidden="true"
                  className="ml-0.5 inline-block h-4 w-[2px] align-middle bg-[#6655E8] animate-pulse"
                />
              </div>
            ) : (
              <div
                role="status"
                aria-label="Assistant is typing"
                className="inline-flex items-center gap-1.5 rounded-2xl bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3.5 border border-[#E8E9F1] dark:border-[#2D3048]"
              >
                <span className="h-2 w-2 rounded-full bg-[#6655E8] animate-bounce [animation-delay:0ms]" />
                <span className="h-2 w-2 rounded-full bg-[#8B7CF6] animate-bounce [animation-delay:150ms]" />
                <span className="h-2 w-2 rounded-full bg-[#A599FA] animate-bounce [animation-delay:300ms]" />
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-[#DC4545]/8 dark:bg-[#DC4545]/15 border border-[#DC4545]/25 p-3.5 text-sm text-[#DC4545] dark:text-[#FCA5A5]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Input bar */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2.5 border-t border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC]/70 dark:bg-[#191B2B]/70 px-4 py-3.5 sm:px-6"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Type your question in ${targetLanguage}…`}
          disabled={loading}
          className="form-field flex-1 rounded-xl px-4 py-2.5 text-sm disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="btn-primary h-10 rounded-xl px-4 text-sm disabled:opacity-50 shrink-0"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
