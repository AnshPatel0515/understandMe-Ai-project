import { getAuthRequestHeaders } from './api';
import { DEFAULT_PRICING_CONFIG, type PlatformPricingConfig } from '../../shared/plans';
import type {
  AdminOverviewStats,
  AdminUserSummary,
  UpiPaymentRecord,
  UpiPublicConfig,
} from '../types';

export const DEFAULT_UPI_CONFIG: UpiPublicConfig = {
  enabled: false,
  configured: false,
  upiId: '',
  payeeName: '',
  instructions: '',
  qrCodeDataUrl: '',
  updatedAt: null,
};

export async function fetchPublicPricingConfig(): Promise<{
  pricing: PlatformPricingConfig;
  upi: UpiPublicConfig;
}> {
  try {
    const res = await fetch('/api/pricing/config');
    if (!res.ok) return { pricing: DEFAULT_PRICING_CONFIG, upi: DEFAULT_UPI_CONFIG };
    const data = (await res.json()) as {
      pricing?: PlatformPricingConfig;
      upi?: UpiPublicConfig;
    };
    return {
      pricing: data?.pricing ? { ...DEFAULT_PRICING_CONFIG, ...data.pricing } : DEFAULT_PRICING_CONFIG,
      upi: data?.upi ? { ...DEFAULT_UPI_CONFIG, ...data.upi } : DEFAULT_UPI_CONFIG,
    };
  } catch {
    return { pricing: DEFAULT_PRICING_CONFIG, upi: DEFAULT_UPI_CONFIG };
  }
}

export async function fetchPublicUpiConfig(): Promise<UpiPublicConfig> {
  try {
    const res = await fetch('/api/payments/upi-config');
    if (!res.ok) return DEFAULT_UPI_CONFIG;
    const data = (await res.json()) as { upi?: UpiPublicConfig };
    return data?.upi ? { ...DEFAULT_UPI_CONFIG, ...data.upi } : DEFAULT_UPI_CONFIG;
  } catch {
    return DEFAULT_UPI_CONFIG;
  }
}

async function adminRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = await getAuthRequestHeaders({
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  });
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // non-JSON fallback
  }
  if (!res.ok) {
    const err = new Error(
      typeof parsed.error === 'string' ? parsed.error : `Request failed (HTTP ${res.status}).`,
    );
    (err as { status?: number }).status = res.status;
    throw err;
  }
  return parsed as T;
}

export async function fetchMyUpiPayments(): Promise<UpiPaymentRecord[]> {
  const data = await adminRequest<{ payments: UpiPaymentRecord[] }>('/api/payments/my-requests');
  return data.payments || [];
}

export async function submitUpiPayment(payload: {
  plan: 'basic' | 'pro' | 'yearly_pro';
  utrReference: string;
  payerName: string;
  note?: string;
}): Promise<UpiPaymentRecord> {
  const data = await adminRequest<{ payment: UpiPaymentRecord }>('/api/payments/upi-submit', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.payment;
}

export async function fetchAdminOverview(): Promise<{
  stats: AdminOverviewStats;
  pricing: PlatformPricingConfig;
}> {
  return adminRequest('/api/admin/overview');
}

export async function fetchAdminUsers(query = ''): Promise<AdminUserSummary[]> {
  const url = query.trim()
    ? `/api/admin/users?q=${encodeURIComponent(query.trim())}`
    : '/api/admin/users';
  const data = await adminRequest<{ users: AdminUserSummary[] }>(url);
  return data.users;
}

export async function updateAdminUserPlan(
  uid: string,
  plan: 'trial' | 'basic' | 'pro' | 'yearly_pro' | 'expired',
): Promise<AdminUserSummary> {
  const data = await adminRequest<{ user: AdminUserSummary }>(
    `/api/admin/users/${encodeURIComponent(uid)}/plan`,
    {
      method: 'PATCH',
      body: JSON.stringify({ plan }),
    },
  );
  return data.user;
}

export async function updateAdminUserFreeAccess(
  uid: string,
  granted: boolean,
): Promise<AdminUserSummary> {
  const data = await adminRequest<{ user: AdminUserSummary }>(
    `/api/admin/users/${encodeURIComponent(uid)}/free-access`,
    {
      method: 'PATCH',
      body: JSON.stringify({ granted }),
    },
  );
  return data.user;
}

export async function updateAdminUserSuspension(
  uid: string,
  suspended: boolean,
  reason?: string,
): Promise<AdminUserSummary> {
  const data = await adminRequest<{ user: AdminUserSummary }>(
    `/api/admin/users/${encodeURIComponent(uid)}/suspension`,
    {
      method: 'PATCH',
      body: JSON.stringify({ suspended, reason }),
    },
  );
  return data.user;
}

export async function saveAdminPricingConfig(
  config: Omit<PlatformPricingConfig, 'updatedAt'>,
): Promise<PlatformPricingConfig> {
  const data = await adminRequest<{ pricing: PlatformPricingConfig }>('/api/admin/pricing', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
  return data.pricing;
}

export async function fetchAdminUpiConfig(): Promise<UpiPublicConfig> {
  const data = await adminRequest<{ upi: UpiPublicConfig }>('/api/admin/upi-config');
  return data.upi ? { ...DEFAULT_UPI_CONFIG, ...data.upi } : DEFAULT_UPI_CONFIG;
}

export async function saveAdminUpiConfig(config: {
  enabled: boolean;
  upiId: string;
  payeeName: string;
  instructions: string;
  qrCodeDataUrl?: string;
}): Promise<UpiPublicConfig> {
  const data = await adminRequest<{ upi: UpiPublicConfig }>('/api/admin/upi-config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
  return data.upi ? { ...DEFAULT_UPI_CONFIG, ...data.upi } : DEFAULT_UPI_CONFIG;
}

export async function fetchAdminUpiPayments(status?: string): Promise<UpiPaymentRecord[]> {
  const url = status && status !== 'all'
    ? `/api/admin/payments?status=${encodeURIComponent(status)}`
    : '/api/admin/payments';
  const data = await adminRequest<{ payments: UpiPaymentRecord[] }>(url);
  return data.payments || [];
}

export async function verifyAdminUpiPayment(
  paymentId: string,
  decision: 'approved' | 'rejected',
  reviewNote?: string,
): Promise<UpiPaymentRecord> {
  const action: 'approve' | 'reject' = decision === 'approved' ? 'approve' : 'reject';
  const data = await adminRequest<{ payment: UpiPaymentRecord }>(
    `/api/admin/payments/${encodeURIComponent(paymentId)}/verify`,
    {
      method: 'PATCH',
      body: JSON.stringify({ action, reviewNote }),
    },
  );
  return data.payment;
}
