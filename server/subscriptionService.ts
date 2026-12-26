import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import {
  ALL_AI_TOOLS,
  DEFAULT_PRICING_CONFIG,
  TOOL_LABELS,
  getAllowedToolsForPlan,
  getPlanDailyLimit,
  getPlanDisplayName,
  getRemainingTrialDays,
  isToolAllowedForPlan,
  normalizePlanId,
  resolveSafeLocalDateKey,
  type BillingInterval,
  type PlanId,
  type PlatformPricingConfig,
  type SubscriptionStatus,
} from '../shared/plans.ts';
import type {
  AdminOverviewStats,
  AdminUserSummary,
  HistoryToolKey,
  SubscriptionStatusResponse,
  UpiPaymentRecord,
  UpiPublicConfig,
} from '../src/types.ts';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

export interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  token: string;
}

interface StoredUserSubscription {
  uid: string;
  email: string;
  displayName?: string;
  plan: PlanId;
  subscriptionStatus: SubscriptionStatus;
  billingInterval: BillingInterval;
  planManagedByOwner?: boolean;
  freeAccessGranted?: boolean;
  suspended?: boolean;
  suspendedReason?: string | null;
  trialStartDate: string;
  trialEndDate: string;
  dailyUsageDate: string;
  dailyUsageCount: number;
  totalRequests?: number;
  createdAt?: string;
  lastActiveAt?: string;
  updatedAt: string;
}

interface RevenueEvent {
  id: string;
  uid: string;
  plan: 'basic' | 'pro' | 'yearly_pro';
  interval: 'monthly' | 'yearly';
  amountInr: number;
  createdAt: string;
}

interface StoredUpiConfig {
  enabled: boolean;
  upiId: string;
  payeeName: string;
  instructions: string;
  qrCodeDataUrl?: string;
  updatedAt: string | null;
}

interface SubscriptionStoreData {
  version: 2;
  users: Record<string, StoredUserSubscription>;
  pricing: PlatformPricingConfig;
  toolUsage: Record<HistoryToolKey, number>;
  cancellations: number;
  revenueEvents: RevenueEvent[];
  upiConfig: StoredUpiConfig;
  upiPayments: UpiPaymentRecord[];
}

const DEFAULT_UPI_CONFIG: StoredUpiConfig = {
  enabled: false,
  upiId: '',
  payeeName: '',
  instructions: '',
  qrCodeDataUrl: '',
  updatedAt: null,
};

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const STORE_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(STORE_DIR, 'subscription_store.json');

// Server-side-only Owner email resolution (never shipped to client bundle)
function getConfiguredOwnerEmail(): string {
  const fromEnv = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  if (fromEnv) return fromEnv;
  return 'patelansh52008@gmail.com';
}

export function isVerifiedOwner(authUser: VerifiedAuthUser | null | undefined): boolean {
  if (!authUser) return false;
  if (!authUser.emailVerified) return false;
  const email = (authUser.email || '').trim().toLowerCase();
  if (!email) return false;
  if (email !== getConfiguredOwnerEmail()) return false;
  const configuredUid = (process.env.OWNER_UID || '').trim();
  if (configuredUid && authUser.uid !== configuredUid) return false;
  return true;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null = null;
let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;
let storeMemory: SubscriptionStoreData | null = null;
const inFlightCounts = new Map<string, number>();

interface CachedProfileMeta {
  plan?: PlanId;
  subscriptionStatus?: SubscriptionStatus;
  billingInterval?: BillingInterval;
  createdAtIso?: string | null;
  trialStartIso?: string | null;
  displayName?: string | null;
  fetchedAt: number;
}
const profileCache = new Map<string, CachedProfileMeta>();
const PROFILE_CACHE_TTL_MS = 60_000;

function createEmptyToolUsage(): Record<HistoryToolKey, number> {
  const usage = {} as Record<HistoryToolKey, number>;
  for (const t of ALL_AI_TOOLS) {
    usage[t] = 0;
  }
  return usage;
}

function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletConfig;
  cachedFirebaseConfig = raw;
  return raw;
}

function loadStore(): SubscriptionStoreData {
  if (storeMemory) return storeMemory;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as Partial<SubscriptionStoreData>;
      const mergedPricing: PlatformPricingConfig = {
        ...DEFAULT_PRICING_CONFIG,
        ...(parsed.pricing && typeof parsed.pricing === 'object' ? parsed.pricing : {}),
      };
      const mergedUsage = createEmptyToolUsage();
      if (parsed.toolUsage && typeof parsed.toolUsage === 'object') {
        for (const t of ALL_AI_TOOLS) {
          const val = (parsed.toolUsage as Record<string, unknown>)[t];
          if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
            mergedUsage[t] = Math.floor(val);
          }
        }
      }
      storeMemory = {
        version: 2,
        users:
          parsed.users && typeof parsed.users === 'object'
            ? (parsed.users as Record<string, StoredUserSubscription>)
            : {},
        pricing: mergedPricing,
        toolUsage: mergedUsage,
        cancellations:
          typeof parsed.cancellations === 'number' && Number.isFinite(parsed.cancellations)
            ? Math.max(0, Math.floor(parsed.cancellations))
            : 0,
        revenueEvents: Array.isArray(parsed.revenueEvents) ? parsed.revenueEvents : [],
        upiConfig:
          parsed.upiConfig && typeof parsed.upiConfig === 'object'
            ? { ...DEFAULT_UPI_CONFIG, ...parsed.upiConfig }
            : { ...DEFAULT_UPI_CONFIG },
        upiPayments: Array.isArray(parsed.upiPayments) ? parsed.upiPayments : [],
      };
      return storeMemory;
    }
  } catch (err) {
    console.error('[UnderstandMe] Could not load subscription store, initializing fresh:', err);
  }
  storeMemory = {
    version: 2,
    users: {},
    pricing: { ...DEFAULT_PRICING_CONFIG },
    toolUsage: createEmptyToolUsage(),
    cancellations: 0,
    revenueEvents: [],
    upiConfig: { ...DEFAULT_UPI_CONFIG },
    upiPayments: [],
  };
  return storeMemory;
}

function persistStore(store: SubscriptionStoreData): void {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('[UnderstandMe] Failed to persist subscription store:', err);
  }
}

export function getPlatformPricingConfig(): PlatformPricingConfig {
  return { ...loadStore().pricing };
}

