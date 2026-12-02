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

const API_KEY_REGEX = /^[a-f0-9]{40}$/;

function parseInputParams(
  reqBody: unknown,
  reqQuery?: Record<string, string | string[] | undefined>
): Record<string, string> {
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

  return {
    status: 503,
    data: {
      error:
        'Klorix Panel is running in zero-environment-variable mode. Manage orders directly inside the Klorix Panel dashboard.',
    },
  };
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
