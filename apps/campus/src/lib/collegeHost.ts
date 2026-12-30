/**
 * Each college's portal is served at <slug>.<VITE_CAMPUS_BASE_DOMAIN> (vit.forge.com;
 * vit-demo.localhost in development). On the bare portal address there is no college.
 */
export const CAMPUS_BASE_DOMAIN = (import.meta.env.VITE_CAMPUS_BASE_DOMAIN ?? 'localhost').toLowerCase();

// Our own names under the base domain; never a college.
const NOT_A_COLLEGE = new Set(['www', 'app', 'api', 'admin', 'campus']);

const WILDCARD_IP_PORTAL_RE = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.((?:\d{1,3}\.){3}\d{1,3}\.(?:nip|sslip)\.io)$/i;
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;

export function collegeSlugFromHost(hostname: string, base = CAMPUS_BASE_DOMAIN): string | null {
  const host = hostname.toLowerCase();
  if (host.endsWith(`.${base}`)) {
    const label = host.slice(0, -(base.length + 1));
    if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label) && !NOT_A_COLLEGE.has(label)) {
      return label;
    }
  }
  if (import.meta.env.DEV) {
    const match = WILDCARD_IP_PORTAL_RE.exec(host);
    if (match && !NOT_A_COLLEGE.has(match[1])) {
      return match[1];
    }
  }
  return null;
}

/** The college this portal address belongs to, if any. */
export const hostCollegeSlug = typeof window === 'undefined' ? null : collegeSlugFromHost(window.location.hostname);

/** A college's portal address, e.g. https://vit.forge.com or http://vit.localhost:5175 (or <slug>.<tailscale-ip>.nip.io). */
export function collegePortalUrl(slug: string): string {
  const { protocol, hostname, port } = window.location;
  const host = hostname.toLowerCase();
  if (import.meta.env.DEV) {
    if (IPV4_RE.test(host)) {
      return `${protocol}//${slug}.${host}.nip.io${port ? `:${port}` : ''}`;
    }
    const wildcardMatch = WILDCARD_IP_PORTAL_RE.exec(host);
    if (wildcardMatch) {
      return `${protocol}//${slug}.${wildcardMatch[2]}${port ? `:${port}` : ''}`;
    }
  }
  return `${protocol}//${slug}.${CAMPUS_BASE_DOMAIN}${port ? `:${port}` : ''}`;
}

/** Bare Forge Campus landing address without any college subdomain. */
export function apexPortalUrl(): string {
  const { protocol, hostname, port } = window.location;
  const host = hostname.toLowerCase();
  if (import.meta.env.DEV) {
    if (IPV4_RE.test(host)) {
      return `${protocol}//${host}${port ? `:${port}` : ''}`;
    }
    const wildcardMatch = WILDCARD_IP_PORTAL_RE.exec(host);
    if (wildcardMatch) {
      const bareIp = wildcardMatch[2].replace(/\.(?:nip|sslip)\.io$/i, '');
      return `${protocol}//${bareIp}${port ? `:${port}` : ''}`;
    }
    if (host.endsWith('.ts.net')) {
      return `${protocol}//${host}${port ? `:${port}` : ''}`;
    }
  }
  return `${protocol}//${CAMPUS_BASE_DOMAIN}${port ? `:${port}` : ''}`;
}

/** Hostname for sibling apps (Forge Web :5173, Admin :5174) from the active portal host. */
export function siblingAppHost(): string {
  if (typeof window === 'undefined') return 'localhost';
  const host = window.location.hostname.toLowerCase();
  const wildcardMatch = WILDCARD_IP_PORTAL_RE.exec(host);
  if (wildcardMatch) {
    return wildcardMatch[2].replace(/\.(?:nip|sslip)\.io$/i, '');
  }
  if (IPV4_RE.test(host) || host.endsWith('.ts.net')) {
    return host;
  }
  return CAMPUS_BASE_DOMAIN;
}