export function updatePlatformPricingConfig(
  patch: Omit<PlatformPricingConfig, 'updatedAt'>,
): PlatformPricingConfig {
  const store = loadStore();
  store.pricing = {
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  persistStore(store);
  return { ...store.pricing };
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public signing keys (HTTP ${res.status}).`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(Number(maxAgeMatch[1]), 21600)) : 3600;
  certCache = {
    certs,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedAuthUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
  };
  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf-8'));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf-8'));
  } catch {
    throw new Error('Unreadable authentication token.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported authentication token algorithm.');
  }

  const { projectId } = getFirebaseConfig();
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 15) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
    throw new Error('Invalid token issue timestamp.');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 60) {
    throw new Error('Invalid authentication time.');
  }
  if (payload.aud !== projectId) {
    throw new Error('Authentication token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Authentication token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Authentication token missing valid user ID.');
  }

  const certs = await getGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    certCache = null;
    const refreshed = await getGooglePublicCerts();
    certPem = refreshed[header.kid];
    if (!certPem) {
      throw new Error('Unrecognized authentication token signing key.');
    }
  }
  const verifyOk = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`),
    certPem,
    base64UrlToBuffer(signatureB64),
  );
  if (!verifyOk) throw new Error('Invalid authentication token signature.');

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: Boolean(payload.email_verified),
    displayName: typeof payload.name === 'string' ? payload.name : undefined,
    token,
  };
}

function readFirestoreStringField(
  fields: Record<string, { stringValue?: string; timestampValue?: string }> | undefined,
  key: string,
): string | null {
  if (!fields || !fields[key]) return null;
  if (typeof fields[key].stringValue === 'string') return fields[key].stringValue!;
  if (typeof fields[key].timestampValue === 'string') return fields[key].timestampValue!;
  return null;
}

async function fetchAuthoritativeProfileMeta(
  authUser: VerifiedAuthUser,
): Promise<CachedProfileMeta | null> {
  const cached = profileCache.get(authUser.uid);
  if (cached && Date.now() - cached.fetchedAt < PROFILE_CACHE_TTL_MS) {
    return cached;
  }

  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const dbId =
    firestoreDatabaseId && firestoreDatabaseId !== '(default)' ? firestoreDatabaseId : '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/users/${encodeURIComponent(authUser.uid)}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${authUser.token}` },
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as {
      fields?: Record<string, { stringValue?: string; timestampValue?: string }>;
    };
    const fields = doc.fields;
    const rawPlan = readFirestoreStringField(fields, 'plan');
    const rawStatus = readFirestoreStringField(fields, 'subscriptionStatus');
    const rawInterval = readFirestoreStringField(fields, 'billingInterval');

    const meta: CachedProfileMeta = {
      plan: rawPlan ? normalizePlanId(rawPlan) : undefined,
      subscriptionStatus:
        rawStatus === 'active' ||
        rawStatus === 'expired' ||
        rawStatus === 'trialing' ||
        rawStatus === 'owner' ||
        rawStatus === 'suspended'
          ? rawStatus
          : undefined,
      billingInterval:
        rawInterval === 'monthly' || rawInterval === 'yearly' || rawInterval === 'none'
          ? rawInterval
          : undefined,
      createdAtIso: readFirestoreStringField(fields, 'createdAt'),
      trialStartIso: readFirestoreStringField(fields, 'trialStartDate'),
      displayName: readFirestoreStringField(fields, 'displayName'),
      fetchedAt: Date.now(),
    };
    profileCache.set(authUser.uid, meta);
    return meta;
  } catch {
    return null;
  }
}

/**
 * Syncs all Firestore user documents using the verified Owner's own Bearer ID token
 * so the Admin dashboard displays every registered user — zero IAM bypass needed.
 */
async function syncFirestoreUsersAsOwner(ownerUser: VerifiedAuthUser): Promise<void> {
  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const dbId =
    firestoreDatabaseId && firestoreDatabaseId !== '(default)' ? firestoreDatabaseId : '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/users?pageSize=200`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${ownerUser.token}` },
    });
    if (!res.ok) return;
    const body = (await res.json()) as {
      documents?: Array<{
        name?: string;
        fields?: Record<string, { stringValue?: string; timestampValue?: string; integerValue?: string }>;
      }>;
    };
    if (!Array.isArray(body.documents)) return;

    const store = loadStore();
    const nowIso = new Date().toISOString();
    const trialMs = store.pricing.freeTrialDays * 24 * 60 * 60 * 1000;
    const todayKey = resolveSafeLocalDateKey(undefined);

    for (const d of body.documents) {
      const f = d.fields;
      const uid = readFirestoreStringField(f, 'uid') || d.name?.split('/').pop();
      if (!uid) continue;
      const email = readFirestoreStringField(f, 'email') || '';
      const displayName = readFirestoreStringField(f, 'displayName') || email.split('@')[0] || 'User';
      const createdAt = readFirestoreStringField(f, 'createdAt') || nowIso;
      const trialStart = readFirestoreStringField(f, 'trialStartDate') || createdAt;
      const totalExp = Number(f?.totalExplanations?.integerValue ?? 0);

      const existing = store.users[uid];
      const lockedStart = earliestIso([existing?.trialStartDate, trialStart, createdAt], nowIso);
      const lockedEnd = new Date(Date.parse(lockedStart) + trialMs).toISOString();
      const isDocOwner = uid === ownerUser.uid;

      if (!existing) {
        const rawPlan = normalizePlanId(readFirestoreStringField(f, 'plan'));
        const isPaid =
          rawPlan === 'basic' ||
          rawPlan === 'pro' ||
          rawPlan === 'yearly_pro' ||
          rawPlan === 'business';

        store.users[uid] = {
          uid,
          email,
          displayName,
          plan: isDocOwner ? 'owner' : isPaid ? rawPlan : 'trial',
          subscriptionStatus: isDocOwner
            ? 'owner'
            : isPaid
              ? 'active'
              : Date.now() < Date.parse(lockedEnd)
                ? 'trialing'
                : 'expired',
          billingInterval: isDocOwner
            ? 'none'
            : isPaid
              ? rawPlan === 'yearly_pro'
                ? 'yearly'
                : 'monthly'
              : 'none',
          trialStartDate: lockedStart,
          trialEndDate: lockedEnd,
          dailyUsageDate: todayKey,
          dailyUsageCount: 0,
          totalRequests: Number.isFinite(totalExp) ? totalExp : 0,
          createdAt,
          lastActiveAt: readFirestoreStringField(f, 'updatedAt') || createdAt,
          updatedAt: nowIso,
        };
      } else {
        existing.email = email || existing.email;
        existing.displayName = displayName || existing.displayName;
        existing.createdAt = existing.createdAt || createdAt;
        if (isDocOwner) {
          existing.plan = 'owner';
          existing.subscriptionStatus = 'owner';
          existing.suspended = false;
        }
      }
    }
    persistStore(store);
  } catch {
    // Non-fatal: still return server-tracked users
  }
}

