import crypto from 'node:crypto';
import dns from 'node:dns/promises';

const FIREBASE_PROJECT_ID = 'klorix-panel';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache = null;
let providerCache = null;
const adminCache = new Map();

function base64UrlDecode(segment) {
  const pad = segment.length % 4 === 0 ? '' : '='.repeat(4 - (segment.length % 4));
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(base64, 'base64');
}

async function getGooglePublicCerts() {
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

  const certs = await response.json();
  certCache = {
    certs,
    expiresAt: now + Math.max(60_000, maxAgeMs),
  };
  return certs;
}

async function verifyFirebaseIdToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing or invalid Authorization Bearer token.');
  }

  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Session expired. Please sign in again.');
  }
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Authentication project mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Authentication issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Authentication token missing UID.');
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unable to verify Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  if (!verifier.verify(cert, base64UrlDecode(signatureB64))) {
    throw new Error('Invalid Firebase token signature.');
  }

  return { uid: payload.sub, email: payload.email, token };
}

async function checkIsAdmin(uid, idToken) {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    return { isAdmin: false, quotaExceeded: false };
  }

  const now = Date.now();
  const cached = adminCache.get(uid);
  if (cached && cached.expiresAt > now) {
    return { isAdmin: cached.isAdmin, quotaExceeded: false };
  }

  try {
    const res = await fetch(`${FIRESTORE_BASE}/admins/${encodeURIComponent(uid)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });

    if (res.status === 429) {
      return { isAdmin: false, quotaExceeded: true };
    }

    const isAdmin = res.ok;
    adminCache.set(uid, {
      isAdmin,
      expiresAt: now + (isAdmin ? 10 * 60_000 : 2 * 60_000),
    });
    return { isAdmin, quotaExceeded: false };
  } catch {
    return { isAdmin: false, quotaExceeded: false };
  }
}

async function fetchProviderFromFirestore(idToken) {
  const now = Date.now();
  if (providerCache && providerCache.expiresAt > now) {
    return {
      apiUrl: providerCache.apiUrl,
      apiKey: providerCache.apiKey,
      rulesDenied: false,
      quotaExceeded: false,
    };
  }

  const res = await fetch(`${FIRESTORE_BASE}/settings/provider`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (res.status === 429) {
    if (providerCache && providerCache.apiUrl && providerCache.apiKey) {
      return {
        apiUrl: providerCache.apiUrl,
        apiKey: providerCache.apiKey,
        rulesDenied: false,
        quotaExceeded: false,
      };
    }
    return { apiUrl: '', apiKey: '', rulesDenied: false, quotaExceeded: true };
  }

  if (res.status === 403) {
    if (providerCache && providerCache.apiUrl && providerCache.apiKey) {
      return {
        apiUrl: providerCache.apiUrl,
        apiKey: providerCache.apiKey,
        rulesDenied: false,
        quotaExceeded: false,
      };
    }
    return { apiUrl: '', apiKey: '', rulesDenied: true, quotaExceeded: false };
  }

  if (!res.ok) {
    if (providerCache && providerCache.apiUrl && providerCache.apiKey) {
      return {
        apiUrl: providerCache.apiUrl,
        apiKey: providerCache.apiKey,
        rulesDenied: false,
        quotaExceeded: false,
      };
    }
    return { apiUrl: '', apiKey: '', rulesDenied: false, quotaExceeded: false };
  }

  const doc = await res.json();
  const fields = doc && doc.fields ? doc.fields : {};
  const apiUrl = String((fields.apiUrl && fields.apiUrl.stringValue) || '').trim();
  const apiKey = String((fields.apiKey && fields.apiKey.stringValue) || '').trim();

  if (apiUrl && apiKey) {
    providerCache = { apiUrl, apiKey, expiresAt: now + 10 * 60_000 };
  }

  return { apiUrl, apiKey, rulesDenied: false, quotaExceeded: false };
}

function isPrivateOrReservedIp(ip) {
  const lower = String(ip || '').toLowerCase();
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return true;
  }

  const match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);

  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

async function validateProviderUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Provider API URL is not valid.');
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
    const records = await dns.lookup(host, { all: true });
    for (const r of records) {
      if (isPrivateOrReservedIp(r.address)) {
        throw new Error('Provider API host resolves to a restricted address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) {
      throw err;
    }
  }

  return parsed.toString();
}

export async function handleStatelessSmmProxy(body, authHeader) {
  let caller;
  try {
    caller = await verifyFirebaseIdToken(authHeader);
  } catch (err) {
    return {
      status: 401,
      data: { error: err instanceof Error ? err.message : 'Unauthorized request.' },
    };
  }

  if (!body || typeof body !== 'object') {
    return { status: 400, data: { error: 'Invalid request body.' } };
  }

  const action = String(body.action || '').trim().toLowerCase();
  const allowedActions = new Set(['balance', 'services', 'add', 'status', 'refill', 'cancel']);
  if (!allowedActions.has(action)) {
    return { status: 400, data: { error: `Unsupported action: ${action}` } };
  }

  const adminOnlyActions = new Set(['balance', 'services', 'cancel']);
  const suppliedUrl = String(body.url || body.apiUrl || '').trim();
  const suppliedKey = String(body.key || body.apiKey || '').trim();

  let isAdmin = false;
  if (adminOnlyActions.has(action) || Boolean(suppliedUrl && suppliedKey)) {
    const adminCheck = await checkIsAdmin(caller.uid, caller.token);
    if (adminCheck.quotaExceeded) {
      return {
        status: 429,
        data: {
          error:
            'Firebase Firestore daily free quota (Spark plan) was temporarily exceeded. Please wait for the daily reset or enable Blaze plan.',
          code: 'FIRESTORE_QUOTA_EXCEEDED',
        },
      };
    }
    isAdmin = adminCheck.isAdmin;
  }

  if (adminOnlyActions.has(action) && !isAdmin) {
    return { status: 403, data: { error: 'Administrator privileges required for this action.' } };
  }

  let rawUrl = '';
  let apiKey = '';

  if (isAdmin && suppliedUrl && suppliedKey) {
    rawUrl = suppliedUrl;
    apiKey = suppliedKey;
    providerCache = { apiUrl: rawUrl, apiKey, expiresAt: Date.now() + 10 * 60_000 };
  } else {
    const stored = await fetchProviderFromFirestore(caller.token);
    if (stored.quotaExceeded) {
      return {
        status: 429,
        data: {
          error:
            'Firebase Firestore daily free quota (Spark plan) was temporarily exceeded. Please wait for reset or upgrade to Blaze.',
          code: 'FIRESTORE_QUOTA_EXCEEDED',
        },
      };
    }
    if (stored.rulesDenied) {
      return {
        status: 503,
        data: {
          error:
            'Publish the latest firebase/firestore.rules in Firebase Console so orders can sync live status automatically.',
          code: 'PROVIDER_RULES_NEED_UPDATE',
        },
      };
    }
    rawUrl = stored.apiUrl;
    apiKey = stored.apiKey;
  }

  if (!rawUrl || !apiKey) {
    return {
      status: 400,
      data: {
        error: 'SMM Provider API URL and API Key must be saved in Admin -> Provider & Sync.',
        code: 'PROVIDER_NOT_CONFIGURED',
      },
    };
  }

  let safeUrl;
  try {
    safeUrl = await validateProviderUrl(rawUrl);
  } catch (err) {
    return {
      status: 400,
      data: { error: err instanceof Error ? err.message : 'Invalid provider URL.' },
    };
  }

  const form = new URLSearchParams();
  form.set('key', apiKey);
  form.set('action', action);

  if (action === 'add') {
    const service = String(body.service ?? '').trim();
    const link = String(body.link ?? '').trim();
    const quantity = Math.floor(Number(body.quantity) || 0);
    if (!service || !link || quantity <= 0) {
      return {
        status: 400,
        data: { error: 'Valid service, link, and positive quantity are required.' },
      };
    }
    form.set('service', service);
    form.set('link', link);
    form.set('quantity', String(quantity));
  } else if (action === 'status') {
    if (body.orders) {
      form.set('orders', String(body.orders).trim());
    } else if (body.order) {
      form.set('order', String(body.order).trim());
    } else {
      return { status: 400, data: { error: 'Order ID is required.' } };
    }
  } else if (action === 'refill' || action === 'cancel') {
    const order = String(body.order ?? '').trim();
    if (!order) {
      return { status: 400, data: { error: 'Order ID is required.' } };
    }
    form.set('order', order);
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
      body: form.toString(),
      signal: controller.signal,
    });

    const text = await upstream.text();
    let parsed;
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
      const msg =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? String(parsed.error)
          : `Provider API error (HTTP ${upstream.status}).`;
      return { status: 502, data: { error: msg } };
    }

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'error' in parsed) {
      return { status: 400, data: { error: String(parsed.error) } };
    }

    return { status: 200, data: parsed };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Provider API request timed out after 30 seconds.'
        : err instanceof Error
          ? `Provider network error: ${err.message}`
          : 'Failed to connect to SMM Provider API.';
    return { status: 502, data: { error: msg } };
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const authHeader = Array.isArray(req.headers.authorization)
      ? req.headers.authorization[0]
      : req.headers.authorization;
    const result = await handleStatelessSmmProxy(body, authHeader);
    return res.status(result.status).json(result.data);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid request payload.',
    });
  }
}
