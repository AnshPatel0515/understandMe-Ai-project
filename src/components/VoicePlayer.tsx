import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';
import { getLanguageMeta } from '../lib/constants';

interface VoicePlayerProps {
  text: string;
  targetLanguage: string;
}

export function VoicePlayer({ text, targetLanguage }: VoicePlayerProps) {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [rate, setRate] = useState<number>(1);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');

  const langMeta = useMemo(() => getLanguageMeta(targetLanguage), [targetLanguage]);

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      const langPrefix = langMeta.bcp47.split('-')[0].toLowerCase();
      const exact = list.find((v) => v.lang.toLowerCase() === langMeta.bcp47.toLowerCase());
      const partial = list.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
      const picked = exact ?? partial ?? list[0];
      if (picked) setSelectedVoiceURI(picked.voiceURI);
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [supported, langMeta.bcp47]);

  const matchingVoices = useMemo(() => {
    const prefix = langMeta.bcp47.split('-')[0].toLowerCase();
    const matches = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
    return matches;
  }, [voices, langMeta.bcp47]);

  const handlePlay = () => {
    if (!supported || !text.trim()) return;
    if (status === 'paused') {
      window.speechSynthesis.resume();
      setStatus('playing');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = langMeta.bcp47;
    utterance.rate = rate;
    const chosen = voices.find((v) => v.voiceURI === selectedVoiceURI);
    if (chosen) utterance.voice = chosen;
    utterance.onend = () => setStatus('idle');
    utterance.onerror = () => setStatus('idle');
    window.speechSynthesis.speak(utterance);
    setStatus('playing');
  };

  const handlePause = () => {
    if (!supported) return;
    window.speechSynthesis.pause();
    setStatus('paused');
  };

  const handleStop = () => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setStatus('idle');
  };

  if (!supported) {
    return (
      <div className="rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] px-4 py-3 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
        Voice playback is not supported in this browser.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#20243A] dark:text-white">
          <Volume2 className="h-4 w-4 text-[#6655E8] dark:text-[#A599FA]" />
          <span>Listen to explanation</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status === 'playing' ? (
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6655E8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5544D6] transition-colors cursor-pointer"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePlay}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6655E8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5544D6] transition-colors cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {status === 'paused' ? 'Resume' : 'Play'}
            </button>
          )}

          {status !== 'idle' && (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E9F1] dark:border-[#2D3048] px-3 py-2 text-xs font-medium text-[#20243A] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Square className="h-3 w-3" />
              Stop
            </button>
          )}

          <select
            aria-label="Speech speed"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="rounded-lg border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] px-2.5 py-2 text-xs font-medium text-[#20243A] dark:text-white tabular-nums"
          >
            <option value={0.75}>0.75x</option>
            <option value={1}>1.0x</option>
            <option value={1.25}>1.25x</option>
            <option value={1.5}>1.5x</option>
          </select>

          {voices.length > 0 && (
            <select
              aria-label="Voice selection"
              value={selectedVoiceURI}
              onChange={(e) => setSelectedVoiceURI(e.target.value)}
              className="max-w-[210px] truncate rounded-lg border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] px-2.5 py-2 text-xs text-[#20243A] dark:text-white"
            >
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {voices.length > 0 && matchingVoices.length === 0 && (
        <p className="mt-2.5 text-xs text-amber-700 dark:text-amber-300">
          Your device does not currently list a built-in voice for {targetLanguage} ({langMeta.bcp47}).
          Playback will use the selected browser voice.
        </p>
      )}
    </div>
  );
}