function earliestIso(candidates: Array<string | null | undefined>, fallbackIso: string): string {
  let minMs = Date.parse(fallbackIso);
  for (const c of candidates) {
    if (!c) continue;
    const ms = Date.parse(c);
    if (Number.isFinite(ms) && ms > 0 && ms < minMs) {
      minMs = ms;
    }
  }
  return new Date(minMs).toISOString();
}

function computeEffectiveRecord(
  authUser: VerifiedAuthUser,
  meta: CachedProfileMeta | null,
  localDateKey: string,
  nowMs = Date.now(),
): StoredUserSubscription {
  const store = loadStore();
  const cfg = store.pricing;
  const trialMs = cfg.freeTrialDays * 24 * 60 * 60 * 1000;
  const nowIso = new Date(nowMs).toISOString();
  const existing = store.users[authUser.uid];
  const ownerAccount = isVerifiedOwner(authUser);

  const resetNeeded = !existing || existing.dailyUsageDate !== localDateKey;
  const nextCount = resetNeeded ? 0 : Math.max(0, existing.dailyUsageCount || 0);

  if (ownerAccount) {
    const ownerRecord: StoredUserSubscription = {
      uid: authUser.uid,
      email: authUser.email,
      displayName: authUser.displayName || meta?.displayName || existing?.displayName || 'Owner',
      plan: 'owner',
      subscriptionStatus: 'owner',
      billingInterval: 'none',
      planManagedByOwner: true,
      freeAccessGranted: true,
      suspended: false,
      suspendedReason: null,
      trialStartDate: existing?.trialStartDate || meta?.createdAtIso || nowIso,
      trialEndDate: existing?.trialEndDate || nowIso,
      dailyUsageDate: localDateKey,
      dailyUsageCount: nextCount,
      totalRequests: existing?.totalRequests ?? 0,
      createdAt: existing?.createdAt || meta?.createdAtIso || nowIso,
      lastActiveAt: nowIso,
      updatedAt: nowIso,
    };
    store.users[authUser.uid] = ownerRecord;
    persistStore(store);
    return ownerRecord;
  }

  // Normal user: preserve earliest trialStartDate so trial NEVER restarts on login
  const lockedTrialStart = earliestIso(
    [existing?.trialStartDate, meta?.trialStartIso, meta?.createdAtIso],
    nowIso,
  );
  const startMs = Date.parse(lockedTrialStart);
  const lockedTrialEnd = new Date(startMs + trialMs).toISOString();

  let effectivePlan: PlanId = 'trial';
  let effectiveStatus: SubscriptionStatus =
    cfg.freeTrialEnabled && nowMs < Date.parse(lockedTrialEnd) ? 'trialing' : 'expired';
  let effectiveInterval: BillingInterval = 'none';

  // Priority 1: Suspended by Owner
  if (existing?.suspended) {
    effectivePlan = existing.plan === 'owner' ? 'expired' as PlanId : existing.plan;
    effectiveStatus = 'suspended';
    effectiveInterval = existing.billingInterval;
  } else if (existing?.freeAccessGranted) {
    // Priority 2: Permanent free access granted by Owner
    effectivePlan = existing.plan === 'basic' || existing.plan === 'pro' || existing.plan === 'yearly_pro'
      ? existing.plan
      : 'pro';
    effectiveStatus = 'active';
    effectiveInterval = 'none';
  } else if (existing?.planManagedByOwner) {
    // Priority 3: Authoritative Owner plan override (instant effect!)
    effectivePlan = existing.plan === 'owner' ? 'trial' : existing.plan;
    if (effectivePlan === 'basic') {
      effectiveStatus = cfg.basicEnabled ? 'active' : 'expired';
      effectiveInterval = 'monthly';
    } else if (effectivePlan === 'pro') {
      effectiveStatus = cfg.proEnabled ? 'active' : 'expired';
      effectiveInterval = 'monthly';
    } else if (effectivePlan === 'yearly_pro') {
      effectiveStatus = cfg.yearlyProEnabled ? 'active' : 'expired';
      effectiveInterval = 'yearly';
    } else if (effectivePlan === 'free') {
      effectiveStatus = 'expired';
      effectiveInterval = 'none';
    } else {
      effectiveStatus =
        cfg.freeTrialEnabled && nowMs < Date.parse(lockedTrialEnd) ? 'trialing' : 'expired';
      effectiveInterval = 'none';
    }
  } else {
    // Priority 4: Firestore doc (protected by firestore.rules; ignores any spoofed 'owner')
    const docPlan = meta?.plan;
    const isPaidPlan =
      docPlan === 'basic' || docPlan === 'pro' || docPlan === 'yearly_pro' || docPlan === 'business';
    if (isPaidPlan && meta?.subscriptionStatus !== 'expired') {
      effectivePlan = docPlan;
      effectiveInterval =
        meta?.billingInterval ?? (docPlan === 'yearly_pro' ? 'yearly' : 'monthly');
      const planEnabled =
        docPlan === 'basic'
          ? cfg.basicEnabled
          : docPlan === 'pro'
            ? cfg.proEnabled
            : docPlan === 'yearly_pro'
              ? cfg.yearlyProEnabled
              : true;
      effectiveStatus = planEnabled ? 'active' : 'expired';
    } else if (existing && meta === null) {
      if (
        (existing.plan === 'basic' ||
          existing.plan === 'pro' ||
          existing.plan === 'yearly_pro' ||
          existing.plan === 'business') &&
        existing.subscriptionStatus === 'active'
      ) {
        effectivePlan = existing.plan;
        effectiveStatus = 'active';
        effectiveInterval = existing.billingInterval;
      }
    }
  }

  const record: StoredUserSubscription = {
    uid: authUser.uid,
    email: authUser.email || existing?.email || '',
    displayName: authUser.displayName || meta?.displayName || existing?.displayName || authUser.email.split('@')[0] || 'User',
    plan: effectivePlan,
    subscriptionStatus: effectiveStatus,
    billingInterval: effectiveInterval,
    planManagedByOwner: Boolean(existing?.planManagedByOwner),
    freeAccessGranted: Boolean(existing?.freeAccessGranted),
    suspended: Boolean(existing?.suspended),
    suspendedReason: existing?.suspendedReason ?? null,
    trialStartDate: lockedTrialStart,
    trialEndDate: lockedTrialEnd,
    dailyUsageDate: localDateKey,
    dailyUsageCount: nextCount,
    totalRequests: existing?.totalRequests ?? 0,
    createdAt: existing?.createdAt || meta?.createdAtIso || nowIso,
    lastActiveAt: nowIso,
    updatedAt: nowIso,
  };

  store.users[authUser.uid] = record;
  persistStore(store);
  return record;
}

