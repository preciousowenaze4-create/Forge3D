import type { IncomingMessage, ServerResponse } from 'http';
import {
  formatAuthCookie,
  isHttpsRequest,
  SESSION_COOKIE_NAME,
} from '../../lib/authService.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }
  const isHttps = isHttpsRequest(req);
  res.setHeader('Set-Cookie', formatAuthCookie(SESSION_COOKIE_NAME, '', isHttps, 0));
  res.statusCode = 200;
  res.end(JSON.stringify({ ok: true }));
}
