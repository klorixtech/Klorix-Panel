import { handleSmmProxy, type SmmProxyRequestBody } from '../lib/smmProxy';

interface VercelApiRequest {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): { json(payload: unknown): void };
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
