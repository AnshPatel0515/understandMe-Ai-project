import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Compass } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="page-container py-24 sm:py-32">
      <div className="mx-auto max-w-xl text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-[#6655E8]/18 to-[#8B7CF6]/18 text-[#6655E8] dark:text-[#A599FA]">
          <Compass className="h-8 w-8" />
        </div>
        <p className="mt-6 font-mono text-sm font-semibold text-[#6655E8] dark:text-[#A599FA] tabular-nums">
          404
        </p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#20243A] dark:text-white">
          This page could not be found
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#20243A]/68 dark:text-white/68">
          The link you followed may have moved or no longer exists. Jump back to the homepage or
          open one of our main workspaces below.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn-primary">
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <Link to="/explainer" className="btn-secondary">
            Open Explainer
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
