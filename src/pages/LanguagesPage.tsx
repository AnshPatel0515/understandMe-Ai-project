import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Globe2, Search, Volume2 } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { LANGUAGES } from '../lib/constants';
import { routeToPath } from '../lib/routes';

const LANGUAGE_REGIONS: Record<string, string> = {
  English: 'Global · LTR',
  Gujarati: 'India · LTR',
  Hindi: 'India · LTR',
  Spanish: 'Europe & Americas · LTR',
  French: 'Europe & Africa · LTR',
  German: 'Europe · LTR',
  Arabic: 'Middle East & North Africa · RTL',
  Portuguese: 'Americas & Europe · LTR',
  Chinese: 'East Asia · LTR',
  Japanese: 'East Asia · LTR',
  Korean: 'East Asia · LTR',
  Tamil: 'South Asia · LTR',
};

export function LanguagesPage() {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LANGUAGES;
    return LANGUAGES.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        l.nativeLabel.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Multilingual Reading"
        title="Choose the language that feels like home."
        subtitle="Select any supported language below to open the Document Explainer with your preferred output language ready right away."
        actions={
          <Link to="/explainer" className="btn-primary">
            Open Explainer
            <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      <section className="page-container py-14 lg:py-20 space-y-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#20243A] dark:text-white">
              12 supported languages
            </h2>
            <p className="mt-1 text-sm text-[#20243A]/65 dark:text-white/65">
              Click any card to jump directly into the explainer preselected for that language.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#20243A]/45 dark:text-white/45" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search language…"
              aria-label="Search languages"
              className="form-field !pl-10"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="saas-card p-12 text-center">
            <p className="text-sm text-[#20243A]/68 dark:text-white/68">
              No languages matched “{query}”.
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="btn-secondary mt-4 !py-2 !px-4 !text-xs"
            >
              Show all languages
            </button>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((lang) => (
              <Link
                key={lang.code}
                to={routeToPath('explainer', { lang: lang.code })}
                className="saas-card saas-card-interactive group flex flex-col justify-between p-6"
                dir={lang.dir ?? 'ltr'}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0EEFE] dark:bg-[#6655E8]/22 text-[#6655E8] dark:text-[#A599FA]">
                      <Globe2 className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-[11px] font-medium text-[#20243A]/45 dark:text-white/45 tabular-nums">
                      {lang.bcp47}
                    </span>
                  </div>

                  <h3 className="mt-5 font-display text-2xl font-bold text-[#20243A] dark:text-white group-hover:text-[#6655E8] transition-colors">
                    {lang.nativeLabel}
                  </h3>
                  <p className="mt-1 text-sm font-medium text-[#20243A]/72 dark:text-white/72">
                    {lang.label}
                  </p>
                  <p className="mt-1 text-xs text-[#20243A]/52 dark:text-white/52">
                    {LANGUAGE_REGIONS[lang.code] ?? 'Global · LTR'}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[#20243A]/8 dark:border-white/10 pt-4 text-xs font-semibold text-[#6655E8] dark:text-[#A599FA]">
                  <span className="inline-flex items-center gap-1.5">
                    <Volume2 className="h-3.5 w-3.5" />
                    Explain in {lang.code}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            ))}
          </div>
        )}

        <div className="saas-card p-7 sm:p-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
              Need to explain an image or screenshot instead?
            </h3>
            <p className="mt-1 text-sm text-[#20243A]/68 dark:text-white/68">
              Our Image Explainer supports the same 12 languages with automatic text extraction.
            </p>
          </div>
          <Link to="/image" className="btn-secondary shrink-0">
            Open Image Explainer
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