export function buildStatusResponse(
  record: StoredUserSubscription,
  nowMs = Date.now(),
): SubscriptionStatusResponse {
  const cfg = loadStore().pricing;
  const isOwner = record.plan === 'owner' || record.subscriptionStatus === 'owner';
  const freeAccessGranted = Boolean(record.freeAccessGranted) && !isOwner;
  const suspended = Boolean(record.suspended) && !isOwner;

  const dailyLimit = getPlanDailyLimit(
    record.plan,
    record.subscriptionStatus,
    cfg,
    freeAccessGranted,
  );
  const dailyUsed = record.dailyUsageCount;
  const dailyRemaining = dailyLimit === null ? null : Math.max(0, dailyLimit - dailyUsed);
  const isTrialActive = !isOwner && !freeAccessGranted && record.subscriptionStatus === 'trialing';
  const isTrialExpired = !isOwner && !freeAccessGranted && !suspended && record.subscriptionStatus === 'expired';
  const remainingTrialDays = isTrialActive ? getRemainingTrialDays(record.trialEndDate, nowMs) : 0;

  let upgradeMessage: string | null = null;
  if (suspended) {
    upgradeMessage =
      record.suspendedReason ||
      'Your account has been temporarily suspended by the platform owner. Please contact support.';
  } else if (isTrialExpired) {
    upgradeMessage = cfg.freeTrialEnabled
      ? `Your ${cfg.freeTrialDays}-day free trial has ended. Upgrade options (Basic ₹${cfg.basicMonthlyPriceInr}/mo, Pro ₹${cfg.proMonthlyPriceInr}/mo, Yearly Pro ₹${cfg.yearlyProPriceInr}/yr) are coming soon.`
      : 'Free trials are currently paused and paid plans are coming soon.';
  } else if (dailyRemaining !== null && dailyRemaining === 0 && dailyLimit !== null && dailyLimit > 0) {
    upgradeMessage = `You have used all ${dailyLimit} AI requests for today. Your limit resets tomorrow, or explore higher limits on our Pricing page.`;
  } else if (isTrialActive && remainingTrialDays <= 2) {
    upgradeMessage = `Your ${cfg.freeTrialDays}-day free trial ends in ${remainingTrialDays} day${remainingTrialDays === 1 ? '' : 's'}. Check Pricing for upcoming Basic and Pro plans.`;
  }

  const label = isOwner
    ? 'Owner (Unlimited)'
    : freeAccessGranted
      ? 'Free Access (Granted)'
      : getPlanDisplayName(record.plan, record.subscriptionStatus, cfg);

  return {
    uid: record.uid,
    email: record.email,
    isOwner,
    plan: record.plan,
    planLabel: label,
    subscriptionStatus: record.subscriptionStatus,
    billingInterval: record.billingInterval,
    trialStartDate: isOwner ? null : record.trialStartDate,
    trialEndDate: isOwner ? null : record.trialEndDate,
    remainingTrialDays,
    isTrialActive,
    isTrialExpired,
    freeAccessGranted,
    suspended,
    dailyLimit,
    dailyUsed,
    dailyRemaining,
    localDate: record.dailyUsageDate,
    allowedTools: [
      ...getAllowedToolsForPlan(record.plan, record.subscriptionStatus, freeAccessGranted),
    ],
    upgradeMessage,
    paymentsEnabled: Boolean(loadStore().upiConfig.enabled && loadStore().upiConfig.upiId.trim()),
    upiConfigured: Boolean(loadStore().upiConfig.enabled && loadStore().upiConfig.upiId.trim()),
  };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export async function getSubscriptionStatusForRequest(
  req: Request,
): Promise<
  { ok: true; status: SubscriptionStatusResponse } | { ok: false; httpStatus: number; error: string }
> {
  const token = extractBearerToken(req);
  if (!token) {
    return { ok: false, httpStatus: 401, error: 'Please sign in to view your subscription status.' };
  }
  let authUser: VerifiedAuthUser;
  try {
    authUser = await verifyFirebaseIdToken(token);
  } catch (err) {
    return {
      ok: false,
      httpStatus: 401,
      error: err instanceof Error ? err.message : 'Invalid authentication session.',
    };
  }
  const localDate = resolveSafeLocalDateKey(req.headers['x-user-date']);
  const meta = await fetchAuthoritativeProfileMeta(authUser);
  const record = computeEffectiveRecord(authUser, meta, localDate);
  return { ok: true, status: buildStatusResponse(record) };
}

/**
 * Strictly server-side Owner / Super Admin guard protecting every /api/admin/* endpoint.
 */
export async function requireOwner(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required to access admin controls.' });
    return;
  }
  let authUser: VerifiedAuthUser;
  try {
    authUser = await verifyFirebaseIdToken(token);
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Invalid or expired authentication token.',
    });
    return;
  }
  if (!isVerifiedOwner(authUser)) {
    res.status(403).json({
      error: 'Access denied. Only the verified platform Owner can access this resource.',
    });
    return;
  }
  (req as Request & { ownerUser?: VerifiedAuthUser }).ownerUser = authUser;
  next();
}

export interface QuotaReservation {
  uid: string;
  localDate: string;
  tool: HistoryToolKey;
  refund: () => void;
  release: () => void;
  snapshot: SubscriptionStatusResponse;
}

