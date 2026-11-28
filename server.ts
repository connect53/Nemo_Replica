import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const USER_ROLES = [
  'Trainee',
  'Trainer',
  'Manager',
  'Team Lead',
  'Admin',
  'SME',
  'QA',
] as const;

type UserRole = (typeof USER_ROLES)[number];

const VALID_ROLE_SET = new Set<string>(USER_ROLES);
const DIRECTORY_VIEW_ROLES = new Set<UserRole>([
  'Admin',
  'Trainer',
  'Manager',
  'Team Lead',
  'SME',
  'QA',
]);
const UPLOAD_AND_BATCH_ROLES = new Set<UserRole>([
  'Admin',
  'Trainer',
  'Manager',
  'Team Lead',
]);

interface PublicEmpUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

interface StoredEmpUser extends PublicEmpUser {
  passwordHash: string;
}

interface TokenPayload {
  jti: string;
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: PublicEmpUser;
  tokenJti?: string;
}

// Signing secret kept strictly in server memory (or env)
const SESSION_SIGNING_KEY =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const DEFAULT_ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const DEFAULT_ADMIN_EMAIL = 'mayank.semwal@bergtechnologies.co.in';
const DEFAULT_ADMIN_NAME = 'Mayank Semwal';
const DEFAULT_ADMIN_PASSWORD = 'Password@123';

const revokedTokenIds = new Set<string>();
const fallbackDirectory = new Map<string, StoredEmpUser>(); // keyed by lowercase email

function isMissingColumnError(err: { message?: string } | null | undefined, colName: string): boolean {
  const msg = (err?.message || '').toLowerCase();
  return (
    msg.includes(colName.toLowerCase()) &&
    (msg.includes('schema cache') || msg.includes('column') || msg.includes('does not exist'))
  );
}

function toPublicUser(u: StoredEmpUser | Record<string, unknown>): PublicEmpUser {
  const rec = u as Record<string, unknown>;
  const roleRaw = String(rec.role ?? 'Trainee');
  const role: UserRole = VALID_ROLE_SET.has(roleRaw) ? (roleRaw as UserRole) : 'Trainee';
  const email = String(rec.email ?? '').toLowerCase();
  const rawName =
    rec.fullName ?? rec.full_name ?? rec.display_name ?? rec.name ?? (email ? email.split('@')[0] : '');
  const isActive =
    rec.is_active !== undefined
      ? Boolean(rec.is_active)
      : rec.isActive !== undefined
        ? Boolean(rec.isActive)
        : true;

  return {
    id: String(rec.id ?? ''),
    email,
    fullName: String(rawName || '').trim() || (email ? email.split('@')[0] : ''),
    role,
    isActive,
    createdAt:
      typeof rec.createdAt === 'string'
        ? String(rec.createdAt)
        : typeof rec.created_at === 'string'
          ? String(rec.created_at)
          : undefined,
    updatedAt:
      typeof rec.updatedAt === 'string'
        ? String(rec.updatedAt)
        : typeof rec.updated_at === 'string'
          ? String(rec.updated_at)
          : undefined,
  };
}

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

fallbackDirectory.set(DEFAULT_ADMIN_EMAIL, {
  id: DEFAULT_ADMIN_ID,
  email: DEFAULT_ADMIN_EMAIL,
  fullName: DEFAULT_ADMIN_NAME,
  passwordHash: hashPassword(DEFAULT_ADMIN_PASSWORD),
  role: 'Admin',
  isActive: true,
  createdAt: new Date().toISOString(),
});

function timingSafeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyPassword(
  plain: string,
  stored: string
): { ok: boolean; needsRehash: boolean } {
  if (!stored || !plain) return { ok: false, needsRehash: false };
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { ok: false, needsRehash: false };
    const [, salt, hexHash] = parts;
    try {
      const expected = Buffer.from(hexHash, 'hex');
      const actual = crypto.scryptSync(plain, salt, 64);
      if (expected.length !== actual.length) {
        return { ok: false, needsRehash: false };
      }
      return { ok: crypto.timingSafeEqual(expected, actual), needsRehash: false };
    } catch {
      return { ok: false, needsRehash: false };
    }
  }
  // Support rows inserted directly via Supabase SQL editor and upgrade on login
  return { ok: timingSafeStringMatch(plain, stored), needsRehash: true };
}

