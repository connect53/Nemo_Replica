import type {
  AuthBootstrapStatus,
  AuthUser,
  EmpDirectoryRecord,
  UserRole,
} from '../types/nemo';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

async function parseJsonSafe<T>(res: Response): Promise<T & { error?: string }> {
  try {
    return (await res.json()) as T & { error?: string };
  } catch {
    return {} as T & { error?: string };
  }
}

export async function fetchAuthStatus(): Promise<AuthBootstrapStatus> {
  const res = await fetch('/api/auth/status');
  if (!res.ok) {
    return {
      bootstrapRequired: true,
      supabaseConfigured: false,
      envAdminConfigured: false,
    };
  }
  return (await res.json()) as AuthBootstrapStatus;
}

export async function bootstrapAdminAccount(params: {
  email: string;
  fullName: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/bootstrap-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<{ token: string; user: AuthUser }>(res);
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Failed to initialize Admin account.');
  }
  return { token: data.token, user: data.user };
}

export async function loginWithEmailPassword(
  email: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await parseJsonSafe<{ token: string; user: AuthUser }>(res);
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Invalid Email ID or Password.');
  }
  return { token: data.token, user: data.user };
}

export async function logoutSession(): Promise<void> {
  if (!inMemoryToken) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
    });
  } catch {
    // Ignore network errors on logout
  } finally {
    inMemoryToken = null;
  }
}

export async function fetchEmployeeDirectory(): Promise<{
  users: EmpDirectoryRecord[];
  source: 'supabase' | 'fallback';
}> {
  const res = await fetch('/api/emp-directory', {
    headers: authHeaders(),
  });
  const data = await parseJsonSafe<{
    users: EmpDirectoryRecord[];
    source: 'supabase' | 'fallback';
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load Employee Directory.');
  }
  return {
    users: Array.isArray(data.users) ? data.users : [],
    source: data.source === 'supabase' ? 'supabase' : 'fallback',
  };
}

export async function createEmployeeAccount(payload: {
  email: string;
  fullName: string;
  password: string;
  role: UserRole;
  isActive?: boolean;
}): Promise<EmpDirectoryRecord> {
  const res = await fetch('/api/emp-directory', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      email: payload.email,
      fullName: payload.fullName,
      full_name: payload.fullName,
      password: payload.password,
      role: payload.role,
      is_active: payload.isActive ?? true,
      isActive: payload.isActive ?? true,
    }),
  });
  const data = await parseJsonSafe<{ user: EmpDirectoryRecord }>(res);
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Failed to create employee account.');
  }
  return data.user;
}

export async function updateEmployeeAccount(
  id: string,
  payload: {
    fullName?: string;
    password?: string;
    role?: UserRole;
    isActive?: boolean;
  }
): Promise<EmpDirectoryRecord> {
  const res = await fetch(`/api/emp-directory/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      fullName: payload.fullName,
      full_name: payload.fullName,
      password: payload.password,
      role: payload.role,
      is_active: payload.isActive,
      isActive: payload.isActive,
    }),
  });
  const data = await parseJsonSafe<{ user: EmpDirectoryRecord }>(res);
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Failed to update employee account.');
  }
  return data.user;
}
