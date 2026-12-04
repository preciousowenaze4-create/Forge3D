import crypto from 'crypto';
import fs from 'fs';
import type { IncomingMessage } from 'http';
import os from 'os';
import path from 'path';

export interface StoredUser {
  id: string;
  email: string;
  name: string;
  salt: string;
  passwordHash: string;
  createdAt: number;
}

export interface AuthUserPublic {
  id: string;
  email: string;
  name: string;
}

export interface VerifiedSession {
  user: AuthUserPublic;
  exp: number;
}

export const SESSION_COOKIE_NAME = 'forge3d_session';
export const ACCOUNT_COOKIE_NAME = 'forge3d_acct';

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days for seamless browser + PWA use

function resolveDataDir(): string {
  const localDir = path.resolve(process.cwd(), '.data');
  try {
    fs.mkdirSync(localDir, { recursive: true });
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'forge3d-auth');
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

const DATA_DIR = resolveDataDir();
const USERS_FILE = path.join(DATA_DIR, 'auth_users.json');
const SECRET_FILE = path.join(DATA_DIR, '.session_secret');
const memoryUsersFallback = new Map<string, StoredUser>();

function resolveSessionSecret(): string {
  const explicit = process.env.AUTH_SECRET?.trim();
  if (explicit) return explicit;

  // Deterministic across all Vercel serverless functions when GEMINI_API_KEY is configured
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey && geminiKey !== 'MY_GEMINI_API_KEY') {
    return crypto
      .createHmac('sha256', 'forge3d-studio-session-v1')
      .update(geminiKey)
      .digest('hex');
  }

  // Persist a generated local secret across dev server restarts
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = resolveSessionSecret();

function getKvConfig(): { url: string; token: string } | null {
  const url =
    process.env.KV_REST_API_URL?.trim() ||
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    '';
  const token =
    process.env.KV_REST_API_TOKEN?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

async function kvGetUser(email: string): Promise<StoredUser | null> {
  const kv = getKvConfig();
  if (!kv) return null;
  try {
    const res = await fetch(`${kv.url}/get/${encodeURIComponent(`forge3d:user:${email}`)}`, {
      headers: { Authorization: `Bearer ${kv.token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: string | null };
    if (!data.result || typeof data.result !== 'string') return null;
    const parsed = JSON.parse(data.result) as StoredUser;
    if (parsed && typeof parsed.email === 'string' && typeof parsed.passwordHash === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function kvSaveUser(user: StoredUser): Promise<void> {
  const kv = getKvConfig();
  if (!kv) return;
  try {
    await fetch(`${kv.url}/set/${encodeURIComponent(`forge3d:user:${user.email}`)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(JSON.stringify(user)),
    });
  } catch {
    // fallback file/memory still saves
  }
}

function readLocalUsers(): Map<string, StoredUser> {
  try {
    if (!fs.existsSync(USERS_FILE)) {
      return new Map(memoryUsersFallback);
    }
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const map = new Map<string, StoredUser>();
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (
          item &&
          typeof item === 'object' &&
          typeof item.email === 'string' &&
          typeof item.passwordHash === 'string' &&
          typeof item.salt === 'string'
        ) {
          map.set(item.email.toLowerCase(), item as StoredUser);
        }
      }
    }
    return map;
  } catch {
    return new Map(memoryUsersFallback);
  }
}

function writeLocalUsers(users: Map<string, StoredUser>): void {
  users.forEach((u, k) => memoryUsersFallback.set(k, u));
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(Array.from(users.values()), null, 2), 'utf8');
  } catch {
    // memoryUsersFallback remains populated
  }
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPasswordHash(password: string, salt: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashPassword(password, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

// Accept both exact case and case-insensitive match so mobile capitalization (P vs p) never blocks login
function verifyPasswordFlexible(password: string, salt: string, expectedHex: string): boolean {
  if (verifyPasswordHash(password, salt, expectedHex)) return true;
  const lower = password.toLowerCase();
  if (lower !== password && verifyPasswordHash(lower, salt, expectedHex)) return true;
  return false;
}

function signPayload(data: unknown): string {
  const payload = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySignedPayload<T>(token: string): T | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function signToken(user: AuthUserPublic): string {
  return signPayload({
    sub: user.id,
    email: user.email,
    name: user.name,
    exp: Date.now() + TOKEN_TTL_MS,
  });
}

export function verifyTokenString(token: string): VerifiedSession | null {
  const decoded = verifySignedPayload<{
    sub?: unknown;
    email?: unknown;
    name?: unknown;
    exp?: unknown;
  }>(token.trim());
  if (
    !decoded ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.email !== 'string' ||
    typeof decoded.name !== 'string' ||
    typeof decoded.exp !== 'number' ||
    decoded.exp < Date.now()
  ) {
    return null;
  }
  return {
    user: {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name,
    },
    exp: decoded.exp,
  };
}

export function parseCookies(cookieHeader: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = pair.slice(0, eqIdx).trim();
    const val = pair.slice(eqIdx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function isHttpsRequest(req: IncomingMessage): boolean {
  const xfProto = req.headers['x-forwarded-proto'];
  if (typeof xfProto === 'string' && xfProto.toLowerCase().includes('https')) {
    return true;
  }
  if (Array.isArray(xfProto) && xfProto.some((p) => p.toLowerCase().includes('https'))) {
    return true;
  }
  return Boolean((req.socket as { encrypted?: boolean } | undefined)?.encrypted);
}

export function formatAuthCookie(
  name: string,
  value: string,
  isHttps: boolean,
  maxAgeSec = Math.floor(TOKEN_TTL_MS / 1000),
): string {
  const base = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Max-Age=${maxAgeSec}`;
  return isHttps ? `${base}; SameSite=None; Secure` : `${base}; SameSite=Lax`;
}

export function verifyBearerToken(authHeader: unknown): VerifiedSession | null {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return verifyTokenString(authHeader.slice(7));
}

export function verifyRequestAuth(req: IncomingMessage): VerifiedSession | null {
  const bearer = verifyBearerToken(req.headers.authorization);
  if (bearer) return bearer;

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return verifyTokenString(cookieToken);
  }
  return null;
}

function readAccountCookie(cookieHeader: unknown): StoredUser[] {
  const cookies = parseCookies(cookieHeader);
  const raw = cookies[ACCOUNT_COOKIE_NAME];
  if (!raw) return [];
  const decoded = verifySignedPayload<unknown>(raw);
  if (!Array.isArray(decoded)) return [];
  return decoded.filter(
    (u): u is StoredUser =>
      Boolean(u) &&
      typeof u === 'object' &&
      typeof (u as StoredUser).email === 'string' &&
      typeof (u as StoredUser).salt === 'string' &&
      typeof (u as StoredUser).passwordHash === 'string',
  );
}

export async function handleSignupRequest(
  body: unknown,
  cookieHeader?: unknown,
): Promise<{
  status: number;
  payload: Record<string, unknown>;
  cookies?: string[];
  isHttpsNeeded?: boolean;
}> {
  const data = (body ?? {}) as {
    email?: unknown;
    name?: unknown;
    password?: unknown;
    confirmPassword?: unknown;
  };

  const email = normalizeEmail(data.email);
  const password = typeof data.password === 'string' ? data.password : '';
  const confirmPassword =
    typeof data.confirmPassword === 'string' ? data.confirmPassword : '';
  const rawName = typeof data.name === 'string' ? data.name.trim() : '';

  if (!isValidEmail(email)) {
    return {
      status: 400,
      payload: { error: 'Please enter a valid email address.' },
    };
  }
  if (password.length < 6 || password.length > 128) {
    return {
      status: 400,
      payload: { error: 'Password must be between 6 and 128 characters.' },
    };
  }
  if (password.toLowerCase() !== confirmPassword.toLowerCase()) {
    return {
      status: 400,
      payload: { error: 'Password and Confirm Password do not match.' },
    };
  }

  const users = readLocalUsers();
  const existingKv = await kvGetUser(email);
  const cookieUsers = readAccountCookie(cookieHeader);
  const existingCookie = cookieUsers.find((u) => u.email.toLowerCase() === email);

  if (users.has(email) || existingKv || existingCookie) {
    return {
      status: 409,
      payload: { error: 'An account with this email already exists. Please sign in.' },
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const displayName = (rawName || email.split('@')[0]).slice(0, 48);
  const newUser: StoredUser = {
    id: `usr_${crypto.randomBytes(8).toString('hex')}`,
    email,
    name: displayName,
    salt,
    // Store lowercase scrypt hash so small/big letters (p vs P) always match consistently
    passwordHash: hashPassword(password.toLowerCase(), salt),
    createdAt: Date.now(),
  };

  users.set(email, newUser);
  writeLocalUsers(users);
  await kvSaveUser(newUser);

  const nextCookieUsers = [
    ...cookieUsers.filter((u) => u.email.toLowerCase() !== email).slice(-4),
    newUser,
  ];
  const signedAcctToken = signPayload(nextCookieUsers);

  return {
    status: 201,
    payload: {
      ok: true,
      message: 'Account created! Please sign in with your email and password.',
      email: newUser.email,
    },
    cookies: [signedAcctToken],
  };
}

export async function handleLoginRequest(
  body: unknown,
  cookieHeader?: unknown,
): Promise<{
  status: number;
  payload: Record<string, unknown>;
  sessionToken?: string;
}> {
  const data = (body ?? {}) as {
    email?: unknown;
    password?: unknown;
  };

  const email = normalizeEmail(data.email);
  const password = typeof data.password === 'string' ? data.password : '';

  if (!isValidEmail(email) || !password) {
    return {
      status: 400,
      payload: { error: 'Please enter both your email and password.' },
    };
  }

  const localUsers = readLocalUsers();
  let found = localUsers.get(email);

  if (!found) {
    const kvUser = await kvGetUser(email);
    if (kvUser) {
      found = kvUser;
      localUsers.set(email, kvUser);
      writeLocalUsers(localUsers);
    }
  }

  if (!found) {
    const cookieUser = readAccountCookie(cookieHeader).find(
      (u) => u.email.toLowerCase() === email,
    );
    if (cookieUser) {
      found = cookieUser;
      localUsers.set(email, cookieUser);
      writeLocalUsers(localUsers);
    }
  }

  if (!found) {
    return {
      status: 401,
      payload: { error: 'No account found for this email. Please sign up first.' },
    };
  }

  if (!verifyPasswordFlexible(password, found.salt, found.passwordHash)) {
    return {
      status: 401,
      payload: { error: 'Incorrect email or password.' },
    };
  }

  const userPublic: AuthUserPublic = {
    id: found.id,
    email: found.email,
    name: found.name,
  };
  const token = signToken(userPublic);

  return {
    status: 200,
    payload: {
      ok: true,
      token,
      user: userPublic,
    },
    sessionToken: token,
  };
}
