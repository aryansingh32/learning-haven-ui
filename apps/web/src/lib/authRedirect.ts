const REDIRECT_STORAGE_KEY = 'forge_auth_redirect';

type LocationLike = {
  pathname?: string;
  search?: string;
  hash?: string;
};

/**
 * Validates that a redirect target is a same-origin relative path
 * starting with a single `/` (rejects protocol-relative `//`, absolute URLs,
 * backslashes, and auth loop paths).
 */
export function safeRedirectFrom(candidate: unknown): string | null {
  let raw = '';
  if (typeof candidate === 'string') {
    raw = candidate.trim();
  } else if (candidate && typeof candidate === 'object') {
    const loc = candidate as LocationLike;
    if (typeof loc.pathname === 'string') {
      raw = `${loc.pathname}${loc.search || ''}${loc.hash || ''}`.trim();
    }
  }
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return null;
  }
  // Reject control characters or scheme injection after normalization.
  try {
    const resolved = new URL(raw, 'https://forge.local');
    if (resolved.origin !== 'https://forge.local') return null;
    const normalized = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    if (
      normalized === '/signin' ||
      normalized === '/signup' ||
      normalized === '/forgot-password' ||
      normalized === '/reset-password' ||
      normalized === '/verify-email'
    ) {
      return null;
    }
    return normalized;
  } catch {
    return null;
  }
}

export function storePendingRedirect(candidate: unknown): void {
  const safe = safeRedirectFrom(candidate);
  if (!safe) return;
  try {
    sessionStorage.setItem(REDIRECT_STORAGE_KEY, safe);
  } catch {
    /* storage unavailable */
  }
}

export function readPendingRedirect(): string | null {
  try {
    const raw = sessionStorage.getItem(REDIRECT_STORAGE_KEY);
    return safeRedirectFrom(raw);
  } catch {
    return null;
  }
}

export function consumePendingRedirect(): string | null {
  const safe = readPendingRedirect();
  clearPendingRedirect();
  return safe;
}

export function clearPendingRedirect(): void {
  try {
    sessionStorage.removeItem(REDIRECT_STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}
