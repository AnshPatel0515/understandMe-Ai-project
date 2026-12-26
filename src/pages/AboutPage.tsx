import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Eye, Globe2, Lock, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { GENERATED_IMAGES } from '../lib/constants';

const PRINCIPLES = [
  {
    icon: Eye,
    title: 'Plain Language First',
    desc: 'We design every screen for clarity over jargon—so someone reading a medical form, lease, or textbook for the first time feels confident immediately.',
  },
  {
    icon: Globe2,
    title: 'Truly Multilingual',
    desc: 'Knowledge should not require fluency in a single language. Understanding adapts to 12 languages including right-to-left scripts and device voice playback.',
  },
  {
    icon: Lock,
    title: 'Consent-First Privacy',
    desc: 'Uploaded files are processed transiently by default with store: false on the AI API. Summaries are saved to your dashboard only when you opt in.',
  },
  {
    icon: ShieldCheck,
    title: 'Grounded Honesty',
    desc: 'Our prompts keep explanations tied strictly to the source document, call out uncertainty explicitly, and never pretend to replace licensed professionals.',
  },
];

export function AboutPage() {
  const [studioImgError, setStudioImgError] = useState(false);

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Our Mission"
        title="Don’t just read it. Understand it."
        subtitle="UnderstandMe exists to remove the friction between complicated information and everyday human understanding—across languages, reading levels, and devices."
        actions={
          <>
            <Link to="/explainer" className="btn-primary w-full sm:w-auto">
              Try UnderstandMe Free
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/contact" className="btn-secondary w-full sm:w-auto">
              Contact Our Team
            </Link>
          </>
        }
      />

      <section className="page-container py-12 sm:py-16 lg:py-24">
        <div className="grid items-center gap-8 lg:gap-12 lg:grid-cols-12">
          <div className="order-2 lg:order-1 lg:col-span-6 space-y-5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
              Important information shouldn’t feel intimidating.
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
              Every day, people navigate insurance letters, school notices, workplace policies,
              technical diagrams, and government forms filled with dense vocabulary—often in a
              second language.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
              UnderstandMe turns those moments into calm, structured learning. Upload a file or
              photo, pick the language you think in, and move cleanly through a quick summary, key
              factual details, step-by-step guidance, difficult word definitions, and grounded Q&A.
            </p>
          </div>
          <div className="order-1 lg:order-2 lg:col-span-6 overflow-hidden rounded-2xl sm:rounded-3xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F0EEFE]/50 dark:bg-[#202235]">
            {!studioImgError ? (
              <img
                src={GENERATED_IMAGES.missionStudio}
                alt="UnderstandMe design and engineering studio workspace"
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                onError={() => setStudioImgError(true)}
                className="aspect-[16/9] w-full object-cover"
              />
            ) : (
              <div className="aspect-[16/9] w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F0EEFE] via-[#F7F8FC] to-white p-8 text-center dark:from-[#262348] dark:via-[#202235] dark:to-[#151622]">
                <Globe2 className="h-10 w-10 text-[#6655E8] dark:text-[#A599FA]" />
                <p className="mt-3 font-display text-lg font-bold text-[#20243A] dark:text-white">
                  UnderstandMe Studio
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="border-y border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#191B2B] py-16 lg:py-24">
        <div className="page-container">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
              Principles we build by
            </h2>
          </div>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPLES.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="saas-card p-6">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F0EEFE] dark:bg-[#6655E8]/20 text-[#6655E8] dark:text-[#A599FA]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-5 font-display text-lg font-bold text-[#20243A] dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="page-container py-16 lg:py-20">
        <div className="rounded-3xl bg-[#202235] border border-[#2D3048] p-8 sm:p-12 text-white flex flex-col gap-6 md:flex-row md:items-center md:justify-between shadow-lg">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Ready to make something complex simple?
            </h2>
            <p className="mt-2 text-sm sm:text-base text-white/75">
              Start free with Document Explainer or Image Explainer—no payment required.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link to="/explainer" className="btn-primary">
              Start Understanding
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/features" className="btn-ghost-dark">
              Explore Features
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
