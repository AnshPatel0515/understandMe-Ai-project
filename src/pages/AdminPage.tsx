import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Crown,
  Gift,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { fetchAiHealth } from '../lib/api';
import {
  DEFAULT_UPI_CONFIG,
  fetchAdminOverview,
  fetchAdminUpiConfig,
  fetchAdminUpiPayments,
  fetchAdminUsers,
  saveAdminPricingConfig,
  saveAdminUpiConfig,
  updateAdminUserFreeAccess,
  updateAdminUserPlan,
  updateAdminUserSuspension,
  verifyAdminUpiPayment,
} from '../lib/adminApi';
import { listFeedbackForAdmin, updateFeedbackStatus } from '../lib/db';
import { ALL_AI_TOOLS, TOOL_LABELS, type PlatformPricingConfig } from '../../shared/plans';
import type {
  AdminOverviewStats,
  AdminUserSummary,
  AiHealthStatus,
  FeedbackDoc,
  UpiPaymentRecord,
  UpiPublicConfig,
} from '../types';

type AdminTab = 'overview' | 'users' | 'pricing' | 'payments' | 'feedback';

interface PendingAction {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  requiresReason?: boolean;
  run: (reason: string) => Promise<void>;
}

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

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function AdminPage() {
  const {
    user,
    authReady,
    isOwner,
    subscription,
    subscriptionLoading,
    refreshPricingConfig,
    refreshSubscription,
  } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [health, setHealth] = useState<AiHealthStatus | null>(null);
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [feedback, setFeedback] = useState<FeedbackDoc[]>([]);
  const [pricingForm, setPricingForm] = useState<Omit<PlatformPricingConfig, 'updatedAt'> | null>(null);
  const [upiForm, setUpiForm] = useState<Omit<UpiPublicConfig, 'configured' | 'updatedAt'>>({
    enabled: false,
    upiId: '',
    payeeName: '',
    instructions: '',
    qrCodeDataUrl: '',
  });
  const [upiPayments, setUpiPayments] = useState<UpiPaymentRecord[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'active' | 'trial' | 'paid' | 'suspended' | 'free'>('all');
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);
  const [verifiedOwner, setVerifiedOwner] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [reasonInput, setReasonInput] = useState('');

  const canAttemptOwnerLoad = Boolean(
    authReady && !subscriptionLoading && user && isOwner && subscription?.isOwner === true,
  );

  const clearAdminState = useCallback(() => {
    setStats(null);
    setUsers([]);
    setFeedback([]);
    setPricingForm(null);
    setUpiPayments([]);
    setUpiForm({
      enabled: DEFAULT_UPI_CONFIG.enabled,
      upiId: '',
      payeeName: '',
      instructions: '',
      qrCodeDataUrl: '',
    });
    setHealth(null);
    setVerifiedOwner(false);
    setPendingAction(null);
  }, []);

  const loadAll = useCallback(async (q = '') => {
    if (!user || !isOwner || subscription?.isOwner !== true) {
      clearAdminState();
      setAccessDenied(true);
      return;
    }
    setLoading(true);
    setError('');
    setAccessDenied(false);
    try {
      const [overviewData, userList, h, upiCfg, paymentsList] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminUsers(q),
        fetchAiHealth().catch(() => null),
        fetchAdminUpiConfig().catch(() => DEFAULT_UPI_CONFIG),
        fetchAdminUpiPayments().catch(() => []),
      ]);
      setStats(overviewData.stats);
      setUsers(userList);
      setHealth(h);
      const { updatedAt: _ignore, ...editable } = overviewData.pricing;
      setPricingForm(editable);
      setUpiForm({
        enabled: upiCfg.enabled,
        upiId: upiCfg.upiId,
        payeeName: upiCfg.payeeName,
        instructions: upiCfg.instructions,
        qrCodeDataUrl: upiCfg.qrCodeDataUrl || '',
      });
      setUpiPayments(paymentsList);
      setVerifiedOwner(true);
      try {
        const fList = await listFeedbackForAdmin();
        setFeedback(fList);
      } catch {
        // Non-fatal if Firestore feedback query is temporarily unavailable
      }
    } catch (err) {
      clearAdminState();
      setAccessDenied(true);
      const status = (err as { status?: number }).status;
      setError(
        status === 401 || status === 403
          ? 'Access denied. You do not have permission to view this page.'
          : err instanceof Error
            ? err.message
            : 'Unable to verify owner permissions.',
      );
    } finally {
      setLoading(false);
    }
  }, [user, isOwner, subscription?.isOwner, clearAdminState]);

  useEffect(() => {
    if (!authReady || (user && subscriptionLoading)) {
      return;
    }
    if (!canAttemptOwnerLoad) {
      clearAdminState();
      setAccessDenied(true);
      return;
    }
    void loadAll('');
  }, [authReady, user, subscriptionLoading, canAttemptOwnerLoad, clearAdminState, loadAll]);

  const handleSearchUsers = async (nextQuery: string) => {
    setSearchQuery(nextQuery);
    if (!canAttemptOwnerLoad || !verifiedOwner || accessDenied) return;
    try {
      const list = await fetchAdminUsers(nextQuery);
      setUsers(list);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        clearAdminState();
        setAccessDenied(true);
      }
      setError(err instanceof Error ? err.message : 'Unable to search users.');
    }
  };

  const openConfirmation = (action: PendingAction) => {
    if (!canAttemptOwnerLoad || !verifiedOwner || accessDenied) return;
    setReasonInput('');
    setNotice('');
    setError('');
    setPendingAction(action);
  };

  const executeConfirmedAction = async () => {
    if (!pendingAction || !canAttemptOwnerLoad || !verifiedOwner || accessDenied) return;
    setBusyAction(true);
    setError('');
    try {
      await pendingAction.run(reasonInput);
      setPendingAction(null);
      setReasonInput('');
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        clearAdminState();
        setAccessDenied(true);
      }
      setError(err instanceof Error ? err.message : 'Action failed. Please try again.');
    } finally {
      setBusyAction(false);
    }
  };

  const maxToolCount = useMemo(() => {
    if (!stats) return 1;
    const vals = ALL_AI_TOOLS.map((t) => stats.toolUsage[t] ?? 0);
    return Math.max(1, ...vals);
  }, [stats]);

  if (!authReady || (user && subscriptionLoading) || (canAttemptOwnerLoad && loading && !verifiedOwner)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#6655E8]" />
      </div>
    );
  }

  // Strictly fail-closed: NEVER render any admin chrome until server verifies Owner AND returns data
  if (!canAttemptOwnerLoad || accessDenied || !verifiedOwner || !stats) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <div className="rounded-2xl border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#202235] p-10 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#DC4545]/10 text-[#DC4545]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#20243A] dark:text-white">
            Access Denied
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6B7280] dark:text-[#9EA3B8]">
            You do not have permission to view this page.
          </p>
          {error && (
            <p className="mt-4 rounded-xl bg-[#DC4545]/8 dark:bg-[#DC4545]/15 border border-[#DC4545]/20 px-4 py-2.5 text-xs font-medium text-[#DC4545] dark:text-[#FCA5A5]">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={() => navigate(user ? '/dashboard' : '/', { replace: true })}
            className="btn-primary mt-6 !rounded-xl !py-2.5 !px-5 !text-sm"
          >
            {user ? 'Go to Dashboard' : 'Return Home'}
          </button>
        </div>
      </div>
    );
  }

  const pendingPaymentsCount = upiPayments.filter((p) => p.status === 'pending').length;

  const filteredUsers = users.filter((u) => {
    if (userFilter === 'all') return true;
    if (userFilter === 'suspended') return u.suspended;
    if (userFilter === 'free') return u.freeAccessGranted || u.isOwner;
    if (userFilter === 'trial') return u.subscriptionStatus === 'trialing';
    if (userFilter === 'paid') return u.plan === 'basic' || u.plan === 'pro' || u.plan === 'yearly_pro';
    if (userFilter === 'active') return !u.suspended && u.subscriptionStatus !== 'expired';
    return true;
  });

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Overview & Revenue', icon: BarChart3 },
    { id: 'users', label: `Users (${stats?.totalUsers ?? users.length})`, icon: Users },
    { id: 'pricing', label: 'Pricing Control', icon: Settings2 },
    { id: 'payments', label: `UPI Payments (${pendingPaymentsCount} pending)`, icon: CreditCard },
    { id: 'feedback', label: `Feedback (${feedback.length})`, icon: MessageSquare },
  ];

  const handleStatusChange = async (id: string, nextStatus: FeedbackDoc['status']) => {
    if (!canAttemptOwnerLoad || !verifiedOwner || accessDenied) return;
    await updateFeedbackStatus(id, nextStatus);
    setFeedback((prev) => prev.map((f) => (f.id === id ? { ...f, status: nextStatus } : f)));
  };

  const requestPlanChange = (
    target: AdminUserSummary,
    nextPlan: 'trial' | 'basic' | 'pro' | 'yearly_pro' | 'expired',
  ) => {
    const labelMap: Record<typeof nextPlan, string> = {
      trial: 'Free Trial',
      basic: 'Basic Plan',
      pro: 'Pro Plan',
      yearly_pro: 'Yearly Pro Plan',
      expired: 'Expired / No Active Plan',
    };
    openConfirmation({
      title: `Change plan for ${target.displayName}?`,
      description: `This will immediately change ${target.email}'s subscription to ${labelMap[nextPlan]}.`,
      confirmLabel: 'Confirm Plan Change',
      destructive: nextPlan === 'expired',
      run: async () => {
        const updated = await updateAdminUserPlan(target.uid, nextPlan);
        setUsers((prev) => prev.map((u) => (u.uid === target.uid ? updated : u)));
        const overview = await fetchAdminOverview();
        setStats(overview.stats);
        setNotice(`Updated ${target.email} to ${labelMap[nextPlan]}.`);
      },
    });
  };

  const requestFreeAccessToggle = (target: AdminUserSummary) => {
    const nextGrant = !target.freeAccessGranted;
    openConfirmation({
      title: nextGrant
        ? `Grant permanent free access to ${target.displayName}?`
        : `Revoke free access from ${target.displayName}?`,
      description: nextGrant
        ? `${target.email} will get unlimited access to all AI tools with no trial expiration until revoked.`
        : `${target.email} will return to normal subscription and daily request limit rules.`,
      confirmLabel: nextGrant ? 'Grant Free Access' : 'Revoke Free Access',
      destructive: !nextGrant,
      run: async () => {
        const updated = await updateAdminUserFreeAccess(target.uid, nextGrant);
        setUsers((prev) => prev.map((u) => (u.uid === target.uid ? updated : u)));
        const overview = await fetchAdminOverview();
        setStats(overview.stats);
        setNotice(
          nextGrant
            ? `Granted permanent free access to ${target.email}.`
            : `Revoked free access from ${target.email}.`,
        );
      },
    });
  };

  const requestSuspensionToggle = (target: AdminUserSummary) => {
    const nextSuspend = !target.suspended;
    openConfirmation({
      title: nextSuspend
        ? `Suspend account for ${target.displayName}?`
        : `Reactivate account for ${target.displayName}?`,
      description: nextSuspend
        ? `${target.email} will immediately be blocked from calling any AI tools until reactivated.`
        : `${target.email} will regain access according to their current subscription plan.`,
      confirmLabel: nextSuspend ? 'Suspend Account' : 'Reactivate Account',
      destructive: nextSuspend,
      requiresReason: nextSuspend,
      run: async (reason) => {
        const updated = await updateAdminUserSuspension(target.uid, nextSuspend, reason);
        setUsers((prev) => prev.map((u) => (u.uid === target.uid ? updated : u)));
        const overview = await fetchAdminOverview();
        setStats(overview.stats);
        setNotice(
          nextSuspend ? `Suspended ${target.email}.` : `Reactivated ${target.email}.`,
        );
      },
    });
  };

  const requestSavePricing = () => {
    if (!pricingForm) return;
    openConfirmation({
      title: 'Save platform pricing & limit changes?',
      description:
        'Updated prices, daily limits, trial duration, and plan availability will take effect immediately across the Pricing page and backend enforcement.',
      confirmLabel: 'Save Pricing Config',
      run: async () => {
        const saved = await saveAdminPricingConfig(pricingForm);
        const { updatedAt: _ignore, ...editable } = saved;
        setPricingForm(editable);
        await Promise.all([refreshPricingConfig(), refreshSubscription()]);
        setNotice('Pricing and trial rules saved and applied live.');
      },
    });
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-md bg-[#F0EEFE] dark:bg-[#6655E8]/20 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#6655E8] dark:text-[#A599FA]">
            <Crown className="h-3.5 w-3.5" />
            Owner / Super Admin
          </div>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#20243A] dark:text-white">
            Platform Control Center
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#9EA3B8]">
            Server-verified Owner permissions · Permanent unlimited AI access enabled for your account.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll(searchQuery)}
          disabled={loading}
          className="btn-secondary w-full sm:w-auto min-h-[42px] !rounded-xl !py-2 !px-4 !text-sm"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Data
        </button>
      </div>

      {/* Notices */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#DC4545]/25 bg-[#DC4545]/8 dark:bg-[#DC4545]/15 p-4 text-sm text-[#DC4545] dark:text-[#FCA5A5]">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#16A37A]/25 bg-[#16A37A]/8 dark:bg-[#16A37A]/15 p-4 text-sm text-[#16A37A] dark:text-[#6EE7B7]">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="overflow-x-auto mobile-scroll-x border-b border-[#E8E9F1] dark:border-[#2D3048]">
        <div className="flex min-w-max items-center gap-1">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-[#6655E8] dark:text-[#A599FA]'
                    : 'text-[#6B7280] dark:text-[#9EA3B8] hover:text-[#20243A] dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#6655E8] dark:bg-[#8B7CF6]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
            <MetricCard label="Total Registered Users" value={String(stats?.totalUsers ?? 0)} />
            <MetricCard label="Active Users" value={String(stats?.activeUsers ?? 0)} accent />
            <MetricCard label="Free Trial Users" value={String(stats?.trialUsers ?? 0)} />
            <MetricCard label="Basic Subscribers" value={String(stats?.basicSubscribers ?? 0)} />
            <MetricCard
              label="Pro Subscribers"
              value={String((stats?.proSubscribers ?? 0) + (stats?.yearlyProSubscribers ?? 0))}
              sub={`${stats?.proSubscribers ?? 0} monthly · ${stats?.yearlyProSubscribers ?? 0} yearly`}
              accent
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <MetricCard
              label="Total Verified Revenue"
              value={formatInr(stats?.totalVerifiedRevenueInr ?? 0)}
              sub="Verified manual UPI approvals only"
            />
            <MetricCard
              label="Monthly Revenue"
              value={formatInr(stats?.monthlyRevenueInr ?? 0)}
            />
            <MetricCard
              label="Yearly Revenue"
              value={formatInr(stats?.yearlyRevenueInr ?? 0)}
            />
            <MetricCard
              label="Subscription Cancellations"
              value={String(stats?.cancellations ?? 0)}
              sub={`${stats?.suspendedUsers ?? 0} suspended · ${stats?.freeAccessUsers ?? 0} granted free`}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* AI Tool Usage Analytics */}
            <div className="lg:col-span-8 saas-card p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  AI Tool Usage Statistics
                </h2>
                <span className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                  Tracked live on server
                </span>
              </div>
              <div className="mt-5 space-y-3">
                {ALL_AI_TOOLS.map((toolKey) => {
                  const count = stats?.toolUsage?.[toolKey] ?? 0;
                  const pct = Math.round((count / maxToolCount) * 100);
                  return (
                    <div key={toolKey} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#20243A] dark:text-[#D5D8E6]">
                          {TOOL_LABELS[toolKey]}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-[#6655E8] dark:text-[#A599FA]">
                          {count}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F2F8] dark:bg-[#191B2B]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#6655E8] to-[#8B7CF6] transition-all"
                          style={{ width: `${Math.max(count > 0 ? 3 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* System Summary */}
            <div className="lg:col-span-4 saas-card p-6 space-y-4 h-fit">
              <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                Platform Status
              </h2>
              <div className="rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] p-4">
                <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">Gemini AI Service</p>
                <p className="mt-1 font-display text-base font-bold text-[#20243A] dark:text-white">
                  {health ? (health.geminiConfigured ? 'Configured & Ready' : 'Missing Key') : 'Checking…'}
                </p>
                <p className="mt-0.5 text-xs font-mono text-[#6B7280] dark:text-[#9EA3B8]">
                  {health?.model ?? ''}
                </p>
              </div>
              <div className="rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] p-4">
                <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">Owner Entitlement</p>
                <p className="mt-1 text-sm font-semibold text-[#16A37A] dark:text-[#6EE7B7]">
                  Permanent Unlimited Access
                </p>
                <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                  Exempt from billing, trial expiration, and daily request limits.
                </p>
              </div>
              <div className="rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] p-4">
                <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">Billing Mode</p>
                <p className="mt-1 text-sm font-semibold text-[#20243A] dark:text-white">
                  {upiForm.enabled && upiForm.upiId.trim()
                    ? 'Manual UPI (Owner Verified)'
                    : 'Payment setup is pending'}
                </p>
                <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                  Revenue counters update only from verified payment records.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* USERS TAB */}
      {tab === 'users' && (
        <div className="saas-card overflow-hidden">
          <div className="space-y-4 border-b border-[#E8E9F1] dark:border-[#2D3048] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                  User Management
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                  Change plans, grant or revoke free access, and suspend or reactivate accounts.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280] dark:text-[#9EA3B8]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => void handleSearchUsers(e.target.value)}
                  placeholder="Search name, email, UID, or plan…"
                  className="form-field py-2 pl-9 pr-3 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'Active' },
                  { id: 'trial', label: 'Trial' },
                  { id: 'paid', label: 'Paid' },
                  { id: 'free', label: 'Free / Owner' },
                  { id: 'suspended', label: 'Suspended' },
                ] as const
              ).map((chip) => {
                const active = userFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setUserFilter(chip.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#6655E8] text-white'
                        : 'bg-[#F7F8FC] dark:bg-[#191B2B] text-[#6B7280] dark:text-[#9EA3B8] hover:text-[#20243A] dark:hover:text-white border border-[#E8E9F1] dark:border-[#2D3048]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
              <span className="ml-auto text-xs text-[#6B7280] dark:text-[#9EA3B8] tabular-nums">
                Showing {filteredUsers.length} of {users.length}
              </span>
            </div>
          </div>

          <div className="md:hidden divide-y divide-[#E8E9F1] dark:divide-[#2D3048]">
            {filteredUsers.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-[#6B7280] dark:text-[#9EA3B8]">
                No matching users found.
              </p>
            ) : (
              filteredUsers.map((u) => (
                <div
                  key={u.uid}
                  className={`p-4 space-y-3 ${
                    u.suspended ? 'bg-[#DC4545]/5 dark:bg-[#DC4545]/10' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-sm text-[#20243A] dark:text-white break-words">
                          {u.displayName}
                        </span>
                        {u.isOwner && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#6655E8] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            <Crown className="h-2.5 w-2.5 text-amber-200" />
                            OWNER
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8] break-all">
                        {u.email}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        u.isOwner
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                          : u.suspended
                            ? 'bg-[#DC4545]/12 text-[#DC4545] dark:bg-[#DC4545]/20 dark:text-[#FCA5A5]'
                            : u.freeAccessGranted
                              ? 'bg-[#16A37A]/12 text-[#16A37A] dark:bg-[#16A37A]/20 dark:text-[#6EE7B7]'
                              : u.subscriptionStatus === 'expired'
                                ? 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                                : 'bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/22 dark:text-[#B9B0FC]'
                      }`}
                    >
                      {u.planLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-2.5 text-[11px]">
                    <div>
                      <p className="text-[#6B7280] dark:text-[#9EA3B8]">Trial</p>
                      <p className="mt-0.5 font-semibold text-[#20243A] dark:text-white">
                        {u.isOwner
                          ? 'Never'
                          : u.freeAccessGranted
                            ? 'Exempt'
                            : u.trialEndDate
                              ? formatDate(u.trialEndDate)
                              : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6B7280] dark:text-[#9EA3B8]">Today</p>
                      <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#20243A] dark:text-white">
                        {u.dailyUsed} / {u.dailyLimit === null ? '∞' : u.dailyLimit}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6B7280] dark:text-[#9EA3B8]">Joined</p>
                      <p className="mt-0.5 font-semibold text-[#20243A] dark:text-white">
                        {formatDate(u.createdAt)}
                      </p>
                    </div>
                  </div>

                  {u.isOwner ? (
                    <p className="text-xs font-medium text-[#6B7280] dark:text-[#9EA3B8]">
                      Protected Owner Account
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <select
                        aria-label={`Change plan for ${u.email}`}
                        value={
                          u.subscriptionStatus === 'expired'
                            ? 'expired'
                            : u.plan === 'basic' || u.plan === 'pro' || u.plan === 'yearly_pro'
                              ? u.plan
                              : 'trial'
                        }
                        onChange={(e) =>
                          requestPlanChange(
                            u,
                            e.target.value as 'trial' | 'basic' | 'pro' | 'yearly_pro' | 'expired',
                          )
                        }
                        className="min-h-[40px] w-full rounded-xl border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#191B2B] px-3 py-2 text-xs font-medium text-[#20243A] dark:text-white"
                      >
                        <option value="trial">Trial</option>
                        <option value="basic">Basic</option>
                        <option value="pro">Pro</option>
                        <option value="yearly_pro">Yearly Pro</option>
                        <option value="expired">Expired</option>
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => requestFreeAccessToggle(u)}
                          className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                            u.freeAccessGranted
                              ? 'border-[#16A37A]/35 bg-[#16A37A]/10 text-[#16A37A] dark:text-[#6EE7B7]'
                              : 'border-[#E8E9F1] dark:border-[#2D3048] text-[#20243A] dark:text-[#D5D8E6]'
                          }`}
                        >
                          <Gift className="h-3.5 w-3.5" />
                          {u.freeAccessGranted ? 'Revoke Free' : 'Grant Free'}
                        </button>
                        <button
                          type="button"
                          onClick={() => requestSuspensionToggle(u)}
                          className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                            u.suspended
                              ? 'border-[#16A37A]/35 bg-[#16A37A]/10 text-[#16A37A] dark:text-[#6EE7B7]'
                              : 'border-[#DC4545]/35 text-[#DC4545] dark:text-[#FCA5A5]'
                          }`}
                        >
                          <Ban className="h-3.5 w-3.5" />
                          {u.suspended ? 'Reactivate' : 'Suspend'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="border-b border-[#E8E9F1] dark:border-[#2D3048] bg-[#F7F8FC] dark:bg-[#191B2B] text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">User</th>
                  <th className="px-4 py-3.5 font-semibold">Status &amp; Plan</th>
                  <th className="px-4 py-3.5 font-semibold">Trial Expiration</th>
                  <th className="px-4 py-3.5 font-semibold">Usage Today</th>
                  <th className="px-4 py-3.5 font-semibold">Created</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E9F1] dark:divide-[#2D3048]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-[#6B7280] dark:text-[#9EA3B8]">
                      No matching users found.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr
                      key={u.uid}
                      className={`transition-colors hover:bg-[#F7F8FC]/60 dark:hover:bg-[#191B2B]/60 ${
                        u.suspended ? 'bg-[#DC4545]/5 dark:bg-[#DC4545]/10' : ''
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#20243A] dark:text-white">
                            {u.displayName}
                          </span>
                          {u.isOwner && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#6655E8] px-1.5 py-0.5 text-[10px] font-bold text-white">
                              <Crown className="h-2.5 w-2.5 text-amber-200" />
                              OWNER
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#6B7280] dark:text-[#9EA3B8]">{u.email}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${
                            u.isOwner
                              ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                              : u.suspended
                                ? 'bg-[#DC4545]/12 text-[#DC4545] dark:bg-[#DC4545]/20 dark:text-[#FCA5A5]'
                                : u.freeAccessGranted
                                  ? 'bg-[#16A37A]/12 text-[#16A37A] dark:bg-[#16A37A]/20 dark:text-[#6EE7B7]'
                                  : u.subscriptionStatus === 'expired'
                                    ? 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                                    : 'bg-[#F0EEFE] text-[#6655E8] dark:bg-[#6655E8]/22 dark:text-[#B9B0FC]'
                          }`}
                        >
                          {u.planLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                        {u.isOwner ? (
                          'Never expires'
                        ) : u.freeAccessGranted ? (
                          'Exempt'
                        ) : u.trialEndDate ? (
                          <div>
                            <div className="text-[#20243A] dark:text-[#D5D8E6]">{formatDate(u.trialEndDate)}</div>
                            {u.subscriptionStatus === 'trialing' && (
                              <span className="text-[11px] text-[#6655E8] dark:text-[#A599FA]">
                                {u.remainingTrialDays}d left
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[#20243A] dark:text-[#D5D8E6]">
                        {u.dailyUsed} / {u.dailyLimit === null ? '∞' : u.dailyLimit}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#6B7280] dark:text-[#9EA3B8]">
                        {formatDate(u.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {u.isOwner ? (
                          <span className="text-xs font-medium text-[#6B7280] dark:text-[#9EA3B8]">
                            Protected Owner
                          </span>
                        ) : (
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            <select
                              aria-label={`Change plan for ${u.email}`}
                              value={
                                u.subscriptionStatus === 'expired'
                                  ? 'expired'
                                  : u.plan === 'basic' || u.plan === 'pro' || u.plan === 'yearly_pro'
                                    ? u.plan
                                    : 'trial'
                              }
                              onChange={(e) =>
                                requestPlanChange(
                                  u,
                                  e.target.value as 'trial' | 'basic' | 'pro' | 'yearly_pro' | 'expired',
                                )
                              }
                              className="rounded-lg border border-[#E8E9F1] dark:border-[#2D3048] bg-white dark:bg-[#191B2B] px-2.5 py-1.5 text-xs font-medium text-[#20243A] dark:text-white"
                            >
                              <option value="trial">Trial</option>
                              <option value="basic">Basic</option>
                              <option value="pro">Pro</option>
                              <option value="yearly_pro">Yearly Pro</option>
                              <option value="expired">Expired</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => requestFreeAccessToggle(u)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                                u.freeAccessGranted
                                  ? 'border-[#16A37A]/35 bg-[#16A37A]/10 text-[#16A37A] dark:text-[#6EE7B7]'
                                  : 'border-[#E8E9F1] dark:border-[#2D3048] text-[#20243A] dark:text-[#D5D8E6] hover:bg-[#F0EEFE] dark:hover:bg-[#6655E8]/15'
                              }`}
                            >
                              <Gift className="h-3.5 w-3.5" />
                              {u.freeAccessGranted ? 'Revoke Free' : 'Grant Free'}
                            </button>

                            <button
                              type="button"
                              onClick={() => requestSuspensionToggle(u)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                                u.suspended
                                  ? 'border-[#16A37A]/35 bg-[#16A37A]/10 text-[#16A37A] dark:text-[#6EE7B7]'
                                  : 'border-[#DC4545]/35 text-[#DC4545] hover:bg-[#DC4545]/8 dark:text-[#FCA5A5]'
                              }`}
                            >
                              <Ban className="h-3.5 w-3.5" />
                              {u.suspended ? 'Reactivate' : 'Suspend'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PRICING CONTROL TAB */}
      {tab === 'pricing' && pricingForm && (
        <div className="saas-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                Pricing &amp; Trial Control
              </h2>
              <p className="mt-1 text-sm text-[#20243A]/65 dark:text-white/65">
                Adjust prices (INR), daily usage limits, free trial length, and plan availability.
                Changes apply immediately on the Pricing page and backend enforcement.
              </p>
            </div>
            <button
              type="button"
              onClick={requestSavePricing}
              disabled={busyAction}
              className="btn-primary w-full sm:w-auto min-h-[44px] !rounded-xl !py-2.5 !px-5 !text-sm"
            >
              Save Changes
            </button>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {/* Free Trial Settings */}
            <div className="rounded-2xl border border-[#20243A]/10 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                  Free Trial
                </h3>
                <ToggleSwitch
                  checked={pricingForm.freeTrialEnabled}
                  onChange={(v) => setPricingForm({ ...pricingForm, freeTrialEnabled: v })}
                  label="Enabled"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField
                  label="Trial Duration (days)"
                  value={pricingForm.freeTrialDays}
                  min={1}
                  max={365}
                  onChange={(v) => setPricingForm({ ...pricingForm, freeTrialDays: v })}
                />
                <NumberField
                  label="Daily Limit (req/day)"
                  value={pricingForm.trialDailyLimit}
                  min={0}
                  max={10000}
                  onChange={(v) => setPricingForm({ ...pricingForm, trialDailyLimit: v })}
                />
              </div>
            </div>

            {/* Basic Plan */}
            <div className="rounded-2xl border border-[#20243A]/10 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#20243A] dark:text-white">
                  Basic Plan
                </h3>
                <ToggleSwitch
                  checked={pricingForm.basicEnabled}
                  onChange={(v) => setPricingForm({ ...pricingForm, basicEnabled: v })}
                  label="Enabled"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField
                  label="Monthly Price (₹ INR)"
                  value={pricingForm.basicMonthlyPriceInr}
                  min={0}
                  max={100000}
                  onChange={(v) => setPricingForm({ ...pricingForm, basicMonthlyPriceInr: v })}
                />
                <NumberField
                  label="Daily Limit (req/day)"
                  value={pricingForm.basicDailyLimit}
                  min={0}
                  max={10000}
                  onChange={(v) => setPricingForm({ ...pricingForm, basicDailyLimit: v })}
                />
              </div>
            </div>

            {/* Pro Monthly Plan */}
            <div className="rounded-2xl border border-[#6655E8]/35 bg-[#F7F8FC] dark:bg-[#191B2B] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#6655E8] dark:text-[#A599FA]">
                  Pro Plan (Monthly)
                </h3>
                <ToggleSwitch
                  checked={pricingForm.proEnabled}
                  onChange={(v) => setPricingForm({ ...pricingForm, proEnabled: v })}
                  label="Enabled"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField
                  label="Monthly Price (₹ INR)"
                  value={pricingForm.proMonthlyPriceInr}
                  min={0}
                  max={100000}
                  onChange={(v) => setPricingForm({ ...pricingForm, proMonthlyPriceInr: v })}
                />
                <NumberField
                  label="Daily Limit (req/day)"
                  value={pricingForm.proDailyLimit}
                  min={0}
                  max={10000}
                  onChange={(v) => setPricingForm({ ...pricingForm, proDailyLimit: v })}
                />
              </div>
            </div>

            {/* Yearly Pro Plan */}
            <div className="rounded-2xl border border-emerald-500/30 bg-[#F7F8FC] dark:bg-[#191B2B] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-emerald-700 dark:text-emerald-300">
                  Yearly Pro Plan
                </h3>
                <ToggleSwitch
                  checked={pricingForm.yearlyProEnabled}
                  onChange={(v) => setPricingForm({ ...pricingForm, yearlyProEnabled: v })}
                  label="Enabled"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField
                  label="Yearly Price (₹ INR)"
                  value={pricingForm.yearlyProPriceInr}
                  min={0}
                  max={1000000}
                  onChange={(v) => setPricingForm({ ...pricingForm, yearlyProPriceInr: v })}
                />
                <NumberField
                  label="Daily Limit (req/day)"
                  value={pricingForm.yearlyProDailyLimit}
                  min={0}
                  max={10000}
                  onChange={(v) => setPricingForm({ ...pricingForm, yearlyProDailyLimit: v })}
                />
              </div>
              <p className="text-xs text-[#20243A]/65 dark:text-white/65">
                Calculated savings vs monthly Pro:{' '}
                <strong>
                  {formatInr(
                    Math.max(0, pricingForm.proMonthlyPriceInr * 12 - pricingForm.yearlyProPriceInr),
                  )}
                  /year
                </strong>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* UPI PAYMENTS TAB */}
      {tab === 'payments' && (
        <div className="space-y-6">
          <div className="saas-card p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#20243A] dark:text-white">
                  Manual UPI Payment Settings
                </h2>
                <p className="mt-1 text-xs text-[#20243A]/60 dark:text-white/60">
                  When disabled or empty, the Pricing page shows &ldquo;Payment setup is pending&rdquo;.
                </p>
              </div>
              <ToggleSwitch
                checked={upiForm.enabled}
                onChange={(v) => setUpiForm((prev) => ({ ...prev, enabled: v }))}
                label="Accepting UPI"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1">
                  UPI ID
                </label>
                <input
                  type="text"
                  value={upiForm.upiId}
                  onChange={(e) => setUpiForm((prev) => ({ ...prev, upiId: e.target.value }))}
                  placeholder="yourname@upi"
                  className="form-field font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1">
                  Payee Name
                </label>
                <input
                  type="text"
                  value={upiForm.payeeName}
                  onChange={(e) => setUpiForm((prev) => ({ ...prev, payeeName: e.target.value }))}
                  placeholder="Your Name or Business Name"
                  className="form-field"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1">
                Payment Instructions (shown on Pricing page)
              </label>
              <textarea
                rows={3}
                value={upiForm.instructions}
                onChange={(e) => setUpiForm((prev) => ({ ...prev, instructions: e.target.value }))}
                placeholder="Send the exact plan amount via UPI and enter the 12-digit UTR number."
                className="form-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1">
                Optional UPI QR Code Image (PNG, JPEG, or WEBP · max 380 KB)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 380 * 1024) {
                      setError('QR code image must be 380 KB or smaller.');
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      const res = typeof reader.result === 'string' ? reader.result : '';
                      setUpiForm((prev) => ({ ...prev, qrCodeDataUrl: res }));
                    };
                    reader.readAsDataURL(file);
                  }}
                  className="text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#F0EEFE] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#5544D6]"
                />
                {upiForm.qrCodeDataUrl && (
                  <button
                    type="button"
                    onClick={() => setUpiForm((prev) => ({ ...prev, qrCodeDataUrl: '' }))}
                    className="text-xs font-semibold text-red-500 hover:underline cursor-pointer"
                  >
                    Remove QR
                  </button>
                )}
              </div>
              {upiForm.qrCodeDataUrl && (
                <div className="mt-3 inline-block rounded-xl border border-[#20243A]/10 bg-white p-2">
                  <img
                    src={upiForm.qrCodeDataUrl}
                    alt="UPI QR preview"
                    className="h-32 w-32 object-contain"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={busyAction}
              onClick={async () => {
                setBusyAction(true);
                setError('');
                setNotice('');
                try {
                  const saved = await saveAdminUpiConfig(upiForm);
                  setUpiForm({
                    enabled: saved.enabled,
                    upiId: saved.upiId,
                    payeeName: saved.payeeName,
                    instructions: saved.instructions,
                    qrCodeDataUrl: saved.qrCodeDataUrl || '',
                  });
                  setNotice('Manual UPI settings saved.');
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not save UPI settings.');
                } finally {
                  setBusyAction(false);
                }
              }}
              className="btn-primary w-full sm:w-auto min-h-[44px] !py-2.5 !px-5 !text-sm disabled:opacity-60"
            >
              {busyAction && <Loader2 className="h-4 w-4 animate-spin" />}
              Save UPI Settings
            </button>
          </div>

          <div className="saas-card overflow-hidden">
            <div className="border-b border-[#20243A]/8 dark:border-white/10 p-6">
              <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
                Submitted UPI Payments ({upiPayments.length})
              </h2>
              <p className="mt-0.5 text-xs text-[#20243A]/60 dark:text-white/60">
                Verify the UTR inside your bank/UPI app before approving. Approval activates the plan and records real revenue.
              </p>
            </div>
            {upiPayments.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#20243A]/60 dark:text-white/60">
                No UPI payment submissions yet.
              </p>
            ) : (
              <>
              <div className="md:hidden divide-y divide-[#20243A]/8 dark:divide-white/10">
                {upiPayments.map((p) => (
                  <div key={p.id} className="p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[#20243A] dark:text-white break-words">
                          {p.userName}
                        </p>
                        <p className="opacity-65 break-all">{p.userEmail}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 font-semibold uppercase text-[10px] ${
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
                    <div className="rounded-xl bg-[#F7F8FC] dark:bg-[#191B2B] p-3 space-y-1">
                      <p className="font-semibold text-[#20243A] dark:text-white tabular-nums">
                        {p.planLabel} · <span className="text-[#6655E8] dark:text-[#A599FA]">₹{p.amountInr}</span>
                      </p>
                      <p className="font-mono break-all">UTR: {p.utrReference}</p>
                      <p className="opacity-70">Payer: {p.payerName}</p>
                      {p.note && <p className="opacity-65 italic">{p.note}</p>}
                      {p.reviewNote && <p className="opacity-75">Note: {p.reviewNote}</p>}
                    </div>
                    {p.status === 'pending' ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={reviewNotes[p.id] || ''}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          placeholder="Optional review note"
                          className="w-full min-h-[40px] rounded-xl border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#191B2B] px-3 py-2 text-xs"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={async () => {
                              setBusyAction(true);
                              setError('');
                              try {
                                const updated = await verifyAdminUpiPayment(
                                  p.id,
                                  'approved',
                                  reviewNotes[p.id],
                                );
                                setUpiPayments((prev) =>
                                  prev.map((x) => (x.id === p.id ? updated : x)),
                                );
                                const overview = await fetchAdminOverview();
                                setStats(overview.stats);
                                setNotice(`Approved payment ${p.utrReference} and activated ${p.planLabel}.`);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Approval failed.');
                              } finally {
                                setBusyAction(false);
                              }
                            }}
                            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 font-semibold text-white cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={async () => {
                              setBusyAction(true);
                              setError('');
                              try {
                                const updated = await verifyAdminUpiPayment(
                                  p.id,
                                  'rejected',
                                  reviewNotes[p.id],
                                );
                                setUpiPayments((prev) =>
                                  prev.map((x) => (x.id === p.id ? updated : x)),
                                );
                                setNotice(`Rejected payment ${p.utrReference}.`);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Rejection failed.');
                              } finally {
                                setBusyAction(false);
                              }
                            }}
                            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 font-semibold text-white cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] opacity-60 tabular-nums">
                        Reviewed {formatDate(p.reviewedAt)}
                      </p>
                    )}
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[880px] text-left text-xs">
                  <thead className="border-b border-[#20243A]/8 dark:border-white/10 bg-[#F7F8FC] dark:bg-[#191B2B] text-[#20243A]/65 dark:text-white/65">
                    <tr>
                      <th className="px-5 py-3 font-semibold">User</th>
                      <th className="px-4 py-3 font-semibold">Plan &amp; Amount</th>
                      <th className="px-4 py-3 font-semibold">Payer / UTR</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 font-semibold text-right">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#20243A]/8 dark:divide-white/10">
                    {upiPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#20243A] dark:text-white">{p.userName}</p>
                          <p className="opacity-65">{p.userEmail}</p>
                        </td>
                        <td className="px-4 py-3.5 tabular-nums">
                          <p className="font-semibold">{p.planLabel}</p>
                          <p className="text-[#6655E8] dark:text-[#A599FA] font-bold">₹{p.amountInr}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-mono font-semibold">{p.utrReference}</p>
                          <p className="opacity-70">{p.payerName}</p>
                          {p.note && <p className="opacity-60 italic mt-0.5">{p.note}</p>}
                        </td>
                        <td className="px-4 py-3.5">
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
                          {p.reviewNote && <p className="mt-1 opacity-70">{p.reviewNote}</p>}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {p.status === 'pending' ? (
                            <div className="flex flex-col items-end gap-2">
                              <input
                                type="text"
                                value={reviewNotes[p.id] || ''}
                                onChange={(e) =>
                                  setReviewNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                                }
                                placeholder="Optional review note"
                                className="w-48 rounded-lg border border-[#20243A]/12 dark:border-white/15 bg-white dark:bg-[#191B2B] px-2.5 py-1 text-[11px]"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={async () => {
                                    setBusyAction(true);
                                    setError('');
                                    try {
                                      const updated = await verifyAdminUpiPayment(
                                        p.id,
                                        'approved',
                                        reviewNotes[p.id],
                                      );
                                      setUpiPayments((prev) =>
                                        prev.map((x) => (x.id === p.id ? updated : x)),
                                      );
                                      const overview = await fetchAdminOverview();
                                      setStats(overview.stats);
                                      setNotice(`Approved payment ${p.utrReference} and activated ${p.planLabel}.`);
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : 'Approval failed.');
                                    } finally {
                                      setBusyAction(false);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={async () => {
                                    setBusyAction(true);
                                    setError('');
                                    try {
                                      const updated = await verifyAdminUpiPayment(
                                        p.id,
                                        'rejected',
                                        reviewNotes[p.id],
                                      );
                                      setUpiPayments((prev) =>
                                        prev.map((x) => (x.id === p.id ? updated : x)),
                                      );
                                      setNotice(`Rejected payment ${p.utrReference}.`);
                                    } catch (err) {
                                      setError(err instanceof Error ? err.message : 'Rejection failed.');
                                    } finally {
                                      setBusyAction(false);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="h-3.5 w-3.5" /> Reject
                                </button>
                              </div>
                            </div>
                          ) : (
                            <span className="opacity-55">{formatDate(p.reviewedAt)}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* FEEDBACK TAB */}
      {tab === 'feedback' && (
        <section className="saas-card p-6">
          <h2 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
            Feedback &amp; Abuse Reports
          </h2>
          {feedback.length === 0 ? (
            <p className="py-8 text-sm text-[#20243A]/60 dark:text-white/60">
              No feedback or reports have been submitted yet.
            </p>
          ) : (
            <>
              <div className="md:hidden mt-4 divide-y divide-[#20243A]/8 dark:divide-white/10">
                {feedback.map((f) => (
                  <div key={f.id} className="py-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-md bg-[#F0EEFE] dark:bg-[#6655E8]/22 px-2 py-0.5 text-[11px] font-semibold capitalize text-[#6655E8] dark:text-[#C4BCFF]">
                        {f.category.replace('_', ' ')}
                      </span>
                      <select
                        value={f.status}
                        onChange={(e) =>
                          void handleStatusChange(f.id, e.target.value as FeedbackDoc['status'])
                        }
                        className="min-h-[38px] rounded-lg border border-[#20243A]/15 dark:border-white/15 bg-[#F7F8FC] dark:bg-[#191B2B] px-2.5 py-1.5 text-xs font-medium"
                      >
                        <option value="open">open</option>
                        <option value="reviewing">reviewing</option>
                        <option value="resolved">resolved</option>
                      </select>
                    </div>
                    <p className="font-semibold text-sm text-[#20243A] dark:text-white">
                      {f.subject}
                    </p>
                    <p className="text-[#20243A]/72 dark:text-white/72 leading-relaxed">
                      {f.message}
                    </p>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#9EA3B8] break-all">
                      {f.userEmail}
                    </p>
                  </div>
                ))}
              </div>
              <div className="hidden md:block mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                <thead className="border-b border-[#20243A]/10 dark:border-white/10 text-xs text-[#20243A]/60 dark:text-white/60">
                  <tr>
                    <th className="py-3 pr-4">Category</th>
                    <th className="py-3 pr-4">Subject</th>
                    <th className="py-3 pr-4">User</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#20243A]/8 dark:divide-white/10">
                  {feedback.map((f) => (
                    <tr key={f.id}>
                      <td className="py-3 pr-4 capitalize text-xs font-medium">
                        {f.category.replace('_', ' ')}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-[#20243A] dark:text-white">{f.subject}</p>
                        <p className="mt-0.5 text-xs text-[#20243A]/65 dark:text-white/65 line-clamp-2">
                          {f.message}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#20243A]/70 dark:text-white/70">
                        {f.userEmail}
                      </td>
                      <td className="py-3">
                        <select
                          value={f.status}
                          onChange={(e) =>
                            void handleStatusChange(f.id, e.target.value as FeedbackDoc['status'])
                          }
                          className="rounded-lg border border-[#20243A]/15 dark:border-white/15 bg-[#F7F8FC] dark:bg-[#191B2B] px-2.5 py-1.5 text-xs"
                        >
                          <option value="open">open</option>
                          <option value="reviewing">reviewing</option>
                          <option value="resolved">resolved</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* Confirmation Modal (no window.confirm) */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto um-scroll rounded-t-2xl sm:rounded-2xl border border-[#20243A]/10 dark:border-white/15 bg-white dark:bg-[#202235] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-[#20243A] dark:text-white">
              {pendingAction.title}
            </h3>
            <p className="text-sm text-[#20243A]/72 dark:text-white/72">
              {pendingAction.description}
            </p>
            {pendingAction.requiresReason && (
              <div>
                <label className="block text-xs font-semibold text-[#20243A]/75 dark:text-white/75 mb-1">
                  Reason (optional)
                </label>
                <input
                  type="text"
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  maxLength={240}
                  placeholder="e.g., Abuse prevention or billing review"
                  className="w-full rounded-xl border border-[#20243A]/15 dark:border-white/15 bg-[#F7F8FC] dark:bg-[#191B2B] px-3.5 py-2 text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setPendingAction(null)}
                className="rounded-xl border border-[#20243A]/15 dark:border-white/15 px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void executeConfirmedAction()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-60 ${
                  pendingAction.destructive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#6655E8] hover:bg-[#5544D6]'
                }`}
              >
                {busyAction && <Loader2 className="h-4 w-4 animate-spin" />}
                {pendingAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="saas-card p-4 sm:p-5">
      <p className="text-[11px] sm:text-xs font-medium text-[#6B7280] dark:text-[#9EA3B8]">{label}</p>
      <p
        className={`mt-1.5 sm:mt-2 font-display text-xl sm:text-2xl font-bold tabular-nums ${
          accent ? 'text-[#6655E8] dark:text-[#A599FA]' : 'text-[#20243A] dark:text-white'
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#9EA3B8]">{sub}</p>}
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[#20243A]/80 dark:text-[#D5D8E6] mb-1">
        {label}
      </label>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const parsed = Number.parseInt(e.target.value, 10);
          onChange(Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : min);
        }}
        className="form-field tabular-nums"
      />
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
        checked
          ? 'bg-[#16A37A]/12 text-[#16A37A] dark:bg-[#16A37A]/20 dark:text-[#6EE7B7]'
          : 'bg-[#F1F2F8] text-[#6B7280] dark:bg-[#2A2D45] dark:text-[#9EA3B8]'
      }`}
    >
      <span
        className={`h-2 w-2 rounded-full ${checked ? 'bg-[#16A37A]' : 'bg-[#6B7280]'}`}
      />
      {checked ? label : 'Disabled'}
    </button>
  );
}
