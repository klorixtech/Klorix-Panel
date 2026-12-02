import { auth } from './firebase';
import type { RawProviderService } from '../types/smm';

interface ProxyPayload {
  action: 'balance' | 'services' | 'add' | 'status' | 'refill' | 'cancel';
  url?: string;
  key?: string;
  service?: string | number;
  link?: string;
  quantity?: number;
  order?: string | number;
  orders?: string;
}

// Active provider credentials loaded from Firestore (settings/provider) for Admin sessions
let activeProviderUrl = '';
let activeProviderKey = '';

export function setActiveProviderConfig(apiUrl: string, apiKey: string): void {
  activeProviderUrl = (apiUrl || '').trim();
  activeProviderKey = (apiKey || '').trim();
}

async function callSmmProxy<T>(payload: ProxyPayload): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to communicate with the provider proxy.');
  }

  const url = (payload.url || activeProviderUrl).trim();
  const key = (payload.key || activeProviderKey).trim();

  if (!url || !key) {
    const err = new Error(
      'SMM Provider API credentials are not loaded for this session.'
    ) as Error & { code?: string };
    err.code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }

  const idToken = await user.getIdToken();
  const response = await fetch('/api/smm-proxy', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      ...payload,
      url,
      key,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : `Provider API proxy failed with HTTP ${response.status}.`;
    const err = new Error(errMsg) as Error & { code?: string };
    if (typeof data.code === 'string') {
      err.code = data.code;
    }
    throw err;
  }

  return data as T;
}

export const smmApiClient = {
  getConfigStatus: async () => {
    let configuredHost: string | null = null;
    if (activeProviderUrl) {
      try {
        configuredHost = new URL(activeProviderUrl).hostname;
      } catch {
        configuredHost = null;
      }
    }
    return {
      hasServerEnv: false,
      hasRuntimeKey: Boolean(activeProviderUrl && activeProviderKey),
      configuredHost,
    };
  },

  registerRuntimeConfig: async (apiUrl: string, apiKey: string) => {
    setActiveProviderConfig(apiUrl, apiKey);
    let host = '';
    try {
      host = new URL(apiUrl).hostname;
    } catch {
      host = apiUrl;
    }
    return { ok: true, host };
  },

  fetchBalance: (apiUrl?: string, apiKey?: string) =>
    callSmmProxy<{ balance: string; currency: string }>({
      action: 'balance',
      url: apiUrl,
      key: apiKey,
    }),

  fetchServices: (apiUrl?: string, apiKey?: string) =>
    callSmmProxy<RawProviderService[]>({
      action: 'services',
      url: apiUrl,
      key: apiKey,
    }),

  placeOrder: (params: {
    service: string;
    link: string;
    quantity: number;
    apiUrl?: string;
    apiKey?: string;
  }) =>
    callSmmProxy<{ order: string | number }>({
      action: 'add',
      service: params.service,
      link: params.link,
      quantity: params.quantity,
      url: params.apiUrl,
      key: params.apiKey,
    }),

  checkOrderStatus: (order: string, apiUrl?: string, apiKey?: string) =>
    callSmmProxy<{
      charge?: string;
      start_count?: string;
      status?: string;
      remains?: string;
      currency?: string;
    }>({
      action: 'status',
      order,
      url: apiUrl,
      key: apiKey,
    }),

  requestRefill: (order: string, apiUrl?: string, apiKey?: string) =>
    callSmmProxy<{ refill?: string | number; status?: string }>({
      action: 'refill',
      order,
      url: apiUrl,
      key: apiKey,
    }),
};
