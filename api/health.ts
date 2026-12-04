import type { IncomingMessage, ServerResponse } from 'http';
import { isGeminiConfigured } from '../lib/geminiService.js';

export default function handler(
  _req: IncomingMessage,
  res: ServerResponse & { status?: (code: number) => any; json?: (data: unknown) => void },
) {
  const payload = { ok: true, geminiConfigured: isGeminiConfigured() };
  res.setHeader('Content-Type', 'application/json');
  res.statusCode = 200;
  res.end(JSON.stringify(payload));
}
