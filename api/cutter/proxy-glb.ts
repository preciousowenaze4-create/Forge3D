import type { IncomingMessage, ServerResponse } from 'http';
import { verifyRequestAuth } from '../../lib/authService.js';
import { proxySafeGlbDownload } from '../../lib/cutterAiService.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    res.setHeader('Content-Type', 'application/json');
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const session = verifyRequestAuth(req);
  if (!session) {
    res.setHeader('Content-Type', 'application/json');
    res.statusCode = 401;
    res.end(JSON.stringify({ error: 'Please sign in first.' }));
    return;
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const rawUrl = parsedUrl.searchParams.get('url') || '';
  const dl = await proxySafeGlbDownload(rawUrl);

  if (!dl.ok || !dl.buffer) {
    res.setHeader('Content-Type', 'application/json');
    res.statusCode = dl.status;
    res.end(JSON.stringify({ error: dl.error || 'Failed to fetch GLB.' }));
    return;
  }

  res.setHeader('Content-Type', 'model/gltf-binary');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.statusCode = 200;
  res.end(dl.buffer);
}
