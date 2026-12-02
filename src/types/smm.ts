export type UserRole = 'user' | 'admin';

export type PlatformKey =
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'twitter'
  | 'spotify'
  | 'tiktok'
  | 'telegram'
  | 'linkedin'
  | 'discord'
  | 'threads'
  | 'whatsapp'
  | 'snapchat'
  | 'twitch'
  | 'pinterest'
  | 'soundcloud'
  | 'reddit'
  | 'website'
  | 'other';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  balanceUsd: number;
  totalSpentUsd: number;
  totalOrders: number;
  apiKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PricingSettings {
  usdToBdtRate: number;
  profitMarginPercent: number;
  bkashNumber: string;
  bkashType: string;
  nagadNumber: string;
  nagadType: string;
  minDepositUsd: number;
  autoSyncEnabled: boolean;
  autoSyncIntervalDays: number;
  lastSyncedAt: number;
  lastSyncSummary?: {
    added: number;
    updated: number;
    removed: number;
    total: number;
  };
  updatedAt: string;
}

export interface ProviderSettings {
  providerName: string;
  apiUrl: string;
  apiKey: string;
  brandFilterWords?: string;
  brandReplaceWith?: string;
  lastBalance?: string;
  lastCurrency?: string;
  updatedAt: string;
}

export interface BrandingSettings {
  siteName: string;
  siteSubtitle: string;
  logoUrl: string;
  iconUrl: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  ogImageUrl: string;
  googleSiteVerification: string;
  orderIdPrefix: string;
  orderStartNumber: number;
  whatsappUrl?: string;
  telegramUrl?: string;
  updatedAt: string;
}

export interface SmmService {
  serviceId: string;
  providerServiceId: string;
  name: string;
  category: string;
  platform: PlatformKey;
  type: string;
  providerRate: number; // Base USD rate per 1,000 from SMM Provider
  min: number;
  max: number;
  refill: boolean;
  cancel: boolean;
  dripfeed: boolean;
  enabled: boolean;
  sortOrder: number;
  providerIndex?: number;
  updatedAt: number;
}

export interface RawProviderService {
  service: string | number;
  name: string;
  type?: string;
  category?: string;
  rate: string | number;
  min: string | number;
  max: string | number;
  refill?: boolean | number | string;
  cancel?: boolean | number | string;
  dripfeed?: boolean | number | string;
}

export interface OrderRecord {
  orderId: string;
  userId: string;
  userEmail: string;
  serviceId: string;
  providerServiceId: string;
  serviceName: string;
  platform: PlatformKey;
  link: string;
  quantity: number;
  ratePer1kUsd: number;
  providerRatePer1kUsd: number;
  costUsd: number;
  chargeUsd: number;
  profitUsd: number;
  providerOrderId: string;
  displayOrderId?: string;
  status: string;
  startCount: string;
  remains: string;
  source?: 'web' | 'api';
  needsDispatch?: boolean;
  autoRetryDisabled?: boolean;
  manualStatusOverride?: boolean;
  providerError?: string;
  retryCount?: number;
  lastRetryAt?: number;
  refunded?: boolean;
  adminFreeOrder?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type PaymentMethod = 'bkash' | 'nagad';
export type DepositStatus = 'pending' | 'approved' | 'rejected';

export interface DepositRequest {
  depositId: string;
  userId: string;
  userEmail: string;
  method: PaymentMethod;
  senderNumber: string;
  trxId: string;
  amountBdt: number;
  exchangeRateUsed: number;
  amountUsd: number;
  status: DepositStatus;
  adminNote: string;
  createdAt: number;
  processedAt?: number;
  processedBy?: string;
}

export interface SyncLog {
  logId: string;
  triggeredBy: string;
  triggerType: 'manual' | 'auto';
  addedCount: number;
  updatedCount: number;
  removedCount: number;
  totalCount: number;
  status: 'success' | 'error';
  message: string;
  createdAt: number;
}

export interface SyncProgress {
  active: boolean;
  phase: 'fetching' | 'writing' | 'cleaning' | 'done';
  processed: number;
  total: number;
  added: number;
  updated: number;
  removed: number;
  platformCounts: Record<PlatformKey, number>;
  currentServiceName: string;
}

export type TabKey =
  | 'dashboard'
  | 'new-order'
  | 'services'
  | 'orders'
  | 'add-funds'
  | 'api-docs'
  | 'admin-overview'
  | 'admin-provider'
  | 'admin-pricing'
  | 'admin-deposits'
  | 'admin-orders'
  | 'admin-users'
  | 'admin-branding'
  | 'admin-firebase';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
}
