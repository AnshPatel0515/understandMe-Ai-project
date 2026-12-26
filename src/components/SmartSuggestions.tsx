import { useNavigate } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';

export interface SuggestionChatContext {
  title: string;
  summary?: string;
  explanation?: string;
  extractedText?: string;
}

interface SmartSuggestionsProps {
  suggestions: string[];
  onSelect?: (question: string) => void;
  chatContext?: SuggestionChatContext;
  title?: string;
  disabled?: boolean;
}

export function SmartSuggestions({
  suggestions,
  onSelect,
  chatContext,
  title = 'Smart Follow-Up Suggestions',
  disabled = false,
}: SmartSuggestionsProps) {
  const navigate = useNavigate();
  const cleanSuggestions = suggestions.map((s) => s.trim()).filter(Boolean).slice(0, 5);

  if (cleanSuggestions.length === 0) return null;

  const handleClick = (question: string) => {
    if (disabled) return;
    if (onSelect) {
      onSelect(question);
      return;
    }
    navigate('/chat', {
      state: {
        question,
        context: chatContext,
      },
    });
  };

  return (
    <div className="rounded-2xl border border-[#6655E8]/18 dark:border-[#6655E8]/30 bg-gradient-to-br from-[#F0EEFE]/70 via-white to-[#F7F8FC] dark:from-[#202235] dark:via-[#202235] dark:to-[#191B2B] p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#6655E8] dark:text-[#A599FA]">
        <Sparkles className="h-3.5 w-3.5" />
        <span>{title}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {cleanSuggestions.map((question, idx) => (
          <button
            key={`${question}-${idx}`}
            type="button"
            disabled={disabled}
            onClick={() => handleClick(question)}
            className="group inline-flex items-center gap-1.5 rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#151622]/70 px-3.5 py-2 text-left text-xs font-medium text-[#20243A] dark:text-[#F3F4FA] shadow-xs transition hover:border-[#6655E8]/50 hover:bg-[#F0EEFE]/60 dark:hover:bg-[#6655E8]/20 hover:text-[#6655E8] dark:hover:text-[#A599FA] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <span>{question}</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#9EA3B8] transition group-hover:translate-x-0.5 group-hover:text-[#6655E8] dark:group-hover:text-[#A599FA] shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}