export function requireAiAccess(tool: HistoryToolKey) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        error: 'Please sign in to start your free trial and use UnderstandMe AI tools.',
      });
      return;
    }

    let authUser: VerifiedAuthUser;
    try {
      authUser = await verifyFirebaseIdToken(token);
    } catch (err) {
      res.status(401).json({
        code: 'AUTH_INVALID',
        error: err instanceof Error ? err.message : 'Your session expired. Please sign in again.',
      });
      return;
    }

    const localDate = resolveSafeLocalDateKey(req.headers['x-user-date']);
    const meta = await fetchAuthoritativeProfileMeta(authUser);
    const record = computeEffectiveRecord(authUser, meta, localDate);
    const store = loadStore();
    const isOwner = record.plan === 'owner' || record.subscriptionStatus === 'owner';

    if (!isOwner && record.suspended) {
      res.status(403).json({
        code: 'ACCOUNT_SUSPENDED',
        error:
          record.suspendedReason ||
          'Your account has been suspended by the platform owner. Please contact support.',
        subscription: buildStatusResponse(record),
      });
      return;
    }

    if (!isOwner && !record.freeAccessGranted && record.subscriptionStatus === 'expired') {
      res.status(403).json({
        code: 'TRIAL_EXPIRED',
        error:
          'Your free trial has expired or this plan is currently disabled. Visit the Pricing page to view available options.',
        subscription: buildStatusResponse(record),
      });
      return;
    }

    if (
      !isToolAllowedForPlan(
        record.plan,
        record.subscriptionStatus,
        tool,
        Boolean(record.freeAccessGranted),
      )
    ) {
      const cfg = store.pricing;
      res.status(403).json({
        code: 'PLAN_UPGRADE_REQUIRED',
        error: `${TOOL_LABELS[tool]} requires the Pro plan (₹${cfg.proMonthlyPriceInr}/mo) or Yearly Pro plan (₹${cfg.yearlyProPriceInr}/yr). Your current Basic plan includes Document Explainer, Image Explainer, AI Chat, Quiz Generator, History, and Export.`,
        subscription: buildStatusResponse(record),
      });
      return;
    }

    const dailyLimit = getPlanDailyLimit(
      record.plan,
      record.subscriptionStatus,
      store.pricing,
      Boolean(record.freeAccessGranted),
    );
    const activeInFlight = inFlightCounts.get(authUser.uid) ?? 0;

    if (!isOwner && activeInFlight >= 2) {
      res.status(429).json({
        code: 'REQUEST_IN_PROGRESS',
        error: 'Please wait for your current AI request to finish before sending another.',
        subscription: buildStatusResponse(record),
      });
      return;
    }

    if (dailyLimit !== null && record.dailyUsageCount >= dailyLimit) {
      const planText = record.subscriptionStatus === 'trialing' ? 'free trial' : record.plan;
      res.status(429).json({
        code: 'DAILY_LIMIT_REACHED',
        error: `You have reached your daily limit of ${dailyLimit} AI requests on your ${planText}. Your limit resets on your next local day (${localDate}).`,
        subscription: buildStatusResponse(record),
      });
      return;
    }

    // Reserve usage slot & record per-tool analytics
    record.dailyUsageCount += 1;
    record.totalRequests = (record.totalRequests ?? 0) + 1;
    record.lastActiveAt = new Date().toISOString();
    record.updatedAt = record.lastActiveAt;
    store.users[authUser.uid] = record;
    store.toolUsage[tool] = (store.toolUsage[tool] ?? 0) + 1;
    persistStore(store);

    inFlightCounts.set(authUser.uid, activeInFlight + 1);

    let released = false;
    let refunded = false;

    const release = () => {
      if (released) return;
      released = true;
      const cur = inFlightCounts.get(authUser.uid) ?? 1;
      if (cur <= 1) inFlightCounts.delete(authUser.uid);
      else inFlightCounts.set(authUser.uid, cur - 1);
    };

    const refund = () => {
      if (refunded) return;
      refunded = true;
      const s = loadStore();
      const target = s.users[authUser.uid];
      if (target && target.dailyUsageDate === localDate && target.dailyUsageCount > 0) {
        target.dailyUsageCount -= 1;
        target.totalRequests = Math.max(0, (target.totalRequests ?? 1) - 1);
        target.updatedAt = new Date().toISOString();
      }
      if ((s.toolUsage[tool] ?? 0) > 0) {
        s.toolUsage[tool] -= 1;
      }
      persistStore(s);
    };

    const reservation: QuotaReservation = {
      uid: authUser.uid,
      localDate,
      tool,
      refund,
      release,
      snapshot: buildStatusResponse(record),
    };

    (req as Request & { quotaReservation?: QuotaReservation }).quotaReservation = reservation;

    res.on('close', release);
    res.on('finish', release);

    res.setHeader(
      'X-Quota-Limit',
      reservation.snapshot.dailyLimit === null ? 'unlimited' : String(reservation.snapshot.dailyLimit),
    );
    res.setHeader('X-Quota-Used', String(reservation.snapshot.dailyUsed));
    res.setHeader(
      'X-Quota-Remaining',
      reservation.snapshot.dailyRemaining === null
        ? 'unlimited'
        : String(reservation.snapshot.dailyRemaining),
    );

    next();
  };
}

export function maybeRefundOnServerError(req: Request, statusCode: number): void {
  const reservation = (req as Request & { quotaReservation?: QuotaReservation }).quotaReservation;
  if (!reservation) return;
  if (statusCode >= 500) {
    reservation.refund();
  }
}

// ---------- Owner Admin Operations ----------

