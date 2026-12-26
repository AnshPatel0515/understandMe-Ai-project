import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  Crown,
  Globe2,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { fetchMyUpiPayments } from '../lib/adminApi';
import { AI_TOOLS_MENU, NAV_TOOL_CATEGORIES, pathToRoute } from '../lib/routes';
import type { UpiPaymentRecord } from '../types';

interface NavbarProps {
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onOpenSearch: () => void;
  isWorkspaceMode?: boolean;
  onOpenMobileSidebar?: () => void;
}

const MAIN_LINKS = [
  { label: 'Features', to: '/features', route: 'features' },
  { label: 'Languages', to: '/languages', route: 'languages' },
  { label: 'Pricing', to: '/pricing', route: 'pricing' },
] as const;

export function Navbar({
  onOpenAuth,
  onOpenSearch,
  isWorkspaceMode = false,
  onOpenMobileSidebar,
}: NavbarProps) {
  const { theme, toggleTheme } = useTheme();
  const { user, profile, isOwner, subscription, signOut } = useAuth();
  const showOwnerLink = Boolean(user && isOwner && subscription?.isOwner === true);
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [myPayments, setMyPayments] = useState<UpiPaymentRecord[]>([]);

  const toolsRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const activeRoute = pathToRoute(location.pathname);
  const isToolRoute = AI_TOOLS_MENU.some((t) => t.to === location.pathname);

  useEffect(() => {
    setToolsOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!user) {
      setMyPayments([]);
      return;
    }
    fetchMyUpiPayments().then(setMyPayments).catch(() => setMyPayments([]));
  }, [user]);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      document.removeEventListener('keydown', onEscape);
    };
  }, []);

  const notifications: Array<{ id: string; title: string; detail: string; to: string }> = [];
  if (user && subscription && !subscription.isOwner) {
    if (subscription.isTrialExpired) {
      notifications.push({
        id: 'trial-expired',
        title: 'Free trial ended',
        detail: 'Choose a plan on Pricing to continue using AI tools.',
        to: '/pricing',
      });
    } else if (subscription.isTrialActive && subscription.remainingTrialDays <= 3) {
      notifications.push({
        id: 'trial-ending',
        title: `${subscription.remainingTrialDays} trial day(s) left`,
        detail: 'Upgrade anytime to keep uninterrupted access.',
        to: '/pricing',
      });
    }
    if (subscription.dailyLimit !== null && subscription.dailyRemaining === 0) {
      notifications.push({
        id: 'quota-reached',
        title: 'Daily AI limit reached',
        detail: `You used ${subscription.dailyUsed}/${subscription.dailyLimit} requests today.`,
        to: '/pricing',
      });
    }
    for (const p of myPayments.slice(0, 3)) {
      notifications.push({
        id: `pay-${p.id}`,
        title:
          p.status === 'pending'
            ? `UPI payment pending (${p.planLabel})`
            : p.status === 'approved'
              ? `UPI payment approved (${p.planLabel})`
              : `UPI payment rejected (${p.planLabel})`,
        detail: `UTR: ${p.utrReference}`,
        to: '/pricing',
      });
    }
  }

  const displayName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Account';
  const initials = displayName
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const iconBtnClass =
    'relative flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-[#E8E9F1] bg-white text-[#4B5268] hover:border-[#6655E8]/40 hover:text-[#6655E8] dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#C5C9DC] dark:hover:border-[#8B7CF6]/50 dark:hover:text-white transition-colors cursor-pointer shrink-0';

  const linkClass = (active: boolean) =>
    `relative py-1 whitespace-nowrap shrink-0 text-sm transition-colors ${
      active
        ? 'font-semibold text-[#6655E8] dark:text-[#A599FA]'
        : 'font-medium text-[#4B5268] hover:text-[#20243A] dark:text-[#B4B8CC] dark:hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-[#E8E9F1] bg-white/94 backdrop-blur-md pt-safe dark:border-[#2D3048] dark:bg-[#151622]/94">
      <div
        className={`flex h-14 lg:h-16 items-center justify-between gap-1.5 sm:gap-3 ${
          isWorkspaceMode ? 'px-2.5 sm:px-6' : 'mx-auto w-full max-w-7xl px-2.5 sm:px-6 lg:px-8'
        }`}
      >
        {/* Left: Brand or Workspace Hamburger + Search */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          {isWorkspaceMode && onOpenMobileSidebar && (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              aria-label="Open workspace sidebar"
              className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border border-[#E8E9F1] bg-white text-[#20243A] lg:hidden dark:border-[#2D3048] dark:bg-[#202235] dark:text-white cursor-pointer"
            >
              <Menu className="h-[17px] w-[17px]" />
            </button>
          )}

          <Link
            to="/"
            className={`flex min-w-0 items-center gap-1.5 sm:gap-2 whitespace-nowrap rounded-lg ${
              isWorkspaceMode ? 'lg:hidden' : ''
            }`}
          >
            <BrandLogo className="h-6 w-6 sm:h-7 sm:w-7 shrink-0" />
            <span className="truncate font-display text-[13.5px] sm:text-[17px] font-bold tracking-tight text-[#20243A] dark:text-white">
              UnderstandMe
            </span>
          </Link>

          {/* Compact Search Trigger (Workspace Mode) */}
          {isWorkspaceMode && (
            <button
              type="button"
              onClick={onOpenSearch}
              className="hidden sm:flex w-64 md:w-72 items-center justify-between gap-2 rounded-lg border border-[#E8E9F1] bg-[#F7F8FC] px-3 py-1.5 text-xs text-[#6B7280] transition-colors hover:border-[#6655E8]/45 hover:text-[#20243A] dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#9EA3B8] dark:hover:text-white cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span>Search AI tools…</span>
              </span>
              <kbd className="rounded border border-[#E8E9F1] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#6B7280] dark:border-[#3B3F5C] dark:bg-[#151622] dark:text-[#9EA3B8]">
                ⌘K
              </kbd>
            </button>
          )}
        </div>

        {/* Center Nav (Marketing Mode only) */}
        {!isWorkspaceMode && (
          <nav className="hidden lg:flex items-center gap-6" aria-label="Primary navigation">
            <div className="relative" ref={toolsRef}>
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                aria-expanded={toolsOpen}
                aria-haspopup="menu"
                className={`inline-flex items-center gap-1 cursor-pointer ${linkClass(isToolRoute)}`}
              >
                <span>AI Tools</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    toolsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {toolsOpen && (
                <div
                  role="menu"
                  className="um-scroll fixed left-1/2 top-16 mt-2 w-[min(96vw,960px)] -translate-x-1/2 rounded-2xl border border-[#E8E9F1] bg-white p-5 shadow-2xl grid grid-cols-2 lg:grid-cols-4 gap-5 text-left max-h-[82vh] overflow-y-auto dark:border-[#2D3048] dark:bg-[#202235]"
                >
                  {NAV_TOOL_CATEGORIES.map((category) => (
                    <div key={category.id} className="space-y-2">
                      <p className="px-2 text-[10px] font-bold tracking-[0.12em] text-[#6655E8] dark:text-[#A599FA]">
                        {category.title}
                      </p>
                      <div className="space-y-0.5">
                        {category.items.map((tool) => {
                          const active = location.pathname === tool.to;
                          return (
                            <Link
                              key={tool.to}
                              to={tool.to}
                              role="menuitem"
                              onClick={() => setToolsOpen(false)}
                              className={`block rounded-lg px-2.5 py-2 transition-colors ${
                                active
                                  ? 'bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/22 dark:text-white'
                                  : 'hover:bg-[#F7F8FC] dark:hover:bg-[#272A40]'
                              }`}
                            >
                              <p className="text-xs font-semibold text-[#20243A] dark:text-white">
                                {tool.label}
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-[#6B7280] dark:text-[#9EA3B8]">
                                {tool.description}
                              </p>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {MAIN_LINKS.map((item) => (
              <Link key={item.to} to={item.to} className={linkClass(activeRoute === item.route)}>
                {item.label}
              </Link>
            ))}

            <Link to="/dashboard" className={linkClass(activeRoute === 'dashboard')}>
              Dashboard
            </Link>
            {showOwnerLink && (
              <Link to="/admin" className={linkClass(activeRoute === 'admin')}>
                Admin
              </Link>
            )}
          </nav>
        )}

        {/* Right Utilities */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Search icon button for mobile or marketing desktop */}
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search tools"
            className={`${iconBtnClass} ${isWorkspaceMode ? 'sm:hidden' : ''}`}
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Language link */}
          <Link
            to="/languages"
            aria-label="Supported languages"
            title={profile?.preferredLanguage ? `Language: ${profile.preferredLanguage}` : 'Languages'}
            className="hidden sm:flex h-9 items-center gap-1.5 rounded-lg border border-[#E8E9F1] bg-white px-2.5 text-xs font-medium text-[#4B5268] hover:border-[#6655E8]/40 hover:text-[#6655E8] dark:border-[#2D3048] dark:bg-[#202235] dark:text-[#C5C9DC] dark:hover:text-white transition-colors whitespace-nowrap"
          >
            <Globe2 className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline">{profile?.preferredLanguage || 'English'}</span>
          </Link>

          {/* Notifications (real alerts only, signed-in users) */}
          {user && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className={iconBtnClass}
              >
                <Bell className="h-4 w-4" />
                {notifications.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#6655E8] px-1 text-[9px] font-bold text-white tabular-nums">
                    {notifications.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="fixed inset-x-3 top-14 sm:top-auto sm:inset-x-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 rounded-2xl border border-[#E8E9F1] bg-white p-4 shadow-xl text-left z-50 dark:border-[#2D3048] dark:bg-[#202235]">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#6655E8] dark:text-[#A599FA] mb-2">
                    Notifications
                  </p>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8] py-3">
                      You are all caught up. No new account alerts.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto um-scroll">
                      {notifications.map((n) => (
                        <Link
                          key={n.id}
                          to={n.to}
                          onClick={() => setNotifOpen(false)}
                          className="block rounded-xl bg-[#F7F8FC] p-2.5 hover:bg-[#F0EEFE] transition-colors dark:bg-[#151622] dark:hover:bg-[#2A2D45]"
                        >
                          <p className="text-xs font-semibold text-[#20243A] dark:text-white">
                            {n.title}
                          </p>
                          <p className="text-[11px] text-[#6B7280] dark:text-[#9EA3B8] mt-0.5">
                            {n.detail}
                          </p>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            className={iconBtnClass}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {/* User Account Menu or Sign In / Get Started */}
          {!user ? (
            <div className="hidden lg:flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="rounded-lg px-3 py-2 text-sm font-medium text-[#4B5268] hover:text-[#20243A] dark:text-[#C5C9DC] dark:hover:text-white cursor-pointer whitespace-nowrap"
              >
                Sign In
              </button>
              <Link to="/explainer" className="btn-primary !py-2 !px-3.5 !text-sm">
                Start Free
              </Link>
            </div>
          ) : (
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-expanded={profileOpen}
                aria-label="Account menu"
                className="flex h-8 w-8 sm:h-9 sm:w-auto items-center justify-center gap-2 rounded-lg border border-[#E8E9F1] bg-white p-0 sm:pl-1.5 sm:pr-2.5 text-xs font-semibold text-[#20243A] hover:border-[#6655E8]/40 dark:border-[#2D3048] dark:bg-[#202235] dark:text-white transition-colors cursor-pointer shrink-0"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#6655E8] text-[10px] font-bold text-white">
                  {initials || <UserIcon className="h-3.5 w-3.5" />}
                </span>
                <span className="hidden md:inline max-w-[110px] truncate">{displayName}</span>
                <ChevronDown className="hidden sm:block h-3.5 w-3.5 text-[#6B7280]" />
              </button>

              {profileOpen && (
                <div className="fixed right-3 top-14 sm:top-auto sm:absolute sm:right-0 sm:mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E8E9F1] bg-white p-1.5 shadow-xl z-50 dark:border-[#2D3048] dark:bg-[#202235]">
                  <div className="border-b border-[#E8E9F1] px-3 py-2.5 dark:border-[#2D3048]">
                    <p className="truncate text-xs font-bold text-[#20243A] dark:text-white">
                      {displayName}
                    </p>
                    <p className="truncate text-[11px] text-[#6B7280] dark:text-[#9EA3B8]">
                      {user.email}
                    </p>
                  </div>
                  <div className="py-1 space-y-0.5">
                    <Link
                      to="/dashboard"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#20243A] hover:bg-[#F7F8FC] dark:text-[#E2E4F0] dark:hover:bg-[#272A40]"
                    >
                      <LayoutDashboard className="h-3.5 w-3.5 text-[#6B7280]" />
                      Dashboard
                    </Link>
                    <Link
                      to="/pricing"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-[#20243A] hover:bg-[#F7F8FC] dark:text-[#E2E4F0] dark:hover:bg-[#272A40]"
                    >
                      <span>Subscription</span>
                      <span className="text-[11px] font-semibold text-[#6655E8] dark:text-[#A599FA]">
                        {subscription?.planLabel || 'Trial'}
                      </span>
                    </Link>
                    {showOwnerLink && (
                      <Link
                        to="/admin"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-[#6655E8] hover:bg-[#F0EEFE] dark:text-[#B9B0FC] dark:hover:bg-[#6655E8]/20"
                      >
                        <Crown className="h-3.5 w-3.5" />
                        Owner Admin
                      </Link>
                    )}
                  </div>
                  <div className="border-t border-[#E8E9F1] pt-1 dark:border-[#2D3048]">
                    <button
                      type="button"
                      onClick={async () => {
                        setProfileOpen(false);
                        await signOut();
                        navigate('/login', { replace: true });
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#DC4545] hover:bg-[#DC4545]/8 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mobile Drawer Trigger (Marketing Mode only) */}
          {!isWorkspaceMode && (
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              className={`${iconBtnClass} lg:hidden`}
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Dropdown (Marketing Mode) */}
      {!isWorkspaceMode && mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="um-scroll lg:hidden max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-[#E8E9F1] bg-white px-4 pt-4 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] space-y-1 dark:border-[#2D3048] dark:bg-[#151622]"
        >
          <button
            type="button"
            onClick={() => setMobileToolsOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-[#20243A] hover:bg-[#F7F8FC] dark:text-white dark:hover:bg-[#202235] cursor-pointer"
          >
            <span>AI Tools</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${mobileToolsOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {mobileToolsOpen && (
            <div className="ml-2 border-l border-[#E8E9F1] pl-3 space-y-3 py-2 dark:border-[#2D3048]">
              {NAV_TOOL_CATEGORIES.map((category) => (
                <div key={category.id} className="space-y-0.5">
                  <p className="px-3 text-[10px] font-bold tracking-[0.12em] text-[#6655E8] dark:text-[#A599FA]">
                    {category.title}
                  </p>
                  {category.items.map((tool) => (
                    <Link
                      key={tool.to}
                      to={tool.to}
                      className={`block rounded-lg px-3 py-1.5 text-xs font-medium ${
                        location.pathname === tool.to
                          ? 'bg-[#F0EEFE] font-semibold text-[#6655E8] dark:bg-[#6655E8]/22 dark:text-white'
                          : 'text-[#4B5268] hover:bg-[#F7F8FC] dark:text-[#B4B8CC] dark:hover:bg-[#202235]'
                      }`}
                    >
                      {tool.label}
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          )}

          {MAIN_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`block rounded-xl px-3 py-2.5 text-sm font-medium ${
                activeRoute === item.route
                  ? 'bg-[#F0EEFE] text-[#6655E8] font-semibold dark:bg-[#6655E8]/22 dark:text-white'
                  : 'text-[#20243A] hover:bg-[#F7F8FC] dark:text-white dark:hover:bg-[#202235]'
              }`}
            >
              {item.label}
            </Link>
          ))}
          <Link
            to="/dashboard"
            className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#20243A] hover:bg-[#F7F8FC] dark:text-white dark:hover:bg-[#202235]"
          >
            Dashboard
          </Link>
          {showOwnerLink && (
            <Link
              to="/admin"
              className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-[#6655E8] hover:bg-[#F0EEFE] dark:text-[#A599FA]"
            >
              Owner Admin
            </Link>
          )}

          <div className="pt-3 mt-2 border-t border-[#E8E9F1] flex flex-col gap-2 dark:border-[#2D3048]">
            {!user ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenAuth('signin');
                  }}
                  className="btn-secondary w-full"
                >
                  Sign In
                </button>
                <Link to="/explainer" className="btn-primary w-full">
                  Start Free
                </Link>
              </>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  setMobileOpen(false);
                  await signOut();
                  navigate('/login', { replace: true });
                }}
                className="btn-secondary w-full text-[#DC4545]"
              >
                Sign Out
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
