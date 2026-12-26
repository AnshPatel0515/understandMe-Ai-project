import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';
import { getLanguageMeta } from '../lib/constants';

interface ListenToAnswerProps {
  text: string;
  language?: string;
  compact?: boolean;
  label?: string;
}

function chunkTextForSpeech(raw: string, maxLen = 200): string[] {
  const cleaned = raw
    .replace(/[#*_`>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const sentences = cleaned.match(/[^.!?।。！？]+[.!?।。！？]*/g) ?? [cleaned];
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    const piece = sentence.trim();
    if (!piece) continue;
    if ((current + ' ' + piece).trim().length <= maxLen) {
      current = (current + ' ' + piece).trim();
    } else {
      if (current) chunks.push(current);
      if (piece.length <= maxLen) {
        current = piece;
      } else {
        const words = piece.split(' ');
        let buf = '';
        for (const word of words) {
          if ((buf + ' ' + word).trim().length <= maxLen) {
            buf = (buf + ' ' + word).trim();
          } else {
            if (buf) chunks.push(buf);
            buf = word;
          }
        }
        current = buf;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function pickVoiceForLang(bcp47: string): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const target = bcp47.toLowerCase();
  const base = target.split('-')[0];
  return (
    voices.find((v) => v.lang.toLowerCase() === target) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(base)) ||
    null
  );
}

export function ListenToAnswer({
  text,
  language = 'English',
  compact = false,
  label = 'Listen',
}: ListenToAnswerProps) {
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [progress, setProgress] = useState(0);
  const [supported] = useState(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
  );
  const chunksRef = useRef<string[]>([]);
  const indexRef = useRef(0);
  const sessionRef = useRef(0);

  const stopSpeech = () => {
    sessionRef.current += 1;
    if (supported) {
      window.speechSynthesis.cancel();
    }
    setStatus('idle');
    setProgress(0);
    indexRef.current = 0;
  };

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    stopSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, language]);

  const speakFromIndex = (sessionId: number) => {
    if (!supported || sessionRef.current !== sessionId) return;
    const chunks = chunksRef.current;
    const idx = indexRef.current;
    if (idx >= chunks.length) {
      setStatus('idle');
      setProgress(100);
      window.setTimeout(() => setProgress(0), 600);
      return;
    }

    const langMeta = getLanguageMeta(language);
    const utterance = new SpeechSynthesisUtterance(chunks[idx]);
    utterance.lang = langMeta.bcp47;
    const matchedVoice = pickVoiceForLang(langMeta.bcp47);
    if (matchedVoice) utterance.voice = matchedVoice;
    utterance.rate = 0.98;

    utterance.onend = () => {
      if (sessionRef.current !== sessionId) return;
      indexRef.current += 1;
      setProgress(Math.round((indexRef.current / Math.max(chunks.length, 1)) * 100));
      speakFromIndex(sessionId);
    };

    utterance.onerror = () => {
      if (sessionRef.current !== sessionId) return;
      setStatus('idle');
      setProgress(0);
    };

    window.speechSynthesis.speak(utterance);
  };

  const handlePlayOrPause = () => {
    if (!supported || !text.trim()) return;

    if (status === 'playing') {
      window.speechSynthesis.pause();
      setStatus('paused');
      return;
    }

    if (status === 'paused') {
      window.speechSynthesis.resume();
      setStatus('playing');
      return;
    }

    window.speechSynthesis.cancel();
    chunksRef.current = chunkTextForSpeech(text);
    if (!chunksRef.current.length) return;
    indexRef.current = 0;
    const nextSession = sessionRef.current + 1;
    sessionRef.current = nextSession;
    setStatus('playing');
    setProgress(2);
    speakFromIndex(nextSession);
  };

  if (!supported || !text.trim()) {
    return null;
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] px-2.5 py-1.5 shadow-xs ${
        compact ? 'text-xs' : 'text-xs'
      }`}
      role="group"
      aria-label="Audio answer player"
    >
      <Volume2 className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA] shrink-0" />
      <button
        type="button"
        onClick={handlePlayOrPause}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-[#20243A] dark:text-white hover:bg-[#F0EEFE] dark:hover:bg-white/10 transition cursor-pointer"
        aria-label={status === 'playing' ? 'Pause audio' : 'Play audio'}
      >
        {status === 'playing' ? (
          <>
            <Pause className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
            <span>Pause</span>
          </>
        ) : (
          <>
            <Play className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
            <span>{status === 'paused' ? 'Resume' : label}</span>
          </>
        )}
      </button>

      {status !== 'idle' && (
        <>
          <div className="hidden sm:block h-1.5 w-14 overflow-hidden rounded-full bg-[#E8E9F1] dark:bg-white/15">
            <div
              className="h-full bg-gradient-to-r from-[#6655E8] to-[#8B7CF6] transition-all duration-300"
              style={{ width: `${Math.max(progress, 4)}%` }}
            />
          </div>
          <button
            type="button"
            onClick={stopSpeech}
            className="inline-flex items-center justify-center rounded-lg p-1 text-[#6B7280] dark:text-[#9EA3B8] hover:bg-[#F7F8FC] dark:hover:bg-white/10 hover:text-[#20243A] dark:hover:text-white transition cursor-pointer"
            aria-label="Stop audio"
            title="Stop"
          >
            <Square className="h-3 w-3 fill-current" />
          </button>
        </>
      )}
    </div>
  );
}
