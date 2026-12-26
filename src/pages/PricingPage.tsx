import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Loader2,
  Minus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { buildPlansFromConfig } from '../../shared/plans';
import {
  DEFAULT_UPI_CONFIG,
  fetchMyUpiPayments,
  fetchPublicUpiConfig,
  submitUpiPayment,
} from '../lib/adminApi';
import type { UpiPaymentRecord, UpiPublicConfig } from '../types';

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function PricingPage({ onOpenAuth }: { onOpenAuth?: (mode?: 'signin' | 'signup') => void }) {
  const { user, subscription, pricingConfig } = useAuth();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [upiConfig, setUpiConfig] = useState<UpiPublicConfig>(DEFAULT_UPI_CONFIG);
  const [myPayments, setMyPayments] = useState<UpiPaymentRecord[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<'basic' | 'pro' | 'yearly_pro'>('pro');
  const [payerName, setPayerName] = useState('');
  const [utrReference, setUtrReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  const loadPaymentData = useCallback(async () => {
    const cfg = await fetchPublicUpiConfig();
    setUpiConfig(cfg);
    if (user) {
      try {
        const list = await fetchMyUpiPayments();
        setMyPayments(list);
      } catch {
        // non-blocking
      }
    } else {
      setMyPayments([]);
    }
  }, [user]);

  useEffect(() => {
    void loadPaymentData();
  }, [loadPaymentData]);

  const handleCopyUpi = async () => {
    if (!upiConfig.upiId) return;
    try {
      await navigator.clipboard.writeText(upiConfig.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSubmitUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth?.('signin');
      return;
    }
    setPaymentError('');
    setPaymentNotice('');
    setSubmittingPayment(true);
    try {
      await submitUpiPayment({
        plan: selectedPlan,
        utrReference: utrReference.trim(),
        payerName: payerName.trim(),
        note: paymentNote.trim(),
      });
      setUtrReference('');
      setPaymentNote('');
      setPaymentNotice(
        'Payment reference submitted with status PENDING. Your plan will activate only after the platform owner verifies the transfer.',
      );
      await loadPaymentData();
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Could not submit payment reference.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const dynamicPlans = buildPlansFromConfig(pricingConfig);
  const yearlyEquiv = pricingConfig.proMonthlyPriceInr * 12;
  const savingsInr = Math.max(0, yearlyEquiv - pricingConfig.yearlyProPriceInr);
  const savingsPct = yearlyEquiv > 0 ? Math.round((savingsInr / yearlyEquiv) * 100) : 0;

  const visiblePlans =
    billingCycle === 'yearly'
      ? dynamicPlans.filter((p) => p.id === 'trial' || p.id === 'yearly_pro' || p.id === 'basic')
      : dynamicPlans;

  const comparisonRows: Array<{
    feature: string;
    trial: string | boolean;
    basic: string | boolean;
    pro: string | boolean;
    yearly_pro: string | boolean;
  }> = [
    {
      feature: 'Price (INR)',
      trial: pricingConfig.freeTrialEnabled ? `₹0 (${pricingConfig.freeTrialDays} days)` : 'Paused',
      basic: pricingConfig.basicEnabled ? `₹${pricingConfig.basicMonthlyPriceInr} / mo` : 'Disabled',
      pro: pricingConfig.proEnabled ? `₹${pricingConfig.proMonthlyPriceInr} / mo` : 'Disabled',
      yearly_pro: pricingConfig.yearlyProEnabled ? `₹${pricingConfig.yearlyProPriceInr} / yr` : 'Disabled',
    },
    {
      feature: 'Daily AI requests',
      trial: `${pricingConfig.trialDailyLimit} / day`,
      basic: `${pricingConfig.basicDailyLimit} / day`,
      pro: `${pricingConfig.proDailyLimit} / day`,
      yearly_pro: `${pricingConfig.yearlyProDailyLimit} / day`,
    },
    { feature: 'Document Explainer', trial: true, basic: true, pro: true, yearly_pro: true },
    { feature: 'Image Explainer', trial: true, basic: true, pro: true, yearly_pro: true },
    { feature: 'AI Chat (streaming)', trial: true, basic: true, pro: true, yearly_pro: true },
    { feature: 'Quiz Generator', trial: true, basic: true, pro: true, yearly_pro: true },
    { feature: 'History & Saved Results', trial: true, basic: true, pro: true, yearly_pro: true },
    { feature: 'Export (PDF, DOCX, TXT)', trial: true, basic: true, pro: true, yearly_pro: true },
    { feature: 'AI Study Mode', trial: true, basic: false, pro: true, yearly_pro: true },
    { feature: 'Presentation Maker', trial: true, basic: false, pro: true, yearly_pro: true },
    { feature: 'Resume Helper', trial: true, basic: false, pro: true, yearly_pro: true },
    { feature: 'Mind Map Generator', trial: true, basic: false, pro: true, yearly_pro: true },
    {
      feature: 'Document Comparison, Video, Website & Form tools',
      trial: true,
      basic: false,
      pro: true,
      yearly_pro: true,
    },
    { feature: 'Voice playback features', trial: true, basic: true, pro: true, yearly_pro: true },
  ];

  return (
    <div className="w-full">
      <PageHeader
        eyebrow="Affordable Pricing in INR"
        title={`Start with a ${pricingConfig.freeTrialDays}-day free trial. Upgrade when ready.`}
        subtitle={`Every new account gets ${pricingConfig.freeTrialDays} days of free access (${pricingConfig.trialDailyLimit} AI requests/day across all tools) with no payment details required. Paid upgrades use manual UPI transfer verified by the platform owner — never auto-charged.`}
      />

      <section className="page-container py-14 lg:py-20 space-y-14">
        {/* Live Trial / Plan Summary for Signed-in Users */}
        {user && subscription && (
          <div className="saas-card p-6 sm:p-7 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between border-[#6655E8]/25">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#6655E8] dark:text-[#A599FA]">
                  Your Current Plan
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-[#F0EEFE] dark:bg-[#6655E8]/22 px-2 py-0.5 text-xs font-bold text-[#6655E8] dark:text-white">
                  {subscription.isOwner && <Crown className="h-3 w-3 text-amber-500" />}
                  {subscription.planLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-[#20243A]/75 dark:text-white/75">
                {subscription.isOwner ? (
                  <span>Permanent free unlimited access · No expiration · No daily limits</span>
                ) : subscription.freeAccessGranted ? (
                  <span>Unlimited free access granted by platform owner</span>
                ) : (
                  <>
                    {subscription.isTrialActive && (
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-4 w-4 text-[#6655E8]" />
                        <strong>
                          {subscription.remainingTrialDays} day
                          {subscription.remainingTrialDays === 1 ? '' : 's'} remaining
                        </strong>{' '}
                        · Expires {formatDate(subscription.trialEndDate)}
                      </span>
                    )}
                    {subscription.isTrialExpired && (
                      <span className="font-medium text-red-600 dark:text-red-300">
                        Trial expired on {formatDate(subscription.trialEndDate)}
                      </span>
                    )}
                    <span className="tabular-nums">
                      Daily usage:{' '}
                      <strong>
                        {subscription.dailyUsed} / {subscription.dailyLimit ?? '∞'}
                      </strong>{' '}
                      requests used today
                    </span>
                  </>
                )}
              </div>
            </div>
            <Link
              to={subscription.isOwner ? '/admin' : '/dashboard'}
              className="btn-secondary shrink-0 !rounded-xl !py-2 !px-4 !text-sm"
            >
              {subscription.isOwner ? 'Manage Pricing in Admin' : 'View Usage in Dashboard'}
            </Link>
          </div>
        )}

        {/* Billing Interval Selector */}
        <div className="flex flex-col items-center gap-3 text-center">
          <div
            role="group"
            aria-label="Billing interval"
            className="grid w-full max-w-sm grid-cols-2 sm:inline-flex sm:w-auto sm:max-w-none items-center rounded-2xl border border-[#20243A]/10 dark:border-white/12 bg-white dark:bg-[#202235] p-1.5 shadow-sm"
          >
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`min-h-[42px] rounded-xl px-3 sm:px-5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                billingCycle === 'monthly'
                  ? 'bg-[#6655E8] text-white shadow-sm'
                  : 'text-[#20243A]/70 dark:text-white/70 hover:text-[#20243A] dark:hover:text-white'
              }`}
            >
              Monthly &amp; All
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-3 sm:px-5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                billingCycle === 'yearly'
                  ? 'bg-[#6655E8] text-white shadow-sm'
                  : 'text-[#20243A]/70 dark:text-white/70 hover:text-[#20243A] dark:hover:text-white'
              }`}
            >
              <span>Yearly</span>
              {savingsPct > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] sm:text-[11px] font-bold ${
                    billingCycle === 'yearly'
                      ? 'bg-white/20 text-white'
                      : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  }`}
                >
                  -{savingsPct}%
                </span>
              )}
            </button>
          </div>
          {savingsInr > 0 && (
            <p className="text-xs text-[#20243A]/60 dark:text-white/60">
              Yearly Pro is ₹{pricingConfig.yearlyProPriceInr}/year instead of ₹{yearlyEquiv}/year — save{' '}
              <strong>₹{savingsInr}</strong> compared to monthly Pro.
            </p>
          )}
        </div>

        {/* Plan Cards */}
        <div
          className={`grid gap-6 ${
            visiblePlans.length === 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3'
          }`}
        >
          {visiblePlans.map((plan) => {
            const isRecommended = plan.id === 'pro';
            const isYearlyHighlight = plan.id === 'yearly_pro';
            const isDarkCard = (isRecommended || (billingCycle === 'yearly' && isYearlyHighlight)) && plan.enabled;
            const isCurrent =
              user &&
              subscription &&
              !subscription.isOwner &&
              ((plan.id === 'trial' && subscription.isTrialActive) ||
                (plan.id !== 'trial' &&
                  subscription.subscriptionStatus === 'active' &&
                  subscription.plan === plan.id));

            return (
              <div
                key={plan.id}
                className={`relative flex flex-col justify-between rounded-2xl border p-6 sm:p-7 transition-all duration-150 ${
                  !plan.enabled ? 'opacity-60' : 'hover:-translate-y-0.5'
                } ${
                  isDarkCard
                    ? 'border-[#6655E8] bg-[#202235] text-white shadow-[0_18px_40px_-20px_rgba(102,85,232,0.38)] ring-1 ring-[#6655E8]/40'
                    : isYearlyHighlight && plan.enabled
                      ? 'border-[#6655E8]/45 bg-white dark:bg-[#202235] text-[#20243A] dark:text-white shadow-sm'
                      : 'border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] text-[#20243A] dark:text-white shadow-sm'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-xl font-bold">{plan.name}</h2>
                      <p
                        className={`mt-1 text-xs ${
                          isDarkCard ? 'text-white/65' : 'text-[#20243A]/60 dark:text-white/60'
                        }`}
                      >
                        {plan.audience}
                      </p>
                    </div>
                    {plan.badge && (
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          !plan.enabled
                            ? 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                            : isRecommended
                              ? 'bg-[#6655E8] text-white'
                              : isYearlyHighlight
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/25 dark:text-[#B9B0FC]'
                        }`}
                      >
                        {isRecommended && plan.enabled && <Sparkles className="h-3 w-3" />}
                        {plan.badge}
                      </span>
                    )}
                  </div>

                  <div className="mt-6 flex items-baseline gap-2">
                    <span className="font-display text-4xl font-bold tabular-nums">
                      {plan.priceLabel}
                    </span>
                    <span
                      className={`text-xs ${
                        isDarkCard ? 'text-white/65' : 'text-[#20243A]/55 dark:text-white/55'
                      }`}
                    >
                      {plan.shortCadence}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-xs ${
                      isDarkCard ? 'text-white/60' : 'text-[#20243A]/55 dark:text-white/55'
                    }`}
                  >
                    {plan.cadence}
                  </p>

                  {plan.savingsLabel && (
                    <p
                      className={`mt-2.5 text-xs font-semibold ${
                        isDarkCard ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {plan.savingsLabel}
                    </p>
                  )}

                  <p
                    className={`mt-4 text-sm leading-relaxed ${
                      isDarkCard ? 'text-white/78' : 'text-[#20243A]/72 dark:text-white/72'
                    }`}
                  >
                    {plan.description}
                  </p>

                  <ul className="mt-6 space-y-2.5 text-sm">
                    {plan.limits.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check
                          className={`h-4 w-4 mt-0.5 shrink-0 ${
                            isDarkCard ? 'text-[#8B7CF6]' : 'text-[#6655E8]'
                          }`}
                        />
                        <span
                          className={
                            isDarkCard ? 'text-white/88' : 'text-[#20243A]/82 dark:text-white/82'
                          }
                        >
                          {feature}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {plan.availableNow ? (
                  <Link
                    to="/explainer"
                    className="btn-primary mt-8 w-full !rounded-2xl !py-3"
                  >
                    {isCurrent ? 'Continue Free Trial' : plan.ctaLabel}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className={`mt-8 w-full rounded-2xl px-4 py-3 text-sm font-semibold cursor-not-allowed opacity-80 ${
                      isDarkCard
                        ? 'bg-[#6655E8]/65 text-white border border-white/15'
                        : 'border border-[#20243A]/15 dark:border-white/15 bg-[#F7F8FC] dark:bg-[#191B2B] text-[#20243A]/65 dark:text-white/65'
                    }`}
                  >
                    {isCurrent ? 'Current Plan' : plan.ctaLabel}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Manual UPI Payment Submission Section */}
        <div id="upi-payment" className="saas-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#6655E8] dark:text-[#A599FA]">
                Manual UPI Payment &amp; Owner Verification
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-[#20243A] dark:text-white">
                Upgrade with UPI
              </h2>
              <p className="mt-1 text-sm text-[#20243A]/65 dark:text-white/65 max-w-2xl">
                Pay via any UPI app (Google Pay, PhonePe, Paytm, BHIM) and submit your UTR transaction reference below. There is no automatic recurring billing — your plan activates only after the platform owner manually verifies the payment.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#20243A]/10 dark:border-white/12 bg-[#F7F8FC] dark:bg-[#191B2B] px-3 py-1.5 text-xs font-semibold text-[#20243A]/75 dark:text-white/75">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              One-time verified transfer
            </span>
          </div>

          {!upiConfig.configured ? (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/30 p-5 text-sm text-amber-900 dark:text-amber-200">
              <p className="font-semibold">Payment setup is pending</p>
              <p className="mt-1 text-xs opacity-85">
                The platform owner has not configured a UPI ID yet. Enjoy your free trial while manual payment details are being set up.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5 rounded-2xl border border-[#6655E8]/25 bg-[#F7F8FC] dark:bg-[#191B2B] p-5 space-y-4 h-fit">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#20243A]/55 dark:text-white/55">
                    Payee Name
                  </p>
                  <p className="mt-0.5 font-display text-base font-bold text-[#20243A] dark:text-white">
                    {upiConfig.payeeName || 'UnderstandMe'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#20243A]/55 dark:text-white/55">
                    UPI ID
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#202235] px-3.5 py-2.5">
                    <span className="font-mono text-sm font-semibold text-[#20243A] dark:text-white break-all">
                      {upiConfig.upiId}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyUpi()}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg bg-[#F0EEFE] dark:bg-[#6655E8]/25 px-3 py-1.5 text-xs font-semibold text-[#5544D6] dark:text-[#B9B0FC] cursor-pointer"
                    >
                      {copiedUpi ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                {upiConfig.qrCodeDataUrl && (
                  <div className="rounded-xl border border-[#20243A]/10 dark:border-white/10 bg-white p-3 text-center space-y-1.5">
                    <img
                      src={upiConfig.qrCodeDataUrl}
                      alt="UPI Payment QR Code"
                      loading="lazy"
                      decoding="async"
                      className="mx-auto max-h-48 w-auto rounded-lg object-contain"
                    />
                    <p className="text-[11px] font-medium text-[#20243A]/60">
                      Scan with any UPI app
                    </p>
                  </div>
                )}
                {upiConfig.instructions && (
                  <div className="text-xs leading-relaxed text-[#20243A]/72 dark:text-white/72 whitespace-pre-wrap border-t border-[#20243A]/8 dark:border-white/10 pt-3">
                    {upiConfig.instructions}
                  </div>
                )}
              </div>

              <form onSubmit={handleSubmitUpi} className="lg:col-span-7 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                      Select Plan
                    </label>
                    <select
                      value={selectedPlan}
                      onChange={(e) => setSelectedPlan(e.target.value as 'basic' | 'pro' | 'yearly_pro')}
                      className="form-field"
                    >
                      <option value="basic">Basic — ₹{pricingConfig.basicMonthlyPriceInr}/month</option>
                      <option value="pro">Pro — ₹{pricingConfig.proMonthlyPriceInr}/month</option>
                      <option value="yearly_pro">Yearly Pro — ₹{pricingConfig.yearlyProPriceInr}/year</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                      Payer Name (as shown in UPI)
                    </label>
                    <input
                      type="text"
                      required
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder="Full name of sender"
                      className="form-field"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                    UPI Transaction Reference / UTR Number
                  </label>
                  <input
                    type="text"
                    required
                    value={utrReference}
                    onChange={(e) => setUtrReference(e.target.value)}
                    placeholder="e.g., 432198765432"
                    className="form-field font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1.5">
                    Optional Note
                  </label>
                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="App used or any reference note"
                    className="form-field"
                  />
                </div>

                {paymentError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{paymentError}</span>
                  </div>
                )}

                {paymentNotice && (
                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{paymentNotice}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingPayment}
                  className="btn-primary w-full sm:w-auto min-h-[44px] !py-2.5 !px-6 disabled:opacity-60"
                >
                  {submittingPayment && <Loader2 className="h-4 w-4 animate-spin" />}
                  {user ? 'Submit Payment Reference for Verification' : 'Sign In to Submit Payment'}
                </button>
              </form>
            </div>
          )}

          {user && myPayments.length > 0 && (
            <div className="pt-4 border-t border-[#20243A]/8 dark:border-white/10 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#20243A] dark:text-white">
                Your Payment Submissions
              </h3>
              <div className="sm:hidden space-y-2.5">
                {myPayments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#20243A] dark:text-white">
                        {p.planLabel} · ₹{p.amountInr}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold uppercase text-[10px] ${
                          p.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : p.status === 'rejected'
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <p className="font-mono text-[#20243A]/75 dark:text-white/75 break-all">
                      UTR: {p.utrReference}
                    </p>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#9EA3B8] tabular-nums">
                      Submitted {formatDate(p.submittedAt)}
                    </p>
                    {p.reviewNote && (
                      <p className="text-[11px] opacity-80">{p.reviewNote}</p>
                    )}
                  </div>
                ))}
              </div>
              <div className="hidden sm:block overflow-x-auto mobile-scroll-x">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#20243A]/8 dark:border-white/10 text-[#20243A]/55 dark:text-white/55">
                    <tr>
                      <th className="py-2 pr-4">Plan</th>
                      <th className="py-2 pr-4">Amount</th>
                      <th className="py-2 pr-4">UTR Reference</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#20243A]/8 dark:divide-white/10">
                    {myPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 pr-4 font-semibold">{p.planLabel}</td>
                        <td className="py-2.5 pr-4 tabular-nums">₹{p.amountInr}</td>
                        <td className="py-2.5 pr-4 font-mono">{p.utrReference}</td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`rounded-md px-2 py-0.5 font-semibold uppercase text-[10px] ${
                              p.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : p.status === 'rejected'
                                  ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {p.status}
                          </span>
                          {p.reviewNote && (
                            <p className="mt-0.5 text-[11px] opacity-70">{p.reviewNote}</p>
                          )}
                        </td>
                        <td className="py-2.5 tabular-nums">{formatDate(p.submittedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Comparison Table */}
        <div className="saas-card overflow-hidden">
          <div className="border-b border-[#20243A]/8 dark:border-white/10 px-4 py-4 sm:px-8 sm:py-5">
            <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
              Feature comparison
            </h2>
            <p className="mt-1 text-xs text-[#20243A]/60 dark:text-white/60">
              Paid upgrades require manual UPI transfer verification by the platform owner. No automatic recurring charges are made.
            </p>
            <p className="mt-1.5 text-[11px] font-medium text-[#6655E8] dark:text-[#A599FA] md:hidden">
              Swipe horizontally inside the table to compare all plans.
            </p>
          </div>
          <div className="overflow-x-auto mobile-scroll-x">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B]">
                  <th className="px-6 py-3.5 font-display font-semibold text-[#20243A] dark:text-white">
                    Feature
                  </th>
                  <th className="px-5 py-3.5 font-display font-semibold text-[#20243A] dark:text-white">
                    Free Trial
                  </th>
                  <th className="px-5 py-3.5 font-display font-semibold text-[#20243A] dark:text-white">
                    Basic (₹{pricingConfig.basicMonthlyPriceInr}/mo)
                  </th>
                  <th className="px-5 py-3.5 font-display font-semibold text-[#6655E8] dark:text-[#A599FA]">
                    Pro (₹{pricingConfig.proMonthlyPriceInr}/mo)
                  </th>
                  <th className="px-5 py-3.5 font-display font-semibold text-emerald-700 dark:text-emerald-300">
                    Yearly Pro (₹{pricingConfig.yearlyProPriceInr}/yr)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#20243A]/8 dark:divide-white/10">
                {comparisonRows.map((row) => (
                  <tr key={row.feature}>
                    <td className="px-6 py-3.5 text-[#20243A]/82 dark:text-white/82">
                      {row.feature}
                    </td>
                    {(['trial', 'basic', 'pro', 'yearly_pro'] as const).map((tier) => {
                      const val = row[tier];
                      return (
                        <td key={tier} className="px-5 py-3.5 tabular-nums">
                          {typeof val === 'boolean' ? (
                            val ? (
                              <Check
                                className="h-4 w-4 text-[#6655E8] dark:text-[#A599FA]"
                                aria-label="Included"
                              />
                            ) : (
                              <Minus
                                className="h-4 w-4 text-[#20243A]/28 dark:text-white/28"
                                aria-label="Not included"
                              />
                            )
                          ) : (
                            <span className="font-medium text-[#20243A]/80 dark:text-white/80">
                              {val}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
