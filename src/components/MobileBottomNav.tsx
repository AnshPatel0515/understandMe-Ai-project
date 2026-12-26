import { Link, useLocation } from 'react-router-dom';
import {
  Bookmark,
  Home,
  LayoutGrid,
  MessageCircle,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { pathToRoute } from '../lib/routes';

interface MobileBottomNavProps {
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
}

export function MobileBottomNav({ onOpenAuth }: MobileBottomNavProps) {
  const location = useLocation();
  const { user } = useAuth();
  const activeRoute = pathToRoute(location.pathname);

  const isHome = activeRoute === 'home';
  const isTools =
    activeRoute === 'features' ||
    activeRoute === 'explainer' ||
    activeRoute === 'image' ||
    activeRoute === 'ask-document' ||
    activeRoute === 'smart-summary' ||
    activeRoute === 'quiz' ||
    activeRoute === 'presentation' ||
    activeRoute === 'resume' ||
    activeRoute === 'compare' ||
    activeRoute === 'mindmap' ||
    activeRoute === 'study-mode' ||
    activeRoute === 'flashcards' ||
    activeRoute === 'translator' ||
    activeRoute === 'ocr-scanner' ||
    activeRoute === 'pdf-notes' ||
    activeRoute === 'video' ||
    activeRoute === 'website-explainer' ||
    activeRoute === 'form-assistant' ||
    activeRoute === 'exam-preparation' ||
    activeRoute === 'writing-helper' ||
    activeRoute === 'ai-tutor' ||
    activeRoute === 'voice-assistant' ||
    activeRoute === 'youtube-explainer' ||
    activeRoute === 'url-explainer' ||
    activeRoute === 'math-solver' ||
    activeRoute === 'code-explainer' ||
    activeRoute === 'email-writer' ||
    activeRoute === 'knowledge-graph' ||
    activeRoute === 'study-planner' ||
    activeRoute === 'interview-preparation' ||
    activeRoute === 'business-analyzer' ||
    activeRoute === 'notes-generator' ||
    activeRoute === 'language-practice' ||
    activeRoute === 'fact-checker' ||
    activeRoute === 'study-workspace';
  const isChat = activeRoute === 'chat';
  const isLibrary = activeRoute === 'library' || activeRoute === 'history';
  const isProfile =
    activeRoute === 'dashboard' ||
    activeRoute === 'progress' ||
    activeRoute === 'ai-personalization' ||
    activeRoute === 'pricing';

  const itemClass = (active: boolean) =>
    `flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
      active
        ? 'text-[#6655E8] dark:text-[#A599FA]'
        : 'text-[#6B7280] active:text-[#20243A] dark:text-[#9EA3B8] dark:active:text-white'
    }`;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-[#E8E9F1] bg-white/95 backdrop-blur-md pb-safe lg:hidden dark:border-[#2D3048] dark:bg-[#151622]/95"
    >
      <div className="mx-auto flex h-[60px] max-w-lg items-center justify-around px-2">
        <Link to="/" className={itemClass(isHome)} aria-current={isHome ? 'page' : undefined}>
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              isHome ? 'bg-[#F0EEFE] dark:bg-[#6655E8]/22' : ''
            }`}
          >
            <Home className="h-[18px] w-[18px]" />
          </span>
          <span className="truncate">Home</span>
        </Link>

        <Link
          to="/features"
          className={itemClass(isTools)}
          aria-current={isTools ? 'page' : undefined}
        >
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              isTools ? 'bg-[#F0EEFE] dark:bg-[#6655E8]/22' : ''
            }`}
          >
            <LayoutGrid className="h-[18px] w-[18px]" />
          </span>
          <span className="truncate">AI Tools</span>
        </Link>

        <Link to="/chat" className={itemClass(isChat)} aria-current={isChat ? 'page' : undefined}>
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              isChat ? 'bg-[#F0EEFE] dark:bg-[#6655E8]/22' : ''
            }`}
          >
            <MessageCircle className="h-[18px] w-[18px]" />
          </span>
          <span className="truncate">Chat</span>
        </Link>

        <Link
          to="/library"
          className={itemClass(isLibrary)}
          aria-current={isLibrary ? 'page' : undefined}
        >
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              isLibrary ? 'bg-[#F0EEFE] dark:bg-[#6655E8]/22' : ''
            }`}
          >
            <Bookmark className="h-[18px] w-[18px]" />
          </span>
          <span className="truncate">Library</span>
        </Link>

        {user ? (
          <Link
            to="/dashboard"
            className={itemClass(isProfile)}
            aria-current={isProfile ? 'page' : undefined}
          >
            <span
              className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
                isProfile ? 'bg-[#F0EEFE] dark:bg-[#6655E8]/22' : ''
              }`}
            >
              <UserIcon className="h-[18px] w-[18px]" />
            </span>
            <span className="truncate">Profile</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => onOpenAuth('signin')}
            className={itemClass(false)}
          >
            <span className="flex h-7 w-10 items-center justify-center rounded-full">
              <UserIcon className="h-[18px] w-[18px]" />
            </span>
            <span className="truncate">Sign In</span>
          </button>
        )}
      </div>
    </nav>
  );
}
