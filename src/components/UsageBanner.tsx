import { Link } from 'react-router-dom';
import { AlertTriangle, Ban, Clock, Crown, Lock, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { TOOL_LABELS } from '../../shared/plans';
import type { HistoryToolKey } from '../types';

interface UsageBannerProps {
  toolKey?: HistoryToolKey;
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
}

function formatReadableDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function UsageBanner({ toolKey, onOpenAuth }: UsageBannerProps) {
  const { user, subscription, pricingConfig, authReady } = useAuth();

  if (!authReady) return null;

  if (!user) {
    return (
      <div className="border-b border-[#E8E9F1] bg-[#F0EEFE]/70 dark:border-[#2D3048] dark:bg-[#202235]/80">
        <div className="page-container flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-[#20243A] dark:text-[#E2E4F0]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#6655E8] dark:text-[#A599FA]" />
            <span>
              {pricingConfig.freeTrialEnabled ? (
                <>
                  <strong>{pricingConfig.freeTrialDays}-day Free Trial:</strong> Sign in to activate{' '}
                  {pricingConfig.trialDailyLimit} AI requests per day across all tools—no payment details required.
                </>
              ) : (
                <span>Sign in to access UnderstandMe AI tools and view available plans.</span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onOpenAuth && pricingConfig.freeTrialEnabled && (
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="rounded-lg bg-[#6655E8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#5544D6] transition-colors cursor-pointer"
              >
                Start Free Trial
              </button>
            )}
            <Link
              to="/pricing"
              className="rounded-lg border border-[#E8E9F1] bg-white px-3 py-1 text-xs font-semibold text-[#20243A] hover:border-[#6655E8]/40 dark:border-[#3B3F5C] dark:bg-[#151622] dark:text-white"
            >
              View Plans
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!subscription) return null;

  if (subscription.isOwner) {
    return (
      <div className="border-b border-[#E8E9F1] bg-[#F7F8FC] dark:border-[#2D3048] dark:bg-[#1A1C2C]">
        <div className="page-container flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-[#20243A] dark:text-[#E2E4F0]">
            <Crown className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
            <span className="font-semibold">Owner Access</span>
            <span className="text-[#6B7280] dark:text-[#9EA3B8]">
              Unlimited access to all AI tools · No expiration · No daily limits
            </span>
          </div>
          <Link to="/admin" className="font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline">
            Open Admin Dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (subscription.suspended) {
    return (
      <div className="border-b border-[#DC4545]/25 bg-[#DC4545]/8 dark:bg-[#DC4545]/15">
        <div className="page-container flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-[#B42323] dark:text-[#FCA5A5]">
            <Ban className="h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>Account Suspended:</strong>{' '}
              {subscription.upgradeMessage || 'Please contact support for assistance.'}
            </span>
          </div>
          <Link
            to="/contact"
            className="rounded-lg bg-[#DC4545] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
          >
            Contact Support
          </Link>
        </div>
      </div>
    );
  }

  if (subscription.freeAccessGranted) {
    return (
      <div className="border-b border-[#16A37A]/20 bg-[#16A37A]/8 dark:bg-[#16A37A]/14">
        <div className="page-container flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-[#0F7B5B] dark:text-[#6EE7B7]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="font-semibold">Free Access Granted</span>
            <span className="opacity-85">Full access to all AI tools with unlimited daily requests</span>
          </div>
          <Link to="/dashboard" className="font-semibold text-[#0F7B5B] dark:text-[#6EE7B7] hover:underline">
            Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const isToolBlocked =
    Boolean(toolKey) &&
    subscription.subscriptionStatus !== 'expired' &&
    !subscription.allowedTools.includes(toolKey as HistoryToolKey);
  const isLimitReached =
    subscription.dailyLimit !== null &&
    subscription.dailyLimit > 0 &&
    (subscription.dailyRemaining ?? 0) <= 0;
  const isExpired = subscription.isTrialExpired;

  const usedPct =
    subscription.dailyLimit !== null && subscription.dailyLimit > 0
      ? Math.min(100, Math.round((subscription.dailyUsed / subscription.dailyLimit) * 100))
      : 0;

  if (isExpired) {
    return (
      <div className="border-b border-[#DC4545]/25 bg-[#DC4545]/8 dark:bg-[#DC4545]/15">
        <div className="page-container flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-[#B42323] dark:text-[#FCA5A5]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Your free trial ended on{' '}
              <strong>{formatReadableDate(subscription.trialEndDate)}</strong>. Paid plans start at ₹
              {pricingConfig.basicMonthlyPriceInr}/mo.
            </span>
          </div>
          <Link
            to="/pricing"
            className="rounded-lg bg-[#DC4545] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
          >
            View Plans
          </Link>
        </div>
      </div>
    );
  }

  if (isToolBlocked && toolKey) {
    return (
      <div className="border-b border-amber-500/25 bg-amber-500/10">
        <div className="page-container flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>{TOOL_LABELS[toolKey]}</strong> requires Pro (₹{pricingConfig.proMonthlyPriceInr}/mo)
              or Yearly Pro (₹{pricingConfig.yearlyProPriceInr}/yr).
            </span>
          </div>
          <Link
            to="/pricing"
            className="rounded-lg bg-[#6655E8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#5544D6]"
          >
            Compare Plans
          </Link>
        </div>
      </div>
    );
  }

  if (isLimitReached) {
    return (
      <div className="border-b border-amber-500/25 bg-amber-500/10">
        <div className="page-container flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Daily limit reached ({subscription.dailyUsed}/{subscription.dailyLimit} requests used on{' '}
              {subscription.planLabel}). Resets tomorrow on your local date.
            </span>
          </div>
          <Link
            to="/pricing"
            className="rounded-lg bg-[#6655E8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#5544D6]"
          >
            Upgrade Plan
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="border-b border-[#E8E9F1] bg-[#F7F8FC] dark:border-[#2D3048] dark:bg-[#1A1C2C]">
      <div className="page-container flex flex-wrap items-center justify-between gap-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#4B5268] dark:text-[#C5C9DC]">
          <span className="font-semibold text-[#6655E8] dark:text-[#A599FA]">
            {subscription.planLabel}
          </span>
          {subscription.isTrialActive && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-[#6655E8] dark:text-[#A599FA]" />
              {subscription.remainingTrialDays} day{subscription.remainingTrialDays === 1 ? '' : 's'} left · Ends{' '}
              {formatReadableDate(subscription.trialEndDate)}
            </span>
          )}
          <div className="flex items-center gap-2">
            <span className="tabular-nums">
              <strong className="text-[#20243A] dark:text-white">
                {subscription.dailyUsed}/{subscription.dailyLimit ?? '∞'}
              </strong>{' '}
              used today
            </span>
            {subscription.dailyLimit !== null && (
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#E8E9F1] dark:bg-[#2E314A]">
                <div
                  className={`h-full rounded-full transition-all ${
                    usedPct >= 80 ? 'bg-amber-500' : 'bg-[#6655E8]'
                  }`}
                  style={{ width: `${usedPct}%` }}
                />
              </div>
            )}
          </div>
        </div>
        <Link
          to="/pricing"
          className="font-semibold text-[#6655E8] dark:text-[#A599FA] hover:underline"
        >
          View Plans
        </Link>
      </div>
    </div>
  );
}
