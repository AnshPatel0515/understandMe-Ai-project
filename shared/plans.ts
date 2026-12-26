import type { HistoryToolKey } from '../src/types';

export type PlanId = 'owner' | 'trial' | 'free' | 'basic' | 'pro' | 'yearly_pro' | 'business';
export type SubscriptionStatus = 'owner' | 'trialing' | 'active' | 'expired' | 'suspended';
export type BillingInterval = 'none' | 'monthly' | 'yearly';

export const TRIAL_DURATION_DAYS = 7;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;

export const PRO_MONTHLY_INR = 99;
export const YEARLY_PRO_INR = 799;
export const BASIC_MONTHLY_INR = 49;
export const YEARLY_MONTHLY_EQUIVALENT_INR = PRO_MONTHLY_INR * 12; // 1188
export const YEARLY_SAVINGS_INR = YEARLY_MONTHLY_EQUIVALENT_INR - YEARLY_PRO_INR; // 389
export const YEARLY_SAVINGS_PERCENT = Math.round(
  (YEARLY_SAVINGS_INR / YEARLY_MONTHLY_EQUIVALENT_INR) * 100,
); // 33

export interface PlatformPricingConfig {
  basicMonthlyPriceInr: number;
  proMonthlyPriceInr: number;
  yearlyProPriceInr: number;
  trialDailyLimit: number;
  basicDailyLimit: number;
  proDailyLimit: number;
  yearlyProDailyLimit: number;
  freeTrialDays: number;
  freeTrialEnabled: boolean;
  basicEnabled: boolean;
  proEnabled: boolean;
  yearlyProEnabled: boolean;
  updatedAt: string;
}