export async function getAdminOverview(ownerUser: VerifiedAuthUser): Promise<AdminOverviewStats> {
  await syncFirestoreUsersAsOwner(ownerUser);
  const store = loadStore();
  const users = Object.values(store.users);
  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  let activeUsers = 0;
  let trialUsers = 0;
  let basicSubscribers = 0;
  let proSubscribers = 0;
  let yearlyProSubscribers = 0;
  let freeAccessUsers = 0;
  let suspendedUsers = 0;

  for (const u of users) {
    const lastMs = u.lastActiveAt ? Date.parse(u.lastActiveAt) : 0;
    const isRecentlyActive = lastMs > 0 && nowMs - lastMs <= thirtyDaysMs;
    const isOwnerDoc = u.uid === ownerUser.uid;

    if (u.suspended && !isOwnerDoc) {
      suspendedUsers += 1;
    } else if (isOwnerDoc || isRecentlyActive || u.subscriptionStatus === 'active' || u.subscriptionStatus === 'trialing') {
      activeUsers += 1;
    }

    if (u.freeAccessGranted && !isOwnerDoc) freeAccessUsers += 1;
    if (isOwnerDoc) continue;

    if (u.subscriptionStatus === 'trialing' && u.plan === 'trial') {
      trialUsers += 1;
    } else if (u.plan === 'basic' && u.subscriptionStatus === 'active') {
      basicSubscribers += 1;
    } else if (u.plan === 'pro' && u.subscriptionStatus === 'active') {
      proSubscribers += 1;
    } else if (u.plan === 'yearly_pro' && u.subscriptionStatus === 'active') {
      yearlyProSubscribers += 1;
    }
  }

  let totalVerifiedRevenueInr = 0;
  let monthlyRevenueInr = 0;
  let yearlyRevenueInr = 0;
  for (const ev of store.revenueEvents) {
    totalVerifiedRevenueInr += ev.amountInr;
    if (ev.interval === 'monthly') monthlyRevenueInr += ev.amountInr;
    if (ev.interval === 'yearly') yearlyRevenueInr += ev.amountInr;
  }

  return {
    totalUsers: users.length,
    activeUsers,
    trialUsers,
    basicSubscribers,
    proSubscribers,
    yearlyProSubscribers,
    freeAccessUsers,
    suspendedUsers,
    totalVerifiedRevenueInr,
    monthlyRevenueInr,
    yearlyRevenueInr,
    cancellations: store.cancellations,
    toolUsage: { ...store.toolUsage },
  };
}

export async function listAdminUsers(
  ownerUser: VerifiedAuthUser,
  searchQuery = '',
): Promise<AdminUserSummary[]> {
  await syncFirestoreUsersAsOwner(ownerUser);
  const store = loadStore();
  const cfg = store.pricing;
  const q = searchQuery.trim().toLowerCase();
  const nowMs = Date.now();

  const items: AdminUserSummary[] = Object.values(store.users).map((u) => {
    const isOwner = u.uid === ownerUser.uid;
    const freeAccessGranted = Boolean(u.freeAccessGranted) && !isOwner;
    const suspended = Boolean(u.suspended) && !isOwner;
    const effectiveStatus: SubscriptionStatus = isOwner
      ? 'owner'
      : suspended
        ? 'suspended'
        : u.subscriptionStatus;
    const dailyLimit = getPlanDailyLimit(
      isOwner ? 'owner' : u.plan,
      effectiveStatus,
      cfg,
      freeAccessGranted,
    );

    return {
      uid: u.uid,
      email: u.email,
      displayName: u.displayName || u.email.split('@')[0] || 'User',
      isOwner,
      plan: isOwner ? 'owner' : u.plan,
      planLabel: isOwner
        ? 'Owner (Unlimited)'
        : freeAccessGranted
          ? 'Free Access (Granted)'
          : getPlanDisplayName(u.plan, effectiveStatus, cfg),
      subscriptionStatus: effectiveStatus,
      billingInterval: u.billingInterval,
      trialStartDate: isOwner ? null : u.trialStartDate,
      trialEndDate: isOwner ? null : u.trialEndDate,
      remainingTrialDays:
        !isOwner && effectiveStatus === 'trialing'
          ? getRemainingTrialDays(u.trialEndDate, nowMs)
          : 0,
      freeAccessGranted,
      suspended,
      suspendedReason: u.suspendedReason ?? null,
      dailyUsed: u.dailyUsageCount || 0,
      dailyLimit,
      totalRequests: u.totalRequests ?? 0,
      createdAt: u.createdAt ?? u.trialStartDate ?? null,
      lastActiveAt: u.lastActiveAt ?? u.updatedAt ?? null,
    };
  });

  const filtered = q
    ? items.filter(
        (u) =>
          u.email.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q) ||
          u.planLabel.toLowerCase().includes(q),
      )
    : items;

  filtered.sort((a, b) => {
    if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
    const am = a.createdAt ? Date.parse(a.createdAt) : 0;
    const bm = b.createdAt ? Date.parse(b.createdAt) : 0;
    return bm - am;
  });

  return filtered;
}

function getTargetUserOrThrow(uid: string): StoredUserSubscription {
  const store = loadStore();
  const target = store.users[uid];
  if (!target) {
    const err = new Error('User record not found.');
    (err as { statusCode?: number }).statusCode = 404;
    throw err;
  }
  if (
    target.plan === 'owner' ||
    target.subscriptionStatus === 'owner' ||
    target.email.trim().toLowerCase() === getConfiguredOwnerEmail()
  ) {
    const err = new Error('The Owner account has permanent unlimited access and cannot be modified or suspended.');
    (err as { statusCode?: number }).statusCode = 400;
    throw err;
  }
  return target;
}

