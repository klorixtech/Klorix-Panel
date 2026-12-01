import crypto from 'node:crypto';
import dns from 'node:dns/promises';

const FIREBASE_PROJECT_ID =
  process.env.VITE_FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID ||
  'klorix-panel';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;
let runtimeProviderConfig: { apiUrl: string; apiKey: string } | null = null;

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
}

export interface SmmProxyRequestBody {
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

export interface SmmProxyResult {
  status: number;
  data: Record<string, unknown> | unknown[];
}

interface VercelApiRequest {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): { json(payload: unknown): void };
}

function base64UrlDecode(segment: string): Buffer {
  const pad = segment.length % 4 === 0 ? '' : '='.repeat(4 - (segment.length % 4));
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(base64, 'base64');
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error('Unable to fetch Firebase verification certificates.');
  }

  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;

  const certs = (await response.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAt: now + Math.max(60_000, maxAgeMs),
  };
  return certs;
}

async function verifyFirebaseIdToken(
  authHeader: string | undefined
): Promise<VerifiedFirebaseUser> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing or invalid Authorization Bearer token.');
  }

  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm or missing key ID.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Authentication token has expired. Please sign in again.');
  }
  if (payload.iat && payload.iat > nowSec + 300) {
    throw new Error('Authentication token issued-at timestamp is invalid.');
  }
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Authentication token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Authentication token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Authentication token missing subject UID.');
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unable to match Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = base64UrlDecode(signatureB64);
  if (!verifier.verify(cert, signature)) {
    throw new Error('Invalid Firebase token signature.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

function isPrivateOrReservedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return true;
  }

  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;
  const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];

  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

async function validateProviderUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Provider API URL is not a valid URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Provider API URL must use HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Provider API URL must not embed credentials.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    isPrivateOrReservedIp(host)
  ) {
    throw new Error('Provider API host is not permitted.');
  }

  try {
    const resolved = await dns.lookup(host, { all: true });
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) {
        throw new Error('Provider API host resolves to a restricted network address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted network')) {
      throw err;
    }
  }

  return parsed.toString();
}

function resolveCredentials(body: SmmProxyRequestBody): {
  apiUrl: string;
  apiKey: string;
  source: 'env' | 'override' | 'runtime' | 'none';
} {
  const overrideUrl = typeof body.apiUrl === 'string' ? body.apiUrl.trim() : '';
  const overrideKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

  if (overrideUrl && overrideKey) {
    return { apiUrl: overrideUrl, apiKey: overrideKey, source: 'override' };
  }

  const envUrl = (process.env.SMM_API_URL || '').trim();
  const envKey = (process.env.SMM_API_KEY || '').trim();
  if (envUrl && envKey) {
    return { apiUrl: envUrl, apiKey: envKey, source: 'env' };
  }

  if (runtimeProviderConfig) {
    return {
      apiUrl: runtimeProviderConfig.apiUrl,
      apiKey: runtimeProviderConfig.apiKey,
      source: 'runtime',
    };
  }

  return { apiUrl: envUrl || overrideUrl, apiKey: '', source: 'none' };
}