export const DEFAULT_PRICING_CONFIG: PlatformPricingConfig = {
  basicMonthlyPriceInr: BASIC_MONTHLY_INR,
  proMonthlyPriceInr: PRO_MONTHLY_INR,
  yearlyProPriceInr: YEARLY_PRO_INR,
  trialDailyLimit: 5,
  basicDailyLimit: 20,
  proDailyLimit: 100,
  yearlyProDailyLimit: 100,
  freeTrialDays: TRIAL_DURATION_DAYS,
  freeTrialEnabled: true,
  basicEnabled: true,
  proEnabled: true,
  yearlyProEnabled: true,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const BASIC_ALLOWED_TOOLS: readonly HistoryToolKey[] = [
  'explainer',
  'image',
  'chat',
  'quiz',
  'ask-document',
  'translator',
  'smart-summary',
  'ocr-scanner',
  'voice-assistant',
  'url-explainer',
  'math-solver',
  'email-writer',
  'notes-generator',
  'language-practice',
] as const;

export const ALL_AI_TOOLS: readonly HistoryToolKey[] = [
  'explainer',
  'ask-document',
  'image',
  'website-explainer',
  'url-explainer',
  'youtube-explainer',
  'ocr-scanner',
  'translator',
  'smart-summary',
  'form-assistant',
  'chat',
  'voice-assistant',
  'ai-tutor',
  'study-mode',
  'flashcards',
  'exam-preparation',
  'quiz',
  'presentation',
  'writing-helper',
  'email-writer',
  'resume',
  'interview-preparation',
  'compare',
  'mindmap',
  'knowledge-graph',
  'video',
  'pdf-notes',
  'math-solver',
  'code-explainer',
  'study-planner',
  'business-analyzer',
  'notes-generator',
  'language-practice',
  'fact-checker',
  'study-workspace',
  'ai-personalization',
] as const;

export const TOOL_LABELS: Record<HistoryToolKey, string> = {
  explainer: 'Document Explainer',
  'ask-document': 'Ask Your Document',
  image: 'Image Explainer',
  chat: 'AI Chat',
  quiz: 'Quiz Generator',
  'study-mode': 'AI Study Mode',
  presentation: 'Presentation Maker',
  resume: 'Resume Helper',
  compare: 'Document Comparison',
  mindmap: 'Mind Map Generator',
  video: 'Video Explainer',
  'website-explainer': 'Website Explainer',
  'form-assistant': 'Smart Form Assistant',
  flashcards: 'AI Flashcard Generator',
  'exam-preparation': 'Exam Preparation Mode',
  translator: 'Document Translator',
  'writing-helper': 'Writing & Grammar Helper',
  'pdf-notes': 'PDF Highlight & Notes',
  'ocr-scanner': 'OCR Scanner',
  'smart-summary': 'Smart Summary Length',
  'ai-tutor': 'Personal AI Tutor',
  'voice-assistant': 'Voice AI Assistant',
  'youtube-explainer': 'YouTube Explainer',
  'url-explainer': 'URL Explainer',
  'math-solver': 'Math Problem Solver',
  'code-explainer': 'Code Explainer',
  'email-writer': 'Email & Letter Writer',
  'knowledge-graph': 'Knowledge Graph',
  'study-planner': 'AI Study Planner',
  'interview-preparation': 'Interview Preparation',
  'business-analyzer': 'Business Document Analyzer',
  'notes-generator': 'AI Notes Generator',
  'language-practice': 'Language Practice',
  'fact-checker': 'AI Fact Checker',
  'study-workspace': 'Shared Study Workspace',
  'ai-personalization': 'AI Personalization',
};

export interface PlanDefinition {
  id: 'trial' | 'basic' | 'pro' | 'yearly_pro';
  name: string;
  badge?: string;
  audience: string;
  priceInr: number;
  priceLabel: string;
  shortCadence: string;
  cadence: string;
  billingInterval: BillingInterval;
  dailyLimit: number;
  enabled: boolean;
  description: string;
  ctaLabel: string;
  featured: boolean;
  availableNow: boolean;
  savingsLabel?: string;
  limits: string[];
  allowedTools: readonly HistoryToolKey[];
}

export function buildPlansFromConfig(
  cfg: PlatformPricingConfig = DEFAULT_PRICING_CONFIG,
): PlanDefinition[] {
  const yearlyEquiv = cfg.proMonthlyPriceInr * 12;
  const savingsInr = Math.max(0, yearlyEquiv - cfg.yearlyProPriceInr);
  const savingsPct = yearlyEquiv > 0 ? Math.round((savingsInr / yearlyEquiv) * 100) : 0;

  return [
    {
      id: 'trial',
      name: 'Free Trial',
      badge: cfg.freeTrialEnabled ? `${cfg.freeTrialDays} Days Free` : 'Paused',
      audience: 'Automatically started on sign-up',
      priceInr: 0,
      priceLabel: '₹0',
      shortCadence: `/ ${cfg.freeTrialDays} days`,
      cadence: `${cfg.freeTrialDays}-day free trial · no payment details`,
      billingInterval: 'none',
      dailyLimit: cfg.trialDailyLimit,
      enabled: cfg.freeTrialEnabled,
      description: `Try every UnderstandMe AI tool for ${cfg.freeTrialDays} days starting the moment you create your account.`,
      ctaLabel: cfg.freeTrialEnabled
        ? `Start ${cfg.freeTrialDays}-Day Free Trial`
        : 'Currently Unavailable',
      featured: false,
      availableNow: cfg.freeTrialEnabled,
      limits: [
        `Up to ${cfg.trialDailyLimit} AI requests per day`,
        'Limited access to all 12 AI tools',
        '12 output languages included',
        'Voice playback & export included',
        'Never restarts when you log in again',
      ],
      allowedTools: ALL_AI_TOOLS,
    },
    {
      id: 'basic',
      name: 'Basic',
      badge: cfg.basicEnabled ? undefined : 'Disabled',
      audience: 'For everyday reading & quick Q&A',
      priceInr: cfg.basicMonthlyPriceInr,
      priceLabel: `₹${cfg.basicMonthlyPriceInr}`,
      shortCadence: '/mo',
      cadence: 'per month · billed monthly',
      billingInterval: 'monthly',
      dailyLimit: cfg.basicDailyLimit,
      enabled: cfg.basicEnabled,
      description:
        'Essential tools for daily documents, photos, fast AI chat, and practice quizzes.',
      ctaLabel: cfg.basicEnabled ? 'Coming Soon' : 'Unavailable',
      featured: false,
      availableNow: false,
      limits: [
        `${cfg.basicDailyLimit} AI requests per day`,
        'Document Explainer & Image Explainer',
        'AI Chat & Quiz Generator',
        'AI History & Export (PDF, DOCX, TXT)',
        '12 supported output languages',
      ],
      allowedTools: BASIC_ALLOWED_TOOLS,
    },
    {
      id: 'pro',
      name: 'Pro',
      badge: cfg.proEnabled ? 'Recommended' : 'Disabled',
      audience: 'For students, creators & professionals',
      priceInr: cfg.proMonthlyPriceInr,
      priceLabel: `₹${cfg.proMonthlyPriceInr}`,
      shortCadence: '/mo',
      cadence: 'per month · billed monthly',
      billingInterval: 'monthly',
      dailyLimit: cfg.proDailyLimit,
      enabled: cfg.proEnabled,
      description:
        'Full access to every UnderstandMe AI tool, Study Mode, presentations, voice, and saved history.',
      ctaLabel: cfg.proEnabled ? 'Coming Soon' : 'Unavailable',
      featured: true,
      availableNow: false,
      limits: [
        `${cfg.proDailyLimit} AI requests per day`,
        'All 12 existing AI tools unlocked',
        'AI Study Mode & Mind Map Generator',
        'Presentation Maker & Resume Helper',
        'Voice features, Export & History',
      ],
      allowedTools: ALL_AI_TOOLS,
    },
    {
      id: 'yearly_pro',
      name: 'Yearly Pro',
      badge: !cfg.yearlyProEnabled
        ? 'Disabled'
        : savingsInr > 0
          ? `Save ₹${savingsInr}`
          : 'Annual',
      audience: 'Best value for year-round learning',
      priceInr: cfg.yearlyProPriceInr,
      priceLabel: `₹${cfg.yearlyProPriceInr}`,
      shortCadence: '/yr',
      cadence: `per year · ₹${Math.round(cfg.yearlyProPriceInr / 12)}/mo equivalent`,
      billingInterval: 'yearly',
      dailyLimit: cfg.yearlyProDailyLimit,
      enabled: cfg.yearlyProEnabled,
      description:
        'All Pro features for a full 12 months. Save over monthly billing with one annual plan.',
      ctaLabel: cfg.yearlyProEnabled ? 'Coming Soon' : 'Unavailable',
      featured: true,
      availableNow: false,
      savingsLabel:
        savingsInr > 0
          ? `Save ₹${savingsInr}/year (${savingsPct}% off ₹${yearlyEquiv}/yr)`
          : undefined,
      limits: [
        'All Pro features for 12 months',
        `${cfg.yearlyProDailyLimit} AI requests per day`,
        'All 12 AI tools + AI Study Mode',
        'Voice features, Export & Saved Results',
        savingsInr > 0 ? `Save ₹${savingsInr}/yr vs monthly Pro` : 'Billed once per year',
      ],
      allowedTools: ALL_AI_TOOLS,
    },
  ];
}

export const SUBSCRIPTION_PLANS: readonly PlanDefinition[] = buildPlansFromConfig(DEFAULT_PRICING_CONFIG);

export function normalizePlanId(raw: unknown): PlanId {
  switch (raw) {
    case 'owner':
      return 'owner';
    case 'basic':
      return 'basic';
    case 'pro':
      return 'pro';
    case 'yearly_pro':
      return 'yearly_pro';
    case 'business':
      return 'business';
    case 'trial':
      return 'trial';
    case 'free':
    default:
      return 'free';
  }
}

export function getPlanDisplayName(
  plan: PlanId,
  status?: SubscriptionStatus,
  cfg: PlatformPricingConfig = DEFAULT_PRICING_CONFIG,
): string {
  if (plan === 'owner' || status === 'owner') return 'Owner (Unlimited)';
  if (status === 'suspended') return 'Account Suspended';
  if (status === 'expired') return 'Trial Expired';
  switch (plan) {
    case 'basic':
      return `Basic (₹${cfg.basicMonthlyPriceInr}/mo)`;
    case 'pro':
      return `Pro (₹${cfg.proMonthlyPriceInr}/mo)`;
    case 'yearly_pro':
      return `Yearly Pro (₹${cfg.yearlyProPriceInr}/yr)`;
    case 'business':
      return 'Business (Legacy Pro)';
    case 'trial':
    case 'free':
    default:
      return 'Free Trial';
  }
}

export function getPlanDailyLimit(
  plan: PlanId,
  status: SubscriptionStatus,
  cfg: PlatformPricingConfig = DEFAULT_PRICING_CONFIG,
  freeAccessGranted = false,
): number | null {
  if (plan === 'owner' || status === 'owner') return null; // Unlimited
  if (status === 'suspended') return 0;
  if (freeAccessGranted) return null; // Owner-granted permanent free access
  if (status === 'expired') return 0;
  switch (plan) {
    case 'basic':
      return cfg.basicEnabled ? cfg.basicDailyLimit : 0;
    case 'pro':
      return cfg.proEnabled ? cfg.proDailyLimit : 0;
    case 'yearly_pro':
      return cfg.yearlyProEnabled ? cfg.yearlyProDailyLimit : 0;
    case 'business':
      return cfg.proDailyLimit;
    case 'trial':
    case 'free':
    default:
      return status === 'trialing' && cfg.freeTrialEnabled ? cfg.trialDailyLimit : 0;
  }
}

export function getAllowedToolsForPlan(
  plan: PlanId,
  status: SubscriptionStatus,
  freeAccessGranted = false,
): readonly HistoryToolKey[] {
  if (plan === 'owner' || status === 'owner' || freeAccessGranted) return ALL_AI_TOOLS;
  if (status === 'expired' || status === 'suspended') return [];
  if (plan === 'basic') return BASIC_ALLOWED_TOOLS;
  return ALL_AI_TOOLS;
}

export function isToolAllowedForPlan(
  plan: PlanId,
  status: SubscriptionStatus,
  tool: HistoryToolKey,
  freeAccessGranted = false,
): boolean {
  if (plan === 'owner' || status === 'owner' || freeAccessGranted) return true;
  if (status === 'expired' || status === 'suspended') return false;
  if (plan === 'basic') {
    return (BASIC_ALLOWED_TOOLS as readonly string[]).includes(tool);
  }
  return true;
}

export function getRemainingTrialDays(trialEndIso: string | null, nowMs = Date.now()): number {
  if (!trialEndIso) return 0;
  const endMs = Date.parse(trialEndIso);
  if (!Number.isFinite(endMs)) return 0;
  const diff = endMs - nowMs;
  if (diff <= 0) return 0;
  return Math.max(1, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getUtcDateKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Accepts a client's local YYYY-MM-DD date only if it falls within ±1 calendar day
 * of the current server UTC date, preventing date-spoofing quota resets.
 */
export function resolveSafeLocalDateKey(clientDate: unknown, now: Date = new Date()): string {
  const fallback = getUtcDateKey(now);
  if (typeof clientDate !== 'string') return fallback;
  const trimmed = clientDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return fallback;

  const parsed = Date.parse(`${trimmed}T00:00:00.000Z`);
  if (!Number.isFinite(parsed)) return fallback;

  const serverMidnight = Date.parse(`${fallback}T00:00:00.000Z`);
  const diffDays = Math.abs(parsed - serverMidnight) / (24 * 60 * 60 * 1000);
  if (diffDays <= 1.01) {
    return trimmed;
  }
  return fallback;
}
