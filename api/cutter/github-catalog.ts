import type { IncomingMessage, ServerResponse } from 'http';
import { verifyRequestAuth } from '../../lib/authService.js';
import { handleGitHubCatalogRequest } from '../../lib/cutterAiService.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const session = verifyRequestAuth(req);
  if (!session) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: 'Please sign in first.' }));
    return;
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const category = parsedUrl.searchParams.get('category') || 'cars';
  const query = parsedUrl.searchParams.get('q') || '';

  const result = await handleGitHubCatalogRequest(category, query);
  res.statusCode = result.status;
  res.end(JSON.stringify(result.payload));
}