function signAuthToken(user: PublicEmpUser): string {
  const payload: TokenPayload = {
    jti: crypto.randomUUID(),
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAuthToken(token: string): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, providedSig] = token.split('.');
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (
      !parsed ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now() ||
      !parsed.jti ||
      revokedTokenIds.has(parsed.jti) ||
      !VALID_ROLE_SET.has(parsed.role)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function getEnvAdminConfig(): { email: string; passcode: string } | null {
  const passcode = (process.env.NEMO_ADMIN_PASSCODE || '').trim();
  if (!passcode) return null;
  const email = (process.env.NEMO_ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  return { email, passcode };
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 180;
}

interface SupabaseConfigState {
  configured: boolean;
  reason?: string;
  url?: string;
  key?: string;
}

function resolveSupabaseConfig(): SupabaseConfigState {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const rawKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!rawUrl || !rawKey) {
    return {
      configured: false,
      reason: 'Supabase environment variables are not set; using browser IndexedDB.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      configured: false,
      reason:
        'SUPABASE_URL / VITE_SUPABASE_URL is not a valid https:// project URL; using IndexedDB fallback.',
    };
  }

  if (
    parsed.protocol !== 'https:' &&
    parsed.hostname !== 'localhost' &&
    parsed.hostname !== '127.0.0.1'
  ) {
    return {
      configured: false,
      reason: 'Supabase URL must use https://; using IndexedDB fallback.',
    };
  }

  return {
    configured: true,
    url: rawUrl,
    key: rawKey,
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function getSupabaseClient(): { client: SupabaseClient | null; status: SupabaseConfigState } {
  const cfg = resolveSupabaseConfig();
  if (!cfg.configured || !cfg.url || !cfg.key) {
    return { client: null, status: cfg };
  }
  const cacheSignature = `${cfg.url}::${cfg.key.length}`;
  if (!cachedClient || cachedConfigKey !== cacheSignature) {
    cachedClient = createClient(cfg.url, cfg.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedConfigKey = cacheSignature;
  }
  return { client: cachedClient, status: cfg };
}

async function seedDefaultAdminSilently(): Promise<void> {
  try {
    const { client } = getSupabaseClient();
    if (!client) return;

    const { data: existing, error: selErr } = await client
      .from('emp_directory')
      .select('id')
      .ilike('email', DEFAULT_ADMIN_EMAIL)
      .limit(1)
      .maybeSingle();

    if (selErr || existing) return;

    const passwordHash = hashPassword(DEFAULT_ADMIN_PASSWORD);
    let { error } = await client.from('emp_directory').insert({
      email: DEFAULT_ADMIN_EMAIL,
      full_name: DEFAULT_ADMIN_NAME,
      password: passwordHash,
      role: 'Admin',
      is_active: true,
    });

    if (error && isMissingColumnError(error, 'full_name')) {
      const retry = await client.from('emp_directory').insert({
        email: DEFAULT_ADMIN_EMAIL,
        password: passwordHash,
        role: 'Admin',
        is_active: true,
      });
      error = retry.error;
    }

    if (error && isMissingColumnError(error, 'password')) {
      let retryHash = await client.from('emp_directory').insert({
        email: DEFAULT_ADMIN_EMAIL,
        full_name: DEFAULT_ADMIN_NAME,
        password_hash: passwordHash,
        role: 'Admin',
        is_active: true,
      });
      if (retryHash.error && isMissingColumnError(retryHash.error, 'full_name')) {
        await client.from('emp_directory').insert({
          email: DEFAULT_ADMIN_EMAIL,
          password_hash: passwordHash,
          role: 'Admin',
          is_active: true,
        });
      }
    }
  } catch {
    // Never block login or surface errors on silent background seed
  }
}

async function findEmpByEmail(email: string): Promise<{
  user: StoredEmpUser | null;
  source: 'supabase' | 'fallback';
}> {
  const cleanEmail = email.trim().toLowerCase();
  const { client } = getSupabaseClient();
  if (client) {
    // Select '*' on the server only so both `password` / `password_hash` and optional `full_name` work seamlessly.
    const { data, error } = await client
      .from('emp_directory')
      .select('*')
      .ilike('email', cleanEmail)
      .limit(1)
      .maybeSingle();

    if (!error) {
      if (!data) return { user: null, source: 'supabase' };
      const rec = data as Record<string, unknown>;
      const pub = toPublicUser(rec);
      return {
        user: {
          ...pub,
          passwordHash: String(rec.password ?? rec.password_hash ?? ''),
        },
        source: 'supabase',
      };
    }
  }
  return {
    user: fallbackDirectory.get(cleanEmail) ?? null,
    source: 'fallback',
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }

  const envAdmin = getEnvAdminConfig();
  if (envAdmin && payload.email === envAdmin.email && payload.id === 'env-admin') {
    req.authUser = {
      id: 'env-admin',
      email: envAdmin.email,
      fullName: payload.fullName || 'System Admin',
      role: 'Admin',
      isActive: true,
    };
    req.tokenJti = payload.jti;
    next();
    return;
  }

  const { user } = await findEmpByEmail(payload.email);
  if (!user) {
    req.authUser = {
      id: payload.id,
      email: payload.email,
      fullName: payload.fullName,
      role: payload.role,
      isActive: true,
    };
    req.tokenJti = payload.jti;
    next();
    return;
  }

  if (!user.isActive) {
    res.status(403).json({ error: 'Account has been deactivated' });
    return;
  }

  req.authUser = toPublicUser(user);
  req.tokenJti = payload.jti;
  next();
}

function requireRoles(allowed: Set<UserRole>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !allowed.has(req.authUser.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

function normalizeVerticalKey(vertical: string): string {
  return vertical.trim().toLowerCase().replace(/\s+/g, '_');
}

function doesRuleMatchStep(ruleStepRaw: string, activeStep: string): boolean {
  const s = (ruleStepRaw || '').trim().toLowerCase();
  if (!s || s === 'all' || s === 'both' || s === 'any') return true;

  const hasStep1 = s.includes('step1') || s.includes('step 1') || s === '1' || s.includes('s1');
  const hasStep2 = s.includes('step2') || s.includes('step 2') || s === '2' || s.includes('s2');
  const hasEdit = s.includes('edit');

  if (activeStep === 'Step1 QC') return hasStep1;
  if (activeStep === 'Step2 QC') return hasStep2;
  if (activeStep === 'Edit_QC') return hasEdit || hasStep1 || hasStep2;
  return true;
}

function mapGuidelineRecord(row: Record<string, unknown>) {
  const vertical = String(row.vertical ?? row.Vertical ?? '').trim();
  const title = String(
    row.guideline_title ?? row.title ?? row.rule_title ?? row.rule ?? 'Untitled Guideline'
  ).trim();
  const desc = String(
    row.guideline_description ??
      row.description ??
      row.rule_description ??
      title
  ).trim();
  const step = String(
    row.step ??
      row.qc_step ??
      row.step1_step2 ??
      row['Step1/Step2'] ??
      row.stage ??
      'Step1'
  ).trim();

  return {
    id: typeof row.id === 'number' ? row.id : undefined,
    vertical,
    verticalKey: normalizeVerticalKey(vertical),
    step,
    guideline_title: title,
    guideline_description: desc,
  };
}

function isNonEmptyString(val: unknown, maxLen = 250): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // ==========================================
  // AUTH & EMP_DIRECTORY ROUTES
  // ==========================================

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const { status } = getSupabaseClient();
    const envAdmin = getEnvAdminConfig();
    res.json({
      supabaseConfigured: status.configured,
      envAdminConfigured: Boolean(envAdmin),
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Please enter both Email ID and Password.' });
      return;
    }

    // Environment-configured Admin passcode takes precedence for the configured admin email
    const envAdmin = getEnvAdminConfig();
    if (envAdmin && email === envAdmin.email) {
      if (!timingSafeStringMatch(password, envAdmin.passcode)) {
        res.status(401).json({ error: 'Invalid Email ID or Password.' });
        return;
      }
      const user: PublicEmpUser = {
        id: 'env-admin',
        email: envAdmin.email,
        fullName: 'System Admin',
        role: 'Admin',
        isActive: true,
      };
      const token = signAuthToken(user);
      res.json({ token, user });
      return;
    }

    const { user, source } = await findEmpByEmail(email);

    // If no matching row exists yet in emp_directory (e.g. empty table), allow default Admin login
    // and silently seed the default Admin row in the background without blocking login.
    if (!user) {
      if (
        email === DEFAULT_ADMIN_EMAIL &&
        timingSafeStringMatch(password, DEFAULT_ADMIN_PASSWORD)
      ) {
        const fallbackAdmin = fallbackDirectory.get(DEFAULT_ADMIN_EMAIL)!;
        const publicAdmin = toPublicUser(fallbackAdmin);
        const token = signAuthToken(publicAdmin);
        void seedDefaultAdminSilently();
        res.json({ token, user: publicAdmin });
        return;
      }
      res.status(401).json({ error: 'Invalid Email ID or Password.' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'This account is inactive. Contact an Admin.' });
      return;
    }

    if (
      !user.passwordHash &&
      email === DEFAULT_ADMIN_EMAIL &&
      timingSafeStringMatch(password, DEFAULT_ADMIN_PASSWORD)
    ) {
      const publicUser = toPublicUser(user);
      const token = signAuthToken(publicUser);
      res.json({ token, user: publicUser });
      return;
    }

    const check = verifyPassword(password, user.passwordHash);
    if (!check.ok) {
      res.status(401).json({ error: 'Invalid Email ID or Password.' });
      return;
    }

    if (check.needsRehash) {
      const upgradedHash = hashPassword(password);
      if (source === 'supabase') {
        const { client } = getSupabaseClient();
        if (client) {
          try {
            const { error: updErr } = await client
              .from('emp_directory')
              .update({ password: upgradedHash })
              .eq('id', user.id);
            if (updErr && isMissingColumnError(updErr, 'password')) {
              await client
                .from('emp_directory')
                .update({ password_hash: upgradedHash })
                .eq('id', user.id);
            }
          } catch {
            // Non-blocking password rehash
          }
        }
      } else {
        user.passwordHash = upgradedHash;
      }
    }

    const publicUser = toPublicUser(user);
    const token = signAuthToken(publicUser);
    res.json({ token, user: publicUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.tokenJti) {
      revokedTokenIds.add(req.tokenJti);
    }
    res.json({ ok: true });
  });

  app.get(
    '/api/emp-directory',
    requireAuth,
    requireRoles(DIRECTORY_VIEW_ROLES),
    async (_req: AuthenticatedRequest, res: Response) => {
      const { client } = getSupabaseClient();
      if (client) {
        let { data, error } = await client
          .from('emp_directory')
          .select('id, email, full_name, role, is_active, created_at')
          .order('created_at', { ascending: false })
          .limit(500);

        if (error && isMissingColumnError(error, 'full_name')) {
          const retry = await client
            .from('emp_directory')
            .select('id, email, role, is_active, created_at')
            .order('created_at', { ascending: false })
            .limit(500);
          data = retry.data as typeof data;
          error = retry.error;
        }

        if (!error && data) {
          const users = data.map((r) => toPublicUser(r as Record<string, unknown>));
          if (users.length === 0 && fallbackDirectory.has(DEFAULT_ADMIN_EMAIL)) {
            users.push(toPublicUser(fallbackDirectory.get(DEFAULT_ADMIN_EMAIL)!));
          }
          res.json({
            users,
            source: 'supabase',
          });
          return;
        }
      }

      const users = Array.from(fallbackDirectory.values()).map((u) => toPublicUser(u));
      res.json({ users, source: 'fallback' });
    }
  );

  app.post(
    '/api/emp-directory',
    requireAuth,
    requireRoles(new Set<UserRole>(['Admin', 'Trainer'])),
    async (req: AuthenticatedRequest, res: Response) => {
      const caller = req.authUser!;
      const email = normalizeEmail(req.body?.email);
      const rawName = req.body?.fullName ?? req.body?.full_name;
      const fullName =
        typeof rawName === 'string' ? rawName.trim().slice(0, 120) : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const roleRaw = typeof req.body?.role === 'string' ? req.body.role.trim() : 'Trainee';
      const isActive =
        req.body?.is_active !== undefined
          ? Boolean(req.body.is_active)
          : req.body?.isActive !== undefined
            ? Boolean(req.body.isActive)
            : true;

      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid Email ID.' });
        return;
      }
      if (!fullName) {
        res.status(400).json({ error: 'Please provide a Full Name / Display Name.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }
      if (!VALID_ROLE_SET.has(roleRaw)) {
        res.status(400).json({ error: 'Invalid role selected.' });
        return;
      }

      const role = roleRaw as UserRole;
      if (caller.role === 'Trainer' && role !== 'Trainee') {
        res.status(403).json({ error: 'Trainers can only create Trainee accounts.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const now = new Date().toISOString();
      const { client } = getSupabaseClient();

      if (client) {
        const { data: existing } = await client
          .from('emp_directory')
          .select('id')
          .ilike('email', email)
          .limit(1)
          .maybeSingle();

        if (existing) {
          res.status(409).json({ error: 'An account with this Email ID already exists.' });
          return;
        }

        const insertRow: Record<string, unknown> = {
          email,
          full_name: fullName,
          password: passwordHash,
          role,
          is_active: isActive,
        };
        let includeFullName = true;
        let { data, error } = await client
          .from('emp_directory')
          .insert(insertRow)
          .select('id, email, full_name, role, is_active, created_at')
          .single();

        if (error && isMissingColumnError(error, 'full_name')) {
          includeFullName = false;
          delete insertRow.full_name;
          const retry = await client
            .from('emp_directory')
            .insert(insertRow)
            .select('id, email, role, is_active, created_at')
            .single();
          data = retry.data as typeof data;
          error = retry.error;
        }

        if (error && isMissingColumnError(error, 'password')) {
          delete insertRow.password;
          insertRow.password_hash = passwordHash;
          const retry = await client
            .from('emp_directory')
            .insert(insertRow)
            .select(
              includeFullName
                ? 'id, email, full_name, role, is_active, created_at'
                : 'id, email, role, is_active, created_at'
            )
            .single();
          data = retry.data as typeof data;
          error = retry.error;
        }

        if (!error && data) {
          res.status(201).json({
            user: toPublicUser({ ...(data as Record<string, unknown>), fullName }),
          });
          return;
        }
        if (error && !error.message.toLowerCase().includes('relation')) {
          res.status(400).json({ error: error.message });
          return;
        }
      }

      if (fallbackDirectory.has(email)) {
        res.status(409).json({ error: 'An account with this Email ID already exists.' });
        return;
      }

      const created: StoredEmpUser = {
        id: crypto.randomUUID(),
        email,
        fullName,
        passwordHash,
        role,
        isActive,
        createdAt: now,
        updatedAt: now,
      };
      fallbackDirectory.set(email, created);
      res.status(201).json({ user: toPublicUser(created) });
    }
  );

  app.patch(
    '/api/emp-directory/:id',
    requireAuth,
    requireRoles(new Set<UserRole>(['Admin', 'Trainer'])),
    async (req: AuthenticatedRequest, res: Response) => {
      const caller = req.authUser!;
      const targetId = req.params.id;
      if (!isNonEmptyString(targetId, 120)) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }

      const rawName = req.body?.fullName ?? req.body?.full_name;
      const fullName =
        typeof rawName === 'string' ? rawName.trim().slice(0, 120) : undefined;
      const password =
        typeof req.body?.password === 'string' && req.body.password.length > 0
          ? req.body.password
          : undefined;
      const roleRaw =
        typeof req.body?.role === 'string' ? req.body.role.trim() : undefined;
      const isActive =
        typeof req.body?.is_active === 'boolean'
          ? req.body.is_active
          : typeof req.body?.isActive === 'boolean'
            ? req.body.isActive
            : undefined;

      if (password !== undefined && (password.length < 6 || password.length > 128)) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }
      if (roleRaw !== undefined && !VALID_ROLE_SET.has(roleRaw)) {
        res.status(400).json({ error: 'Invalid role selected.' });
        return;
      }

      const nextRole = roleRaw as UserRole | undefined;
      if (caller.role === 'Trainer' && nextRole !== undefined && nextRole !== 'Trainee') {
        res.status(403).json({ error: 'Trainers can only manage Trainee accounts.' });
        return;
      }

      if (caller.id === targetId && isActive === false) {
        res.status(400).json({ error: 'You cannot deactivate your own active session account.' });
        return;
      }

      const now = new Date().toISOString();
      const { client } = getSupabaseClient();

      if (client) {
        const { data: existing, error: fetchErr } = await client
          .from('emp_directory')
          .select('id, email, role, is_active')
          .eq('id', targetId)
          .maybeSingle();

        if (!fetchErr) {
          if (!existing) {
            res.status(404).json({ error: 'Employee account not found.' });
            return;
          }
          const existingRole = String((existing as Record<string, unknown>).role);
          if (caller.role === 'Trainer' && existingRole !== 'Trainee') {
            res.status(403).json({ error: 'Trainers can only edit Trainee accounts.' });
            return;
          }

          const updates: Record<string, unknown> = {};
          if (fullName !== undefined && fullName) updates.full_name = fullName;
          if (nextRole !== undefined) updates.role = nextRole;
          if (isActive !== undefined) updates.is_active = isActive;
          if (password !== undefined) updates.password = hashPassword(password);

          if (Object.keys(updates).length === 0) {
            res.json({ user: toPublicUser(existing as Record<string, unknown>) });
            return;
          }

          let includeFullNameSelect = true;
          let { data: updated, error: updErr } = await client
            .from('emp_directory')
            .update(updates)
            .eq('id', targetId)
            .select('id, email, full_name, role, is_active, created_at')
            .single();

          if (updErr && isMissingColumnError(updErr, 'full_name')) {
            includeFullNameSelect = false;
            delete updates.full_name;
            if (Object.keys(updates).length === 0) {
              res.json({
                user: toPublicUser({
                  ...(existing as Record<string, unknown>),
                  fullName,
                }),
              });
              return;
            }
            const retry = await client
              .from('emp_directory')
              .update(updates)
              .eq('id', targetId)
              .select('id, email, role, is_active, created_at')
              .single();
            updated = retry.data as typeof updated;
            updErr = retry.error;
          }

          if (updErr && isMissingColumnError(updErr, 'password') && 'password' in updates) {
            updates.password_hash = updates.password;
            delete updates.password;
            const retry = await client
              .from('emp_directory')
              .update(updates)
              .eq('id', targetId)
              .select(
                includeFullNameSelect
                  ? 'id, email, full_name, role, is_active, created_at'
                  : 'id, email, role, is_active, created_at'
              )
              .single();
            updated = retry.data as typeof updated;
            updErr = retry.error;
          }

          if (updErr) {
            res.status(400).json({ error: updErr.message });
            return;
          }
          res.json({ user: toPublicUser(updated as Record<string, unknown>) });
          return;
        }
      }

      let found: StoredEmpUser | null = null;
      for (const entry of fallbackDirectory.values()) {
        if (entry.id === targetId) {
          found = entry;
          break;
        }
      }
      if (!found) {
        res.status(404).json({ error: 'Employee account not found.' });
        return;
      }
      if (caller.role === 'Trainer' && found.role !== 'Trainee') {
        res.status(403).json({ error: 'Trainers can only edit Trainee accounts.' });
        return;
      }

      if (fullName !== undefined && fullName) found.fullName = fullName;
      if (nextRole !== undefined) found.role = nextRole;
      if (isActive !== undefined) found.isActive = isActive;
      if (password !== undefined) found.passwordHash = hashPassword(password);
      found.updatedAt = now;

      res.json({ user: toPublicUser(found) });
    }
  );

  // ==========================================
  // SUPABASE DATA & WORKSPACE ROUTES
  // ==========================================

  // 1. Supabase Status
  app.get('/api/supabase/status', async (req: Request, res: Response) => {
    const { client, status } = getSupabaseClient();
    if (!client) {
      res.json({ configured: false, reason: status.reason });
      return;
    }

    const token = extractBearerToken(req);
    const authed = token ? verifyAuthToken(token) : null;

    try {
      const [gCount, tCount, lCount] = await Promise.all([
        client.from('guidelines').select('*', { count: 'exact', head: true }),
        client.from('qc_tasks').select('*', { count: 'exact', head: true }),
        client.from('qc_listings').select('*', { count: 'exact', head: true }),
      ]);

      if (gCount.error && tCount.error && lCount.error) {
        res.json({
          configured: false,
          reason: `Supabase unreachable or tables missing: ${gCount.error.message}`,
        });
        return;
      }

      res.json({
        configured: true,
        counts: authed
          ? {
              guidelines: gCount.count ?? 0,
              tasks: tCount.count ?? 0,
              listings: lCount.count ?? 0,
            }
          : undefined,
      });
    } catch {
      res.json({
        configured: false,
        reason: 'Unable to reach Supabase backend; using IndexedDB fallback.',
      });
    }
  });

  // 2. Guidelines Lookup (case-insensitive vertical + step)
  app.get('/api/supabase/guidelines', requireAuth, async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    const vertical = typeof req.query.vertical === 'string' ? req.query.vertical.trim() : '';
    const step = typeof req.query.step === 'string' ? req.query.step.trim() : 'Step1 QC';
    if (!vertical || vertical.length > 150) {
      res.status(400).json({ error: 'Invalid vertical parameter' });
      return;
    }

    try {
      let { data, error } = await client
        .from('guidelines')
        .select('*')
        .ilike('vertical', vertical)
        .limit(500);

      if (error) {
        res.status(502).json({ error: error.message });
        return;
      }

      if (!data || data.length === 0) {
        const fuzzy = await client
          .from('guidelines')
          .select('*')
          .ilike('vertical', `%${vertical}%`)
          .limit(300);
        if (!fuzzy.error && fuzzy.data) {
          data = fuzzy.data;
        }
      }

      const mapped = (data ?? [])
        .map((row) => mapGuidelineRecord(row as Record<string, unknown>))
        .filter((rule) => doesRuleMatchStep(rule.step, step));

      res.json({ rules: mapped });
    } catch {
      res.status(502).json({ error: 'Failed to query Supabase guidelines' });
    }
  });

  // 3. Chunked Guidelines Upload to Supabase (restricted to Admin/Trainer/Manager/Team Lead)
  app.post(
    '/api/supabase/guidelines/bulk',
    requireAuth,
    requireRoles(UPLOAD_AND_BATCH_ROLES),
    async (req: Request, res: Response) => {
      const { client } = getSupabaseClient();
      if (!client) {
        res.status(503).json({ error: 'Supabase not configured' });
        return;
      }

      const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
      if (!rows || rows.length === 0 || rows.length > 5000) {
        res.status(400).json({ error: 'Expected rows array (1..5000 items per batch)' });
        return;
      }

      try {
        const payload = rows.map((r: Record<string, unknown>) => ({
          vertical: String(r.vertical ?? '').trim(),
          step: String(r.step ?? 'Step1').trim(),
          guideline_title: String(r.guideline_title ?? '').trim(),
          guideline_description: String(r.guideline_description ?? '').trim(),
        }));

        const { error } = await client.from('guidelines').insert(payload);
        if (error) {
          res.status(502).json({ error: error.message });
          return;
        }
        res.json({ inserted: payload.length });
      } catch {
        res.status(502).json({ error: 'Failed to insert guidelines batch' });
      }
    }
  );

  // 4. Load Persisted Inbox Tasks & Listings
  app.get('/api/supabase/inbox', requireAuth, async (_req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    try {
      const [tasksRes, listingsRes] = await Promise.all([
        client.from('qc_tasks').select('*').order('created_at', { ascending: false }).limit(200),
        client.from('qc_listings').select('*').order('created_at', { ascending: true }).limit(2000),
      ]);

      if (tasksRes.error) {
        res.status(502).json({ error: tasksRes.error.message });
        return;
      }
      if (listingsRes.error) {
        res.status(502).json({ error: listingsRes.error.message });
        return;
      }

      res.json({
        tasks: tasksRes.data ?? [],
        listings: listingsRes.data ?? [],
      });
    } catch {
      res.status(502).json({ error: 'Failed to load qc_tasks and qc_listings' });
    }
  });

  // 5. Save Uploaded Seed Tasks + Listings to Supabase (restricted to Admin/Trainer/Manager/Team Lead)
  app.post(
    '/api/supabase/seed',
    requireAuth,
    requireRoles(UPLOAD_AND_BATCH_ROLES),
    async (req: Request, res: Response) => {
      const { client } = getSupabaseClient();
      if (!client) {
        res.status(503).json({ error: 'Supabase not configured' });
        return;
      }

      const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : null;
      const listings = Array.isArray(req.body?.listings) ? req.body.listings : null;
      const columns = Array.isArray(req.body?.columns) ? req.body.columns : [];
      const fileName =
        typeof req.body?.fileName === 'string' ? req.body.fileName.slice(0, 200) : 'seed.csv';

      if (!tasks || !listings || tasks.length === 0 || listings.length === 0) {
        res.status(400).json({ error: 'Invalid tasks or listings payload' });
        return;
      }

      try {
        const taskRows = tasks.map((t: Record<string, unknown>) => ({
          id: String(t.id ?? ''),
          feed_id: String(t.feedId ?? ''),
          priority: String(t.priority ?? 'P0'),
          type: String(t.type ?? 'CREATE_QC'),
          listing_size: Number(t.listingSize ?? 1),
          tenant: String(t.tenant ?? 'xif0q'),
          group_name: String(t.group ?? 'BERG_autoqc'),
          tag: String(t.tag ?? ''),
          vertical_summary: String(t.verticalSummary ?? ''),
          default_stage: String(t.defaultStage ?? 'Step1 QC'),
          seed_file_name: fileName,
        }));

        const { error: taskErr } = await client
          .from('qc_tasks')
          .upsert(taskRows, { onConflict: 'id' });
        if (taskErr) {
          res.status(502).json({ error: taskErr.message });
          return;
        }

        const listingRows = listings.map((p: Record<string, unknown>) => ({
          id: String(p.id ?? ''),
          task_id: String(p.taskId ?? ''),
          request_id: String(p.requestId ?? ''),
          fsn: String(p.fsn ?? ''),
          seller_id: String(p.sellerId ?? ''),
          feed_id: String(p.feedId ?? ''),
          namespace: String(p.namespace ?? 'xif0q'),
          type: String(p.type ?? 'CREATE_QC'),
          vertical: String(p.vertical ?? ''),
          tags: String(p.tags ?? ''),
          completed: Boolean(p.completed),
          last_step: String(p.lastStep ?? 'Step1 QC'),
          columns_schema: columns,
          original_values: p.originalValues ?? {},
          saved_values: p.savedValues ?? {},
          current_values: p.currentValues ?? {},
          failures_by_scope: p.failuresByScope ?? {},
          saved_failures_by_scope: p.savedFailuresByScope ?? {},
          ml_flags_by_scope: p.mlFlagsByScope ?? {},
          apt_seconds: Number.isFinite(Number(p.aptSeconds))
            ? Math.max(0, Math.floor(Number(p.aptSeconds)))
            : 0,
          submitted_at: p.submittedAt ?? null,
          submitted_failed_guideline: p.submittedFailedGuideline ?? null,
        }));

        const CHUNK = 200;
        for (let i = 0; i < listingRows.length; i += CHUNK) {
          const { error: listErr } = await client
            .from('qc_listings')
            .upsert(listingRows.slice(i, i + CHUNK), { onConflict: 'id' });
          if (listErr) {
            res.status(502).json({ error: listErr.message });
            return;
          }
        }

        res.json({ ok: true, tasksCount: taskRows.length, listingsCount: listingRows.length });
      } catch {
        res.status(502).json({ error: 'Failed to persist seed data to Supabase' });
      }
    }
  );

  // 6. Persist Listing Edits, Failures, ML Flags, APT & Submission Status
  app.patch('/api/supabase/listings/:id', requireAuth, async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    const id = req.params.id;
    if (!isNonEmptyString(id, 180)) {
      res.status(400).json({ error: 'Invalid listing ID' });
      return;
    }

    const body = req.body ?? {};
    const updateFields: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.currentValues && typeof body.currentValues === 'object') {
      updateFields.current_values = body.currentValues;
    }
    if (body.savedValues && typeof body.savedValues === 'object') {
      updateFields.saved_values = body.savedValues;
    }
    if (body.failuresByScope && typeof body.failuresByScope === 'object') {
      updateFields.failures_by_scope = body.failuresByScope;
    }
    if (body.savedFailuresByScope && typeof body.savedFailuresByScope === 'object') {
      updateFields.saved_failures_by_scope = body.savedFailuresByScope;
    }
    if (body.mlFlagsByScope && typeof body.mlFlagsByScope === 'object') {
      updateFields.ml_flags_by_scope = body.mlFlagsByScope;
    }
    if (typeof body.aptSeconds === 'number' && Number.isFinite(body.aptSeconds)) {
      updateFields.apt_seconds = Math.max(0, Math.floor(body.aptSeconds));
    }
    if (typeof body.completed === 'boolean') {
      updateFields.completed = body.completed;
    }
    if (typeof body.lastStep === 'string') {
      updateFields.last_step = body.lastStep;
    }
    if (body.submittedAt === null || typeof body.submittedAt === 'string') {
      updateFields.submitted_at = body.submittedAt;
    }
    if (
      body.submittedFailedGuideline === null ||
      typeof body.submittedFailedGuideline === 'string'
    ) {
      updateFields.submitted_failed_guideline = body.submittedFailedGuideline;
    }

    try {
      const { error } = await client
        .from('qc_listings')
        .update(updateFields)
        .eq('id', id);

      if (error) {
        res.status(502).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'Failed to update qc_listings record' });
    }
  });

  // 7. Update Task Tag in qc_tasks
  app.patch('/api/supabase/tasks/:id', requireAuth, async (req: Request, res: Response) => {
    const { client } = getSupabaseClient();
    if (!client) {
      res.status(503).json({ error: 'Supabase not configured' });
      return;
    }

    const id = req.params.id;
    const tag = typeof req.body?.tag === 'string' ? req.body.tag.slice(0, 100) : '';
    if (!isNonEmptyString(id, 180)) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }

    try {
      const { error } = await client
        .from('qc_tasks')
        .update({ tag })
        .eq('id', id);
      if (error) {
        res.status(502).json({ error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'Failed to update qc_tasks record' });
    }
  });

  // Serve Vite in dev or dist/ in prod
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const { status } = getSupabaseClient();
    console.log(
      `[Nemo] Server running on port ${PORT} (${status.configured ? 'Supabase connected' : 'IndexedDB fallback'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
