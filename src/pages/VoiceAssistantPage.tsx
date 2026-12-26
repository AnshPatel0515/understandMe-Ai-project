import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  Send,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ListenToAnswer } from '../components/ListenToAnswer';
import { getLanguageMeta, LANGUAGES } from '../lib/constants';
import { streamVoiceAssistant } from '../lib/toolsApi';

interface VoiceMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function VoiceAssistantPage(_props: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const [language, setLanguage] = useState('English');
  const [messages, setMessages] = useState<VoiceMessage[]>([]);
  const [input, setInput] = useState('');
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [speechSupported, setSpeechSupported] = useState(true);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      recRef.current?.stop();
      abortRef.current?.abort();
      window.speechSynthesis?.cancel();
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const speakText = (text: string) => {
    if (!autoSpeak || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[#*_`]+/g, ' '));
    const meta = getLanguageMeta(language);
    utter.lang = meta.bcp47;
    utter.rate = 1;
    window.speechSynthesis.speak(utter);
  };

  const sendMessage = async (rawText: string) => {
    const prompt = rawText.trim();
    if (!prompt || loading) return;
    setError('');
    setInput('');
    setInterim('');

    const userMsg: VoiceMessage = { id: `u_${Date.now()}`, role: 'user', content: prompt };
    const assistantId = `a_${Date.now() + 1}`;
    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, { id: assistantId, role: 'assistant', content: '' }]);
    setLoading(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const fullReply = await streamVoiceAssistant(
        {
          question: prompt,
          targetLanguage: language,
          history: messages.map((m) => ({ role: m.role, content: m.content })),
        },
        (chunk) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
          );
        },
        controller.signal,
      );
      if (fullReply.trim()) speakText(fullReply);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Could not get a voice reply. Please try again.');
      setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.content.trim().length > 0));
    } finally {
      setLoading(false);
    }
  };

  const toggleListening = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechSupported(false);
      setError('Voice recognition is not supported in this browser. You can still type your question below.');
      return;
    }
    setError('');
    window.speechSynthesis?.cancel();
    try {
      const rec = new Ctor();
      rec.lang = getLanguageMeta(language).bcp47;
      rec.interimResults = true;
      rec.continuous = false;

      let finalCaptured = '';
      rec.onresult = (event) => {
        let temp = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalCaptured += (finalCaptured ? ' ' : '') + chunk;
          } else {
            temp += chunk;
          }
        }
        setInterim(temp);
        if (finalCaptured) setInput((prev) => `${prev ? prev + ' ' : ''}${finalCaptured}`.trim());
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          setError('Microphone permission was denied. Please allow mic access in your browser or type your question.');
        } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
          setError(`Speech recognition error (${e.error || 'unknown'}). Please try again or type instead.`);
        }
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
        setInterim('');
        const spoken = finalCaptured.trim();
        if (spoken) void sendMessage(spoken);
      };
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setError('Could not start the microphone. Check permissions or type your question below.');
      setListening(false);
    }
  };

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="VOICE AI ASSISTANT"
        title="Speak. Listen. Understand."
        subtitle="Ask questions hands-free using your microphone or keyboard and hear instant, concise replies in your language."
      />

      <div className="page-container mt-8 max-w-4xl space-y-5">
        <div className="saas-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-[#20243A]/70 dark:text-white/70">
              Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="form-field !w-auto !py-1.5 !text-sm"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.label}>
                  {l.label} ({l.nativeLabel})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) window.speechSynthesis?.cancel();
                setAutoSpeak((v) => !v);
              }}
              className="btn-secondary !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5"
            >
              {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {autoSpeak ? 'Auto-speak On' : 'Auto-speak Off'}
            </button>
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                window.speechSynthesis?.cancel();
                setMessages([]);
                setError('');
              }}
              className="btn-secondary !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        {!speechSupported && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
            Browser microphone speech recognition is unavailable here. Type your question below — spoken playback (TTS) still works where supported.
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="saas-card p-5 sm:p-6 min-h-[340px] max-h-[520px] overflow-y-auto space-y-4">
          {messages.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#6655E8]/12 text-[#6655E8]">
                <Mic className="h-7 w-7" />
              </div>
              <p className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                Tap the microphone or type a question
              </p>
              <p className="text-sm text-[#20243A]/60 dark:text-white/60 max-w-md mx-auto">
                Replies stream immediately and are kept concise so they are easy to listen to in {language}.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#6655E8] text-white'
                      : 'bg-[#F3F4FA] dark:bg-[#2A2D45] text-[#20243A] dark:text-white'
                  }`}
                >
                  {msg.content || (loading ? 'Thinking…' : '')}
                  {msg.role === 'assistant' && msg.content && (
                    <div className="mt-2 pt-2 border-t border-current/10">
                      <ListenToAnswer text={msg.content} language={language} compact label="Replay" />
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        <div className="saas-card p-4 space-y-3">
          {listening && (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#6655E8]">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
              Listening in {language}… {interim ? `"${interim}"` : 'Speak now'}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-2.5"
          >
            <button
              type="button"
              onClick={toggleListening}
              aria-label={listening ? 'Stop microphone' : 'Start microphone'}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                listening
                  ? 'bg-red-500 text-white hover:bg-red-600'
                  : 'bg-[#6655E8] text-white hover:bg-[#6644F5]'
              }`}
            >
              {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask anything in ${language}…`}
              className="form-field flex-1"
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="btn-primary !py-2.5 !px-4 inline-flex items-center gap-1.5"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
