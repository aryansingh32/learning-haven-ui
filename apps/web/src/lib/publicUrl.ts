const PRIVATE_HOST_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)$/i;

export function isPrivateHostname(hostname: string): boolean {
  return PRIVATE_HOST_RE.test(hostname) || hostname.endsWith('.local');
}

/**
 * Returns the configured public base URL for shareable links (referrals, portfolios, certificates).
 * Falls back to window.location.origin and flags when it points at a private/local IP & port.
 */
export function getPublicAppUrl(): { url: string; isLocalOrPrivate: boolean; isConfigured: boolean } {
  const configured = String(
    import.meta.env.VITE_PUBLIC_APP_URL || import.meta.env.VITE_SITE_URL || ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (configured) {
    try {
      const parsed = new URL(configured);
      return {
        url: parsed.origin,
        isLocalOrPrivate: isPrivateHostname(parsed.hostname),
        isConfigured: true,
      };
    } catch {
      // Ignore malformed env var and fall back to current origin.
    }
  }

  if (typeof window === 'undefined') {
    return { url: '', isLocalOrPrivate: true, isConfigured: false };
  }

  return {
    url: window.location.origin,
    isLocalOrPrivate: isPrivateHostname(window.location.hostname),
    isConfigured: false,
  };
}
