import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Search, X } from 'lucide-react';
import { NAV_TOOL_CATEGORIES } from '../lib/routes';
import { ToolIcon } from './ToolIcon';

interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
}

const EXTRA_ROUTES = [
  { label: 'Home', to: '/', description: 'UnderstandMe landing page', group: 'PAGES' },
  { label: 'All Features', to: '/features', description: 'Browse every AI tool', group: 'PAGES' },
  { label: 'Supported Languages', to: '/languages', description: '12+ multilingual outputs', group: 'PAGES' },
  { label: 'Pricing & Plans', to: '/pricing', description: 'Free trial, Basic, Pro & Yearly', group: 'PAGES' },
];

export function CommandSearchModal({ open, onClose }: CommandSearchModalProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allItems = useMemo(() => {
    const toolItems = NAV_TOOL_CATEGORIES.flatMap((cat) =>
      cat.items.map((item) => ({
        label: item.label,
        to: item.to,
        description: item.description,
        group: cat.title,
      })),
    );
    return [...toolItems, ...EXTRA_ROUTES];
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 14);
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    );
  }, [allItems, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (results.length === 0 ? 0 : (prev + 1) % results.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          results.length === 0 ? 0 : (prev - 1 + results.length) % results.length,
        );
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        navigate(results[activeIndex].to);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, results, activeIndex, navigate, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#151622]/55 px-4 pt-[12vh] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Search tools and pages"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E8E9F1] bg-white shadow-2xl dark:border-[#2E314A] dark:bg-[#202235]">
        <div className="flex items-center gap-3 border-b border-[#E8E9F1] px-4 py-3.5 dark:border-[#2E314A]">
          <Search className="h-4 w-4 shrink-0 text-[#6655E8] dark:text-[#A599FA]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search AI tools, documents, study mode, quiz, math…"
            className="w-full bg-transparent text-sm text-[#20243A] placeholder:text-[#6B7280] focus:outline-none dark:text-[#F3F4FA] dark:placeholder:text-[#9EA3B8]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4FA] hover:text-[#20243A] dark:text-[#9EA3B8] dark:hover:bg-[#2A2D45] dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="um-scroll max-h-[60vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-[#6B7280] dark:text-[#9EA3B8]">
              No matching tools found for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="space-y-0.5">
              {results.map((item, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={item.to}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      navigate(item.to);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F0EEFE] text-[#20243A] dark:bg-[#6655E8]/20 dark:text-white'
                        : 'text-[#20243A] hover:bg-[#F7F8FC] dark:text-[#E2E4F0] dark:hover:bg-[#272A40]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          active
                            ? 'bg-[#6655E8] text-white'
                            : 'bg-[#F7F8FC] text-[#6B7280] dark:bg-[#151622] dark:text-[#9EA3B8]'
                        }`}
                      >
                        <ToolIcon path={item.to} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{item.label}</p>
                        <p className="truncate text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden text-[10px] font-semibold tracking-wider text-[#6B7280] sm:inline dark:text-[#9EA3B8]">
                        {item.group}
                      </span>
                      <ArrowRight
                        className={`h-3.5 w-3.5 transition-opacity ${
                          active ? 'opacity-100 text-[#6655E8] dark:text-[#A599FA]' : 'opacity-0'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#E8E9F1] bg-[#F7F8FC] px-4 py-2 text-[11px] text-[#6B7280] dark:border-[#2E314A] dark:bg-[#1A1C2C] dark:text-[#9EA3B8]">
          <span>Use ↑ ↓ arrows to navigate, Enter to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