export function adminUpdateUserPlan(
  uid: string,
  newPlan: 'trial' | 'basic' | 'pro' | 'yearly_pro' | 'expired',
): AdminUserSummary {
  const store = loadStore();
  const target = getTargetUserOrThrow(uid);
  const wasPaid =
    (target.plan === 'basic' || target.plan === 'pro' || target.plan === 'yearly_pro') &&
    target.subscriptionStatus === 'active';
  const isNowCancelled = wasPaid && (newPlan === 'expired' || newPlan === 'trial');
  if (isNowCancelled) {
    store.cancellations += 1;
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  target.planManagedByOwner = true;
  target.updatedAt = nowIso;

  if (newPlan === 'expired') {
    target.plan = 'free';
    target.subscriptionStatus = 'expired';
    target.billingInterval = 'none';
  } else if (newPlan === 'trial') {
    target.plan = 'trial';
    target.billingInterval = 'none';
    // Extend trial cleanly if Owner explicitly moves user back onto trial
    target.trialStartDate = nowIso;
    target.trialEndDate = new Date(nowMs + store.pricing.freeTrialDays * 24 * 60 * 60 * 1000).toISOString();
    target.subscriptionStatus = 'trialing';
  } else {
    target.plan = newPlan;
    target.subscriptionStatus = 'active';
    target.billingInterval = newPlan === 'yearly_pro' ? 'yearly' : 'monthly';
  }

  store.users[uid] = target;
  persistStore(store);
  profileCache.delete(uid);

  const cfg = store.pricing;
  return {
    uid: target.uid,
    email: target.email,
    displayName: target.displayName || 'User',
    isOwner: false,
    plan: target.plan,
    planLabel: target.freeAccessGranted
      ? 'Free Access (Granted)'
      : getPlanDisplayName(target.plan, target.subscriptionStatus, cfg),
    subscriptionStatus: target.suspended ? 'suspended' : target.subscriptionStatus,
    billingInterval: target.billingInterval,
    trialStartDate: target.trialStartDate,
    trialEndDate: target.trialEndDate,
    remainingTrialDays:
      target.subscriptionStatus === 'trialing'
        ? getRemainingTrialDays(target.trialEndDate, nowMs)
        : 0,
    freeAccessGranted: Boolean(target.freeAccessGranted),
    suspended: Boolean(target.suspended),
    suspendedReason: target.suspendedReason ?? null,
    dailyUsed: target.dailyUsageCount || 0,
    dailyLimit: getPlanDailyLimit(
      target.plan,
      target.suspended ? 'suspended' : target.subscriptionStatus,
      cfg,
      Boolean(target.freeAccessGranted),
    ),
    totalRequests: target.totalRequests ?? 0,
    createdAt: target.createdAt ?? target.trialStartDate,
    lastActiveAt: target.lastActiveAt ?? nowIso,
  };
}

export function adminSetFreeAccess(uid: string, granted: boolean): AdminUserSummary {
  const store = loadStore();
  const target = getTargetUserOrThrow(uid);
  target.freeAccessGranted = granted;
  target.planManagedByOwner = true;
  if (granted && !target.suspended) {
    target.subscriptionStatus = 'active';
  }
  target.updatedAt = new Date().toISOString();
  store.users[uid] = target;
  persistStore(store);
  profileCache.delete(uid);

  const cfg = store.pricing;
  return {
    uid: target.uid,
    email: target.email,
    displayName: target.displayName || 'User',
    isOwner: false,
    plan: target.plan,
    planLabel: target.freeAccessGranted
      ? 'Free Access (Granted)'
      : getPlanDisplayName(target.plan, target.subscriptionStatus, cfg),
    subscriptionStatus: target.suspended ? 'suspended' : target.subscriptionStatus,
    billingInterval: target.billingInterval,
    trialStartDate: target.trialStartDate,
    trialEndDate: target.trialEndDate,
    remainingTrialDays:
      target.subscriptionStatus === 'trialing'
        ? getRemainingTrialDays(target.trialEndDate)
        : 0,
    freeAccessGranted: Boolean(target.freeAccessGranted),
    suspended: Boolean(target.suspended),
    suspendedReason: target.suspendedReason ?? null,
    dailyUsed: target.dailyUsageCount || 0,
    dailyLimit: getPlanDailyLimit(
      target.plan,
      target.suspended ? 'suspended' : target.subscriptionStatus,
      cfg,
      Boolean(target.freeAccessGranted),
    ),
    totalRequests: target.totalRequests ?? 0,
    createdAt: target.createdAt ?? target.trialStartDate,
    lastActiveAt: target.lastActiveAt ?? target.updatedAt,
  };
}

export function adminSetSuspension(
  uid: string,
  suspended: boolean,
  reason?: string,
): AdminUserSummary {
  const store = loadStore();
  const target = getTargetUserOrThrow(uid);
  target.suspended = suspended;
  target.suspendedReason = suspended ? (reason?.trim().slice(0, 240) || 'Account suspended by platform owner.') : null;
  target.planManagedByOwner = true;
  target.updatedAt = new Date().toISOString();
  if (!suspended && target.subscriptionStatus === 'suspended') {
    target.subscriptionStatus = target.freeAccessGranted
      ? 'active'
      : target.plan === 'basic' || target.plan === 'pro' || target.plan === 'yearly_pro'
        ? 'active'
        : Date.now() < Date.parse(target.trialEndDate)
          ? 'trialing'
          : 'expired';
  }
  store.users[uid] = target;
  persistStore(store);
  profileCache.delete(uid);

  const cfg = store.pricing;
  return {
    uid: target.uid,
    email: target.email,
    displayName: target.displayName || 'User',
    isOwner: false,
    plan: target.plan,
    planLabel: target.freeAccessGranted
      ? 'Free Access (Granted)'
      : getPlanDisplayName(target.plan, suspended ? 'suspended' : target.subscriptionStatus, cfg),
    subscriptionStatus: suspended ? 'suspended' : target.subscriptionStatus,
    billingInterval: target.billingInterval,
    trialStartDate: target.trialStartDate,
    trialEndDate: target.trialEndDate,
    remainingTrialDays:
      !suspended && target.subscriptionStatus === 'trialing'
        ? getRemainingTrialDays(target.trialEndDate)
        : 0,
    freeAccessGranted: Boolean(target.freeAccessGranted),
    suspended: Boolean(target.suspended),
    suspendedReason: target.suspendedReason ?? null,
    dailyUsed: target.dailyUsageCount || 0,
    dailyLimit: getPlanDailyLimit(
      target.plan,
      suspended ? 'suspended' : target.subscriptionStatus,
      cfg,
      Boolean(target.freeAccessGranted),
    ),
    totalRequests: target.totalRequests ?? 0,
    createdAt: target.createdAt ?? target.trialStartDate,
    lastActiveAt: target.lastActiveAt ?? target.updatedAt,
  };
}

// ---------- Manual UPI Payment Configuration & Owner Verification ----------

function sanitizeUpiQrDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return '';
  if (trimmed.length > 550_000) return '';
  return trimmed;
}

export function getPublicUpiConfig(): UpiPublicConfig {
  const cfg = loadStore().upiConfig;
  const configured = Boolean(cfg.enabled && cfg.upiId.trim().length >= 3);
  return {
    enabled: Boolean(cfg.enabled),
    configured,
    upiId: configured ? cfg.upiId.trim() : '',
    payeeName: configured ? cfg.payeeName.trim() : '',
    instructions: configured ? cfg.instructions.trim() : '',
    qrCodeDataUrl: configured ? sanitizeUpiQrDataUrl(cfg.qrCodeDataUrl) : '',
    updatedAt: cfg.updatedAt,
  };
}

export function getAdminUpiConfig(): UpiPublicConfig {
  const cfg = loadStore().upiConfig;
  return {
    enabled: Boolean(cfg.enabled),
    configured: Boolean(cfg.enabled && cfg.upiId.trim().length >= 3),
    upiId: cfg.upiId.trim(),
    payeeName: cfg.payeeName.trim(),
    instructions: cfg.instructions.trim(),
    qrCodeDataUrl: sanitizeUpiQrDataUrl(cfg.qrCodeDataUrl),
    updatedAt: cfg.updatedAt,
  };
}

