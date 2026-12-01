import crypto from 'node:crypto';
import dns from 'node:dns/promises';

interface ServerlessReq {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

interface ServerlessRes {
  setHeader(name: string, value: string): void;
  status(code: number): { json(payload: unknown): void; end(): void };
}

export interface ResellerApiResult {
  status: number;
  data: unknown;
}

const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'klorix-panel';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const API_KEY_REGEX = /^[a-f0-9]{40}$/;

// In-memory OAuth2 access token cache for Google Service Account
let cachedToken: { token: string; expiresAt: number } | null = null;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleAccessToken(): Promise<string> {
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt > now + 60_000) {
    return cachedToken.token;
  }

  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const rawPrivateKey = (process.env.FIREBASE_PRIVATE_KEY || '').trim();

  if (!clientEmail || !rawPrivateKey) {
    throw new Error(
      'RESELLER_NOT_CONFIGURED: Set FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in Vercel Environment Variables to enable /api/v2.'
    );
  }

  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');
  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!tokenRes.ok) {
    throw new Error('Failed to authenticate Klorix Panel service account with Firestore.');
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!tokenData.access_token) {
    throw new Error('Google OAuth token response missing access_token.');
  }

  cachedToken = {
    token: tokenData.access_token,
    expiresAt: now + (Number(tokenData.expires_in) || 3500) * 1000,
  };
  return cachedToken.token;
}

// Firestore REST value decoders / encoders
type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { mapValue: { fields?: Record<string, FsValue> } }
  | { arrayValue: { values?: FsValue[] } };

interface FsDoc {
  name?: string;
  fields?: Record<string, FsValue>;
  updateTime?: string;
}

function decodeFsValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('mapValue' in val) return decodeFsFields(val.mapValue.fields);
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(decodeFsValue);
  return undefined;
}

function decodeFsFields(fields?: Record<string, FsValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFsValue(v);
  }
  return out;
}

function encodeFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(encodeFsValue) } };
  if (typeof val === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function encodeFsDoc(obj: Record<string, unknown>): { fields: Record<string, FsValue> } {
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = encodeFsValue(v);
  }
  return { fields };
}

async function fsGetDoc(
  accessToken: string,
  docPath: string
): Promise<{ data: Record<string, unknown>; updateTime?: string } | null> {
  const res = await fetch(`${FIRESTORE_BASE}/${docPath}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore read error (${res.status}) on ${docPath}`);
  const doc = (await res.json()) as FsDoc;
  return { data: decodeFsFields(doc.fields), updateTime: doc.updateTime };
}

async function fsListCollection(
  accessToken: string,
  collectionName: string
): Promise<Record<string, unknown>[]> {
  const items: Record<string, unknown>[] = [];
  let pageToken = '';

  for (let page = 0; page < 25; page++) {
    const url = new URL(`${FIRESTORE_BASE}/${collectionName}`);
    url.searchParams.set('pageSize', '300');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) throw new Error(`Firestore list error (${res.status}) on ${collectionName}`);
    const json = (await res.json()) as { documents?: FsDoc[]; nextPageToken?: string };
    for (const d of json.documents || []) {
      items.push(decodeFsFields(d.fields));
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }

  return items;
}

async function fsPatchDoc(
  accessToken: string,
  docPath: string,
  updates: Record<string, unknown>,
  expectedUpdateTime?: string
): Promise<void> {
  const url = new URL(`${FIRESTORE_BASE}/${docPath}`);
  for (const field of Object.keys(updates)) {
    url.searchParams.append('updateMask.fieldPaths', field);
  }
  if (expectedUpdateTime) {
    url.searchParams.set('currentDocument.updateTime', expectedUpdateTime);
  }

  const res = await fetch(url.toString(), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(encodeFsDoc(updates)),
  });

  if (res.status === 412 || res.status === 409) {
    throw new Error('Wallet balance changed concurrently. Please retry the order.');
  }
  if (!res.ok) {
    throw new Error(`Firestore update error (${res.status}) on ${docPath}`);
  }
}

