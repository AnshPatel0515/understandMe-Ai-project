import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, FileText, Image as ImageIcon, Loader2, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  deleteExplanationRecord,
  listUserExplanations,
  toggleExplanationFavorite,
} from '../lib/db';
import { getStyleLabel } from '../lib/constants';
import { PageHeader } from '../components/PageHeader';
import type { SavedExplanationDoc } from '../types';

interface LibraryPageProps {
  onOpenSavedDoc: (doc: SavedExplanationDoc) => void;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
}

export function LibraryPage({ onOpenSavedDoc, onOpenAuth }: LibraryPageProps) {
  const { user, authReady } = useAuth();
  const [items, setItems] = useState<SavedExplanationDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'favorites' | 'document' | 'image'>('all');

  useEffect(() => {
    if (!authReady || !user) {
      setItems([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    listUserExplanations(user.uid)
      .then((docs) => {
        if (!cancelled) setItems(docs);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (filterMode === 'favorites' && !item.isFavorite) return false;
      if (filterMode === 'document' && item.kind !== 'document' && item.kind !== 'text') return false;
      if (filterMode === 'image' && item.kind !== 'image') return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.targetLanguage.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [items, filterMode, searchQuery]);

  const handleToggleFav = async (item: SavedExplanationDoc) => {
    if (!user) return;
    const next = !item.isFavorite;
    await toggleExplanationFavorite(user.uid, item.id, next);
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, isFavorite: next } : x)));
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    await deleteExplanationRecord(user.uid, id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="My Library"
        title="Your saved explanations."
        subtitle="Search, revisit, bookmark, or delete explanations you chose to save to your private account."
        actions={
          <Link to="/explainer" className="btn-primary">
            New Explanation
          </Link>
        }
      />

      <section className="page-container py-12 lg:py-16">
        {!authReady ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-6 w-6 animate-spin text-[#6655E8]" />
          </div>
        ) : !user ? (
          <div className="saas-card mx-auto max-w-xl p-10 text-center space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
              Sign in to access My Library
            </h2>
            <p className="text-sm text-[#20243A]/68 dark:text-white/68">
              Saved documents and favorites are kept private to your account.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="btn-primary"
              >
                Sign In
              </button>
              <Link to="/explainer" className="btn-secondary">
                Open Explainer
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="mobile-scroll-x flex w-full sm:w-fit gap-1 rounded-xl bg-white dark:bg-[#202235] border border-[#20243A]/8 dark:border-white/10 p-1">
                {(['all', 'favorites', 'document', 'image'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilterMode(tab)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                      filterMode === tab
                        ? 'bg-[#6655E8] text-white'
                        : 'text-[#20243A]/68 dark:text-white/68 hover:text-[#20243A] dark:hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#20243A]/45 dark:text-white/45" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search saved library…"
                  className="form-field !pl-10"
                />
              </div>
            </div>

            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-[#6655E8]" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="saas-card p-12 text-center space-y-4">
                <p className="text-sm text-[#20243A]/68 dark:text-white/68">
                  {items.length === 0
                    ? 'You have no saved explanations yet. Check the save option in Document Explainer to keep one here.'
                    : 'No saved explanations matched your search or filter.'}
                </p>
                {items.length === 0 && (
                  <Link to="/explainer" className="btn-primary inline-flex">
                    Explain Your First Document
                  </Link>
                )}
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {filtered.map((item) => (
                  <div key={item.id} className="saas-card p-6 flex flex-col justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => onOpenSavedDoc(item)}
                      className="text-left space-y-3 cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0EEFE] dark:bg-[#6655E8]/22 text-[#6655E8]">
                          {item.kind === 'image' ? (
                            <ImageIcon className="h-5 w-5" />
                          ) : (
                            <FileText className="h-5 w-5" />
                          )}
                        </div>
                        <span className="text-xs text-[#20243A]/55 dark:text-white/55">
                          {item.targetLanguage}
                        </span>
                      </div>
                      <div>
                        <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white group-hover:text-[#6655E8] line-clamp-2">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs text-[#20243A]/55 dark:text-white/55 truncate">
                          {item.fileName} · {getStyleLabel(item.style)}
                        </p>
                        <p className="mt-2.5 text-sm text-[#20243A]/72 dark:text-white/72 line-clamp-3 leading-relaxed">
                          {item.summary}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center justify-between border-t border-[#20243A]/8 dark:border-white/10 pt-3">
                      <button
                        type="button"
                        onClick={() => onOpenSavedDoc(item)}
                        className="text-xs font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline cursor-pointer"
                      >
                        Open
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleToggleFav(item)}
                          aria-label={item.isFavorite ? 'Remove favorite' : 'Add favorite'}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
                            item.isFavorite
                              ? 'text-[#6655E8] bg-[#F0EEFE] dark:bg-[#6655E8]/22'
                              : 'text-[#20243A]/45 dark:text-white/45 hover:bg-black/5 dark:hover:bg-white/10'
                          }`}
                        >
                          <Bookmark className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          aria-label="Delete saved explanation"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/35 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
