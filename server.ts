import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { handleGeminiChatRequest, isGeminiConfigured } from './lib/geminiService.js';
import {
  ACCOUNT_COOKIE_NAME,
  formatAuthCookie,
  handleLoginRequest,
  handleSignupRequest,
  isHttpsRequest,
  SESSION_COOKIE_NAME,
  verifyRequestAuth,
} from './lib/authService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, geminiConfigured: isGeminiConfigured() });
  });

  app.post('/api/auth/signup', async (req: Request, res: Response) => {
    const result = await handleSignupRequest(req.body, req.headers.cookie);
    if (result.cookies?.[0]) {
      const isHttps = isHttpsRequest(req);
      res.setHeader(
        'Set-Cookie',
        formatAuthCookie(ACCOUNT_COOKIE_NAME, result.cookies[0], isHttps),
      );
    }
    res.status(result.status).json(result.payload);
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const result = await handleLoginRequest(req.body, req.headers.cookie);
    if (result.sessionToken) {
      const isHttps = isHttpsRequest(req);
      res.setHeader(
        'Set-Cookie',
        formatAuthCookie(SESSION_COOKIE_NAME, result.sessionToken, isHttps),
      );
    }
    res.status(result.status).json(result.payload);
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const isHttps = isHttpsRequest(req);
    res.setHeader(
      'Set-Cookie',
      formatAuthCookie(SESSION_COOKIE_NAME, '', isHttps, 0),
    );
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const session = verifyRequestAuth(req);
    if (!session) {
      res.status(401).json({ error: 'Unauthorized. Please sign in.' });
      return;
    }
    res.json({ ok: true, user: session.user });
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const session = verifyRequestAuth(req);
    if (!session) {
      res.status(401).json({ error: 'Please sign in first to use the AI Architect.' });
      return;
    }
    const result = await handleGeminiChatRequest(req.body);
    res.status(result.status).json(result.payload);
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Forge3D Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
