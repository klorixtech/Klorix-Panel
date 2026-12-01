import { validateProviderUrl } from '../lib/smmProxy';

interface VercelApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): { json(payload: unknown): void };
}

export default async function handler(req: VercelApiRequest, res: VercelApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (cronSecret) {
    const authHeader = Array.isArray(req.headers.authorization)
      ? req.headers.authorization[0]
      : req.headers.authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ error: 'Unauthorized cron invocation.' });
    }
  }

  const apiUrl = (process.env.SMM_API_URL || '').trim();
  const apiKey = (process.env.SMM_API_KEY || '').trim();
  if (!apiUrl || !apiKey) {
    return res.status(200).json({
      ok: false,
      message: 'SMM_API_URL or SMM_API_KEY not configured in Vercel environment variables.',
    });
  }

  try {
    const safeUrl = await validateProviderUrl(apiUrl);
    const params = new URLSearchParams({ key: apiKey, action: 'services' });
    const upstream = await fetch(safeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: params.toString(),
    });
    const data = await upstream.json();
    const count = Array.isArray(data) ? data.length : 0;
    return res.status(200).json({
      ok: true,
      checkedAt: new Date().toISOString(),
      providerServicesCount: count,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Cron provider check failed.',
    });
  }
}