export function updateUpiConfig(patch: {
  enabled: boolean;
  upiId: string;
  payeeName: string;
  instructions: string;
  qrCodeDataUrl?: string;
}): UpiPublicConfig {
  const store = loadStore();
  const nextQr =
    patch.qrCodeDataUrl === undefined
      ? sanitizeUpiQrDataUrl(store.upiConfig.qrCodeDataUrl)
      : sanitizeUpiQrDataUrl(patch.qrCodeDataUrl);
  store.upiConfig = {
    enabled: Boolean(patch.enabled),
    upiId: patch.upiId.trim().slice(0, 120),
    payeeName: patch.payeeName.trim().slice(0, 120),
    instructions: patch.instructions.trim().slice(0, 1000),
    qrCodeDataUrl: nextQr,
    updatedAt: new Date().toISOString(),
  };
  persistStore(store);
  return getAdminUpiConfig();
}

export async function requireAuthenticatedUser(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in first.' });
    return;
  }
  try {
    const authUser = await verifyFirebaseIdToken(token);
    (req as Request & { authUser?: VerifiedAuthUser }).authUser = authUser;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Invalid or expired session.',
    });
  }
}

export function submitManualUpiPayment(
  authUser: VerifiedAuthUser,
  input: {
    plan: 'basic' | 'pro' | 'yearly_pro';
    utrReference: string;
    payerName: string;
    note?: string;
  },
): UpiPaymentRecord {
  const store = loadStore();
  if (!store.upiConfig.enabled || !store.upiConfig.upiId.trim()) {
    const err = new Error('Manual UPI payment setup is pending. Please check back once the Owner configures payment details.');
    (err as { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const cleanUtr = input.utrReference.trim().toUpperCase();
  if (cleanUtr.length < 6 || cleanUtr.length > 64) {
    const err = new Error('Please enter a valid UPI transaction reference / UTR number (6–64 characters).');
    (err as { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const duplicate = store.upiPayments.find(
    (p) => p.utrReference.toUpperCase() === cleanUtr && p.status !== 'rejected',
  );
  if (duplicate) {
    const err = new Error('This transaction reference (UTR) has already been submitted.');
    (err as { statusCode?: number }).statusCode = 409;
    throw err;
  }

  const cfg = store.pricing;
  const amountInr =
    input.plan === 'basic'
      ? cfg.basicMonthlyPriceInr
      : input.plan === 'pro'
        ? cfg.proMonthlyPriceInr
        : cfg.yearlyProPriceInr;

  if (
    (input.plan === 'basic' && !cfg.basicEnabled) ||
    (input.plan === 'pro' && !cfg.proEnabled) ||
    (input.plan === 'yearly_pro' && !cfg.yearlyProEnabled)
  ) {
    const err = new Error('The selected subscription plan is currently unavailable.');
    (err as { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const planLabel =
    input.plan === 'basic'
      ? `Basic (₹${amountInr}/mo)`
      : input.plan === 'pro'
        ? `Pro (₹${amountInr}/mo)`
        : `Yearly Pro (₹${amountInr}/yr)`;

  const record: UpiPaymentRecord = {
    id: `upi_${crypto.randomBytes(6).toString('hex')}`,
    uid: authUser.uid,
    userEmail: authUser.email,
    userName: authUser.displayName || authUser.email.split('@')[0] || 'User',
    plan: input.plan,
    planLabel,
    amountInr,
    utrReference: cleanUtr,
    payerName: input.payerName.trim().slice(0, 120),
    note: (input.note || '').trim().slice(0, 400),
    status: 'pending',
    submittedAt: new Date().toISOString(),
    reviewedAt: null,
    reviewNote: null,
  };

  store.upiPayments.unshift(record);
  persistStore(store);
  return record;
}

export function listUserUpiPayments(uid: string): UpiPaymentRecord[] {
  return loadStore().upiPayments.filter((p) => p.uid === uid).slice(0, 30);
}

export function listAllUpiPayments(): UpiPaymentRecord[] {
  return [...loadStore().upiPayments].slice(0, 200);
}

export function verifyUpiPayment(
  paymentId: string,
  action: 'approve' | 'reject',
  reviewNote?: string,
): UpiPaymentRecord {
  const store = loadStore();
  const payment = store.upiPayments.find((p) => p.id === paymentId);
  if (!payment) {
    const err = new Error('Payment record not found.');
    (err as { statusCode?: number }).statusCode = 404;
    throw err;
  }
  if (payment.status !== 'pending') {
    const err = new Error(`This payment was already ${payment.status}.`);
    (err as { statusCode?: number }).statusCode = 409;
    throw err;
  }

  const nowIso = new Date().toISOString();
  payment.reviewedAt = nowIso;
  payment.reviewNote = (reviewNote || '').trim().slice(0, 240) || null;

  if (action === 'reject') {
    payment.status = 'rejected';
    persistStore(store);
    return payment;
  }

  // Approve: activate subscription AND log real verified revenue event
  payment.status = 'approved';
  const interval: 'monthly' | 'yearly' = payment.plan === 'yearly_pro' ? 'yearly' : 'monthly';

  let userRec = store.users[payment.uid];
  if (!userRec) {
    userRec = {
      uid: payment.uid,
      email: payment.userEmail,
      displayName: payment.userName,
      plan: payment.plan,
      subscriptionStatus: 'active',
      billingInterval: interval,
      planManagedByOwner: true,
      freeAccessGranted: false,
      suspended: false,
      suspendedReason: null,
      trialStartDate: nowIso,
      trialEndDate: nowIso,
      dailyUsageDate: resolveSafeLocalDateKey(undefined),
      dailyUsageCount: 0,
      totalRequests: 0,
      createdAt: nowIso,
      lastActiveAt: nowIso,
      updatedAt: nowIso,
    };
  } else {
    userRec.plan = payment.plan;
    userRec.subscriptionStatus = 'active';
    userRec.billingInterval = interval;
    userRec.planManagedByOwner = true;
    userRec.suspended = false;
    userRec.updatedAt = nowIso;
  }
  store.users[payment.uid] = userRec;

  store.revenueEvents.push({
    id: `rev_${crypto.randomBytes(6).toString('hex')}`,
    uid: payment.uid,
    plan: payment.plan,
    interval,
    amountInr: payment.amountInr,
    createdAt: nowIso,
  });

  persistStore(store);
  profileCache.delete(payment.uid);
  return payment;
}
