// Sign-in goes through the Forge API (same accounts as the learner app);
// everything else goes to the Campus API with the Supabase access token.

import { deviceHeaders } from '@/lib/device';
import { siblingAppHost } from '@/lib/collegeHost';
import { logger } from '@/lib/logger';

const FORGE = (import.meta.env.VITE_FORGE_API_URL ?? '').replace(/\/+$/, '');
const CAMPUS = (import.meta.env.VITE_CAMPUS_API_URL ?? '').replace(/\/+$/, '');
const STORAGE_KEY = 'forge_campus_session';

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch seconds
  email: string;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function saveSession(session: Session | null) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable: session lives only in memory for this tab */
  }
  current = session;
  listeners.forEach((l) => l(session));
}

let current: Session | null = loadSession();
const listeners = new Set<(s: Session | null) => void>();
export const onSessionChange = (l: (s: Session | null) => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

async function readError(res: Response, path?: string, method?: string): Promise<ApiError> {
  const body = await res.json().catch(() => ({}));
  const message = body?.error?.message ?? body?.error ?? body?.message ?? `Request failed (${res.status})`;
  const text = typeof message === 'string' ? message : 'Request failed';
  logger.error(`HTTP Error [${res.status}]: ${text}`, {
    path,
    method,
    code: body?.code || body?.error?.code,
    requestId: body?.requestId || res.headers.get('x-request-id'),
  });
  return new ApiError(text, res.status, body?.details);
}

export async function signIn(email: string, password: string): Promise<Session> {
  logger.debug('Campus API Request: POST /api/auth/signin', { email });
  const res = await fetch(`${FORGE}/api/auth/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw await readError(res, '/api/auth/signin', 'POST');
  logger.debug(`Campus API Response: ${res.status} /api/auth/signin`);
  const { data } = await res.json();
  const session: Session = {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresAt: data.session.expires_at,
    email: data.user?.email ?? email,
  };
  saveSession(session);
  return session;
}

export function signOut() {
  saveSession(null);
}

let refreshing: Promise<Session | null> | null = null;

async function refresh(): Promise<Session | null> {
  if (!current) return null;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${FORGE}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: current!.refreshToken }),
      });
      if (!res.ok) {
        saveSession(null);
        return null;
      }
      const { data } = await res.json();
      const next: Session = {
        ...current!,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt: data.session.expires_at,
      };
      saveSession(next);
      return next;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function token(): Promise<string | null> {
  if (!current) return null;
  // Refresh a minute early so a request never lands with a just-expired token.
  if (current.expiresAt && current.expiresAt * 1000 < Date.now() + 60_000) return (await refresh())?.accessToken ?? null;
  return current.accessToken;
}

async function campusFetch(path: string, init: RequestInit = {}, retried = false): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  logger.debug(`Campus API Request: ${method} /campus/v1${path}`);
  const t = await token();
  const res = await fetch(`${CAMPUS}/campus/v1${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(t ? { Authorization: `Bearer ${t}`, ...(await deviceHeaders()) } : {}),
      ...init.headers,
    },
  });
  if (res.status === 401 && !retried && (await refresh())) return campusFetch(path, init, true);
  if (res.status === 401) {
    logger.warn('Campus session expired; clearing local session', { path });
    saveSession(null);
  }
  return res;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await campusFetch(path, init);
  if (!res.ok) throw await readError(res, path, (init.method || 'GET').toUpperCase());
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const post = <T>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
export const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });
export const del = (path: string) => api<void>(path, { method: 'DELETE' });

/** Download a file (e.g. a CSV report) that needs the auth header. */
export async function download(path: string, fallbackName: string) {
  const res = await campusFetch(path);
  if (!res.ok) throw await readError(res, path, 'GET');
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Forge's own admin panel, where Forge staff manage colleges (never inside the Campus portal). */
export interface PublicCollege { id: string; name: string; slug: string; logoUrl: string | null; brandColor: string | null }

/** A college's name and branding for its sign-in page (no sign-in needed). Null when there's no such active college. */
export async function fetchPublicCollege(slug: string): Promise<PublicCollege | null> {
  const path = `/public/colleges/${encodeURIComponent(slug)}`;
  const res = await fetch(`${CAMPUS}/campus/v1${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw await readError(res, path, 'GET');
  return res.json();
}

function devSiblingUrl(port: number): string {
  const protocol = typeof window !== 'undefined' ? window.location.protocol : 'http:';
  return `${protocol}//${siblingAppHost()}:${port}`;
}

export const forgeAdminUrl = import.meta.env.VITE_FORGE_ADMIN_URL ?? devSiblingUrl(5174);
export const studentAppUrl = import.meta.env.VITE_STUDENT_APP_URL ?? devSiblingUrl(5173);
