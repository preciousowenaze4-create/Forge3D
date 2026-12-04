import type { IncomingMessage, ServerResponse } from 'http';
import { verifyRequestAuth } from '../../lib/authService.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }
  const session = verifyRequestAuth(req);
  if (!session) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: 'Unauthorized. Please sign in.' }));
    return;
  }
  res.statusCode = 200;
  res.end(JSON.stringify({ ok: true, user: session.user }));
}
