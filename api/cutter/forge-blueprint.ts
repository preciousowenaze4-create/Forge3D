import type { IncomingMessage, ServerResponse } from 'http';
import { verifyRequestAuth } from '../../lib/authService.js';
import { handleForgeBlueprintRequest } from '../../lib/cutterAiService.js';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '16mb',
    },
  },
};

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body);
    }
    return req.body;
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const maxBytes = 16 * 1024 * 1024;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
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

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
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

  try {
    const parsedBody = await readJsonBody(req);
    const result = await handleForgeBlueprintRequest(parsedBody);
    res.statusCode = result.status;
    res.end(JSON.stringify(result.payload));
  } catch (err) {
    res.statusCode = 400;
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Invalid request body',
      }),
    );
  }
}
