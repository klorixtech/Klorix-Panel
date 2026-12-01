import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { handleSmmProxy, type SmmProxyRequestBody } from './api/smm.ts';
import { handleResellerApiV2 } from './api/v2.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'klorix-panel' });
  });

  app.post('/api/smm', async (req, res) => {
    try {
      const body = req.body as SmmProxyRequestBody;
      const result = await handleSmmProxy(body, req.headers.authorization);
      res.status(result.status).json(result.data);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid request payload.',
      });
    }
  });

  app.all('/api/v2', async (req, res) => {
    if (req.method !== 'POST' && req.method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed. Use POST.' });
      return;
    }
    try {
      const result = await handleResellerApiV2(
        req.body,
        req.query as Record<string, string | string[] | undefined>
      );
      res.status(result.status).json(result.data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Reseller API error.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Klorix Panel server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Klorix Panel server:', err);
  process.exit(1);
});
