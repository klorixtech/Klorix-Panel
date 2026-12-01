import { auth } from './firebase';
import type { RawProviderService } from '../types/smm';

interface SmmRequestPayload {
  action:
    | 'config-status'
    | 'register-runtime'
    | 'balance'
    | 'services'
    | 'add'
    | 'status'
    | 'multi-status'
    | 'refill'
    | 'cancel';
  apiUrl?: string;
  apiKey?: string;
  service?: string | number;
  link?: string;
  quantity?: number;
  order?: string | number;
  orders?: string;
}

async function callSmmApi<T>(payload: SmmRequestPayload): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to communicate with the provider proxy.');
  }

  const idToken = await user.getIdToken();
  const response = await fetch('/api/smm', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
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
  getConfigStatus: () =>
    callSmmApi<{
      hasServerEnv: boolean;
      hasRuntimeKey: boolean;
      configuredHost: string | null;
    }>({ action: 'config-status' }),

  registerRuntimeConfig: (apiUrl: string, apiKey: string) =>
    callSmmApi<{ ok: boolean; host: string }>({
      action: 'register-runtime',
      apiUrl,
      apiKey,
    }),

  fetchBalance: (apiUrl?: string, apiKey?: string) =>
    callSmmApi<{ balance: string; currency: string }>({
      action: 'balance',
      apiUrl,
      apiKey,
    }),

  fetchServices: (apiUrl?: string, apiKey?: string) =>
    callSmmApi<RawProviderService[]>({
      action: 'services',
      apiUrl,
      apiKey,
    }),

  placeOrder: (params: {
    service: string;
    link: string;
    quantity: number;
    apiUrl?: string;
    apiKey?: string;
  }) =>
    callSmmApi<{ order: string | number }>({
      action: 'add',
      service: params.service,
      link: params.link,
      quantity: params.quantity,
      apiUrl: params.apiUrl,
      apiKey: params.apiKey,
    }),

  checkOrderStatus: (order: string, apiUrl?: string, apiKey?: string) =>
    callSmmApi<{
      charge?: string;
      start_count?: string;
      status?: string;
      remains?: string;
      currency?: string;
    }>({
      action: 'status',
      order,
      apiUrl,
      apiKey,
    }),

  requestRefill: (order: string, apiUrl?: string, apiKey?: string) =>
    callSmmApi<{ refill?: string | number; status?: string }>({
      action: 'refill',
      order,
      apiUrl,
      apiKey,
    }),
};