async function verifyIsAdmin(uid: string, authHeader: string): Promise<boolean> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/(default)/documents/admins/${encodeURIComponent(uid)}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: authHeader },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function handleSmmProxy(
  body: SmmProxyRequestBody,
  authHeader: string | undefined
): Promise<SmmProxyResult> {
  let caller: VerifiedFirebaseUser;
  try {
    caller = await verifyFirebaseIdToken(authHeader);
  } catch (err) {
    return {
      status: 401,
      data: {
        error: err instanceof Error ? err.message : 'Unauthorized request.',
      },
    };
  }

  if (!body || typeof body.action !== 'string') {
    return {
      status: 400,
      data: { error: 'Missing required "action" field.' },
    };
  }

  const isAdminOnlyAction =
    body.action === 'register-runtime' ||
    body.action === 'balance' ||
    body.action === 'services' ||
    body.action === 'config-status';
  const hasCustomOverride = Boolean(
    (typeof body.apiUrl === 'string' && body.apiUrl.trim()) ||
      (typeof body.apiKey === 'string' && body.apiKey.trim())
  );

  if (isAdminOnlyAction || hasCustomOverride) {
    const isAdmin = await verifyIsAdmin(caller.uid, authHeader || '');
    if (!isAdmin) {
      return {
        status: 403,
        data: { error: 'Administrator privileges are required for this provider action.' },
      };
    }
  }

  if (body.action === 'config-status') {
    const envUrl = (process.env.SMM_API_URL || '').trim();
    const envKey = (process.env.SMM_API_KEY || '').trim();
    let configuredHost: string | null = null;
    const activeUrl = envUrl || runtimeProviderConfig?.apiUrl || '';
    if (activeUrl) {
      try {
        configuredHost = new URL(activeUrl).hostname;
      } catch {
        configuredHost = null;
      }
    }
    return {
      status: 200,
      data: {
        hasServerEnv: Boolean(envUrl && envKey),
        hasRuntimeKey: Boolean(runtimeProviderConfig?.apiKey),
        configuredHost,
      },
    };
  }

  if (body.action === 'register-runtime') {
    const rawUrl = typeof body.apiUrl === 'string' ? body.apiUrl.trim() : '';
    const rawKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!rawUrl || !rawKey) {
      return {
        status: 400,
        data: { error: 'Both apiUrl and apiKey are required.' },
      };
    }
    try {
      const safeUrl = await validateProviderUrl(rawUrl);
      runtimeProviderConfig = { apiUrl: safeUrl, apiKey: rawKey };
      return {
        status: 200,
        data: { ok: true, host: new URL(safeUrl).hostname },
      };
    } catch (err) {
      return {
        status: 400,
        data: { error: err instanceof Error ? err.message : 'Invalid provider URL.' },
      };
    }
  }

  const creds = resolveCredentials(body);
  if (!creds.apiUrl || !creds.apiKey) {
    return {
      status: 400,
      data: {
        error:
          'SMM Provider API credentials are not configured yet. Configure SMM_API_URL & SMM_API_KEY in Vercel environment variables or save them in Admin → Provider & Sync.',
        code: 'PROVIDER_NOT_CONFIGURED',
      },
    };
  }

  let safeUrl: string;
  try {
    safeUrl = await validateProviderUrl(creds.apiUrl);
  } catch (err) {
    return {
      status: 400,
      data: { error: err instanceof Error ? err.message : 'Invalid provider URL.' },
    };
  }

  if (creds.source === 'override') {
    runtimeProviderConfig = { apiUrl: safeUrl, apiKey: creds.apiKey };
  }

  const params = new URLSearchParams();
  params.set('key', creds.apiKey);

  switch (body.action) {
    case 'balance':
      params.set('action', 'balance');
      break;
    case 'services':
      params.set('action', 'services');
      break;
    case 'add': {
      const serviceId = String(body.service ?? '').trim();
      const link = String(body.link ?? '').trim();
      const quantity = Number(body.quantity);
      if (!serviceId || !link || !Number.isFinite(quantity) || quantity <= 0) {
        return {
          status: 400,
          data: { error: 'Valid service, link, and positive quantity are required.' },
        };
      }
      params.set('action', 'add');
      params.set('service', serviceId);
      params.set('link', link);
      params.set('quantity', String(Math.floor(quantity)));
      break;
    }
    case 'status': {
      const orderId = String(body.order ?? '').trim();
      if (!orderId) {
        return { status: 400, data: { error: 'Order ID is required.' } };
      }
      params.set('action', 'status');
      params.set('order', orderId);
      break;
    }
    case 'multi-status': {
      const orders = String(body.orders ?? '').trim();
      if (!orders) {
        return { status: 400, data: { error: 'Comma-separated order IDs are required.' } };
      }
      params.set('action', 'status');
      params.set('orders', orders);
      break;
    }
    case 'refill': {
      const orderId = String(body.order ?? '').trim();
      if (!orderId) {
        return { status: 400, data: { error: 'Order ID is required for refill.' } };
      }
      params.set('action', 'refill');
      params.set('order', orderId);
      break;
    }
    case 'cancel': {
      const orderId = String(body.order ?? '').trim();
      if (!orderId) {
        return { status: 400, data: { error: 'Order ID is required for cancel.' } };
      }
      params.set('action', 'cancel');
      params.set('order', orderId);
      break;
    }
    default:
      return { status: 400, data: { error: `Unsupported action: ${String(body.action)}` } };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const upstream = await fetch(safeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'KlorixPanel/1.0',
      },
      body: params.toString(),
      signal: controller.signal,
    });

    const text = await upstream.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        status: 502,
        data: {
          error: `Provider returned non-JSON response (HTTP ${upstream.status}). Check your Provider API URL.`,
        },
      };
    }

    if (!upstream.ok) {
      const errMsg =
        typeof parsed === 'object' && parsed && 'error' in parsed
          ? String((parsed as { error: unknown }).error)
          : `Provider API error (HTTP ${upstream.status}).`;
      return { status: 502, data: { error: errMsg } };
    }

    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      'error' in parsed
    ) {
      return {
        status: 400,
        data: { error: String((parsed as { error: unknown }).error) },
      };
    }

    return {
      status: 200,
      data: parsed as Record<string, unknown> | unknown[],
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Provider API request timed out after 30 seconds.'
        : err instanceof Error
          ? `Provider network error: ${err.message}`
          : 'Failed to connect to SMM Provider API.';
    return { status: 502, data: { error: message } };
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req: VercelApiRequest, res: VercelApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = (
      typeof req.body === 'string' ? JSON.parse(req.body) : req.body
    ) as SmmProxyRequestBody;
    const authHeader = Array.isArray(req.headers.authorization)
      ? req.headers.authorization[0]
      : req.headers.authorization;
    const result = await handleSmmProxy(body, authHeader);
    return res.status(result.status).json(result.data);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid request payload.',
    });
  }
}
