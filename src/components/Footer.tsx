import { Link } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';
import { APP_TAGLINE } from '../lib/constants';

export function Footer() {
  return (
    <footer className="border-t border-[#E8E9F1] bg-white text-[#20243A] dark:border-[#2D3048] dark:bg-[#191B2B] dark:text-[#F3F4FA]">
      <div className="page-container py-12 lg:py-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <BrandLogo className="h-7 w-7" />
              <span className="font-display text-base font-bold tracking-tight">UnderstandMe</span>
            </Link>
            <p className="text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8] max-w-xs">
              {APP_TAGLINE} Your personal AI for understanding, learning, and creating in your own language.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-[#6B7280] dark:text-[#9EA3B8]">
              Popular Tools
            </h3>
            <ul className="mt-3.5 space-y-2 text-sm text-[#4B5268] dark:text-[#B4B8CC]">
              <li><Link to="/explainer" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Document Explainer</Link></li>
              <li><Link to="/ask-document" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Ask Your Document</Link></li>
              <li><Link to="/image" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Image Explainer</Link></li>
              <li><Link to="/chat" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">AI Chat</Link></li>
              <li><Link to="/quiz" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Quiz Generator</Link></li>
              <li><Link to="/study-mode" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">AI Study Mode</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-[#6B7280] dark:text-[#9EA3B8]">
              Platform
            </h3>
            <ul className="mt-3.5 space-y-2 text-sm text-[#4B5268] dark:text-[#B4B8CC]">
              <li><Link to="/features" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">All AI Tools</Link></li>
              <li><Link to="/languages" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Supported Languages</Link></li>
              <li><Link to="/pricing" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Pricing</Link></li>
              <li><Link to="/dashboard" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Dashboard</Link></li>
              <li><Link to="/library" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">My Library</Link></li>
              <li><Link to="/history" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">AI History</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-[#6B7280] dark:text-[#9EA3B8]">
              Company &amp; Legal
            </h3>
            <ul className="mt-3.5 space-y-2 text-sm text-[#4B5268] dark:text-[#B4B8CC]">
              <li><Link to="/about" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">About Us</Link></li>
              <li><Link to="/contact" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Contact</Link></li>
              <li><Link to="/privacy" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-[#6655E8] dark:hover:text-white transition-colors">Terms of Service</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-[#E8E9F1] pt-6 text-xs text-[#6B7280] sm:flex-row sm:items-center dark:border-[#2D3048] dark:text-[#9EA3B8]">
          <p>© {new Date().getFullYear()} UnderstandMe. All rights reserved.</p>
          <p>
            General informational explanations only · Not a substitute for medical, legal, or financial advice.
          </p>
        </div>
      </div>
    </footer>
  );
}
