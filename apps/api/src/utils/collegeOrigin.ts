import { env } from '../config/env';

const DEV_WILDCARD_PORTAL_RE =
  /^http:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:\d{1,3}\.){3}\d{1,3}\.(?:nip|sslip)\.io(?::\d{1,5})?$/i;

/** A college's Campus portal, https://<slug>.<CAMPUS_BASE_DOMAIN> (and *.localhost / *.nip.io in dev). */
export function isCollegePortalOrigin(origin: string, base = env.CAMPUS_BASE_DOMAIN): boolean {
  if (
    env.NODE_ENV !== 'production' &&
    (/^http:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.localhost(?::\d{1,5})?$/i.test(origin) ||
      DEV_WILDCARD_PORTAL_RE.test(origin))
  ) {
    return true;
  }
  if (!base) return false;
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.${escaped}$`).test(origin);
}
