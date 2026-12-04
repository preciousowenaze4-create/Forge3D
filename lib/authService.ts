import crypto from 'crypto';
import fs from 'fs';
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

// Keep runtime signing key strictly server-side with randomBytes(32) fallback
const SESSION_SECRET =
  process.env.AUTH_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function resolveStoreFile(): string {
  const localDir = path.resolve(process.cwd(), '.data');
  try {
    fs.mkdirSync(localDir, { recursive: true });
    fs.accessSync(localDir, fs.constants.W_OK);
    return path.join(localDir, 'auth_users.json');
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'forge3d-auth');
    fs.mkdirSync(tmpDir, { recursive: true });
    return path.join(tmpDir, 'auth_users.json');
  }
}

const USERS_FILE = resolveStoreFile();
const memoryUsersFallback = new Map<string, StoredUser>();

function readUsers(): Map<string, StoredUser> {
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

function writeUsers(users: Map<string, StoredUser>): void {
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

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashPassword(password, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function signToken(user: AuthUserPublic): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      name: user.name,
      exp: Date.now() + TOKEN_TTL_MS,
    }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyBearerToken(authHeader: unknown): VerifiedSession | null {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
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
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: unknown;
      email?: unknown;
      name?: unknown;
      exp?: unknown;
    };
    if (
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
  } catch {
    return null;
  }
}

export function handleSignupRequest(body: unknown): {
  status: number;
  payload: Record<string, unknown>;
} {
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
  if (password !== confirmPassword) {
    return {
      status: 400,
      payload: { error: 'Password and Confirm Password do not match.' },
    };
  }

  const users = readUsers();
  if (users.has(email)) {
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
    passwordHash: hashPassword(password, salt),
    createdAt: Date.now(),
  };

  users.set(email, newUser);
  writeUsers(users);

  return {
    status: 201,
    payload: {
      ok: true,
      message: 'Account created! Please sign in with your email and password.',
      email: newUser.email,
    },
  };
}

export function handleLoginRequest(body: unknown): {
  status: number;
  payload: Record<string, unknown>;
} {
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

  const users = readUsers();
  const found = users.get(email);
  if (!found) {
    return {
      status: 401,
      payload: { error: 'No account found for this email. Please sign up first.' },
    };
  }

  if (!verifyPassword(password, found.salt, found.passwordHash)) {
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
  };
}
