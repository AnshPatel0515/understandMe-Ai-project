import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Search, Star } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ToolIcon } from '../components/ToolIcon';
import { NAV_TOOL_CATEGORIES, type NavToolItem } from '../lib/routes';
import {
  getFavoriteTools,
  getRecentTools,
  subscribeToolActivity,
  toggleFavoriteTool,
} from '../lib/toolActivity';
import type { HistoryToolKey } from '../types';

type CategoryFilter = 'all' | 'understand' | 'create' | 'learn' | 'manage' | 'favorites';

export function FeaturesPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [favorites, setFavorites] = useState<HistoryToolKey[]>(() => getFavoriteTools());
  const [recents, setRecents] = useState<HistoryToolKey[]>(() => getRecentTools());

  useEffect(() => {
    return subscribeToolActivity(() => {
      setFavorites(getFavoriteTools());
      setRecents(getRecentTools());
    });
  }, []);

  const allItems = useMemo(() => {
    return NAV_TOOL_CATEGORIES.flatMap((cat) =>
      cat.items.map((item) => ({ ...item, categoryId: cat.id, categoryTitle: cat.title })),
    );
  }, []);

  const recentItems = useMemo(() => {
    const byKey = new Map(allItems.filter((i) => i.toolKey).map((i) => [i.toolKey!, i]));
    return recents.map((k) => byKey.get(k)).filter(Boolean) as Array<
      NavToolItem & { categoryId: string; categoryTitle: string }
    >;
  }, [allItems, recents]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((item) => {
      if (category === 'favorites') {
        if (!item.toolKey || !favorites.includes(item.toolKey as HistoryToolKey)) return false;
      } else if (category !== 'all' && item.categoryId !== category) {
        return false;
      }
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.categoryTitle.toLowerCase().includes(q)
      );
    });
  }, [allItems, category, favorites, query]);

  const tabs: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: 'All Tools' },
    { id: 'favorites', label: `Favorites (${favorites.length})` },
    { id: 'understand', label: 'Understand' },
    { id: 'create', label: 'Create' },
    { id: 'learn', label: 'Learn' },
    { id: 'manage', label: 'Manage' },
  ];

  return (
    <div className="pb-20">
      <PageHeader
        eyebrow="AI TOOLS DIRECTORY"
        title="Every Tool to Understand, Learn & Create"
        subtitle="Search across all UnderstandMe tools, filter by category, star your favorites, and jump right back into recent workflows."
      />

      <div className="page-container mt-8 space-y-6">
        {/* Search & Category Filter */}
        <div className="rounded-2xl border border-[#E8E9F1] bg-white p-4 sm:p-5 space-y-4 dark:border-[#2D3048] dark:bg-[#202235]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B7280]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools (e.g., PDF, Math, YouTube, Fact Checker, Resume, Gujarati)…"
              className="form-field !pl-10"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  category === tab.id
                    ? 'bg-[#6655E8] text-white'
                    : 'bg-[#F7F8FC] text-[#4B5268] hover:bg-[#F0EEFE] hover:text-[#6655E8] dark:bg-[#151622] dark:text-[#C5C9DC] dark:hover:bg-[#272A40]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Recently Used */}
        {recentItems.length > 0 && !query.trim() && category === 'all' && (
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#6655E8] dark:text-[#A599FA] inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              Recently Used
            </p>
            <div className="flex flex-wrap gap-2">
              {recentItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#E8E9F1] bg-white px-3 py-2 text-xs font-semibold text-[#20243A] hover:border-[#6655E8]/45 hover:text-[#6655E8] dark:border-[#2D3048] dark:bg-[#202235] dark:text-white transition-colors"
                >
                  <ToolIcon path={item.to} className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Tool Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#E8E9F1] bg-white p-10 text-center text-sm text-[#6B7280] dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#9EA3B8]">
            No matching tools found. Try a different search or category.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((item) => {
              const isFav = Boolean(item.toolKey && favorites.includes(item.toolKey as HistoryToolKey));
              return (
                <div
                  key={item.to}
                  className="saas-card saas-card-interactive p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/20 dark:text-[#A599FA]">
                        <ToolIcon path={item.to} className="h-4 w-4" />
                      </div>
                      {item.toolKey && (
                        <button
                          type="button"
                          onClick={() => setFavorites(toggleFavoriteTool(item.toolKey as HistoryToolKey))}
                          aria-label={isFav ? `Remove ${item.label} from favorites` : `Add ${item.label} to favorites`}
                          className="p-1.5 rounded-lg hover:bg-[#F7F8FC] dark:hover:bg-[#272A40] cursor-pointer"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              isFav ? 'fill-amber-400 text-amber-400' : 'text-[#6B7280]/60 dark:text-[#9EA3B8]/60'
                            }`}
                          />
                        </button>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6B7280] dark:text-[#9EA3B8]">
                        {item.categoryTitle}
                      </p>
                      <h2 className="mt-0.5 font-display text-[15px] font-bold text-[#20243A] dark:text-white">
                        {item.label}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  <Link
                    to={item.to}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline w-fit"
                  >
                    Open Tool
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
