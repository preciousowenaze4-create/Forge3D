import type { IncomingMessage, ServerResponse } from 'http';
import {
  ACCOUNT_COOKIE_NAME,
  formatAuthCookie,
  handleSignupRequest,
  isHttpsRequest,
} from '../../lib/authService.js';

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined) {
    return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 64 * 1024) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }
  try {
    const body = await readJsonBody(req);
    const result = await handleSignupRequest(body, req.headers.cookie);
    if (result.cookies?.[0]) {
      const isHttps = isHttpsRequest(req);
      res.setHeader(
        'Set-Cookie',
        formatAuthCookie(ACCOUNT_COOKIE_NAME, result.cookies[0], isHttps),
      );
    }
    res.statusCode = result.status;
    res.end(JSON.stringify(result.payload));
  } catch {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Invalid request body' }));
  }
}