async function fsCreateDoc(
  accessToken: string,
  collectionName: string,
  documentId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const url = `${FIRESTORE_BASE}/${collectionName}?documentId=${encodeURIComponent(documentId)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(encodeFsDoc(payload)),
  });
  if (!res.ok) {
    throw new Error(`Firestore create error (${res.status}) on ${collectionName}/${documentId}`);
  }
}

// Strict SSRF guard for upstream SMM Provider HTTPS URLs
function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.toLowerCase();
  if (clean === '::1' || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80')) {
    return true;
  }
  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

async function validateUpstreamUrl(rawUrl: string): Promise<string> {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:') {
    throw new Error('Upstream SMM provider URL must use HTTPS.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    isPrivateOrReservedIp(hostname)
  ) {
    throw new Error('Upstream SMM provider host is not permitted.');
  }
  const records = await dns.lookup(hostname, { all: true });
  for (const r of records) {
    if (isPrivateOrReservedIp(r.address)) {
      throw new Error('Upstream SMM provider resolves to a private network address.');
    }
  }
  return parsed.toString();
}

async function callUpstreamProvider(
  accessToken: string,
  params: Record<string, string>
): Promise<Record<string, unknown> | null> {
  let apiUrl = (process.env.SMM_API_URL || '').trim();
  let apiKey = (process.env.SMM_API_KEY || '').trim();

  if (!apiUrl || !apiKey) {
    const provDoc = await fsGetDoc(accessToken, 'settings/provider');
    if (provDoc?.data) {
      apiUrl = apiUrl || String(provDoc.data.apiUrl || '').trim();
      apiKey = apiKey || String(provDoc.data.apiKey || '').trim();
    }
  }

  if (!apiUrl || !apiKey) return null;

  const safeUrl = await validateUpstreamUrl(apiUrl);
  const form = new URLSearchParams({ key: apiKey, ...params });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(safeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'KlorixPanel-ResellerAPI/1.0',
      },
      body: form.toString(),
      signal: controller.signal,
    });
    const text = await res.text();
    const json = JSON.parse(text) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(typeof json.error === 'string' ? json.error : `Provider HTTP ${res.status}`);
    }
    return json;
  } finally {
    clearTimeout(timeout);
  }
}

function parseInputParams(reqBody: unknown, reqQuery?: Record<string, string | string[] | undefined>): Record<string, string> {
  const merged: Record<string, string> = {};

  if (reqQuery && typeof reqQuery === 'object') {
    for (const [k, v] of Object.entries(reqQuery)) {
      if (typeof v === 'string') merged[k] = v;
      else if (Array.isArray(v) && typeof v[0] === 'string') merged[k] = v[0];
    }
  }

  if (typeof reqBody === 'string') {
    const trimmed = reqBody.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        for (const [k, v] of Object.entries(parsed)) {
          if (v !== undefined && v !== null) merged[k] = String(v);
        }
      } catch {
        // Fallback to urlencoded
      }
    } else {
      const sp = new URLSearchParams(trimmed);
      sp.forEach((v, k) => {
        merged[k] = v;
      });
    }
  } else if (reqBody && typeof reqBody === 'object') {
    for (const [k, v] of Object.entries(reqBody as Record<string, unknown>)) {
      if (v !== undefined && v !== null) merged[k] = String(v);
    }
  }

  return merged;
}

export async function handleResellerApiV2(
  rawBody: unknown,
  rawQuery?: Record<string, string | string[] | undefined>
): Promise<ResellerApiResult> {
  const params = parseInputParams(rawBody, rawQuery);
  const apiKey = (params.key || '').trim().toLowerCase();
  const action = (params.action || '').trim().toLowerCase();

  if (!apiKey || !API_KEY_REGEX.test(apiKey)) {
    return { status: 401, data: { error: 'Invalid API key' } };
  }

  if (!['services', 'balance', 'add', 'status', 'refill'].includes(action)) {
    return { status: 400, data: { error: 'Incorrect request action' } };
  }

  let accessToken: string;
  try {
    accessToken = await getGoogleAccessToken();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Service account unavailable';
    if (msg.startsWith('RESELLER_NOT_CONFIGURED:')) {
      return {
        status: 503,
        data: { error: msg.replace('RESELLER_NOT_CONFIGURED: ', '') },
      };
    }
    return { status: 500, data: { error: 'Internal authentication error' } };
  }

  // 1. Authenticate Reseller API Key -> User Profile
  const keyDoc = await fsGetDoc(accessToken, `apiKeys/${apiKey}`);
  if (!keyDoc?.data || typeof keyDoc.data.userId !== 'string') {
    return { status: 401, data: { error: 'Invalid API key' } };
  }

  const userId = keyDoc.data.userId;
  const userDoc = await fsGetDoc(accessToken, `users/${userId}`);
  if (!userDoc?.data) {
    return { status: 401, data: { error: 'Account not found' } };
  }

  const userProfile = userDoc.data;
  const balanceUsd = Number(userProfile.balanceUsd) || 0;
  const totalSpentUsd = Number(userProfile.totalSpentUsd) || 0;
  const totalOrders = Number(userProfile.totalOrders) || 0;

  // 2. action=balance
  if (action === 'balance') {
    return {
      status: 200,
      data: {
        balance: balanceUsd.toFixed(4),
        currency: 'USD',
      },
    };
  }

  // Load live profit margin for services / add
  const pricingDoc = await fsGetDoc(accessToken, 'settings/pricing');
  const marginPercent = Math.max(0, Number(pricingDoc?.data?.profitMarginPercent ?? 5));

  // 3. action=services
  if (action === 'services') {
    const allServices = await fsListCollection(accessToken, 'services');
    const active = allServices
      .filter((s) => s.enabled !== false)
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));

    const formatted = active.map((svc) => {
      const baseRate = Math.max(0, Number(svc.providerRate) || 0);
      const sellRate = baseRate * (1 + marginPercent / 100);
      const numericId = Number(svc.providerServiceId);
      return {
        service: Number.isFinite(numericId) ? numericId : String(svc.providerServiceId || ''),
        name: String(svc.name || ''),
        type: String(svc.type || 'Default'),
        category: String(svc.category || 'General'),
        rate: sellRate.toFixed(4),
        min: String(Math.max(1, Number(svc.min) || 1)),
        max: String(Math.max(1, Number(svc.max) || 1000)),
        refill: Boolean(svc.refill),
        cancel: Boolean(svc.cancel),
        dripfeed: Boolean(svc.dripfeed),
      };
    });

    return { status: 200, data: formatted };
  }

  // 4. action=add
  if (action === 'add') {
    const requestedServiceId = String(params.service || '').trim();
    const link = String(params.link || '').trim();
    const quantity = Math.floor(Number(params.quantity) || 0);

    if (!requestedServiceId || !/^[a-zA-Z0-9_-]{1,40}$/.test(requestedServiceId)) {
      return { status: 400, data: { error: 'Invalid service ID' } };
    }
    if (link.length < 4 || link.length > 600) {
      return { status: 400, data: { error: 'Invalid link' } };
    }

    const svcDoc = await fsGetDoc(accessToken, `services/svc_${requestedServiceId}`);
    if (!svcDoc?.data || svcDoc.data.enabled === false) {
      return { status: 400, data: { error: 'Service not found or disabled' } };
    }

    const svc = svcDoc.data;
    const min = Math.max(1, Number(svc.min) || 1);
    const max = Math.max(min, Number(svc.max) || min);
    if (quantity < min || quantity > max) {
      return {
        status: 400,
        data: { error: `Quantity must be between ${min} and ${max}` },
      };
    }

    const providerRate = Math.max(0, Number(svc.providerRate) || 0);
    const sellingRate = Number((providerRate * (1 + marginPercent / 100)).toFixed(6));
    const chargeUsd = Number(((quantity / 1000) * sellingRate).toFixed(6));
    const costUsd = Number(((quantity / 1000) * providerRate).toFixed(6));
    const profitUsd = Math.max(0, Number((chargeUsd - costUsd).toFixed(6)));

    if (balanceUsd < chargeUsd) {
      return { status: 400, data: { error: 'Not enough funds on balance' } };
    }

    // Deduct user balance first with optimistic concurrency lock (prevents race double-spend)
    const now = Date.now();
    const nextBalance = Number((balanceUsd - chargeUsd).toFixed(6));
    await fsPatchDoc(
      accessToken,
      `users/${userId}`,
      {
        balanceUsd: nextBalance,
        totalSpentUsd: Number((totalSpentUsd + chargeUsd).toFixed(6)),
        totalOrders: totalOrders + 1,
        updatedAt: new Date(now).toISOString(),
      },
      userDoc.updateTime
    );

    // Dispatch to upstream provider
    let providerOrderId = '';
    let initialStatus = 'Queued';
    try {
      const upstream = await callUpstreamProvider(accessToken, {
        action: 'add',
        service: String(svc.providerServiceId || requestedServiceId),
        link,
        quantity: String(quantity),
      });
      if (upstream && typeof upstream.error === 'string') {
        throw new Error(upstream.error);
      }
      if (upstream && upstream.order !== undefined && upstream.order !== null) {
        providerOrderId = String(upstream.order);
        initialStatus = 'Pending';
      }
    } catch (upstreamErr) {
      // Refund user balance if upstream provider rejected the order
      await fsPatchDoc(accessToken, `users/${userId}`, {
        balanceUsd,
        totalSpentUsd,
        totalOrders,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
      return {
        status: 502,
        data: {
          error:
            upstreamErr instanceof Error ? upstreamErr.message : 'Upstream provider rejected order',
        },
      };
    }

    const orderId = `ord_${now}_${crypto.randomBytes(3).toString('hex')}`;
    await fsCreateDoc(accessToken, 'orders', orderId, {
      orderId,
      userId,
      userEmail: String(userProfile.email || ''),
      serviceId: String(svc.serviceId || `svc_${requestedServiceId}`),
      providerServiceId: String(svc.providerServiceId || requestedServiceId),
      serviceName: String(svc.name || ''),
      platform: String(svc.platform || 'other'),
      link,
      quantity,
      ratePer1kUsd: sellingRate,
      providerRatePer1kUsd: providerRate,
      costUsd,
      chargeUsd,
      profitUsd,
      providerOrderId,
      status: initialStatus,
      startCount: '0',
      remains: String(quantity),
      source: 'api',
      createdAt: now,
      updatedAt: now,
    });

    return { status: 200, data: { order: orderId } };
  }

  // 5. action=status
  if (action === 'status') {
    const orderId = String(params.order || '').trim();
    if (!orderId || !/^[a-zA-Z0-9_-]{4,80}$/.test(orderId)) {
      return { status: 400, data: { error: 'Incorrect order ID' } };
    }

    const orderDoc = await fsGetDoc(accessToken, `orders/${orderId}`);
    if (!orderDoc?.data || orderDoc.data.userId !== userId) {
      return { status: 404, data: { error: 'Incorrect order ID' } };
    }

    const ord = orderDoc.data;
    let status = String(ord.status || 'Pending');
    let startCount = String(ord.startCount || '0');
    let remains = String(ord.remains || ord.quantity || '0');

    // Refresh live status from upstream provider if active
    const providerOrderId = String(ord.providerOrderId || '').trim();
    if (providerOrderId && !['Completed', 'Canceled', 'Cancelled', 'Refunded'].includes(status)) {
      try {
        const live = await callUpstreamProvider(accessToken, {
          action: 'status',
          order: providerOrderId,
        });
        if (live && !live.error && typeof live.status === 'string') {
          status = live.status;
          startCount = String(live.start_count ?? startCount);
          remains = String(live.remains ?? remains);
          await fsPatchDoc(accessToken, `orders/${orderId}`, {
            status,
            startCount,
            remains,
            updatedAt: Date.now(),
          }).catch(() => {});
        }
      } catch {
        // Return cached Firestore status if upstream is momentarily unreachable
      }
    }

    return {
      status: 200,
      data: {
        charge: Number(ord.chargeUsd || 0).toFixed(4),
        start_count: startCount,
        status,
        remains,
        currency: 'USD',
      },
    };
  }

  // 6. action=refill
  if (action === 'refill') {
    const orderId = String(params.order || '').trim();
    if (!orderId || !/^[a-zA-Z0-9_-]{4,80}$/.test(orderId)) {
      return { status: 400, data: { error: 'Incorrect order ID' } };
    }

    const orderDoc = await fsGetDoc(accessToken, `orders/${orderId}`);
    if (!orderDoc?.data || orderDoc.data.userId !== userId) {
      return { status: 404, data: { error: 'Incorrect order ID' } };
    }

    const providerOrderId = String(orderDoc.data.providerOrderId || '').trim();
    if (!providerOrderId) {
      return { status: 400, data: { error: 'Order is not eligible for refill yet' } };
    }

    const upstream = await callUpstreamProvider(accessToken, {
      action: 'refill',
      order: providerOrderId,
    });
    return { status: 200, data: upstream || { refill: 'submitted' } };
  }

  return { status: 400, data: { error: 'Unsupported action' } };
}

export default async function handler(req: ServerlessReq, res: ServerlessRes) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const result = await handleResellerApiV2(req.body, req.query);
    return res.status(result.status).json(result.data);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Unexpected server error',
    });
  }
}
